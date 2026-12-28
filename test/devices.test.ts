import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseConfig, type Secrets } from '../src/config.ts';
import { checkDevices, type DeviceState, intervalOf, loadDevices } from '../src/devices.ts';
import { createLoki, type LokiLines, LokiError } from '../src/loki.ts';
import type { FindOrigin } from '../src/origins.ts';
import type { Notable } from '../src/report.ts';
import { runOnce } from '../src/run.ts';
import { runQuery } from '../src/summary.ts';
import {
  answered,
  fakeClaude,
  type FakeLoki,
  fine,
  noSeries,
  placeLists,
  temporary,
} from './helpers.ts';

const start = Date.UTC(2026, 0, 2, 6) / 1_000;
const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

const queries = `
queries:
  - name: outgoing
    title: Out
    logql: '{job="fw"}'
    parse:
      regex:
        - 'SRC=(?P<src>\\S+)'
        - 'DST=(?P<dst>\\S+)'
        - 'DPT=(?P<dpt>\\d+)'
    outgoing: { device: src, server: dst, service: [dpt] }
    count: [{ by: [src], new: ignore }]
`;
const config = parseConfig(
  `source: { url: 'http://loki:3100' }\nclaude: { language: en }${queries}`,
);

type Call = [device: string, server: string, port: string, time: number];

const origins: Record<string, { country: string; provider: string }> = {
  '192.0.2.1': { country: 'DE', provider: 'One' },
  '192.0.2.2': { country: 'DE', provider: 'One' },
  '198.51.100.1': { country: 'CN', provider: 'Two' },
  '198.51.100.2': { country: 'BR', provider: 'Three' },
  '198.51.100.3': { country: 'US', provider: 'Four' },
  '198.51.100.4': { country: 'SG', provider: 'Five' },
};
const findOrigin: FindOrigin = (address) => origins[address];

/** A Loki that has these connections. */
function lokiWith(calls: Call[], lines?: LokiLines['lines']) {
  const asked: string[] = [];
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql, end) => {
      const within = Number(/\[(\d+)s\]/.exec(logql)![1]);
      const current = calls.filter(([, , , time]) => time > end - within && time <= end);
      if (!logql.startsWith('topk'))
        return current.length > 0 ? [{ labels: {}, value: current.length }] : [];
      const by = /sum by \(([^)]*)\)/.exec(logql)![1]!.split(', ');
      const groups = Map.groupBy(current, ([src, dst, dpt]) =>
        JSON.stringify(by.map((name) => ({ src, dst, dpt })[name])),
      );
      return [...groups].map(([key, list]) => {
        const values = JSON.parse(key) as string[];
        return {
          labels: Object.fromEntries(by.map((name, i) => [name, values[i]!])),
          value: list.length,
        };
      });
    },
    lines:
      lines ??
      (async (logql, from, to) => {
        asked.push(logql);
        const wanted = (name: string) => new RegExp(`\\| ${name} = "([^"]*)"`).exec(logql)![1];
        return calls
          .filter(
            ([src, dst, dpt, time]) =>
              src === wanted('src') &&
              dst === wanted('dst') &&
              dpt === wanted('dpt') &&
              time > from &&
              time <= to,
          )
          .map(([, , , time]) => ({ time, labels: {}, text: '' }));
      }),
  };
  return { loki, asked };
}

const every = (seconds: number, device: string, server: string, end: number, port = '443') =>
  Array.from({ length: Math.floor((day - 1) / seconds) }, (_, i): Call => [
    device,
    server,
    port,
    end - i * seconds,
  ]);

/** One daily run after the other, each with the connections of its day. */
async function runDays(days: ((end: number) => Call[])[], problems: string[] = []) {
  let state: DeviceState = { version: 1, queries: {} };
  const seen: { found: Notable[]; existing: Notable[]; asked: string[] }[] = [];
  for (const [i, calls] of days.entries()) {
    const now = start + i * day;
    const { loki, asked } = lokiWith(calls(now));
    const query = config.queries[0]!;
    const results = [await runQuery(loki, query, { start: now - day, end: now }, 500)];
    const check = await checkDevices({
      config,
      loki,
      now,
      results,
      findOrigin,
      state,
      log: assert.fail,
    });
    problems.push(...check.problems);
    ({ state } = check);
    seen.push({ found: check.found, existing: check.existing, asked });
  }
  return seen;
}

