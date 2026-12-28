// Finds own devices that behave conspicuously: one that contacts a country that is new for it, or
// the same server at a fixed interval, as a camera that calls home does, or malicious software.
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { writeWhole } from './compare.ts';
import { type Config, fieldName, type Outgoing, type Query } from './config.ts';
import { knownFilter } from './known.ts';
import type { Loki, LokiLines } from './loki.ts';
import type { FindOrigin } from './origins.ts';
import { isInternal } from './privacy.ts';
import type { Notable } from './report.ts';
import { linesQuery, type QueryResult, readCounts, type Window } from './summary.ts';
import { type Language, texts } from './texts.ts';

interface Device {
  /** When it was first and last seen, in seconds since 1970. */
  first: number;
  last: number;
  /** By the code of the country, when it was first and last contacted. */
  countries: Record<string, [first: number, last: number]>;
  /** What is called at a fixed interval, with the last time. */
  intervals: Record<string, number>;
}

/** What was learned about the devices, by query and address. */
export interface DeviceState {
  version: 1;
  queries: Record<string, Record<string, Device>>;
}

export interface DeviceCheck {
  found: Notable[];
  /** Fixed intervals of devices that are still being learned. */
  existing: Notable[];
  problems: string[];
  /** To be remembered once the report has arrived. */
  state: DeviceState;
}

const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

const remembered = 90 * day;
/** A little less than a week, because runs are not made at the very same second. */
const learning = 7 * day - hour;
/** A device with new countries on so many days in this time contacts the whole world anyway. */
const restlessDays = 3;
const restlessTime = 30 * day;

const fewestCalls = 20;
const shortestSpan = 3 * hour;
/** Lines so close to each other are one call. */
const together = 5;
/** What comes more often is no call home, but steady use. */
const shortestInterval = 15;
/** So many pairs of device and server are looked at closely, and so many at the same time. */
const mostPairs = 300;
const atOnce = 4;
/** Loki does not return more lines. */
const mostLines = 5_000;

const pathOf = (directory: string) => join(directory, 'devices.json');

export function loadDevices(directory: string): DeviceState {
  try {
    const state = JSON.parse(readFileSync(pathOf(directory), 'utf8')) as DeviceState | null;
    if (state?.version === 1 && typeof state.queries === 'object') return state;
  } catch {
    // Not there yet, or broken: the devices are learned again.
  }
  return { version: 1, queries: {} };
}

export const saveDevices = (directory: string, state: DeviceState): void =>
  writeWhole(pathOf(directory), JSON.stringify(state));

/**
 * The interval in seconds at which calls come, or undefined if it is not fixed. Single calls may
 * be missing, since a firewall does not log everything when there is much to do.
 */
export function intervalOf(times: readonly number[]): number | undefined {
  const calls: number[] = [];
  for (const time of [...times].sort((a, b) => a - b))
    if (calls.length === 0 || time - calls.at(-1)! > together) calls.push(time);
  if (calls.length < fewestCalls || calls.at(-1)! - calls[0]! < shortestSpan) return undefined;
  const gaps = calls.slice(1).map((time, i) => time - calls[i]!);
  const median = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  if (median < shortestInterval) return undefined;
  const tolerance = Math.max(2, median / 10);
  const fitting = gaps.filter((gap) => {
    const times = Math.round(gap / median);
    return times >= 1 && times <= 3 && Math.abs(gap - times * median) <= tolerance;
  });
  return fitting.length >= 0.8 * gaps.length ? median : undefined;
}

function intervalText(seconds: number, language: Language): string {
  const t = texts[language].devices;
  const number = (value: number) =>
    new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value);
  if (seconds < 1.75 * minute) return t.seconds(number(Math.round(seconds)));
  if (seconds < 1.75 * hour) return t.minutes(number(Math.round(seconds / minute)));
  return t.hours(number(seconds / hour));
}

