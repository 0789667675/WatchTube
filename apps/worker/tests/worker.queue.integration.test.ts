import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { getWorkerOptions, isTerminalAttempt } from '../src/worker';

const enabled = process.env.WATCHTUBE_RUN_QUEUE_TESTS === '1';
const testOptions = { skip: !enabled, timeout: 20000 };

async function fixture() {
    const prefix = `watchtube-worker-test-${randomUUID()}`;
    // This opt-in test can only reach loopback and owns a unique Redis namespace.
    const connection = new IORedis({
        host: '127.0.0.1', port: Number(process.env.WATCHTUBE_TEST_REDIS_PORT || 6379),
        maxRetriesPerRequest: null, retryStrategy: () => null, connectTimeout: 1000,
    });
    connection.on('error', () => undefined);
    const queue = new Queue('video-transcode', { connection, prefix });
    await queue.waitUntilReady();
    return { connection, queue, options: { ...getWorkerOptions(connection), prefix, concurrency: 1 } };
}

test('local Redis verifies installed BullMQ attempt counts, retries and retained terminal failure', testOptions, async () => {
    const { connection, queue, options } = await fixture();
    const seen: Array<{ attempt: number; terminal: boolean }> = [];
    const worker = new Worker('video-transcode', async (job) => {
        seen.push({ attempt: job.attemptsMade, terminal: isTerminalAttempt(job) });
        throw new Error('Local retry fixture.');
    }, options);
    try {
        await worker.waitUntilReady();
        const failed = new Promise<void>((resolve) => {
            worker.on('failed', (job) => { if (job && isTerminalAttempt(job)) resolve(); });
        });
        const queued = await queue.add('processVideo', { fixture: true }, {
            jobId: 'retry-fixture', attempts: 3, backoff: { type: 'exponential', delay: 10 },
        });
        await failed;
        assert.deepEqual(seen, [
            { attempt: 1, terminal: false }, { attempt: 2, terminal: false }, { attempt: 3, terminal: true },
        ]);
        assert.equal(await queued.getState(), 'failed');
        assert.ok(await queue.getJob('retry-fixture'));
    } finally {
        await worker.close();
        await queue.obliterate({ force: true });
        await queue.close();
        connection.disconnect();
    }
});

test('local Redis graceful close drains the active job and leaves waiting work recoverable', testOptions, async () => {
    const { connection, queue, options } = await fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started!: () => void;
    const active = new Promise<void>((resolve) => { started = resolve; });
    const processed: string[] = [];
    const worker = new Worker('video-transcode', async (job) => {
        processed.push(job.id!);
        started();
        await gate;
    }, options);
    try {
        await worker.waitUntilReady();
        const first = await queue.add('processVideo', { fixture: true }, { jobId: 'first' });
        await active;
        const second = await queue.add('processVideo', { fixture: true }, { jobId: 'second' });
        let drained = false;
        const closing = worker.close().then(() => { drained = true; });
        await new Promise((resolve) => setTimeout(resolve, 25));
        assert.equal(drained, false);
        release();
        await closing;
        assert.deepEqual(processed, ['first']);
        assert.equal(await first.getState(), 'completed');
        assert.equal(await second.getState(), 'waiting');
    } finally {
        release();
        await worker.close();
        await queue.obliterate({ force: true });
        await queue.close();
        connection.disconnect();
    }
});
