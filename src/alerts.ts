// Finds new values between the daily runs, for a message at once together with the bursts. What the daily run
// remembers stays as it is, so that its report has them as new as well.
import { checkBursts } from './bursts.ts';
import { compare, keyOf, loadState, nextWindow, seenName, type State } from './compare.ts';
import type { Config } from './config.ts';
import { knownFilter } from './known.ts';
import type { Loki, LokiGroups } from './loki.ts';
import { originsSince, updateOwnAddress } from './own.ts';
import {
  alertMessage,
  draftReport,
  type Notable,
  noticeMessage,
  originsOf,
  type Report,
} from './report.ts';
import { messageOf, type RunOptions, send } from './run.ts';
import { isBetween, lastRun, nextRun } from './schedule.ts';
import { loadAlerts, saveAlerts, statePath } from './storage.ts';
import { runQuery } from './summary.ts';

interface SentQuery {
  /** The end of the last check that succeeded. */
  end: number;
  /** By the name of the count: value to the time when its alert was sent. */
  values: Record<string, Record<string, number>>;
}

/** What has been checked and sent, by query. */
export type Sent = Record<string, SentQuery>;

export interface AlertState {
  version: 1;
  sent: Sent;
  /** The same for bursts. Missing in files from before there were any. */
  bursts?: Sent | undefined;
  /**
   * What was found since the last daily run, for the web interface. What is held was not sent
   * because of the quiet hours.
   */
  alerts: (Notable & { time: number; held?: boolean | undefined })[];
}

export interface AlertCheck {
  /** The message to send, or undefined if nothing is new. */
  report: Report | undefined;
  /** To be remembered once the message has arrived, or at once if there is none. */
  sent: Sent;
}

const day = 86_400;
/** Lines can reach Loki late, so each check looks back a little further than the last one. */
const overlap = 5 * 60;

export async function checkAlerts(options: {
  config: Config;
  loki: Loki;
  now: number;
  /** What the last daily run saw. */
  state: State;
  sent: Sent;
  log: (message: string) => void;
}): Promise<AlertCheck> {
  const { loki, now, state, log } = options;
  const config = {
    ...options.config,
    queries: options.config.queries
      .map((query) => ({ ...query, count: query.count.filter((count) => count.new === 'alert') }))
      .filter((query) => query.count.length > 0),
  };
  const rememberDays = config.compare.remember_days;
  const sent: Sent = {};
  const compared = [];
  for (const query of config.queries) {
    const daily = state.queries[query.name];
    if (!daily) continue; // Nothing to compare with yet.
    const before = options.sent[query.name];
    const last = Math.max(daily.end, before?.end ?? 0);
    const window = nextWindow(now, overlap, last - overlap);
    let result;
    try {
      const filter = knownFilter(query, config.known);
      result = await runQuery(loki, query, window, config.source.max_series, filter);
    } catch (error) {
      log(`Alerts of ${query.name}: ${messageOf(error)}`);
      if (before) sent[query.name] = before;
      continue;
    }

    // What was sent counts as seen, for as long as if a daily run had seen it.
    const values: SentQuery['values'] = {};
    const counts = { ...daily.counts };
    for (const count of result.counts) {
      const name = seenName(count);
      const days = count.rememberDays ?? rememberDays;
      values[name] = Object.fromEntries(
        Object.entries(before?.values[name] ?? {}).filter(
          ([, time]) => time >= daily.end - days * day,
        ),
      );
      const seen = daily.counts[name];
      if (seen) counts[name] = { ...seen, values: { ...seen.values, ...values[name] } };
    }
    const one = compare(result, { ...daily, counts }, rememberDays);
    for (const count of one.counts)
      for (const entry of count.entries)
        if (entry.isNew) values[seenName(count)]![keyOf(count, entry.values)] = now;
    compared.push(one);
    sent[query.name] = { end: now, values };
  }

  const start = Math.min(now, ...compared.map(({ window }) => window.start));
  const draft = draftReport(config, now, { start, end: now }, compared, []);
  if (draft.alerts.length === 0) return { report: undefined, sent };
  return { report: alertMessage(config, draft), sent };
}

