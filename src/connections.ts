// Who connected from where to which service in the last 24 hours, for the map.
import { isIP } from 'node:net';
import { clean } from './clean.ts';
import { type Config, type Connections, type Query, queryFields } from './config.ts';
import { knownFilter } from './known.ts';
import type { LokiGroups } from './loki.ts';
import type { FindOrigin } from './origins.ts';
import { isInternal } from './privacy.ts';
import { filteredLines } from './summary.ts';

export type ConnectionKind = Connections['kind'];

export interface Connection {
  /** Empty for all those that are too many to be named. */
  from: string;
  /**
   * ISO 3166, "LAN" for an internal or the own address, or empty if it is not known or if the
   * addresses were too many to be looked up.
   */
  country: string;
  provider: string;
  /** It is the public address of the own connection. */
  own?: true;
  /** It is on the list of known attackers. */
  listed?: true;
  /** Empty for what the firewall blocked. */
  to: string;
  kind: ConnectionKind;
  /** Lines in each hour, the oldest first. */
  hours: number[];
}

export interface ConnectionsOfDay {
  /** When each hour starts, in seconds since 1970. */
  starts: number[];
  /** The most frequent ones first. */
  connections: Connection[];
  failures: { query: Query; reason: string }[];
}

const hour = 3_600;
const hoursShown = 24;
/** More would only make the page slow. The others are added up by country. */
const mostConnections = 1_500;
/** With so many addresses in an hour, hardly any connection is left without a country. */
const enoughPerHour = 2_000;
/** How many requests for a query run at the same time. */
const atOnce = 4;

/**
 * How many hours one request covers, and how many addresses it names in each. Every hour may
 * have other ones, and all in the answer together have to stay below the limit of Loki.
 */
export function shareOut(maxSeries: number): { hours: number; perHour: number } {
  const hours = Math.min(hoursShown, Math.max(1, Math.floor(maxSeries / enoughPerHour)));
  return { hours, perHour: Math.floor(maxSeries / hours) };
}

/** The queries of the examples, so that the map works without further settings. */
const usual: Readonly<Record<string, Connections>> = {
  'npm-visits': { from: 'client', to: 'host', kind: 'reached' },
  'npm-streams': { from: 'client', to: 'target', kind: 'reached' },
  'npm-refused': { from: 'client', to: 'host', kind: 'refused' },
  blocked: { from: 'src', kind: 'blocked' },
};

/** What a query says about connections, if anything. */
export function connectionsOf(query: Query): Connections | undefined {
  if (query.connections !== undefined) return query.connections || undefined;
  const found = Object.hasOwn(usual, query.name) ? usual[query.name]! : undefined;
  const fields = queryFields(query);
  const fits = found && [found.from, found.to ?? found.from].every((one) => fields.includes(one));
  return fits ? found : undefined;
}

type Counted = Pick<Connection, 'from' | 'to' | 'hours'>;