/** The lines of one device to one service of a server. */
function pairLines(query: Query, filter: string, fields: string[], values: string[]): string {
  // Loki finds a text much faster than it reads fields. Labels may not be in the text, though.
  const narrow = query.labels.length > 0 ? [] : values.slice(0, 2);
  const logql = [query.logql, ...narrow.map((value) => `|= ${JSON.stringify(value)}`)].join(' ');
  const wanted = fields.map((field, i) => `| ${field} = ${JSON.stringify(values[i])}`);
  return [linesQuery({ ...query, logql }), filter, ...wanted].filter(Boolean).join(' ');
}

/** The names that devices gave themselves, if a query about addresses has them. */
function namesOf(config: Config, results: readonly QueryResult[]) {
  const names = new Map<string, [field: string, name: string]>();
  for (const { name: queryName, counts } of results) {
    const query = config.queries.find(({ name }) => name === queryName);
    for (const { by, entries } of counts) {
      const [device, ip] = [by.indexOf('device'), by.indexOf('ip')];
      if (device < 0 || ip < 0) continue;
      for (const { values } of entries)
        if (values[device] && !names.has(values[ip]!))
          names.set(values[ip]!, [fieldName(config, query, 'device'), values[device]]);
    }
  }
  return names;
}

interface Pair {
  device: string;
  server: string;
  values: string[];
  count: number;
}

