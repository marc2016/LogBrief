// One run from Loki to the delivered report.
import { updateBlocklist } from './blocklist.ts';
import { claudeCode } from './claude-code.ts';
import { ClaudeError, type Rating, rate } from './claude.ts';
import { compare, emptyState, loadState, nextWindow, remember, saveState } from './compare.ts';
import type { Config, Secrets } from './config.ts';
import { type Delivered, deliver } from './delivery.ts';
import { checkDevices, loadDevices, saveDevices } from './devices.ts';
import { knownFilter } from './known.ts';
import type { Loki, LokiLines, LokiSeries } from './loki.ts';
import { type FindOrigin, updateOrigins } from './origins.ts';
import { originsSince, updateOwnAddress } from './own.ts';
import { createPrivacy } from './privacy.ts';
import {
  type Draft,
  draftReport,
  failureReport,
  finishReport,
  originsOf,
  outageText,
  type QueryFailure,
  type Report,
  summaryForClaude,
  visibleForClaude,
} from './report.ts';
import { loadOutage, removeOldReports, saveReport, statePath } from './storage.ts';
import { countLines, countOverTime, filteredLines, type QueryResult, runQuery } from './summary.ts';
import { texts } from './texts.ts';

export interface RunOptions {
  config: Config;
  secrets: Secrets;
  loki: Loki & LokiLines & LokiSeries;
  /** Seconds since 1970. */
  now: number;
  /** Only make the report: save nothing, send nothing. */
  dryRun?: boolean;
  log: (message: string) => void;
  /** Other than in the tests, the real ones are used. */
  claudeCommand?: string;
  deliveryWaits?: readonly number[];
}

