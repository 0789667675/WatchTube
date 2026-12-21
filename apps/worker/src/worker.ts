import { Worker, Job, WorkerOptions, UnrecoverableError, Queue } from 'bullmq';
import IORedis from 'ioredis';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { db as prisma } from '@watchtube/database';
import {
    getStorageConfigurationStatus,
    downloadRawVideo,
    uploadPrivateProcessingFile,
} from './services/storage.service';
import { getMediaToolStatus, getVideoMetadata, extractPoster, extractThumbnails, createHLSRendition } from './services/transcode.service';
import { assertSafeWorkerEndpoints } from './serviceEndpointSafety';
import { readVideoJob, isStaleVideoJob, videoJobContext, VIDEO_QUEUE_NAME } from './jobContract';
import {
    EmailOutboxProcessor,
    getEmailOutboxService,
    EmailOutboxService,
} from './services/email';

export {
    EmailOutboxProcessor,
    getEmailOutboxService,
    EmailOutboxService,
};

export function createRedisConnection(): IORedis {
    assertSafeWorkerEndpoints({
        databaseUrl: process.env.DATABASE_URL,
        redisUrl: process.env.REDIS_URL,
        redisHost: process.env.REDIS_HOST,
        nodeEnv: process.env.NODE_ENV,
        localOnly: process.env.WATCHTUBE_LOCAL_ONLY === '1',
        allowExternal: process.env.WATCHTUBE_ALLOW_EXTERNAL_SERVICES === '1',
    });
    return process.env.REDIS_URL
        ? new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null })
        : new IORedis({
            host: process.env.REDIS_HOST || '127.0.0.1',
            port: parseInt(process.env.REDIS_PORT || '6379', 10),
            maxRetriesPerRequest: null,
        });
}

export function isTerminalAttempt(job: Job, error?: unknown): boolean {
    if (error instanceof UnrecoverableError) return true;
    const attempts = Math.max(1, job.opts.attempts ?? 1);
    return job.attemptsMade >= attempts;
}

function getRawInputExtension(contentType: string | null | undefined): string {
    if (contentType === 'video/webm') return '.webm';
    if (contentType === 'video/quicktime') return '.mov';
    return '.mp4';
}

export function getWorkerOptions(connection: IORedis): WorkerOptions {
    return {
        connection,
        concurrency: 2,
        lockDuration: 30 * 60 * 1000,
        maxStalledCount: 1,
    };
}

const RAW_UPLOAD_KEY_REGEX = /^uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Safely resolves the temporary base directory.
 * Prevents accidental or unsafe configuration pointing directly to filesystem root.
 */
function getSafeTempBaseDir(): string {
    const configured = process.env.WATCHTUBE_TEMP_DIR?.trim();
    const rawBase = configured || path.join(os.tmpdir(), 'watchtube');
    const resolvedBase = path.resolve(rawBase);
    const { root } = path.parse(resolvedBase);

    // Prevent configuring the base directory directly to the filesystem root (e.g., "/" or "C:\")
    if (resolvedBase === root) {
        throw new Error(`[FATAL] WATCHTUBE_TEMP_DIR cannot be configured to the filesystem root ("${resolvedBase}").`);
    }

    return resolvedBase;
}

const TEMP_BASE_DIR = getSafeTempBaseDir();

/**
 * Resolves and validates the public domain for serving transcoded assets.
 * Fails with a clear configuration error if neither R2_PUBLIC_DOMAIN nor
 * R2_BUCKET_PUBLIC_URL supplies a valid domain.
 */
