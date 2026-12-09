import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { type Job, UnrecoverableError } from 'bullmq';
import { db } from '@watchtube/database';
import {
    createVideoTranscodeProcessor, getWorkerHealth, reconcileFailedVideoJob,
    resetWorkerShutdownState, setActiveEmailProcessor, shutdownWorker,
    type EmailOutboxProcessor,
} from '../src/worker';
import { readVideoJob } from '../src/jobContract';
import {
    ConsoleEmailTransport, SmtpEmailTransport, resolveDefaultEmailTransport,
    EmailOutboxService, InMemoryEmailOutboxRepository, MockEmailTransport,
    type SmtpOptions, type SmtpMail, type EmailMessage,
    EmailOutboxProcessor as OutboxProcessor,
} from '../src/services/email';

const videoId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const rawStorageKey = `uploads/${userId}/${videoId}`;
function job(overrides: Partial<Job> = {}): Job {
    return {
        id: videoId, name: 'processVideo', data: { videoId, rawStorageKey },
        opts: { attempts: 3 }, attemptsMade: 1,
        getState: async () => 'failed', ...overrides,
    } as Job;
}

function fixture(initialStatus = 'PROCESSING', generation = 1) {
    const state = { status: initialStatus, generation, duration: 0, downloads: 0, paths: [] as string[] };
    const variants = new Map<string, { id: string; resolution: string }>();
    const database = {
        video: {
            findUnique: async () => ({
                id: videoId, status: state.status, channel: { userId }, rawStorageKey,
                uploadContentType: 'video/mp4', isShort: false, processingAttempts: state.generation,
            }),
            update: async ({ data }: any) => { state.duration = data.duration; return { id: videoId }; },
            updateMany: async ({ where, data }: any) => {
                if (where.status !== state.status) return { count: 0 };
                if (where.processingAttempts !== undefined && where.processingAttempts !== state.generation) return { count: 0 };
                state.status = data.status;
                return { count: 1 };
            },
        },
        $transaction: async (callback: (transaction: any) => Promise<void>) => callback({
            $executeRaw: async () => undefined,
            videoVariant: {
                findFirst: async ({ where }: any) => variants.get(where.resolution),
                create: async ({ data }: any) => variants.set(data.resolution, { ...data, id: data.resolution }),
                update: async ({ where, data }: any) => variants.set(where.id, { ...data, id: where.id }),
            },
        }),
    } as unknown as typeof db;
    const dependencies = {
        prisma: database,
        downloadRawVideo: async (_key: string, destination: string) => {
            state.downloads++;
            state.paths.push(path.dirname(destination));
            await fs.writeFile(destination, 'local test fixture');
        },
        getVideoMetadata: async () => ({
            streams: [{ codec_type: 'video', width: 1280, height: 720 }], format: { duration: 2 }, chapters: [],
        } as any),
        extractPoster: async (_input: string, directory: string) => {
            await fs.writeFile(path.join(directory, 'poster.jpg'), 'fixture');
        },
        extractThumbnails: async (_input: string, directory: string) => {
            await fs.writeFile(path.join(directory, 'thumbnail-1.jpg'), 'fixture');
        },
        createHLSRendition: async (_input: string, output: string) => {
            await fs.writeFile(output, '#EXTM3U\n');
            await fs.writeFile(output.replace('.m3u8', '_000.ts'), 'fixture');
        },
        uploadPrivateProcessingFile: async (source: string) => { await fs.stat(source); },
    };
    return { state, variants, database, dependencies };
}

test('job contract accepts legacy/version-1 payloads and rejects unknown versions without echoing data', () => {
    assert.equal(readVideoJob(job()).videoId, videoId);
    assert.equal(readVideoJob(job({ data: { version: 1, videoId, rawStorageKey } })).videoId, videoId);
    for (const invalid of [null, { version: 2, videoId, rawStorageKey }, { videoId: 'sensitive payload' }]) {
        assert.throws(() => readVideoJob(job({ data: invalid })), (error: any) => {
            assert.ok(error instanceof UnrecoverableError);
            assert.doesNotMatch(error.message, /sensitive payload/);
            return true;
        });
    }
    assert.throws(() => readVideoJob(job({ name: 'unknown' })), UnrecoverableError);
});

