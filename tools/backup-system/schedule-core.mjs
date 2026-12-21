import { randomUUID } from 'node:crypto';
import { lstat, open, readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isWithin, redactedErrorMessage } from './core.mjs';

export const DEFAULT_INTERVAL_HOURS = 24;
export const MIN_INTERVAL_HOURS = 0.25;
export const MAX_INTERVAL_HOURS = 168;
export const MAX_JITTER_MINUTES = 120;
export const DEFAULT_MAX_CONSECUTIVE_FAILURES = 0;

export const SCHEDULER_LOCK_NAME = '.watchtube-backup-scheduler.lock';
export const SCHEDULER_STATE_NAME = '.watchtube-backup-scheduler-state.json';

function parseBoundedNumber(value, { name, minimum, maximum, fallback }) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be a number between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

export function parseIntervalHours(value, fallback = DEFAULT_INTERVAL_HOURS) {
  return parseBoundedNumber(value, {
    name: 'Backup interval hours',
    minimum: MIN_INTERVAL_HOURS,
    maximum: MAX_INTERVAL_HOURS,
    fallback,
  });
}

export function parseJitterMinutes(value, fallback = 0) {
  return parseBoundedNumber(value, {
    name: 'Backup jitter minutes',
    minimum: 0,
    maximum: MAX_JITTER_MINUTES,
    fallback,
  });
}

export function parseMaxConsecutiveFailures(value, fallback = DEFAULT_MAX_CONSECUTIVE_FAILURES) {
  const parsed = parseBoundedNumber(value, {
    name: 'Maximum consecutive failures',
    minimum: 0,
    maximum: 100,
    fallback,
  });
  return Math.floor(parsed);
}

