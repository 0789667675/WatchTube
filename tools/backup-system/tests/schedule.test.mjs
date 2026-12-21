import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  acquireScheduleLock,
  buildSchedulerStatus,
  computeNextDelayMs,
  parseIntervalHours,
  parseJitterMinutes,
  readSchedulerState,
  releaseScheduleLock,
  resolveScheduleRoot,
  resolveSchedulerConfig,
  schedulerPaths,
  writeSchedulerState,
} from '../schedule-core.mjs';

async function withTempDir(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'watchtube-schedule-test-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('scheduler intervals accept bounded values and reject invalid configuration', () => {
  assert.equal(parseIntervalHours(undefined), 24);
  assert.equal(parseIntervalHours('', 12), 12);
  assert.equal(parseIntervalHours('0.25'), 0.25);
  assert.equal(parseIntervalHours('168'), 168);
  assert.throws(() => parseIntervalHours('0'), /between 0.25 and 168/);
  assert.throws(() => parseIntervalHours('169'), /between 0.25 and 168/);
  assert.throws(() => parseIntervalHours('daily'), /between 0.25 and 168/);

  assert.equal(parseJitterMinutes(undefined), 0);
  assert.equal(parseJitterMinutes('120'), 120);
  assert.throws(() => parseJitterMinutes('-1'), /between 0 and 120/);
});

test('CLI flags and environment produce a complete scheduler configuration', () => {
  assert.deepEqual(resolveSchedulerConfig([], {}), {
    once: false,
    runImmediately: false,
    help: false,
    intervalHours: 24,
    jitterMinutes: 0,
    maxConsecutiveFailures: 0,
  });

  assert.deepEqual(
    resolveSchedulerConfig(
      ['--once', '--run-now', '--interval-hours', '2.5', '--jitter-minutes=15'],
      {},
    ),
    {
      once: true,
      runImmediately: true,
      help: false,
      intervalHours: 2.5,
      jitterMinutes: 15,
      maxConsecutiveFailures: 0,
    },
  );

  const fromEnvironment = resolveSchedulerConfig([], {
    WATCHTUBE_BACKUP_INTERVAL_HOURS: '6',
    WATCHTUBE_BACKUP_JITTER_MINUTES: '30',
    WATCHTUBE_BACKUP_RUN_IMMEDIATELY: '1',
    WATCHTUBE_BACKUP_MAX_CONSECUTIVE_FAILURES: '3',
  });
  assert.equal(fromEnvironment.intervalHours, 6);
  assert.equal(fromEnvironment.jitterMinutes, 30);
  assert.equal(fromEnvironment.runImmediately, true);
  assert.equal(fromEnvironment.maxConsecutiveFailures, 3);

  assert.throws(() => resolveSchedulerConfig(['--unknown'], {}), /Unknown scheduler option/);
  assert.equal(resolveSchedulerConfig(['--help'], {}).help, true);
});

test('next-run delays stay between the base interval and the configured jitter ceiling', () => {
  const base = computeNextDelayMs({ intervalHours: 2, jitterMinutes: 0, random: () => 0.99 });
  assert.equal(base, 2 * 60 * 60 * 1000);

  const minimum = computeNextDelayMs({ intervalHours: 2, jitterMinutes: 10, random: () => 0 });
  const maximum = computeNextDelayMs({ intervalHours: 2, jitterMinutes: 10, random: () => 1 });
  assert.equal(minimum, base);
  assert.equal(maximum, base + 10 * 60 * 1000);

  assert.equal(
    computeNextDelayMs({ intervalHours: 1, jitterMinutes: 60, random: () => Number.NaN }),
    60 * 60 * 1000,
  );
  assert.equal(
    computeNextDelayMs({ intervalHours: 1, jitterMinutes: 60, random: () => -5 }),
    60 * 60 * 1000,
  );
});

test('schedule root must be an existing real directory outside the repository', async () => {
  await withTempDir(async (directory) => {
    const root = await resolveScheduleRoot({ configured: directory, repoRoot: process.cwd() });
    assert.equal(path.resolve(root), path.resolve(directory));

    await assert.rejects(
      resolveScheduleRoot({ configured: 'relative/backups', repoRoot: process.cwd() }),
      /absolute path/,
    );
    await assert.rejects(
      resolveScheduleRoot({ configured: path.join(directory, 'missing'), repoRoot: process.cwd() }),
      /must already exist/,
    );
    await assert.rejects(
      resolveScheduleRoot({ configured: process.cwd(), repoRoot: process.cwd() }),
      /outside the project repository/,
    );
  });
});