const hour = 3_600;

const isQuiet = ({ watch: { quiet }, schedule }: Config, now: number): boolean =>
  quiet.enabled && isBetween(now, quiet.from, quiet.to, schedule.timezone);

/**
 * Whether a daily report that comes soon after the quiet hours will tell what was held. It gets
 * another hour, because it may have to be sent several times.
 */
function reportComes({ watch: { quiet }, schedule }: Config, now: number): boolean {
  if (!quiet.enabled) return false;
  const { time, timezone } = schedule;
  const end = lastRun(now, quiet.to, timezone);
  const run = nextRun(end - 1, time, timezone);
  return run - end <= hour && now < run + hour;
}

/** Makes the check that is to be called regularly with the time in seconds. */
export function createAlertWatch(
  options: Omit<RunOptions, 'now' | 'dryRun' | 'claudeCommand' | 'loki'> & {
    loki: Loki & LokiGroups;
  },
): (now: number) => Promise<void> {
  const { config, loki, log } = options;
  const { directory } = config.storage;
  const wanted = config.queries.some(({ count }) =>
    count.some((one) => one.new === 'alert' || one.burst),
  );
  if (!config.watch.alerts || !wanted) return async () => {};

  // Also kept here, so that a full disk does not repeat an alert at every check.
  let known = loadAlerts(directory);

  return async (now) => {
    const state = loadState(statePath(directory));
    // Before the first daily run there is nothing to compare with.
    const news: AlertCheck = state
      ? await checkAlerts({ config, loki, now, state, sent: known.sent, log })
      : { report: undefined, sent: known.sent };
    const bursts = await checkBursts({ config, loki, now, sent: known.bursts ?? {}, log });
    const found = [...bursts.found, ...(news.report?.alerts ?? [])];
    const { urgent } = config.watch.quiet;
    const quiet = isQuiet(config, now);
    const waits = (one: Notable) => quiet && !urgent.includes(one.query ?? '');

    const ends = Object.values(state?.queries ?? {}).map(({ end }) => end);
    const lastReport = Math.max(0, ...ends);
    // A report does not have the new values of a query that failed in it.
    const isTold = ({ time, held, within, query = '' }: AlertState['alerts'][number]) =>
      time <= (held && within === undefined ? (state?.queries[query]?.end ?? 0) : lastReport);
    const open = known.alerts.filter((one) => !isTold(one));
    const release = !quiet && !reportComes(config, now);
    const released = release ? open.filter(({ held }) => held) : [];

    const toSend = [
      ...released.map(({ time: _, held: __, ...one }): Notable => one),
      ...found.filter((one) => !waits(one)),
    ];
    if (toSend.length > 0) {
      const start = Math.min(
        news.report?.window.start ?? now,
        ...released.map(({ time }) => time),
        ...toSend.map(({ within = 0 }) => now - within),
      );
      const report = noticeMessage(config, { start, end: now }, toSend, released.length > 0);
      await updateOwnAddress(config, now, log);
      report.origins = originsOf(report, originsSince(config, report.window.start));
      log(`New or many between the daily runs: ${report.alerts.length}`);
      // What nobody has been told yet is found again at the next check.
      if (!(await send(options, report))) return;
    }
    const held = found.filter(waits).length;
    if (held > 0) log(`Kept for after the quiet hours: ${held}`);
    const alerts = [
      ...open.map((one) => (release ? { ...one, held: undefined } : one)),
      ...found.map((one) => ({ ...one, time: now, held: waits(one) || undefined })),
    ];
    known = { version: 1, sent: news.sent, bursts: bursts.sent, alerts };
    try {
      saveAlerts(directory, known);
    } catch (error) {
      log(`The alerts could not be saved: ${messageOf(error)}`);
    }
  };
}