export function getPublicDomain(): string {
    const candidates = [process.env.R2_PUBLIC_DOMAIN, process.env.R2_BUCKET_PUBLIC_URL]
        .flatMap((value) => (value ?? '').trim().split(/\s+/).filter(Boolean));
    if (candidates.length === 0) {
        throw new Error('[Worker] Configure R2_PUBLIC_DOMAIN or R2_BUCKET_PUBLIC_URL to generate public media URLs.');
    }
    let foundInvalidCandidate = false;
    for (const candidate of candidates) {
        if (/(your[_-]|replace.?with|placeholder|x{4,})/i.test(candidate)) continue;
        let url: URL;
        try {
            const httpsCandidate = candidate.replace(/^http:\/\//i, 'https://');
            url = new URL(httpsCandidate.includes('://') ? httpsCandidate : `https://${httpsCandidate}`);
        } catch {
            foundInvalidCandidate = true;
            continue;
        }
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
            foundInvalidCandidate = true;
            continue;
        }
        return `${url.host}${url.pathname.replace(/\/+$/, '')}`;
    }
    if (foundInvalidCandidate) {
        throw new Error('[Worker] R2_PUBLIC_DOMAIN or R2_BUCKET_PUBLIC_URL must be a valid HTTPS URL.');
    }
    throw new Error('[Worker] Configure R2_PUBLIC_DOMAIN or R2_BUCKET_PUBLIC_URL to generate public media URLs.');
}

const renditions = [
    { name: '360p', resolution: '640x360', videoBitrate: '600k', audioBitrate: '64k', bitrate: 600000 },
    { name: '720p', resolution: '1280x720', videoBitrate: '2000k', audioBitrate: '128k', bitrate: 2000000 },
    { name: '1080p', resolution: '1920x1080', videoBitrate: '4500k', audioBitrate: '192k', bitrate: 4500000 },
];
export const shortRenditions = [
    { name: '360p', resolution: '360x640', videoBitrate: '800k', audioBitrate: '96k', bitrate: 800000 },
    { name: '540p', resolution: '540x960', videoBitrate: '1800k', audioBitrate: '128k', bitrate: 1800000 },
    { name: '1080p', resolution: '1080x1920', videoBitrate: '3500k', audioBitrate: '128k', bitrate: 3500000 },
];
const MAX_SHORT_DURATION_SECONDS = 180;
export function validateShortMediaMetadata(duration: number, width: number, height: number): string | null {
    if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_SHORT_DURATION_SECONDS) {
        return 'Short duration must be between 1 second and 3 minutes.';
    }
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return 'Short video dimensions could not be determined.';
    }
    const aspectRatio = width / height;
    if (aspectRatio < 0.50625 || aspectRatio > 0.61875) {
        return 'Short video must use a portrait aspect ratio close to 9:16.';
    }
    return null;
}

type VideoReadyTransitionRepository = {
    updateMany: (args: {
        where: { id: string; status: 'PROCESSING'; thumbnailStorageKey?: null; processingAttempts?: number };
        data: { status: 'READY_FOR_REVIEW'; thumbnailStorageKey?: string; lowBandwidthReady: true };
    }) => Promise<{ count: number }>;
};

export async function markVideoReadyForReview(
    repository: VideoReadyTransitionRepository,
    videoId: string,
    posterStorageKey: string,
    processingAttempts?: number,
): Promise<void> {
    const generation = processingAttempts === undefined ? {} : { processingAttempts };
    const posterApplied = await repository.updateMany({
        where: { id: videoId, status: 'PROCESSING', thumbnailStorageKey: null, ...generation },
        data: {
            status: 'READY_FOR_REVIEW',
            thumbnailStorageKey: posterStorageKey,
            lowBandwidthReady: true,
        },
    });
    if (posterApplied.count === 1) return;

    const retainedThumbnail = await repository.updateMany({
        where: { id: videoId, status: 'PROCESSING', ...generation },
        data: { status: 'READY_FOR_REVIEW', lowBandwidthReady: true },
    });
    if (retainedThumbnail.count !== 1) {
        throw new Error(`Video ${videoId} could not transition from PROCESSING to READY_FOR_REVIEW`);
    }
}

type VideoFailureTransitionRepository = {
    updateMany: (args: {
        where: { id: string; status: 'PROCESSING'; processingAttempts?: number };
        data: { status: 'FAILED' };
    }) => Promise<{ count: number }>;
};

export async function markVideoFailedIfProcessing(
    repository: VideoFailureTransitionRepository,
    videoId: string,
    processingAttempts?: number,
): Promise<boolean> {
    const result = await repository.updateMany({
        where: { id: videoId, status: 'PROCESSING', ...(processingAttempts === undefined ? {} : { processingAttempts }) },
        data: { status: 'FAILED' },
    });
    return result.count === 1;
}

