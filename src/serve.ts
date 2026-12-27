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

/** At most one run a minute: reports are named by the minute. */
const shortestPause = 60;

/** Lets others ask for a run, and tells them whether one is being made. */
export class Runs {
  #wake = new AbortController();
  #running = false;
  #started = -Infinity;

  /** Asks for a run at once. False if there already is one, or was a moment ago. */
  request(now: number): boolean {
    if (this.busy || now - this.#started < shortestPause) return false;
    this.#wake.abort();
    return true;
  }

  /** Whether a run is being made or about to start. */
  get busy(): boolean {
    return this.#running || this.requested;
  }

  get requested(): boolean {
    return this.#wake.signal.aborted;
  }

  /** Aborted as soon as somebody asks for a run. */
  get signal(): AbortSignal {
    return this.#wake.signal;
  }

  async make<T>(now: number, run: (now: number) => Promise<T>): Promise<T> {
    this.#running = true;
    this.#started = now;
    this.#wake = new AbortController();
    try {
      return await run(now);
    } finally {
      this.#running = false;
    }
  }
}

export interface ServeOptions {
  config: Config;
  run: (now: number) => Promise<RunResult>;
  /** Called every `watch.every` seconds between the runs. */
  check?: (now: number) => Promise<void>;
  /** Where others ask for runs outside the schedule. */
  runs?: Runs;
  /** False when it goes on with new settings: a new time of day is no missed run. */
  makeUp?: boolean;
  log: (message: string) => void;
  signal: AbortSignal;
  /** Replaced in the tests. */
  clock?: () => number;
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

const retryAfter = 15 * 60;
const retries = 3;

const pause = (milliseconds: number, signal: AbortSignal): Promise<void> =>
  sleep(milliseconds, undefined, { signal }).catch(() => {});

/** Stays healthy without making reports, until the signal comes. */
export async function idle(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    writeFileSync(aliveFile, '');
    await pause(30_000, signal);
  }
}

export async function serve(options: ServeOptions): Promise<void> {
  const { config, run, check, log, signal } = options;
  const runs = options.runs ?? new Runs();
  const clock = options.clock ?? (() => Math.floor(Date.now() / 1_000));
  const wait = options.wait ?? pause;
  const { time, timezone } = config.schedule;
  const show = (seconds: number) =>
    new Date(seconds * 1_000).toLocaleString('sv-SE', { timeZone: timezone });

  let failed = 0;
  let due = nextRun(clock(), time, timezone);
  if (options.makeUp !== false && missedRun(config, clock())) {
    log('The last run was missed, it is made up for now');
    due = clock();
  } else log(`Next run: ${show(due)} (${timezone})`);

  const every = check && config.watch.every;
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
    if (left > 0 && !runs.requested) {
      // Short steps, because timers stand still while a machine sleeps.
      const step = Math.min(left, Math.max(nextCheck - clock(), 0), 30);
      await wait(step * 1_000, AbortSignal.any([signal, runs.signal]));
      continue;
    }
    const onlyAsked = left > 0;
    if (onlyAsked) log('A report was asked for');
    const { arrived, report } = await runs.make(clock(), run);
    log(`Run finished: ${report.status}`);
    // The schedule stays, but a report that arrived makes a pending repetition needless.
    if (onlyAsked && !(arrived && failed > 0)) {
      if (!arrived) log('Nothing could be sent');
    } else if (!arrived && failed < retries) {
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