export async function checkDevices(options: {
  config: Config;
  loki: Loki & LokiLines;
  now: number;
  /** What the daily run has read, with the period of each query. */
  results: readonly QueryResult[];
  findOrigin: FindOrigin;
  state: DeviceState;
  log: (message: string) => void;
}): Promise<DeviceCheck> {
  const { config, loki, now, results, findOrigin, log } = options;
  const { language } = config.claude;
  const t = texts[language];
  const names = namesOf(config, results);
  const countryNames = new Intl.DisplayNames(language, { type: 'region' });
  const check: DeviceCheck = {
    found: [],
    existing: [],
    problems: [],
    state: { version: 1, queries: { ...options.state.queries } },
  };

  /** The entry about a pair, with what LogBrief knows about the device. */
  function notable(query: Query, title: string, fields: string[], pair: Pair): Notable {
    const name = names.get(pair.device);
    return {
      query: query.name,
      title,
      fields: [
        [fieldName(config, query, fields[0]!), pair.device],
        ...(name ? [name] : []),
        ...fields.slice(1).flatMap((field, i): [string, string][] => {
          const value = pair.values[i + 1];
          return value ? [[fieldName(config, query, field), value]] : [];
        }),
      ],
      count: pair.count,
      isNew: true,
      added: [...(name ? [name[0]] : []), t.devices.country, t.devices.every],
    };
  }

  function newCountries(query: Query, fields: string[], pairs: Pair[], device: Device) {
    const contacted = new Map<string, Pair[]>();
    for (const pair of pairs) {
      const { country } = findOrigin(pair.server) ?? {};
      if (country) contacted.set(country, [...(contacted.get(country) ?? []), pair]);
    }
    const before = Object.values(device.countries).map(([first]) => first);
    const start = Math.min(...before);
    const learned = before.length > 0 && now - start >= learning;
    const days = before.filter((first) => first - start >= learning && first > now - restlessTime);
    const restless = new Set(days).size >= restlessDays;
    const added = [...contacted].filter(([country]) => !(country in device.countries));
    for (const country of contacted.keys())
      device.countries[country] = [device.countries[country]?.[0] ?? now, now];
    if (!learned || restless || added.length === 0) return;
    const all = added.flatMap(([, list]) => list);
    // The server that was contacted most often stands for all of them.
    const most = all.reduce((a, b) => (b.count > a.count ? b : a));
    const one = notable(query, t.devices.newCountry, fields, {
      ...most,
      count: all.reduce((sum, { count }) => sum + count, 0),
    });
    const countries = added.map(([country]) => countryNames.of(country) ?? country).join(', ');
    one.fields.push([t.devices.country, countries]);
    check.found.push(one);
  }

  async function newIntervals(
    query: Query,
    filter: string,
    fields: string[],
    pairs: Pair[],
    devices: Record<string, Device>,
    window: Window,
  ) {
    const keysOf = ({ server, values }: Pair) =>
      [findOrigin(server)?.provider, server]
        .filter((one) => one !== undefined)
        .map((one) => JSON.stringify([one, ...values.slice(2)]));
    const isKnown = (pair: Pair) =>
      keysOf(pair).some((key) => Object.hasOwn(devices[pair.device]!.intervals, key));
    const learn = (pair: Pair) => {
      for (const key of keysOf(pair)) devices[pair.device]!.intervals[key] = now;
    };
    const frequent = pairs.filter(({ count }) => count >= fewestCalls);
    const open = frequent.filter((pair) => !isKnown(pair));
    for (const pair of frequent) if (isKnown(pair)) learn(pair);
    if (open.length > mostPairs)
      log(
        `Query ${query.name}: only ${mostPairs} of ${open.length} pairs of device and server were ` +
          'checked for fixed intervals',
      );

    // A device with few servers, such as a camera, goes before a computer with hundreds of them.
    const servers = Map.groupBy(open, ({ device }) => device);
    const checked = open
      .toSorted((a, b) => servers.get(a.device)!.length - servers.get(b.device)!.length)
      .slice(0, mostPairs);
    const intervals = new Map<Pair, number>();
    const waiting = [...checked];
    const work = async () => {
      for (let pair = waiting.shift(); pair; pair = waiting.shift()) {
        const logql = pairLines(query, filter, fields, pair.values);
        const lines = await loki.lines(logql, window.start, window.end, mostLines);
        const interval = intervalOf(lines.map(({ time }) => time));
        if (interval !== undefined) intervals.set(pair, interval);
      }
    };
    await Promise.all(Array.from({ length: atOnce }, work));

    for (const pair of checked) {
      const interval = intervals.get(pair);
      // Another address of the same provider may just have been reported.
      if (interval === undefined || isKnown(pair)) continue;
      learn(pair);
      const one = notable(query, t.devices.interval, fields, pair);
      one.fields.push([t.devices.every, intervalText(interval, language)]);
      if (now - devices[pair.device]!.first >= learning) check.found.push(one);
      else check.existing.push({ ...one, isNew: false });
    }
  }

  async function look(query: Query, outgoing: Outgoing, window: Window): Promise<void> {
    const fields = [outgoing.device, outgoing.server, ...outgoing.service];
    const filter = knownFilter(query, config.known);
    const lines = [linesQuery(query), filter].filter(Boolean).join(' ');
    const limit = config.source.max_series;
    const [result] = await readCounts(loki, lines, [{ by: fields }], window, limit);
    if (result!.truncated) check.problems.push(t.incomplete(query.title ?? query.name));
    const isAddress = (value: string) => isIP(value) !== 0 && !value.includes('%');
    const pairs = result!.entries
      .map(({ values, count }): Pair => ({
        device: values[0]!,
        server: values[1]!,
        values,
        count,
      }))
      .filter(
        ({ device, server }) =>
          isAddress(device) && isAddress(server) && !isInternal(server) && !findOrigin(server)?.own,
      );

    const oldest = now - remembered;
    const devices: Record<string, Device> = {};
    for (const [address, device] of Object.entries(options.state.queries[query.name] ?? {})) {
      if (device.last < oldest) continue;
      devices[address] = {
        ...device,
        countries: Object.fromEntries(
          Object.entries(device.countries).filter(([, [, last]]) => last >= oldest),
        ),
        intervals: Object.fromEntries(
          Object.entries(device.intervals).filter(([, last]) => last >= oldest),
        ),
      };
    }
    const byDevice = Map.groupBy(pairs, ({ device }) => device);
    for (const [address, own] of byDevice) {
      const device = (devices[address] ??= { first: now, last: now, countries: {}, intervals: {} });
      device.last = now;
      newCountries(query, fields, own, device);
    }
    // If the times cannot be read afterwards, the countries still count.
    check.state.queries[query.name] = devices;
    await newIntervals(query, filter, fields, pairs, devices, window);
  }

  for (const query of config.queries) {
    const result = results.find(({ name }) => name === query.name);
    if (!query.outgoing || !result || result.total === 0) continue;
    try {
      await look(query, query.outgoing, result.window);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log(`Devices of ${query.name}: ${reason}`);
      check.problems.push(t.queryFailed(query.title ?? query.name, reason));
    }
  }
  return check;
}