test('completion, duplicate delivery and scratch cleanup use the real processor control flow', async () => {
    const { state, variants, dependencies } = fixture();
    const processor = createVideoTranscodeProcessor(dependencies);
    await processor(job());
    assert.equal(state.status, 'READY_FOR_REVIEW');
    assert.equal(state.downloads, 1);
    assert.equal(variants.size, 3);
    assert.equal(state.duration, 2);
    await assert.rejects(fs.stat(state.paths[0]), { code: 'ENOENT' });
    await processor(job());
    assert.equal(state.downloads, 1, 'acknowledgment loss must not transcode completed content again');
});

test('old generation and blocked videos are acknowledged without media writes', async () => {
    for (const [status, generation] of [['PROCESSING', 2], ['BLOCKED', 1]] as const) {
        const { state, dependencies } = fixture(status, generation);
        await createVideoTranscodeProcessor(dependencies)(job());
        assert.equal(state.downloads, 0);
        assert.equal(state.status, status);
    }
});

test('transient retries retain PROCESSING, clean scratch, and sanitize persisted queue errors', async () => {
    const { state, dependencies } = fixture();
    const processor = createVideoTranscodeProcessor({
        ...dependencies,
        uploadPrivateProcessingFile: async () => { throw new Error('signed-url-secret-or-media-content'); },
    });
    await assert.rejects(processor(job()), (error: Error) => {
        assert.doesNotMatch(error.message, /signed-url-secret/);
        assert.ok(!(error instanceof UnrecoverableError));
        return true;
    });
    assert.equal(state.status, 'PROCESSING');
    await assert.rejects(fs.stat(state.paths[0]), { code: 'ENOENT' });
    await assert.rejects(processor(job({ attemptsMade: 3 })));
    assert.equal(state.status, 'FAILED');
    assert.notEqual(state.paths[0], state.paths[1]);
    await assert.rejects(fs.stat(state.paths[1]), { code: 'ENOENT' });
});

test('invalid media fails permanently on the first attempt and cleans scratch', async () => {
    const { state, dependencies } = fixture();
    await assert.rejects(createVideoTranscodeProcessor({
        ...dependencies, getVideoMetadata: async () => { throw new Error('Invalid data found when processing input: private metadata'); },
    })(job()), UnrecoverableError);
    assert.equal(state.status, 'FAILED');
    await assert.rejects(fs.stat(state.paths[0]), { code: 'ENOENT' });
});

test('a probe process outage remains retryable rather than declaring media invalid', async () => {
    const { state, dependencies } = fixture();
    await assert.rejects(createVideoTranscodeProcessor({
        ...dependencies, getVideoMetadata: async () => { throw new Error('spawn ENOMEM'); },
    })(job()), (error: Error) => !(error instanceof UnrecoverableError));
    assert.equal(state.status, 'PROCESSING');
    await assert.rejects(fs.stat(state.paths[0]), { code: 'ENOENT' });
});

test('failed-event reconciliation covers terminal stalls but preserves delayed retries and newer generations', async () => {
    const current = fixture();
    await reconcileFailedVideoJob(job({ getState: async () => 'delayed' }), current.database);
    assert.equal(current.state.status, 'PROCESSING');
    await reconcileFailedVideoJob(job(), current.database);
    assert.equal(current.state.status, 'FAILED');
    const newer = fixture('PROCESSING', 2);
    await reconcileFailedVideoJob(job(), newer.database);
    assert.equal(newer.state.status, 'PROCESSING');
});