const processorDependencies = {
    prisma, downloadRawVideo, uploadPrivateProcessingFile,
    getVideoMetadata, extractPoster, extractThumbnails, createHLSRendition,
};

export function createVideoTranscodeProcessor(overrides: Partial<typeof processorDependencies> = {}) {
    const { prisma, downloadRawVideo, uploadPrivateProcessingFile,
        getVideoMetadata, extractPoster, extractThumbnails, createHLSRendition } = { ...processorDependencies, ...overrides };
    return async (job: Job) => {
        const { videoId, rawStorageKey } = readVideoJob(job);

        console.log('[Worker] Processing job.', videoJobContext(job));

        let video;
        try {
            video = await prisma.video.findUnique({
                where: { id: videoId },
                include: { channel: { select: { userId: true } } },
            });
        } catch {
            throw new Error('Video processing database lookup failed.');
        }
        if (!video) return; // A deleted video must never be recreated by redelivery.
        if (
            typeof rawStorageKey !== 'string' ||
            !RAW_UPLOAD_KEY_REGEX.test(rawStorageKey) ||
            video.rawStorageKey !== rawStorageKey ||
            !rawStorageKey.startsWith(`uploads/${video.channel.userId}/`)
        ) {
            throw new UnrecoverableError(`Raw storage key does not match the video owner for ${videoId}`);
        }
        if (isStaleVideoJob(job.id, videoId, video.processingAttempts)
            || video.status !== 'PROCESSING') {
            console.log('[Worker] Obsolete or already processed job skipped.', videoJobContext(job));
            return;
        }

        let workDir: string | null = null;

        try {
            // 2. Ensure base temporary scratch directory exists
            await fs.mkdir(TEMP_BASE_DIR, { recursive: true });

            // 3. Allocate a unique directory per attempt using fs.mkdtemp.
            // This guarantees fresh isolation even if BullMQ reuses the same job ID across retries.
            const attemptPrefix = path.join(TEMP_BASE_DIR, `${videoId}-attempt-`);
            workDir = await fs.mkdtemp(attemptPrefix);

            // 4. Verify path containment: workDir must reside strictly inside TEMP_BASE_DIR
            const normalizedBase = path.normalize(TEMP_BASE_DIR);
            const normalizedWorkDir = path.normalize(workDir);
            if (!normalizedWorkDir.startsWith(normalizedBase + path.sep)) {
                throw new Error(`Security violation: allocated workDir "${workDir}" is not contained within base "${TEMP_BASE_DIR}"`);
            }

            const rawVideoPath = path.join(workDir, `raw${getRawInputExtension(video.uploadContentType)}`);

            console.log('[Worker] Downloading input.', videoJobContext(job));
            await downloadRawVideo(rawStorageKey, rawVideoPath);

            console.log(`Extracting metadata for ${videoId}`);
            let metadata;
            try {
                metadata = await getVideoMetadata(rawVideoPath);
            } catch (error) {
                const message = error instanceof Error ? error.message : '';
                if (/invalid data found when processing input|moov atom not found|invalid video container/i.test(message)) {
                    throw new UnrecoverableError('Uploaded file is not a readable video container.');
                }
                // A missing/killed probe or filesystem outage is not proof that media is invalid.
                throw new Error('Video metadata probing failed.');
            }
            const videoStream = metadata.streams?.find((item) => item.codec_type === 'video');
            const durationStr = metadata.format?.duration;
            const duration = durationStr ? parseFloat(durationStr as unknown as string) : 0;
            if (!videoStream || !Number.isFinite(duration) || duration <= 0) {
                throw new UnrecoverableError(`Uploaded file for ${videoId} does not contain a valid video stream.`);
            }
            const hasAudio = Boolean(metadata.streams?.some((item) => item.codec_type === 'audio'));
            if (video.isShort) {
                const width = videoStream.width;
                const height = videoStream.height;
                const validationError = validateShortMediaMetadata(duration, width ?? 0, height ?? 0);
                if (validationError) {
                    throw new UnrecoverableError(validationError);
                }
            }
            await prisma.video.update({
                where: { id: videoId },
                data: { duration },
                select: { id: true },
            });

            const posterTimestamp = duration >= 1.5 ? '00:00:01' : '0';
            console.log(`Extracting thumbnails for ${videoId}`);
            await extractPoster(rawVideoPath, workDir, video.isShort ? '360x640' : '1280x720', posterTimestamp);
            const timestamps = ['25%', '50%', '75%'];
            await extractThumbnails(rawVideoPath, workDir, timestamps, video.isShort ? '360x640' : '1280x720');

            console.log(`Uploading poster...`);
            const posterStorageKey = `processing/${videoId}/poster.jpg`;
            await uploadPrivateProcessingFile(path.join(workDir, 'poster.jpg'), posterStorageKey, 'image/jpeg');

            console.log(`Uploading preview thumbnails...`);
            const allFiles = await fs.readdir(workDir);
            const thumbnailFiles = allFiles.filter(f => f.startsWith('thumbnail-') && f.endsWith('.jpg'));
            for (const thumb of thumbnailFiles) {
                const thumbStorageKey = `processing/${videoId}/${thumb}`;
                await uploadPrivateProcessingFile(path.join(workDir, thumb), thumbStorageKey, 'image/jpeg');
            }

            let masterPlaylist = '#EXTM3U\n#EXT-X-VERSION:3\n';

            for (const rendition of video.isShort ? shortRenditions : renditions) {
                console.log(`Processing rendition ${rendition.name} for ${videoId}`);
                const renditionFilename = `${rendition.name}.m3u8`;
                const renditionPath = path.join(workDir, renditionFilename);

                await createHLSRendition(rawVideoPath, renditionPath, rendition, { hasAudio });

                const files = await fs.readdir(workDir);
                const tsFiles = files.filter(f => f.startsWith(`${rendition.name}_`) && f.endsWith('.ts'));
                if (tsFiles.length === 0) {
                    throw new Error(`FFmpeg produced no HLS segments for rendition ${rendition.name}`);
                }

                for (const tsFile of tsFiles) {
                    const tsStorageKey = `processing/${videoId}/${tsFile}`;
                    await uploadPrivateProcessingFile(path.join(workDir, tsFile), tsStorageKey, 'video/MP2T');
                }

                const playlistStorageKey = `processing/${videoId}/${renditionFilename}`;
                await uploadPrivateProcessingFile(renditionPath, playlistStorageKey, 'application/vnd.apple.mpegurl');

                await prisma.$transaction(async (transaction) => {
                    await transaction.$executeRaw`
                        SELECT pg_advisory_xact_lock(hashtext(${videoId}), hashtext(${rendition.name}))
                    `;
                    const existingVariant = await transaction.videoVariant.findFirst({
                        where: { videoId, resolution: rendition.name },
                    });
                    if (existingVariant) {
                        await transaction.videoVariant.update({
                            where: { id: existingVariant.id },
                            data: { bitrate: rendition.bitrate, playlistUrl: playlistStorageKey },
                        });
                    } else {
                        await transaction.videoVariant.create({
                            data: {
                                videoId,
                                resolution: rendition.name,
                                bitrate: rendition.bitrate,
                                playlistUrl: playlistStorageKey,
                            },
                        });
                    }
                });

                masterPlaylist += `#EXT-X-STREAM-INF:BANDWIDTH=${rendition.bitrate},RESOLUTION=${rendition.resolution}\n${renditionFilename}\n`;
            }

            const masterPath = path.join(workDir, 'master.m3u8');
            await fs.writeFile(masterPath, masterPlaylist);
            const masterStorageKey = `processing/${videoId}/master.m3u8`;
            await uploadPrivateProcessingFile(
                masterPath,
                masterStorageKey,
                'application/vnd.apple.mpegurl',
            );

            await markVideoReadyForReview(prisma.video, videoId, posterStorageKey, video.processingAttempts);

            console.log(`Job for video ${videoId} completed successfully.`);

        } catch (error) {
            console.error('[Worker] Processing attempt failed.', {
                ...videoJobContext(job), terminal: isTerminalAttempt(job, error),
            });
            if (isTerminalAttempt(job, error)) {
                try {
                    const markedFailed = await markVideoFailedIfProcessing(prisma.video, videoId, video.processingAttempts);
                    if (!markedFailed) {
                        console.warn(`Video ${videoId} left PROCESSING before terminal failure; preserving its current status.`);
                    }
                } catch {
                    console.error('[Worker] Failure status needs reconciliation.', videoJobContext(job));
                }
            } else {
                console.warn(
                    `Job for video ${videoId} failed on attempt ${Math.max(1, job.attemptsMade)}; leaving status PROCESSING for retry`
                );
            }
            // SDK/FFmpeg/Prisma errors can contain credentials, source paths or media metadata.
            // BullMQ persists the thrown message and stack, so sanitize at this boundary too.
            if (error instanceof UnrecoverableError) throw new UnrecoverableError('Uploaded media failed validation.');
            throw new Error('Video processing attempt failed; inspect worker health and retry.');
        } finally {
            if (workDir) {
                console.log('[Worker] Cleaning attempt scratch files.', videoJobContext(job));
                try {
                    const normalizedBase = path.normalize(TEMP_BASE_DIR);
                    const normalizedWorkDir = path.normalize(workDir);
                    // Strictly verify containment before removal; never remove base or anything outside
                    if (normalizedWorkDir.startsWith(normalizedBase + path.sep) && normalizedWorkDir !== normalizedBase) {
                        await fs.rm(workDir, { recursive: true, force: true });
                    } else {
                        console.error('[Worker] Unsafe scratch cleanup was blocked.', videoJobContext(job));
                    }
                } catch {
                    // Log cleanup error as a warning so it does not mask or overwrite any processing error from the try block
                    console.warn('[Worker] Scratch cleanup failed; operator cleanup needed.', videoJobContext(job));
                }
            }
        }
    };
}