async function count(
  loki: LokiGroups,
  lines: string,
  { from, to }: Connections,
  starts: number[],
  maxSeries: number,
): Promise<Counted[]> {
  const points = [starts[0]! + hour, starts.at(-1)! + hour, hour] as const;
  const by = [from, ...(to === undefined ? [] : [to])].join(', ');
  const counted = `count_over_time(${lines} | keep ${by} [${hour}s])`;
  const { hours: length, perHour } = shareOut(maxSeries);
  const parts = Array.from(
    { length: Math.ceil(starts.length / length) },
    (_, i) => points[0] + i * length * hour,
  );
  const named = new Map<string, Awaited<ReturnType<LokiGroups['groups']>>[number]>();
  const readParts = async () => {
    for (let first = parts.shift(); first !== undefined; first = parts.shift()) {
      const last = Math.min(first + (length - 1) * hour, points[1]);
      const logql = `topk(${perHour}, sum by (${by}) (${counted}))`;
      for (const one of await loki.groups(logql, first, last, hour)) {
        const key = JSON.stringify(by.split(', ').map((name) => one.labels[name]));
        const same = named.get(key);
        if (same) same.points.push(...one.points);
        else named.set(key, { ...one, points: [...one.points] });
      }
    }
  };
  const [all] = await Promise.all([
    loki.groups(`sum(count_over_time(${lines} [${hour}s]))`, ...points),
    ...Array.from({ length: atOnce }, readParts),
  ]);
  const inHours = (one: { points: [number, number][] } | undefined) => {
    const hours = starts.map(() => 0);
    for (const [time, lines] of one?.points ?? []) {
      const i = Math.round((time - points[0]) / hour);
      if (i in hours) hours[i] = lines;
    }
    return hours;
  };
  const found = [...named.values()]
    .map((one) => ({
      from: clean(one.labels[from] ?? ''),
      to: to === undefined ? '' : clean(one.labels[to] ?? '') || '–',
      hours: inHours(one),
    }))
    .filter((one) => one.from !== '');
  // The rest has no address, but has to count, or the numbers would be too low.
  const rest = inHours(all[0]).map((lines, i) =>
    Math.max(0, lines - found.reduce((sum, one) => sum + one.hours[i]!, 0)),
  );
  return [...found, { from: '', to: to === undefined ? '' : '–', hours: rest }];
}

const sum = (hours: number[]) => hours.reduce((all, one) => all + one, 0);

/** Adds up what is the same. */
function together(connections: Connection[]): Connection[] {
  const found = new Map<string, Connection>();
  for (const one of connections) {
    if (sum(one.hours) === 0) continue;
    const key = JSON.stringify([one.from, one.country, one.to, one.kind]);
    const same = found.get(key);
    if (same) same.hours = same.hours.map((lines, i) => lines + one.hours[i]!);
    else found.set(key, { ...one });
  }
  return [...found.values()].sort((a, b) => sum(b.hours) - sum(a.hours));
}

/** Asks Loki for all connections since the full hour 23 hours ago. */
export async function readConnections(
  loki: LokiGroups,
  config: Config,
  now: number,
  findOrigin: FindOrigin,
): Promise<ConnectionsOfDay> {
  const current = Math.floor(now / hour) * hour;
  const starts = Array.from(
    { length: hoursShown },
    (_, i) => current - (hoursShown - 1 - i) * hour,
  );
  const failures: ConnectionsOfDay['failures'] = [];

  const read = async (query: Query): Promise<Connection[]> => {
    const connections = connectionsOf(query);
    if (!connections) return [];
    try {
      const lines = filteredLines(query, knownFilter(query, config.known));
      const counted = await count(loki, lines, connections, starts, config.source.max_series);
      return counted.map((one) => {
        const address = isIP(one.from) !== 0 && !one.from.includes('%');
        const internal = address && isInternal(one.from);
        const { country = '', provider = '', own, listed } = findOrigin(one.from) ?? {};
        return {
          ...one,
          kind: connections.kind,
          country: internal || own ? 'LAN' : country,
          provider,
          ...(own && { own }),
          ...(listed && { listed }),
        };
      });
    } catch (error) {
      failures.push({ query, reason: (error as Error).message });
      return [];
    }
  };
  const all = together((await Promise.all(config.queries.map(read))).flat());
  const rest = all.slice(mostConnections).map(({ listed: _, ...one }) => ({
    ...one,
    from: '',
    provider: '',
  }));
  return {
    starts,
    connections: together([...all.slice(0, mostConnections), ...rest]),
    failures,
  };
}

/** The country of a time zone such as Europe/Berlin, to which the map draws all lines. */
export function countryOf(timezone: string, codes: Iterable<string>): string | undefined {
  for (const code of codes) {
    // Newer versions have a method for it, older ones a property.
    const region = new Intl.Locale(`und-${code}`) as Intl.Locale & {
      getTimeZones?: () => string[] | undefined;
      timeZones?: string[];
    };
    if ((region.getTimeZones?.() ?? region.timeZones ?? []).includes(timezone)) return code;
  }
  return undefined;
}