const camera = '192.168.1.50';
const home = (end: number): Call[] => [[camera, '192.0.2.1', '443', end - hour]];
const to =
  (...servers: string[]) =>
  (end: number): Call[] => [
    ...home(end),
    ...servers.map((server): Call => [camera, server, '443', end - 2 * hour]),
  ];
const fieldsIn = (list: Notable[]) => list.map(({ fields }) => fields);

test('finds the interval of calls, also if some are missing or late', () => {
  const calls = (interval: number, count: number, late = (_: number) => 0) =>
    Array.from({ length: count }, (_, i) => start + i * interval + late(i));
  assert.equal(intervalOf(calls(60, 300)), 60);
  assert.equal(intervalOf(calls(3_600, 24)), 3_600);
  assert.equal(intervalOf(calls(60, 300).filter((_, i) => i % 10 !== 0)), 60);
  assert.equal(intervalOf(calls(300, 60, (i) => (i % 3) * 5).toReversed())! > 280, true);
  // Three packets at once are one call.
  assert.equal(intervalOf(calls(60, 300).flatMap((time) => [time, time + 1, time + 2])), 60);

  assert.equal(intervalOf([]), undefined);
  assert.equal(intervalOf(calls(3_600, 12)), undefined, 'too few');
  assert.equal(intervalOf(calls(60, 60)), undefined, 'only an hour');
  assert.equal(intervalOf(calls(8, 3_000)), undefined, 'steady use');
});

test('irregular calls have no interval', () => {
  let seed = 1;
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  for (let i = 0; i < 50; i++) {
    let time = start;
    const calls = Array.from({ length: 200 }, () => (time += -Math.log(random()) * 5 * minute));
    assert.equal(intervalOf(calls), undefined);
  }
});

test('a new country is reported once a device has been known for a week', async () => {
  const seen = await runDays([
    to('198.51.100.2'), // learned
    ...Array<typeof home>(7).fill(home),
    to('198.51.100.1', '198.51.100.2'),
    to('198.51.100.1'),
  ]);
  assert.deepEqual(
    seen.map(({ found }) => found.length),
    [0, 0, 0, 0, 0, 0, 0, 0, 1, 0],
  );
  const [one] = seen[8]!.found;
  assert.equal(one!.title, 'Device in contact with a new country');
  assert.equal(one!.query, 'outgoing');
  assert.deepEqual(one!.fields, [
    ['src', camera],
    ['dst', '198.51.100.1'],
    ['dpt', '443'],
    ['Country', 'China'],
  ]);
});

test('several new countries of a device are one finding', async () => {
  const seen = await runDays([
    ...Array<typeof home>(8).fill(home),
    to('198.51.100.1', '198.51.100.2'),
  ]);
  assert.deepEqual(
    seen[8]!.found.map(({ fields, count }) => [fields.at(-1), count]),
    [[['Country', 'China, Brazil'], 2]],
  );
});

test('a device that contacts new countries again and again is left alone', async () => {
  const seen = await runDays([
    ...Array<typeof home>(8).fill(home),
    to('198.51.100.1'),
    to('198.51.100.2'),
    to('198.51.100.3'),
    to('198.51.100.4'),
  ]);
  assert.deepEqual(
    seen.slice(8).map(({ found }) => found.length),
    [1, 1, 1, 0],
  );
});

test('a new fixed interval is reported once, also with another address of the provider', async () => {
  const calling = (server: string) => (end: number) => [
    ...home(end),
    ...every(minute, camera, server, end, '32099'),
  ];
  const seen = await runDays([
    ...Array<typeof home>(8).fill(home),
    calling('192.0.2.1'),
    calling('192.0.2.2'),
  ]);
  assert.deepEqual(fieldsIn(seen[8]!.found), [
    [
      ['src', camera],
      ['dst', '192.0.2.1'],
      ['dpt', '32099'],
      ['Interval', 'every 60 seconds'],
    ],
  ]);
  assert.equal(seen[8]!.asked.length, 1, 'only frequent pairs are looked at');
  assert.match(
    seen[8]!.asked[0]!,
    /^\{job="fw"\} \|= "192\.168\.1\.50" \|= "192\.0\.2\.1" \| regexp/,
  );
  assert.deepEqual(seen[9]!.found, []);
  assert.equal(seen[9]!.asked.length, 0, 'what is known is not looked at again');
});