export interface RunResult {
  report: Report;
  /** At least one way of delivery worked, or none is configured and the report was saved. */
  arrived: boolean;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Sends a report without saving it. Tells whether at least one way of delivery worked, or
 * there is none, so that nothing is tried again and again.
 */
export async function send(
  options: Pick<RunOptions, 'config' | 'secrets' | 'deliveryWaits' | 'log'>,
  report: Report,
): Promise<boolean> {
  const { config, secrets, deliveryWaits, log } = options;
  const delivered: Delivered[] = await deliver(report, config.delivery, secrets, deliveryWaits);
  for (const { channel, error } of delivered)
    log(error === undefined ? `Sent by ${channel}` : `Sending by ${channel} failed: ${error}`);
  return delivered.length === 0 || delivered.some(({ error }) => error === undefined);
}

/** Sends a report that is not about logs, because something went wrong. */
export async function reportFailure(
  options: RunOptions,
  error: unknown,
  kind?: 'week',
): Promise<RunResult> {
  const { config, now } = options;
  const window = { start: now - config.schedule.period, end: now };
  const report = failureReport(config, now, window, 'failed', [messageOf(error)]);
  return finish(options, { ...report, kind });
}

export async function finish(options: RunOptions, report: Report): Promise<RunResult> {
  const { config, now, log } = options;
  if (options.dryRun) return { report, arrived: false };
  const { directory, keep_days: keepDays } = config.storage;
  let saved = true;
  try {
    saveReport(directory, report);
    removeOldReports(directory, now, keepDays);
  } catch (error) {
    // Sending is more important than keeping.
    saved = false;
    log(`The report could not be saved: ${messageOf(error)}`);
    report.problems.push(texts[report.language].notSaved(messageOf(error)));
  }
  const arrived = await send(options, report);
  const delivers = Object.values(config.delivery).some((channel) => channel !== undefined);
  // Without a way of delivery, the saved report is all there is.
  return { report, arrived: arrived && (delivers || saved) };
}

/** Downloads what tells about addresses if it is time to, and gives access to it. */
export async function readyOrigins(
  { config, now, log }: Pick<RunOptions, 'config' | 'now' | 'log'>,
  start: number,
): Promise<FindOrigin> {
  const { directory } = config.storage;
  await Promise.all([
    config.origin.enabled && updateOrigins(directory, log),
    config.blocklist.enabled && updateBlocklist(directory, log),
    updateOwnAddress(config, now, log),
  ]);
  return originsSince(config, start);
}

/** Adds the origins of addresses and the rating, then keeps and sends the report. */
export async function rateAndFinish(
  options: RunOptions,
  draft: Draft,
  findOrigin: FindOrigin,
): Promise<RunResult> {
  const { config, secrets, log } = options;
  draft.origins = originsOf(draft, findOrigin);
  let rating: Rating | { failed: string } | undefined;
  if (config.claude.enabled && secrets.claude) {
    try {
      rating = await rate(summaryForClaude(visibleForClaude(draft, config), config), {
        config: config.claude,
        secret: secrets.claude,
        privacy: createPrivacy(config.privacy),
        command: options.claudeCommand ?? (await claudeCode(config.storage.directory, log)),
      });
    } catch (error) {
      if (!(error instanceof ClaudeError)) throw error;
      log(`Claude: ${error.message}`);
      rating = { failed: error.message };
    }
  }
  return finish(options, finishReport(draft, rating));
}

export async function runOnce(options: RunOptions): Promise<RunResult> {
  const { config, loki, now, log } = options;
  const t = texts[config.claude.language];
  const { period } = config.schedule;
  const problems: string[] = [];
  const window = { start: now - period, end: now };

  let state = emptyState();
  try {
    state = loadState(statePath(config.storage.directory)) ?? state;
  } catch (error) {
    log(`The last run could not be read: ${messageOf(error)}`);
    problems.push(t.stateLost);
  }

  if (config.source.heartbeat) {
    let lines: number;
    try {
      lines = await countLines(loki, config.source.heartbeat, window);
    } catch (error) {
      log(messageOf(error));
      return finish(options, failureReport(config, now, window, 'failed', [messageOf(error)]));
    }
    if (lines === 0) return finish(options, failureReport(config, now, window, 'empty', []));
  }

  const outage = config.watch.silence !== undefined && loadOutage(config.storage.directory);
  if (outage) problems.push(outageText(config, outage));

  if (config.queries.length === 0)
    return finish(options, failureReport(config, now, window, 'failed', [t.noQueries]));

  const results: QueryResult[] = [];
  const failures: QueryFailure[] = [];
  for (const query of config.queries) {
    try {
      const wanted = nextWindow(now, period, state.queries[query.name]?.end);
      const filter = knownFilter(query, config.known);
      const result = await runQuery(loki, query, wanted, config.source.max_series, filter);
      results.push(result);
      try {
        const lines = filteredLines(query, filter);
        if (result.total > 0) result.timeline = await countOverTime(loki, lines, wanted);
      } catch (error) {
        // Only the graph is missing then; the numbers are right.
        log(`Query ${query.name}, over the period: ${messageOf(error)}`);
      }
    } catch (error) {
      log(`Query ${query.name}: ${messageOf(error)}`);
      failures.push({ name: query.name, reason: messageOf(error) });
    }
  }
  if (results.length === 0) {
    const reasons = [...new Set(failures.map(({ reason }) => reason))];
    return finish(options, failureReport(config, now, window, 'failed', reasons));
  }
  if (failures.length === 0 && results.every(({ total, known }) => total + known === 0))
    if (!config.source.heartbeat)
      return finish(options, failureReport(config, now, window, 'empty', []));

  const days = config.compare.remember_days;
  const compared = results.map((result) => compare(result, state.queries[result.name], days));
  const start = Math.min(...results.map((result) => result.window.start));
  const findOrigin = await readyOrigins(options, start);
  const draft = draftReport(config, now, { start, end: now }, compared, failures, findOrigin);
  draft.problems.unshift(...problems);
  const devices = await checkDevices({
    config,
    loki,
    now,
    results,
    findOrigin,
    state: loadDevices(config.storage.directory),
    log,
  });
  draft.alerts.push(...devices.found);
  draft.baseline.push(...devices.existing);
  draft.problems.push(...devices.problems);
  const done = await rateAndFinish(options, draft, findOrigin);
  // What nobody has been told yet must count as new again in the next run.
  if (done.arrived) {
    saveState(statePath(config.storage.directory), remember(state, results, days));
    saveDevices(config.storage.directory, devices.state);
  }
  return done;
}