test('a terminal old attempt cannot fail a newer generation started while it was processing', async () => {
    const { state, dependencies } = fixture();
    await assert.rejects(createVideoTranscodeProcessor({
        ...dependencies,
        getVideoMetadata: async () => {
            state.generation = 2;
            throw new Error('probe process interrupted');
        },
    })(job({ attemptsMade: 3 })));
    assert.equal(state.status, 'PROCESSING');
    assert.equal(state.generation, 2);
});

test('concurrent shutdown callers await the same active drain and health reports stopping', async () => {
    resetWorkerShutdownState();
    let finish!: () => void;
    const drain = new Promise<void>((resolve) => { finish = resolve; });
    setActiveEmailProcessor({ stop: () => drain, isStarted: () => false } as unknown as EmailOutboxProcessor);
    const first = shutdownWorker();
    const second = shutdownWorker();
    assert.equal(first, second);
    assert.equal(getWorkerHealth().phase, 'stopping');
    let completed = false;
    void second.then(() => { completed = true; });
    await Promise.resolve();
    assert.equal(completed, false);
    finish();
    await first;
    assert.equal(getWorkerHealth().phase, 'stopped');
    resetWorkerShutdownState();
});

test('unavailable transports never claim delivery or consume pending outbox attempts', async () => {
    for (const transport of [new ConsoleEmailTransport(), new SmtpEmailTransport({ host: 'smtp.example.invalid', port: 587 })]) {
        const repository = new InMemoryEmailOutboxRepository();
        const service = new EmailOutboxService(repository, transport);
        const { record } = await repository.enqueue({
            idempotencyKey: 'undelivered', to: 'test@example.invalid', subject: 'fixture', text: 'fixture',
        });
        assert.equal((await transport.sendEmail({ to: record.to, subject: record.subject, text: record.text })).success, false);
        assert.equal((await service.processPendingBatch()).claimed, 0);
        assert.equal((await repository.findById(record.id))?.status, 'PENDING');
        assert.equal((await repository.findById(record.id))?.attempts, 0);
        assert.equal((await service.getHealthStats()).isConfigured, false);
    }
});

test('SMTP sends through the injected client, requires TLS, and records only server-accepted sends', async () => {
    const messages: SmtpMail[] = [];
    const options: SmtpOptions[] = [];
    let closed = 0;
    const transport = new SmtpEmailTransport({ host: '127.0.0.1', port: 587, from: 'sender@example.invalid' }, (configuration) => {
        options.push(configuration);
        return {
            sendMail: async (message) => { messages.push(message); return { accepted: [message.to], messageId: 'fixture-accepted' }; },
            close: () => { closed++; },
        };
    });
    const repository = new InMemoryEmailOutboxRepository();
    const service = new EmailOutboxService(repository, transport);
    const { record } = await repository.enqueue({
        idempotencyKey: 'smtp-local-fixture', to: 'recipient@example.invalid', subject: 'fixture', text: 'fixture',
    });
    assert.equal((await service.processPendingBatch()).sent, 1);
    assert.equal((await repository.findById(record.id))?.status, 'SENT');
    assert.equal((await service.processPendingBatch()).claimed, 0);
    assert.equal(messages.length, 1);
    assert.match(messages[0].messageId!, /^<[a-f0-9]{64}@example.invalid>$/);
    assert.equal(options[0].secure, false);
    assert.equal(options[0].requireTLS, true);
    assert.equal(options[0].disableFileAccess, true);
    assert.equal(options[0].disableUrlAccess, true);
    assert.equal(options[0].logger, false);
    assert.equal(closed, 1);
});