export function resolveSchedulerConfig(argv = [], env = process.env) {
  let once = false;
  let runImmediately = env.WATCHTUBE_BACKUP_RUN_IMMEDIATELY === '1';
  let help = false;
  let intervalValue;
  let jitterValue;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--once') once = true;
    else if (argument === '--run-now') runImmediately = true;
    else if (argument === '--help' || argument === '-h') help = true;
    else if (argument.startsWith('--interval-hours=')) intervalValue = argument.slice('--interval-hours='.length);
    else if (argument === '--interval-hours') {
      intervalValue = argv[index + 1];
      index += 1;
    } else if (argument.startsWith('--jitter-minutes=')) jitterValue = argument.slice('--jitter-minutes='.length);
    else if (argument === '--jitter-minutes') {
      jitterValue = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Unknown scheduler option: ${argument}`);
    }
  }

  return {
    once,
    runImmediately,
    help,
    intervalHours: parseIntervalHours(intervalValue ?? env.WATCHTUBE_BACKUP_INTERVAL_HOURS),
    jitterMinutes: parseJitterMinutes(jitterValue ?? env.WATCHTUBE_BACKUP_JITTER_MINUTES),
    maxConsecutiveFailures: parseMaxConsecutiveFailures(env.WATCHTUBE_BACKUP_MAX_CONSECUTIVE_FAILURES),
  };
}

export function computeNextDelayMs({ intervalHours, jitterMinutes = 0, random = Math.random }) {
  const base = intervalHours * 60 * 60 * 1000;
  const jitter = jitterMinutes * 60 * 1000;
  const draw = typeof random === 'function' ? random() : 0;
  const boundedDraw = Number.isFinite(draw) ? Math.max(0, Math.min(1, draw)) : 0;
  return Math.round(base + boundedDraw * jitter);
}

export function schedulerPaths(rootPath) {
  return {
    lockPath: path.join(rootPath, SCHEDULER_LOCK_NAME),
    statePath: path.join(rootPath, SCHEDULER_STATE_NAME),
  };
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error && error.code === 'EPERM';
  }
}

async function readLock(lockPath) {
  try {
    const value = JSON.parse(await readFile(lockPath, 'utf8'));
    if (Number.isInteger(value.pid) && value.pid > 0) return value;
    return null;
  } catch {
    return null;
  }
}

export async function acquireScheduleLock({
  lockPath,
  pid = process.pid,
  now = Date.now(),
  processAlive = isProcessAlive,
  unreadableStaleMs = 60 * 60 * 1000,
}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await open(lockPath, 'wx', 0o600);
      try {
        await handle.writeFile(`${JSON.stringify({
          pid,
          startedAt: new Date(now).toISOString(),
        })}\n`);
      } finally {
        await handle.close();
      }
      return { acquired: true, lockPath, pid };
    } catch (error) {
      if (!error || error.code !== 'EEXIST') throw error;
      const holder = await readLock(lockPath);
      if (holder && !processAlive(holder.pid)) {
        await unlink(lockPath).catch(() => {});
        continue;
      }
      if (!holder) {
        const details = await stat(lockPath).catch(() => null);
        if (details && now - details.mtimeMs > unreadableStaleMs) {
          await unlink(lockPath).catch(() => {});
          continue;
        }
      }
      return {
        acquired: false,
        lockPath,
        holder,
        reason: holder ? 'Another backup scheduler is running.' : 'The scheduler lock is unreadable; remove it only after confirming no scheduler is running.',
      };
    }
  }

  return {
    acquired: false,
    lockPath,
    holder: await readLock(lockPath),
    reason: 'The scheduler lock could not be acquired.',
  };
}

export async function releaseScheduleLock({ lockPath, pid = process.pid }) {
  const holder = await readLock(lockPath);
  if (holder && holder.pid !== pid) return { released: false, reason: 'Lock belongs to another process.' };
  try {
    await unlink(lockPath);
    return { released: true };
  } catch (error) {
    if (error && error.code === 'ENOENT') return { released: false, reason: 'Lock was already removed.' };
    throw error;
  }
}

export async function resolveScheduleRoot({ configured, repoRoot }) {
  if (!configured) throw new Error('WATCHTUBE_BACKUP_ROOT is required.');
  if (!path.isAbsolute(configured)) throw new Error('WATCHTUBE_BACKUP_ROOT must be an absolute path.');
  let configuredStat;
  try {
    configuredStat = await lstat(configured);
  } catch {
    throw new Error('WATCHTUBE_BACKUP_ROOT must already exist and be accessible.');
  }
  if (!configuredStat.isDirectory() || configuredStat.isSymbolicLink()) {
    throw new Error('WATCHTUBE_BACKUP_ROOT must be a real directory, not a symbolic link.');
  }
  const root = await realpath(configured);
  const repo = await realpath(repoRoot);
  if (root === repo || isWithin(repo, root)) {
    throw new Error('Backup destination must be outside the project repository.');
  }
  return root;
}

export function buildSchedulerStatus({
  previous,
  result,
  startedAt,
  finishedAt,
  durationMs,
  error,
  nextRunAt,
  pid = process.pid,
}) {
  const previousFailures = Number.isInteger(previous?.consecutiveFailures)
    ? previous.consecutiveFailures
    : 0;
  const consecutiveFailures = result === 'success' ? 0 : previousFailures + 1;
  return {
    schemaVersion: 1,
    schedulerPid: pid,
    lastRun: {
      result,
      startedAt: new Date(startedAt).toISOString(),
      finishedAt: new Date(finishedAt).toISOString(),
      durationMs: Math.max(0, Math.round(durationMs)),
      ...(result === 'success' ? {} : { error: redactedErrorMessage(error) }),
    },
    consecutiveFailures,
    nextRunAt: nextRunAt ?? null,
  };
}

export async function writeSchedulerState(statePath, value) {
  const temporaryPath = `${statePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  try {
    await rename(temporaryPath, statePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}

export async function readSchedulerState(statePath) {
  try {
    const value = JSON.parse(await readFile(statePath, 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}
