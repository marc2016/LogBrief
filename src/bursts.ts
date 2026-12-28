// Finds what happens many times within a short time, such as failed logins, between the daily
// runs. Unlike new values, that needs nothing to compare with.
import type { Sent } from './alerts.ts';
import { clean } from './clean.ts';
import { keyOf } from './compare.ts';
import type { Config, Count, Query } from './config.ts';
import { knownFilter } from './known.ts';
import type { LokiGroups } from './loki.ts';
import { countTitle, fieldsOf, type Notable, stepsOf } from './report.ts';
import { messageOf } from './run.ts';
import { filteredLines } from './summary.ts';

export interface BurstCheck {
  found: Notable[];
  /** To be remembered once the message has arrived, or at once if there is none. */
  sent: Sent;
}

const minute = 60;
const day = 86_400;
/** Lines can reach Loki late, so each check looks back a little further than the last one. */
const overlap = 5 * minute;

/** Counts the lines by value up to a point in time, only where there are enough of them. */
export function burstQuery(
  lines: string,
  { by, burst }: Pick<Count, 'by'> & { burst: NonNullable<Count['burst']> },
  limit: number,
): string {
  const fields = by.join(', ');
  const counted = `count_over_time(${lines} | keep ${fields} [${burst.within}s])`;
  return `topk(${limit}, sum by (${fields}) (${counted}) >= ${burst.lines})`;
}

/** Looks at every minute since the last check, so that none falls between two checks. */
export async function checkBursts(options: {
  config: Config;
  loki: LokiGroups;
  now: number;
  sent: Sent;
  log: (message: string) => void;
}): Promise<BurstCheck> {
  const { config, loki, now, log } = options;
  const found: Notable[] = [];
  const sent: Sent = {};

  async function check(query: Query): Promise<void> {
    const before = options.sent[query.name];
    const values: Sent[string]['values'] = {};
    const lines = filteredLines(query, knownFilter(query, config.known));
    const last = Math.max(before?.end ?? now, now - day);
    // Full minutes, because Loki may move other points to them.
    const start = Math.floor((last - overlap) / minute) * minute;
    const end = Math.ceil(now / minute) * minute;
    const bursts: Notable[] = [];
    for (const count of query.count) {
      const { by, burst } = count;
      if (!burst) continue;
      // Something that goes on is sent again after a day, not at every check.
      const quiet = Object.fromEntries(
        Object.entries(before?.values[by.join(',')] ?? {}).filter(([, time]) => time > now - day),
      );
      const limit = config.source.max_series;
      const groups = await loki.groups(burstQuery(lines, { by, burst }, limit), start, end, minute);
      const entries = groups
        .map(({ labels, points }) => ({
          values: by.map((name) => clean(labels[name] ?? '')),
          count: Math.max(...points.map(([, lines]) => lines)),
        }))
        .filter(
          (one) =>
            one.values.some((value) => value !== '') && !(keyOf({ by }, one.values) in quiet),
        )
        .sort((a, b) => b.count - a.count);
      for (const entry of entries) {
        quiet[keyOf({ by }, entry.values)] = now;
        const steps = stepsOf(query, by, entry.values);
        bursts.push({
          query: query.name,
          title: `${query.title ?? query.name}: ${countTitle(config, query, count)}`,
          fields: fieldsOf(config, query, by, entry.values),
          count: entry.count,
          isNew: false,
          within: burst.within,
          ...(steps && { steps }),
        });
      }
      values[by.join(',')] = quiet;
    }
    found.push(...bursts);
    sent[query.name] = { end: now, values };
  }

  for (const query of config.queries) {
    if (!query.count.some(({ burst }) => burst)) continue;
    try {
      await check(query);
    } catch (error) {
      log(`Bursts of ${query.name}: ${messageOf(error)}`);
      const before = options.sent[query.name];
      // The next check then also covers the time of this one.
      sent[query.name] = before ?? { end: now, values: {} };
    }
  }
  return { found, sent };
}