export function createWorker(connection: IORedis): Worker {
    return new Worker(
        VIDEO_QUEUE_NAME,
        createVideoTranscodeProcessor(),
        getWorkerOptions(connection),
    );
}

let activeWorker: Worker | null = null;
let activeRedisConnection: IORedis | null = null;
let activeEmailProcessor: EmailOutboxProcessor | null = null;
let shuttingDown = false;
let shutdownPromise: Promise<void> | null = null;
let healthTimer: NodeJS.Timeout | null = null;
let phase: 'stopped' | 'starting' | 'running' | 'stopping' = 'stopped';
let lastCompletedAt: string | null = null;
let lastFailedAt: string | null = null;
let emailDeliveryConfigured = false;
let redisBullMqCompatible = false;
const failureReconciliations = new Set<Promise<void>>();

/** Local operational snapshot; no public HTTP listener and no dependency uptime claims. */
export function getWorkerHealth() {
    return {
        phase,
        redisConnected: activeRedisConnection?.status === 'ready',
        redisBullMqCompatible,
        queueRunning: Boolean(activeWorker?.isRunning()) && !shuttingDown,
        emailProcessorStarted: activeEmailProcessor?.isStarted() ?? false,
        emailDeliveryConfigured,
        lastCompletedAt,
        lastFailedAt,
        activeJobs: null as number | null,
        waitingJobs: null as number | null,
        failedJobs: null as number | null,
        delayedJobs: null as number | null,
    };
}

