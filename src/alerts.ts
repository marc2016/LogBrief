// Finds new values between the daily runs, for a message at once. What the daily run
// remembers stays as it is, so that its report has them as new as well.
import { compare, keyOf, nextWindow, type State } from './compare.ts';
import type { Config } from './config.ts';
import { knownFilter } from './known.ts';
import type { Loki } from './loki.ts';
import { draftReport, finishReport, type Report } from './report.ts';
import { runQuery } from './summary.ts';

interface SentQuery {
  /** The end of the last check that succeeded. */
  end: number;
  /** By the fields counted by: value to the time when its alert was sent. */
  values: Record<string, Record<string, number>>;
}

/** What has been checked and sent, by query. */
export type Sent = Record<string, SentQuery>;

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
      log(`Alerts of ${query.name}: ${(error as Error).message}`);
      if (before) sent[query.name] = before;
      continue;
    }

    // What was sent counts as seen, for as long as if a daily run had seen it.
    const values: SentQuery['values'] = {};
    const counts = { ...daily.counts };
    for (const count of query.count) {
      const by = count.by.join(',');
      values[by] = Object.fromEntries(
        Object.entries(before?.values[by] ?? {}).filter(
          ([, time]) => time >= daily.end - rememberDays * day,
        ),
      );
      const seen = daily.counts[by];
      if (seen) counts[by] = { ...seen, values: { ...seen.values, ...values[by] } };
    }
    const one = compare(result, { ...daily, counts }, rememberDays);
    for (const count of one.counts)
      for (const entry of count.entries)
        if (entry.isNew) values[count.by.join(',')]![keyOf(entry.values)] = now;
    compared.push(one);
    sent[query.name] = { end: now, values };
  }

  const start = Math.min(now, ...compared.map(({ window }) => window.start));
  const draft = draftReport(config, now, { start, end: now }, compared, []);
  if (draft.alerts.length === 0) return { report: undefined, sent };
  // Only what is new; the numbers around it and their problems are for the daily report.
  return {
    report: finishReport({ ...draft, baseline: [], problems: [], sections: [] }, undefined),
    sent,
  };
}
