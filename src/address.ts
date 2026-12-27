// Everything that the logs have about one address, for its own page.
import { type Config, fieldName, type Query, queryFields } from './config.ts';
import { connectionsOf } from './connections.ts';
import type { Loki, LokiLines, LokiSeries } from './loki.ts';
import type { ReportCount, ReportEntry } from './report.ts';
import {
  type CountResult,
  countOverTime,
  linesQuery,
  readCounts,
  type Timeline,
  type Window,
} from './summary.ts';

/** The lines of one query that have the address. */
export interface AddressSection {
  name: string;
  title: string;
  total: number;
  /** When the first and the last of them came, in seconds since 1970. */
  first: number;
  last: number;
  timeline: Timeline;
  counts: ReportCount[];
}

export interface AddressFindings {
  /** Only queries that have lines with the address, in the order of the configuration. */
  sections: AddressSection[];
  failures: { query: Query; reason: string }[];
}

/**
 * The lines in which one of the fields is the address; undefined if a query has no fields.
 * @param address has to be a valid IP address, so that it cannot change the query
 */
export function addressLines(query: Query, address: string): string | undefined {
  const fields = queryFields(query);
  if (fields.length === 0) return undefined;
  // Loki finds a text much faster than it reads fields. Labels may not be in the text, though.
  const narrowed =
    query.labels.length > 0 ? query : { ...query, logql: `${query.logql} |= "${address}"` };
  return `${linesQuery(narrowed)} | (${fields.map((one) => `${one} = "${address}"`).join(' or ')})`;
}

/** What to count by: the same as in the report, and the service if that is not in there. */
function groupings(query: Query): Pick<Query['count'][number], 'by' | 'title' | 'top'>[] {
  const service = connectionsOf(query)?.to;
  const missing = service !== undefined && !query.count.some(({ by }) => by.includes(service));
  return missing ? [...query.count, { by: [service], title: undefined, top: 10 }] : query.count;
}

/** The counts without columns that only repeat the address, and none of them twice. */
function withoutAddress(
  config: Config,
  query: Query,
  address: string,
  results: CountResult[],
  settings: ReturnType<typeof groupings>,
): ReportCount[] {
  const seen = new Set<string>();
  return results.flatMap(({ by, entries }, i) => {
    const { title, top } = settings[i]!;
    const kept = by.flatMap((_, f) =>
      entries.some(({ values }) => values[f] !== address) ? [f] : [],
    );
    const key = kept.map((f) => by[f]!).join(',');
    if (kept.length === 0 || seen.has(key)) return [];
    seen.add(key);
    const names = kept.map((f) => fieldName(config, query, by[f]!));
    return [
      {
        title: (kept.length === by.length && title) || names.join(', '),
        entries: entries.slice(0, top).map(({ values, count }): ReportEntry => ({
          fields: kept.flatMap((f, n): [string, string][] =>
            values[f] ? [[names[n]!, values[f]]] : [],
          ),
          count,
          isNew: false,
        })),
        different: entries.length,
        otherNew: 0,
      },
    ];
  });
}

/** Asks Loki for an address with all queries. Known entries are not left out here. */
export async function readAddress(
  loki: Loki & LokiLines & LokiSeries,
  config: Config,
  address: string,
  window: Window,
): Promise<AddressFindings> {
  const failures: AddressFindings['failures'] = [];
  const read = async (query: Query): Promise<AddressSection[]> => {
    const lines = addressLines(query, address);
    if (!lines) return [];
    try {
      const timeline = await countOverTime(loki, lines, window);
      const total = timeline.counts.reduce((sum, count) => sum + count, 0);
      if (total === 0) return [];
      const settings = groupings(query);
      const [[newest], [oldest], counts] = await Promise.all([
        loki.lines(lines, window.start, window.end, 1),
        loki.lines(lines, window.start, window.end, 1, 'forward'),
        readCounts(loki, lines, settings, window, config.source.max_series),
      ]);
      return [
        {
          name: query.name,
          title: query.title ?? query.name,
          total,
          first: oldest?.time ?? window.start,
          last: newest?.time ?? window.end,
          timeline,
          counts: withoutAddress(config, query, address, counts, settings),
        },
      ];
    } catch (error) {
      failures.push({ query, reason: (error as Error).message });
      return [];
    }
  };
  return { sections: (await Promise.all(config.queries.map(read))).flat(), failures };
}