test('fixed intervals of a new device are listed as existing', async () => {
  const [first, second] = await runDays(
    Array(2).fill((end: number) => every(5 * minute, camera, '192.0.2.1', end)),
  );
  assert.deepEqual(first!.found, []);
  assert.deepEqual(first!.existing[0]!.fields.at(-1), ['Interval', 'every 5 minutes']);
  assert.equal(first!.existing[0]!.isNew, false);
  assert.deepEqual(second!.existing, []);
});

test('own addresses and those at home are no servers', async () => {
  const [seen] = await runDays([(end) => every(minute, camera, '192.168.1.1', end)]);
  assert.deepEqual([seen!.found, seen!.existing, seen!.asked], [[], [], []]);
});

test('if the times cannot be read, the report says so and what is new is kept', async () => {
  const { loki } = lokiWith(every(minute, camera, '198.51.100.1', start), () =>
    Promise.reject(new LokiError('gone')),
  );
  const learned = { first: 0, last: start - day, countries: {}, intervals: {} };
  const countries: Record<string, [number, number]> = { DE: [start - 20 * day, start - day] };
  const window = { start: start - day, end: start };
  const check = await checkDevices({
    config,
    loki,
    now: start,
    results: [await runQuery(loki, config.queries[0]!, window, 500)],
    findOrigin,
    state: { version: 1, queries: { outgoing: { [camera]: { ...learned, countries } } } },
    log: () => {},
  });
  assert.deepEqual(check.problems, ['"Out" could not be queried: gone']);
  assert.equal(check.found.length, 1);
  assert.deepEqual(check.state.queries.outgoing![camera]!.intervals, {});
});

const secrets: Secrets = {
  claude: { variable: 'ANTHROPIC_API_KEY', value: 'k' },
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};

test('the daily report has it on top, and Claude does not get what was added', async () => {
  const directory = temporary();
  const data = join(directory, 'data');
  const sent = join(directory, 'sent');
  const withFiles = parseConfig(`source: { url: 'http://loki:3100' }
claude: { language: en }
own: { detect: false }
blocklist: { enabled: false }
storage: { directory: ${data} }
delivery: { file: { directory: ${sent} } }${queries}`);
  placeLists(data); // 203.0.113.7 is in the Netherlands.
  const claude = fakeClaude(answered(fine));
  const run = (now: number, calls: Call[], delivers = true) =>
    runOnce({
      config: delivers
        ? withFiles
        : { ...withFiles, delivery: { file: { directory: join(data, 'devices.json') } } },
      secrets,
      loki: lokiWith(calls).loki,
      now,
      log: () => {},
      claudeCommand: claude.command,
      deliveryWaits: [],
    });
  const calls = every(minute, camera, '203.0.113.7', start + 8 * day);
  await run(start, [[camera, '203.0.113.7', '1', start]]);
  assert.equal(Object.keys(loadDevices(data).queries.outgoing!).length, 1);

  const failed = await run(start + 8 * day, calls, false);
  assert.equal(failed.arrived, false);
  const { report } = await run(start + 8 * day, calls);
  assert.equal(report.alerts.length, 1, 'found again, since nobody was told');
  assert.equal(report.status, 'attention');
  assert.match(
    readFileSync(join(sent, '2026-01-10_0600.txt'), 'utf8'),
    /NEW: Device calls a server at a fixed interval\n! src 192\.168\.1\.50, dst 203\.0\.113\.7 \[.*\], dpt 443, Interval every 60 seconds \(1,439×\)/,
  );
  const { input } = claude.calls().at(-1)!;
  assert.match(input, /fixed interval/);
  assert.doesNotMatch(input, /every 60 seconds/);
});

test('outgoing names fields of the query', () => {
  assert.throws(
    () =>
      parseConfig(
        `source: { url: 'http://loki:3100' }${queries.replace('server: dst', 'server: nope')}`,
      ),
    /outgoing.*"nope" is no field of this query/,
  );
});