test('scheduler lock excludes a live second process and is released by its owner only', async () => {
  await withTempDir(async (directory) => {
    const { lockPath } = schedulerPaths(directory);
    const first = await acquireScheduleLock({ lockPath, pid: 1111, processAlive: () => true });
    assert.equal(first.acquired, true);

    const second = await acquireScheduleLock({ lockPath, pid: 2222, processAlive: () => true });
    assert.equal(second.acquired, false);
    assert.equal(second.holder.pid, 1111);

    const wrongOwner = await releaseScheduleLock({ lockPath, pid: 2222 });
    assert.equal(wrongOwner.released, false);
    assert.equal((await acquireScheduleLock({ lockPath, pid: 3333, processAlive: () => true })).acquired, false);

    const owner = await releaseScheduleLock({ lockPath, pid: 1111 });
    assert.equal(owner.released, true);
    const afterRelease = await acquireScheduleLock({ lockPath, pid: 4444, processAlive: () => true });
    assert.equal(afterRelease.acquired, true);
    await releaseScheduleLock({ lockPath, pid: 4444 });
  });
});

test('stale dead-process locks are replaced but unreadable locks require staleness', async () => {
  await withTempDir(async (directory) => {
    const { lockPath } = schedulerPaths(directory);
    await writeFile(lockPath, JSON.stringify({ pid: 999_991, startedAt: new Date(0).toISOString() }));

    const recovered = await acquireScheduleLock({
      lockPath,
      pid: 5555,
      processAlive: () => false,
    });
    assert.equal(recovered.acquired, true);
    await releaseScheduleLock({ lockPath, pid: 5555 });

    await writeFile(lockPath, 'not-json');
    const refused = await acquireScheduleLock({ lockPath, pid: 6666 });
    assert.equal(refused.acquired, false);
    assert.match(refused.reason, /unreadable/);

    const stale = await acquireScheduleLock({
      lockPath,
      pid: 7777,
      unreadableStaleMs: -1,
    });
    assert.equal(stale.acquired, true);
    await releaseScheduleLock({ lockPath, pid: 7777 });
  });
});

test('scheduler status resets failures on success and redacts secret-bearing errors', () => {
  const previous = { consecutiveFailures: 2 };
  const success = buildSchedulerStatus({
    previous,
    result: 'success',
    startedAt: 1_000,
    finishedAt: 1_500,
    durationMs: 500.4,
    nextRunAt: '2026-12-10T00:00:00.000Z',
    pid: 42,
  });
  assert.equal(success.consecutiveFailures, 0);
  assert.equal(success.lastRun.durationMs, 500);
  assert.equal(success.lastRun.result, 'success');
  assert.equal(success.schedulerPid, 42);
  assert.equal(success.nextRunAt, '2026-12-10T00:00:00.000Z');
  assert.equal('error' in success.lastRun, false);

  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://user:super-secret-password@db.example/app';
  try {
    const failure = buildSchedulerStatus({
      previous,
      result: 'failure',
      startedAt: 1_000,
      finishedAt: 2_000,
      durationMs: 1_000,
      error: new Error('connect postgresql://user:super-secret-password@db.example/app failed'),
      nextRunAt: null,
    });
    assert.equal(failure.consecutiveFailures, 3);
    assert.match(failure.lastRun.error, /\[redacted\]/);
    assert.equal(failure.lastRun.error.includes('super-secret-password'), false);
    assert.equal(failure.nextRunAt, null);
  } finally {
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
  }
});

test('scheduler state files are written atomically and recover after overwrite', async () => {
  await withTempDir(async (directory) => {
    const { statePath } = schedulerPaths(directory);
    const first = { schemaVersion: 1, consecutiveFailures: 1, nextRunAt: null };
    await writeSchedulerState(statePath, first);
    assert.deepEqual(await readSchedulerState(statePath), first);

    const second = { schemaVersion: 1, consecutiveFailures: 0, nextRunAt: '2026-12-11T00:00:00.000Z' };
    await writeSchedulerState(statePath, second);
    assert.deepEqual(await readSchedulerState(statePath), second);

    const files = await readdir(directory);
    assert.equal(files.some((name) => name.includes('.tmp')), false);

    assert.equal(await readSchedulerState(path.join(directory, 'absent.json')), null);
    await mkdir(path.join(directory, 'unreadable'));
    assert.equal(await readSchedulerState(path.join(directory, 'unreadable')), null);
    const raw = JSON.parse(await readFile(statePath, 'utf8'));
    assert.deepEqual(raw, second);
  });
});
