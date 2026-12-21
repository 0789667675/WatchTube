#!/usr/bin/env node
/*
 * Opt-in WatchTube backup scheduler.
 *
 * This process never loads .env files and never prints credentials. It invokes
 * the existing backup CLI with the operator-supplied environment, holds an
 * exclusive lock for the backup destination, and records a redacted status file.
 * Run it under an explicitly managed service (Task Scheduler, systemd, cron).
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { redactedErrorMessage } from './core.mjs';
import {
  acquireScheduleLock,
  buildSchedulerStatus,
  computeNextDelayMs,
  readSchedulerState,
  releaseScheduleLock,
  resolveScheduleRoot,
  resolveSchedulerConfig,
  schedulerPaths,
  writeSchedulerState,
} from './schedule-core.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI_PATH = path.join(REPO_ROOT, 'tools', 'backup-system', 'cli.mjs');

let config;
let lockPath;
let statePath;
let timer = null;
let activeChild = null;
let activeRun = null;
let lastStatus = null;
let stopping = false;

function log(event, fields = {}) {
  process.stdout.write(`${JSON.stringify({
    timestamp: new Date().toISOString(),
    component: 'watchtube-backup-scheduler',
    event,
    ...fields,
  })}\n`);
}

function usage() {
  return [
    'WatchTube backup scheduler (does not load .env files)',
    '',
    '  node tools/backup-system/schedule.mjs [--once] [--run-now]',
    '    [--interval-hours <0.25-168>] [--jitter-minutes <0-120>]',
    '',
    'Environment:',
    '  WATCHTUBE_BACKUP_ROOT (required, absolute path outside the repository)',
    '  WATCHTUBE_BACKUP_INTERVAL_HOURS (default 24)',
    '  WATCHTUBE_BACKUP_JITTER_MINUTES (default 0)',
    '  WATCHTUBE_BACKUP_RUN_IMMEDIATELY=1 to run once at startup',
    '  WATCHTUBE_BACKUP_MAX_CONSECUTIVE_FAILURES (0 = keep scheduling)',
    '',
    'The scheduler runs: cli.mjs backup:full',
    'It never deletes backups and never loads secrets from files.',
  ].join('\n');
}

function runBackupCommand() {
  const startedAt = Date.now();
  if (stopping) return Promise.resolve({ result: 'aborted', startedAt, finishedAt: Date.now(), durationMs: 0, error: new Error('Scheduler is stopping.') });

  const child = spawn(process.execPath, [CLI_PATH, 'backup:full'], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
  });
  activeChild = child;

  const promise = new Promise((resolve) => {
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (activeChild === child) activeChild = null;
      const finishedAt = Date.now();
      resolve({ ...outcome, startedAt, finishedAt, durationMs: finishedAt - startedAt });
    };
    child.once('error', (error) => finish({ result: 'failure', error }));
    child.once('exit', (code, signal) => finish({
      result: code === 0 ? 'success' : 'failure',
      error: code === 0
        ? null
        : new Error(`Backup command exited with code ${code}${signal ? ` (signal ${signal})` : ''}.`),
    }));
  });

  activeRun = promise;
  void promise.finally(() => {
    if (activeRun === promise) activeRun = null;
  });
  return promise;
}

async function persistStatus(nextStatus) {
  lastStatus = nextStatus;
  try {
    await writeSchedulerState(statePath, nextStatus);
  } catch (error) {
    log('state.write_failed', { message: redactedErrorMessage(error) });
  }
}

async function executeBackup(trigger) {
  log('backup.start', { trigger });
  const outcome = await runBackupCommand();
  const status = buildSchedulerStatus({
    previous: lastStatus,
    result: outcome.result === 'success' ? 'success' : 'failure',
    startedAt: outcome.startedAt,
    finishedAt: outcome.finishedAt,
    durationMs: outcome.durationMs,
    error: outcome.error,
    nextRunAt: null,
  });
  await persistStatus(status);
  log(outcome.result === 'success' ? 'backup.complete' : 'backup.failed', {
    trigger,
    durationMs: status.lastRun.durationMs,
    consecutiveFailures: status.consecutiveFailures,
    ...(status.lastRun.error ? { error: status.lastRun.error } : {}),
  });
  return outcome;
}

function scheduleNext() {
  if (stopping) return;
  const delayMs = computeNextDelayMs(config);
  const nextRunAt = new Date(Date.now() + delayMs).toISOString();
  void persistStatus({
    ...(lastStatus ?? {
      schemaVersion: 1,
      schedulerPid: process.pid,
      lastRun: null,
      consecutiveFailures: 0,
    }),
    schedulerPid: process.pid,
    nextRunAt,
  });
  log('schedule.next', {
    nextRunAt,
    intervalHours: config.intervalHours,
    jitterMinutes: config.jitterMinutes,
  });
  timer = setTimeout(() => {
    timer = null;
    void tick();
  }, delayMs);
}

async function tick() {
  if (stopping) return;
  const outcome = await executeBackup('schedule');
  if (stopping) return;

  const consecutiveFailures = outcome.result === 'success' ? 0 : lastStatus?.consecutiveFailures ?? 1;
  if (config.maxConsecutiveFailures > 0 && consecutiveFailures >= config.maxConsecutiveFailures) {
    log('scheduler.stopping', {
      reason: 'max_consecutive_failures',
      consecutiveFailures,
      maximum: config.maxConsecutiveFailures,
    });
    await shutdown(1);
    return;
  }
  scheduleNext();
}

async function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (activeChild && activeChild.exitCode === null && !activeChild.killed) {
    log('backup.abort_requested', { pid: activeChild.pid });
    activeChild.kill('SIGTERM');
  }
  if (activeRun) {
    await Promise.race([
      activeRun,
      new Promise((resolve) => {
        const timeout = setTimeout(resolve, 10_000);
        timeout.unref?.();
      }),
    ]).catch(() => {});
  }
  try {
    const release = await releaseScheduleLock({ lockPath });
    log('lock.released', release);
  } catch (error) {
    log('lock.release_failed', { message: redactedErrorMessage(error) });
  }
  log('scheduler.stopped', { exitCode });
  process.exitCode = exitCode;
}

async function start() {
  config = resolveSchedulerConfig(process.argv.slice(2));
  if (config.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const root = await resolveScheduleRoot({
    configured: process.env.WATCHTUBE_BACKUP_ROOT,
    repoRoot: REPO_ROOT,
  });
  ({ lockPath, statePath } = schedulerPaths(root));

  const lock = await acquireScheduleLock({ lockPath });
  if (!lock.acquired) {
    log('scheduler.blocked', {
      reason: lock.reason,
      holderPid: lock.holder?.pid ?? null,
      holderStartedAt: lock.holder?.startedAt ?? null,
    });
    process.exitCode = 3;
    return;
  }
  log('scheduler.started', {
    pid: process.pid,
    once: config.once,
    intervalHours: config.intervalHours,
    jitterMinutes: config.jitterMinutes,
    runImmediately: config.runImmediately,
  });

  lastStatus = await readSchedulerState(statePath);

  if (config.once) {
    const outcome = await executeBackup('once');
    await releaseScheduleLock({ lockPath });
    process.exitCode = outcome.result === 'success' ? 0 : 1;
    return;
  }

  if (config.runImmediately) {
    const outcome = await executeBackup('startup');
    if (stopping) return;
    const consecutiveFailures = outcome.result === 'success' ? 0 : lastStatus?.consecutiveFailures ?? 1;
    if (config.maxConsecutiveFailures > 0 && consecutiveFailures >= config.maxConsecutiveFailures) {
      log('scheduler.stopping', {
        reason: 'max_consecutive_failures',
        consecutiveFailures,
        maximum: config.maxConsecutiveFailures,
      });
      await shutdown(1);
      return;
    }
  }
  scheduleNext();
}

process.once('SIGINT', () => { void shutdown(0); });
process.once('SIGTERM', () => { void shutdown(0); });

start().catch(async (error) => {
  process.stderr.write(`Backup scheduler failed: ${redactedErrorMessage(error)}\n`);
  log('scheduler.failed', { message: redactedErrorMessage(error) });
  process.exitCode = 1;
  if (lockPath) {
    await releaseScheduleLock({ lockPath }).catch(() => {});
  }
});