export async function getWorkerHealthSnapshot() {
    const base = getWorkerHealth();
    if (!activeWorker || !activeRedisConnection) return base;
    const healthQueue = new Queue(VIDEO_QUEUE_NAME, { connection: activeRedisConnection });
    try {
        const counts = await healthQueue.getJobCounts('active', 'waiting', 'failed', 'delayed');
        return {
            ...base,
            activeJobs: counts.active,
            waitingJobs: counts.waiting,
            failedJobs: counts.failed,
            delayedJobs: counts.delayed,
        };
    } catch {
        return base;
    } finally {
        await healthQueue.close();
    }
}

/** Also handles BullMQ's terminal stalled-job failure, which bypasses the processor catch. */
export async function reconcileFailedVideoJob(job: Job, database = prisma): Promise<void> {
    if (await job.getState() !== 'failed') return;
    const { videoId, rawStorageKey } = readVideoJob(job);
    const video = await database.video.findUnique({
        where: { id: videoId }, include: { channel: { select: { userId: true } } },
    });
    if (!video || video.rawStorageKey !== rawStorageKey
        || !rawStorageKey.startsWith(`uploads/${video.channel.userId}/`)
        || isStaleVideoJob(job.id, videoId, video.processingAttempts)) return;
    await markVideoFailedIfProcessing(database.video, videoId, video.processingAttempts);
}

