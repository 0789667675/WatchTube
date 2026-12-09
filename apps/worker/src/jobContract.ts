import { UnrecoverableError, type Job } from 'bullmq';

export const VIDEO_QUEUE_NAME = 'video-transcode';
export const VIDEO_JOB_NAME = 'processVideo';
export const VIDEO_JOB_VERSION = 1;
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RAW_KEY = /^uploads\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/i;

/** Version 1 accepts the existing unversioned producer payload unchanged. */
export function readVideoJob(job: Pick<Job, 'name' | 'data'>): {
    videoId: string;
    rawStorageKey: string;
} {
    const data = job.data as Record<string, unknown> | null;
    if (job.name !== VIDEO_JOB_NAME || !data || typeof data !== 'object'
        || (data.version !== undefined && data.version !== VIDEO_JOB_VERSION)
        || typeof data.videoId !== 'string' || !UUID_REGEX.test(data.videoId)
        || typeof data.rawStorageKey !== 'string' || !RAW_KEY.test(data.rawStorageKey)) {
        // Never include an untrusted payload in logs or BullMQ's failedReason.
        throw new UnrecoverableError('Invalid or unsupported video processing job.');
    }
    return { videoId: data.videoId, rawStorageKey: data.rawStorageKey };
}

/** The producer's durable processing generation prevents old retries from winning. */
export function isStaleVideoJob(jobId: string | undefined, videoId: string, processingAttempts: number): boolean {
    if (!jobId) return false;
    if (jobId === videoId) return processingAttempts > 1;
    const prefix = `${videoId}-retry-`;
    if (!jobId.startsWith(prefix)) return false; // Preserve legacy recovery job identifiers.
    const generation = jobId.slice(prefix.length);
    return /^\d+$/.test(generation) && Number(generation) !== processingAttempts;
}

export function videoJobContext(job: Pick<Job, 'id' | 'data' | 'attemptsMade'>): Record<string, unknown> {
    const videoId = job.data?.videoId;
    return {
        jobId: typeof job.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(job.id) ? job.id : 'invalid',
        videoId: typeof videoId === 'string' && UUID_REGEX.test(videoId) ? videoId : 'invalid',
        attempt: job.attemptsMade,
    };
}
