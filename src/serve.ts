// Stays running and starts a run whenever one is due.
import { statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadState } from './compare.ts';
import type { Config } from './config.ts';
import type { RunResult } from './run.ts';
import { lastRun, nextRun } from './schedule.ts';
import { statePath } from './storage.ts';

const aliveFile = join(tmpdir(), 'logbrief-alive');
/** A run may take a while: slow queries, two attempts of Claude, repeated sending. */
const longestSilence = 45 * 60_000;

/** Whether the process that serves is still going round. */
export function isAlive(now = Date.now()): boolean {
  try {
    return now - statSync(aliveFile).mtimeMs < longestSilence;
  } catch {
    return false;
  }
}

/** Whether a run was missed, for example because the machine was off at the time. */
export function missedRun(config: Config, now: number): boolean {
  let ends: number[];
  try {
    const state = loadState(statePath(config.storage.directory));
    ends = Object.values(state?.queries ?? {}).map(({ end }) => end);
  } catch {
    return false; // The next run reports it.
  }
  const { time, timezone } = config.schedule;
  return ends.length > 0 && Math.max(...ends) < lastRun(now, time, timezone);
}

export interface ServeOptions {
  config: Config;
  run: (now: number) => Promise<RunResult>;
  /** Called every `watch.every` seconds between the runs, if `watch` is configured. */
  check?: (now: number) => Promise<void>;
  log: (message: string) => void;
  signal: AbortSignal;
  /** Replaced in the tests. */
  clock?: () => number;
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

const retryAfter = 15 * 60;
const retries = 3;

export async function serve(options: ServeOptions): Promise<void> {
  const { config, run, check, log, signal } = options;
  const clock = options.clock ?? (() => Math.floor(Date.now() / 1_000));
  const wait =
    options.wait ??
    (async (milliseconds, abort) => {
      await sleep(milliseconds, undefined, { signal: abort }).catch(() => {});
    });
  const { time, timezone } = config.schedule;
  const show = (seconds: number) =>
    new Date(seconds * 1_000).toLocaleString('sv-SE', { timeZone: timezone });

  let failed = 0;
  let due = nextRun(clock(), time, timezone);
  if (missedRun(config, clock())) {
    log('The last run was missed, it is made up for now');
    due = clock();
  } else log(`Next run: ${show(due)} (${timezone})`);

  const every = check && config.watch?.every;
  let nextCheck = every === undefined ? Infinity : clock();

  while (!signal.aborted) {
    writeFileSync(aliveFile, '');
    if (every !== undefined && nextCheck <= clock()) {
      nextCheck = clock() + every;
      try {
        await check!(clock());
      } catch (error) {
        log(`The check failed: ${(error as Error).stack}`);
      }
    }
    const left = due - clock();
    if (left > 0) {
      // Short steps, because timers stand still while a machine sleeps.
      await wait(Math.min(left, Math.max(nextCheck - clock(), 0), 30) * 1_000, signal);
      continue;
    }
    const { arrived, report } = await run(clock());
    log(`Run finished: ${report.status}`);
    if (!arrived && failed < retries) {
      failed++;
      due = clock() + retryAfter;
      log(`Nothing could be sent, trying again at ${show(due)}`);
    } else {
      failed = 0;
      due = nextRun(clock(), time, timezone);
      log(`Next run: ${show(due)} (${timezone})`);
    }
  }
}