export function getActiveEmailProcessor(): EmailOutboxProcessor | null {
    return activeEmailProcessor;
}

export function setActiveEmailProcessor(processor: EmailOutboxProcessor | null): void {
    activeEmailProcessor = processor;
}

export function resetWorkerShutdownState(): void {
    shuttingDown = false;
    shutdownPromise = null;
}

export function shutdownWorker(): Promise<void> {
    if (shutdownPromise) return shutdownPromise;
    shuttingDown = true;
    phase = 'stopping';
    if (healthTimer) clearInterval(healthTimer);
    healthTimer = null;
    console.log('Shutting down worker gracefully...');
    shutdownPromise = (async () => {
        // Start both drains immediately: video consumption must stop even while email is busy.
        const drains = await Promise.allSettled([
            activeWorker?.close(),
            activeEmailProcessor?.stop(),
        ]);
        activeEmailProcessor = null;
        activeWorker = null;
        await Promise.allSettled([...failureReconciliations]);
        if (activeRedisConnection) {
            // QUIT can wait indefinitely when offline commands are queued. No jobs remain here.
            activeRedisConnection.disconnect();
            activeRedisConnection = null;
        }
        const databaseDrain = await Promise.allSettled([prisma.$disconnect()]);
        redisBullMqCompatible = false;
        phase = 'stopped';
        if ([...drains, ...databaseDrain].some((result) => result.status === 'rejected')) {
            throw new Error('Worker shutdown did not complete cleanly.');
        }
    })();
    return shutdownPromise;
}