test('the IPFire example reads outgoing connections', () => {
  const example = parseConfig(readFileSync('examples/ipfire/config.example.yaml', 'utf8'));
  const { logql, parse, claude, outgoing } = example.queries.find(
    ({ name }) => name === 'outgoing',
  )!;
  assert.equal(claude, false);
  assert.ok(outgoing && parse && 'regex' in parse);
  const [, text, filter, without] = /\|= "(.*?)" \|~ "(.*?)" !~ "(.*?)"/.exec(logql)!;
  const read = (line: string) =>
    line.includes(text!) &&
    new RegExp(filter!).test(line) &&
    !new RegExp(without!).test(line) &&
    parse.regex.map((regex) => new RegExp(regex.replace('?P<', '?<')).exec(line)?.[1]);
  const line = (from: string, to: string, rest: string) =>
    `kernel: FORWARDFW IN=${from} OUT=${to} MAC=02:00 SRC=192.168.1.50 DST=203.0.113.7 LEN=60 TOS=0x00 PREC=0x00 TTL=63 ID=1 DF ${rest} `;
  const tcp = 'PROTO=TCP SPT=40000 DPT=443 WINDOW=64240 RES=0x00 SYN URGP=0';
  assert.deepEqual(read(line('green0', 'red0', tcp)), [
    '192.168.1.50',
    '203.0.113.7',
    'TCP',
    '443',
  ]);
  assert.ok(read(line('blue0', 'ppp0', 'PROTO=UDP SPT=123 DPT=1234 LEN=9')));
  assert.equal(read(line('red0', 'green0', tcp)), false);
  assert.equal(read(line('green0', 'blue0', tcp)), false);
  assert.equal(read(line('green0', 'red0', 'PROTO=UDP SPT=123 DPT=123 LEN=56')), false);
});

const url = process.env.LOKI_TEST_URL;
test('finds an interval in a real Loki', { skip: !url && 'LOKI_TEST_URL is not set' }, async () => {
  const job = `logbrief-test-${Date.now()}`;
  const now = Math.floor(Date.now() / 1_000);
  const example = parseConfig(readFileSync('examples/ipfire/config.example.yaml', 'utf8'));
  const query = example.queries.find(({ name }) => name === 'outgoing')!;
  query.logql = query.logql.replace('job="ipfire"', `job="${job}"`);
  const line = (server: string, port: number) =>
    `kernel: FORWARDFW IN=green0 OUT=red0 MAC=02:00 SRC=${camera} DST=${server} LEN=48 PROTO=UDP SPT=5000 DPT=${port} LEN=28 `;
  const values = Array.from({ length: 50 }, (_, i) => i).flatMap((i) => [
    [`${now - 5 * hour + i * 5 * minute}000000000`, line('203.0.113.7', 32_099)],
    [`${now - 5 * hour + i * 5 * minute}000000001`, line('198.51.100.1', 123)],
    [`${now - 5 * hour + i * i * 5}000000002`, line('198.51.100.2', 443)],
  ]);
  values.sort(([a], [b]) => (a! < b! ? -1 : 1)); // Loki refuses lines that are far too late.
  const pushed = await fetch(`${url}/loki/api/v1/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ streams: [{ stream: { job }, values }] }),
  });
  assert.equal(pushed.status, 204, await pushed.text());
  const loki = createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {});
  const only = { ...example, queries: [query], source: { ...example.source, max_series: 500 } };
  // Loki does not show lines of some hours ago right after they were pushed.
  assert.equal((await fetch(`${url}/flush`, { method: 'POST' })).status, 204);
  const read = () => runQuery(loki, query, { start: now - day, end: now }, 500);
  let result = await read();
  for (let i = 0; i < 40 && result.total < 100; i++) {
    await sleep(500);
    result = await read();
  }
  assert.equal(result.total, 100);
  const check = await checkDevices({
    config: only,
    loki,
    now,
    results: [result],
    findOrigin: () => undefined,
    state: { version: 1, queries: {} },
    log: assert.fail,
  });
  assert.deepEqual(check.problems, []);
  assert.deepEqual(fieldsIn(check.existing), [
    [
      ['Quelle', camera],
      ['Ziel', '203.0.113.7'],
      ['Protokoll', 'UDP'],
      ['Port', '32099'],
      ['Takt', 'alle 5 Minuten'],
    ],
  ]);
});