test('SMTP rejection is never SENT and numeric permanent errors are retained without server content', async () => {
    const transport = new SmtpEmailTransport({ host: '127.0.0.1', port: 465, from: 'sender@example.invalid' }, (configuration) => {
        assert.equal(configuration.secure, true);
        return {
            sendMail: async () => { throw Object.assign(new Error('private server response and credentials'), { responseCode: 550 }); },
            close: () => undefined,
        };
    });
    const repository = new InMemoryEmailOutboxRepository();
    const service = new EmailOutboxService(repository, transport);
    const { record } = await repository.enqueue({
        idempotencyKey: 'smtp-rejection', to: 'recipient@example.invalid', subject: 'fixture', text: 'fixture',
    });
    assert.equal((await service.processPendingBatch()).failedPermanently, 1);
    const saved = await repository.findById(record.id);
    assert.equal(saved?.status, 'PERMANENT_FAILURE');
    assert.equal(saved?.lastError, '550 SMTP delivery failed.');
});

test('SMTP without explicit recipient acceptance remains a retryable failure', async () => {
    const transport = new SmtpEmailTransport({ host: '127.0.0.1', port: 587, from: 'sender@example.invalid' }, () => ({
        sendMail: async () => ({ accepted: [], rejected: ['recipient@example.invalid'] }), close: () => undefined,
    }));
    const result = await transport.sendEmail({ to: 'recipient@example.invalid', subject: 'fixture', text: 'fixture' });
    assert.equal(result.success, false);
    assert.equal(result.messageId, undefined);
});

test('email batch claims each message immediately before delivery, preventing queued batch lease expiry', async () => {
    const repository = new InMemoryEmailOutboxRepository();
    const first = await repository.enqueue({ idempotencyKey: 'lease-first', to: 'one@example.invalid', subject: 'one', text: 'fixture' });
    const second = await repository.enqueue({ idempotencyKey: 'lease-second', to: 'two@example.invalid', subject: 'two', text: 'fixture' });
    class InspectingTransport extends MockEmailTransport {
        async sendEmail(message: EmailMessage) {
            if (message.subject === 'one') assert.equal((await repository.findById(second.record.id))?.status, 'PENDING');
            return super.sendEmail(message);
        }
    }
    const result = await new EmailOutboxService(repository, new InspectingTransport()).processPendingBatch(20);
    assert.equal(result.sent, 2);
    assert.equal((await repository.findById(first.record.id))?.status, 'SENT');
});

test('stopping email processing drains the current send without claiming the next message', async () => {
    const repository = new InMemoryEmailOutboxRepository();
    await repository.enqueue({ idempotencyKey: 'stop-first', to: 'one@example.invalid', subject: 'one', text: 'fixture' });
    const second = await repository.enqueue({ idempotencyKey: 'stop-second', to: 'two@example.invalid', subject: 'two', text: 'fixture' });
    let started!: () => void;
    let finish!: () => void;
    const sending = new Promise<void>((resolve) => { started = resolve; });
    const drain = new Promise<void>((resolve) => { finish = resolve; });
    class SlowTransport extends MockEmailTransport {
        async sendEmail(message: EmailMessage) {
            started();
            await drain;
            return super.sendEmail(message);
        }
    }
    const transport = new SlowTransport();
    const processor = new OutboxProcessor(new EmailOutboxService(repository, transport));
    const tick = processor.tick();
    await sending;
    const stop = processor.stop();
    finish();
    await Promise.all([tick, stop]);
    assert.equal(transport.getSentEmails().length, 1);
    assert.equal((await repository.findById(second.record.id))?.status, 'PENDING');
});

test('production cannot select mock delivery through MOCK_EMAIL', () => {
    const previous = { node: process.env.NODE_ENV, mock: process.env.MOCK_EMAIL };
    try {
        process.env.NODE_ENV = 'production';
        process.env.MOCK_EMAIL = 'true';
        assert.ok(!(resolveDefaultEmailTransport() instanceof MockEmailTransport));
    } finally {
        if (previous.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.node;
        if (previous.mock === undefined) delete process.env.MOCK_EMAIL; else process.env.MOCK_EMAIL = previous.mock;
    }
});