export function startWorker(): void {
    if (activeWorker || phase !== 'stopped') return;
    resetWorkerShutdownState();
    if (!process.env.DATABASE_URL?.trim()) {
        console.error('[Worker] DATABASE_URL is required to process video jobs. Configure a local WatchTube database first.');
        process.exitCode = 1;
        return;
    }
    try {
        // Email only requires the database; missing video dependencies must not stop it.
        assertSafeWorkerEndpoints({
            databaseUrl: process.env.DATABASE_URL,
            nodeEnv: process.env.NODE_ENV,
            localOnly: process.env.WATCHTUBE_LOCAL_ONLY === '1',
            allowExternal: process.env.WATCHTUBE_ALLOW_EXTERNAL_SERVICES === '1',
        });
    } catch {
        console.error('[Worker] Database endpoint configuration is invalid.');
        process.exitCode = 1;
        return;
    }
    phase = 'starting';
    const storageConfiguration = getStorageConfigurationStatus(false);
    const mediaTools = getMediaToolStatus();
    if (storageConfiguration.missing.length) {
        console.warn(`[Worker] Video processing disabled. Missing configuration: ${storageConfiguration.missing.join(', ')}.`);
    } else if (!mediaTools.ffmpeg || !mediaTools.ffprobe) {
        const missing = [
            ...(!mediaTools.ffmpeg ? ['ffmpeg'] : []),
            ...(!mediaTools.ffprobe ? ['ffprobe'] : []),
        ];
        console.warn(`[Worker] Video processing disabled. Missing commands: ${missing.join(', ')}.`);
    } else {
        try {
            activeRedisConnection = createRedisConnection();
        } catch {
            console.error('[Worker] Video queue configuration is invalid; email processing remains available.');
        }
    }
    if (activeRedisConnection) {
        let redisFailureLogged = false;
        activeRedisConnection.on('ready', () => {
            redisFailureLogged = false;
            void activeRedisConnection!.info('server').then((info) => {
                const versionMatch = /^redis_version:(.+)$/m.exec(info);
                const major = versionMatch ? Number.parseInt(versionMatch[1].trim().split('.')[0] ?? '0', 10) : 0;
                if (!Number.isFinite(major) || major < 5) {
                    redisBullMqCompatible = false;
                    console.error('[Worker] Redis 5 or newer is required for BullMQ; video processing is disabled.');
                    if (activeWorker) {
                        void activeWorker.close().then(() => {
                            activeWorker = null;
                            if (!shuttingDown) phase = 'stopped';
                        });
                    }
                    return;
                }
                redisBullMqCompatible = true;
                console.log('[Worker] Redis connection established.');
            }).catch(() => {
                redisBullMqCompatible = false;
                console.error('[Worker] Redis compatibility could not be verified; video processing is disabled.');
            });
        });
        activeRedisConnection.on('error', (error: NodeJS.ErrnoException) => {
            redisBullMqCompatible = false;
            if (redisFailureLogged) return;
            redisFailureLogged = true;
            const code = error.code && /^[A-Z0-9_]{1,40}$/.test(error.code) ? ` (${error.code})` : '';
            console.error(`[Worker] Redis is unavailable${code}; video processing will resume after reconnection.`);
        });
        activeWorker = createWorker(activeRedisConnection);
        activeWorker.on('ready', () => {
            if (!shuttingDown) phase = 'running';
            console.log('[Worker] Queue processing ready for video-transcode.');
        });
        activeWorker.on('completed', () => { lastCompletedAt = new Date().toISOString(); });
        activeWorker.on('stalled', () => {
            console.warn('[Worker] A stalled job is awaiting recovery.');
        });
        activeWorker.on('failed', (job) => {
            lastFailedAt = new Date().toISOString();
            if (!job) return;
            const pending = reconcileFailedVideoJob(job).catch(() => {
                console.error('[Worker] Failed job requires status reconciliation.', videoJobContext(job));
            }).finally(() => { failureReconciliations.delete(pending); });
            failureReconciliations.add(pending);
        });
        activeWorker.on('error', (error: NodeJS.ErrnoException) => {
            if (redisFailureLogged) return;
            redisFailureLogged = true;
            const code = error.code && /^[A-Z0-9_]{1,40}$/.test(error.code) ? ` (${error.code})` : '';
            console.error(`[Worker] Queue processing is temporarily unavailable${code}.`);
        });
    }

    try {
        const emailIntervalMs = parseInt(process.env.EMAIL_OUTBOX_INTERVAL_MS || '5000', 10) || 5000;
        const emailBatchSize = parseInt(process.env.EMAIL_OUTBOX_BATCH_SIZE || '20', 10) || 20;
        const emailService = getEmailOutboxService();
        emailDeliveryConfigured = emailService.getTransport().isConfigured();
        activeEmailProcessor = new EmailOutboxProcessor(emailService, emailIntervalMs, emailBatchSize);
        activeEmailProcessor.start();
        if (!activeWorker) phase = 'running';
        console.log(`[Worker] Email outbox processor started (interval: ${emailIntervalMs}ms, batchSize: ${emailBatchSize}).`);
    } catch {
        console.error('[Worker] Failed to start email outbox processor.');
    }

    healthTimer = setInterval(() => {
        void getWorkerHealthSnapshot().then((snapshot) => {
            console.log('[Worker] Health snapshot.', snapshot);
        });
    }, 30000);
    // Keep an email-only process alive; its poller timer is intentionally unrefed.
    if (activeWorker) healthTimer.unref();

    const shutdown = () => {
        void shutdownWorker().then(() => {
            process.exitCode = 0;
        }, () => {
            console.error('[Worker] Shutdown failed; inspect retained jobs before recovery.');
            process.exitCode = 1;
        });
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
}

if (require.main === module) {
    startWorker();
}
