import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseConfig } from '../src/config.ts';
import { connectionsOf, countryOf, readConnections, shareOut } from '../src/connections.ts';
import { createLoki, type LokiGroups } from '../src/loki.ts';
import type { FindOrigin } from '../src/origins.ts';

const now = Date.UTC(2026, 0, 2, 6, 20) / 1_000;
const hour = 3_600;
const current = now - 20 * 60;

const config = (queries: string) =>
  parseConfig(`
source: { url: 'http://loki:3100' }
queries:
${queries}`);

const visits = `
  - name: npm-visits
    logql: '{job="npm"}'
    parse: { logfmt: [host, client] }`;
const blocked = `
  - name: blocked
    logql: '{job="fw"}'
    parse: { logfmt: [src] }`;

const origins: FindOrigin = (address) =>
  address === '203.0.113.7' ? { country: 'NL', provider: 'Example B.V.' } : undefined;

test('the queries of the examples say by themselves what they are about', () => {
  for (const [example, expected] of [
    ['ipfire', { blocked: 'blocked' }],
    [
      'nginx-proxy-manager',
      { 'npm-visits': 'reached', 'npm-refused': 'refused', 'npm-streams': 'reached' },
    ],
  ] as const) {
    const path = new URL(`../examples/${example}/config.example.yaml`, import.meta.url);
    const { queries } = parseConfig(readFileSync(path, 'utf8'));
    const found = queries.flatMap((query) => {
      const connections = connectionsOf(query);
      return connections ? [[query.name, connections.kind]] : [];
    });
    assert.deepEqual(Object.fromEntries(found), expected);
  }
});

test('connections can be set or switched off for a query', () => {
  const { queries } = config(`
  - { name: web, logql: '{a="b"}', labels: [ip, site], connections: { from: ip, to: site, kind: refused } }
  - { name: blocked, logql: '{a="b"}', labels: [src], connections: false }
  - { name: npm-visits, logql: '{a="b"}', labels: [src] }`);
  assert.deepEqual(queries.map(connectionsOf), [
    { from: 'ip', to: 'site', kind: 'refused' },
    undefined,
    undefined,
  ]);
  assert.throws(
    () =>
      config(
        `  - { name: a, logql: '{a="b"}', labels: [ip], connections: { from: x, kind: reached } }`,
      ),
    /"x" is no field[^]*connections\.to .*is missing/,
  );
});

test('reads who connected from where, hour by hour', async () => {
  const asked: { logql: string; start: number; end: number }[] = [];
  const loki: LokiGroups = {
    groups: async (logql, start, end, step) => {
      asked.push({ logql, start, end });
      assert.equal(step, hour);
      const last: [number, number] = [current + hour, 3];
      const within = (points: [number, number][]) =>
        points.filter(([time]) => time >= start && time <= end);
      if (!logql.startsWith('topk'))
        return [
          {
            labels: {},
            points: [
              [current, 1],
              [last[0], 10],
            ],
          },
        ];
      if (logql.includes('"fw"'))
        return [{ labels: { src: '198.51.100.9' }, points: within([last]) }];
      return [
        {
          labels: { host: 'cloud.example.org', client: '203.0.113.7' },
          points: within([[current, 1], last]),
        },
        { labels: { host: 'cloud.example.org', client: '192.168.1.5' }, points: within([last]) },
      ];
    },
  };
  const found = await readConnections(loki, config(visits + blocked), now, origins);
  assert.equal(found.starts.length, 24);
  assert.equal(found.starts.at(-1), current);
  const [all, ...parts] = asked.filter(({ logql }) => logql.includes('"npm"'));
  assert.deepEqual([all!.start, all!.end], [current - 22 * hour, current + hour]);
  assert.deepEqual(
    parts.map(({ start }) => start).sort((a, b) => a - b),
    found.starts.map((one) => one + hour),
  );
  assert.match(
    parts[0]!.logql,
    /^topk\(500, sum by \(client, host\) \(count_over_time\(.* \[3600s\]\)\)\)$/,
  );
  const short = found.connections.map(({ hours, ...one }) => ({ ...one, last: hours.slice(-2) }));
  assert.deepEqual(short, [
    // What is not among the most frequent ones still counts.
    { from: '', country: '', provider: '', to: '', kind: 'blocked', last: [1, 7] },
    {
      from: '203.0.113.7',
      country: 'NL',
      provider: 'Example B.V.',
      to: 'cloud.example.org',
      kind: 'reached',
      last: [1, 3],
    },
    { from: '', country: '', provider: '', to: '–', kind: 'reached', last: [0, 4] },
    {
      from: '192.168.1.5',
      country: 'LAN',
      provider: '',
      to: 'cloud.example.org',
      kind: 'reached',
      last: [0, 3],
    },
    { from: '198.51.100.9', country: '', provider: '', to: '', kind: 'blocked', last: [0, 3] },
  ]);
});

test('an hour names as many addresses as Loki allows', () => {
  assert.deepEqual(shareOut(500), { hours: 1, perHour: 500 });
  assert.deepEqual(shareOut(20_000), { hours: 10, perHour: 2_000 });
  assert.deepEqual(shareOut(100_000), { hours: 24, perHour: 4_166 });
});

test('what is too much for the page keeps its country', async () => {
  const many = Array.from({ length: 1_600 }, (_, i) => `203.0.${i >> 8}.${i & 255}`);
  const loki: LokiGroups = {
    groups: async (logql, start, end) => {
      const time = current + hour;
      if (time < start || time > end) return [];
      if (!logql.startsWith('topk')) return [{ labels: {}, points: [[time, many.length]] }];
      return many.map((src) => ({ labels: { src }, points: [[time, 1]] }));
    },
  };
  const settings = config(blocked);
  settings.source.max_series = 20_000;
  const found = await readConnections(loki, settings, now, () => ({ country: 'NL' }));
  assert.deepEqual([...new Set(found.connections.map(({ country }) => country))], ['NL']);
  const rest = found.connections.find(({ from }) => from === '')!;
  assert.equal(rest.hours.at(-1), 100);
});

test('a query that fails does not take the others along', async () => {
  const loki: LokiGroups = {
    groups: async (logql) => {
      if (logql.includes('"fw"')) throw new Error('too many series');
      return [{ labels: { host: 'a.example.org', client: '203.0.113.7' }, points: [[now, 2]] }];
    },
  };
  const found = await readConnections(loki, config(visits + blocked), now, origins);
  assert.equal(found.connections.length, 1);
  assert.deepEqual(
    found.failures.map(({ query, reason }) => [query.name, reason]),
    [['blocked', 'too many series']],
  );
});

test('known attackers are marked, but not what is added up', async () => {
  const lines: FindOrigin = (address) => ({ country: 'NL', listed: address.startsWith('203.') });
  const loki: LokiGroups = {
    groups: async (logql, start) =>
      logql.startsWith('topk')
        ? Array.from({ length: 1_600 }, (_, i) => ({
            labels: { src: `203.0.${Math.floor(i / 250)}.${i % 250}` },
            points: [[start, 1]] as [number, number][],
          }))
        : [{ labels: {}, points: [[start, 1_600]] }],
  };
  const { connections } = await readConnections(loki, config(blocked), now, lines);
  assert.ok(connections.length > 1_000);
  for (const one of connections) assert.equal(one.listed, one.from ? true : undefined);
  assert.ok(connections.some(({ from }) => from === ''));
});

test('the time zone tells the own country', () => {
  assert.equal(countryOf('Europe/Berlin', ['AT', 'DE', 'FR']), 'DE');
  assert.equal(countryOf('UTC', ['AT', 'DE', 'FR']), undefined);
});

const url = process.env.LOKI_TEST_URL;
test(
  'reads made-up connections from a real Loki',
  { skip: !url && 'LOKI_TEST_URL is not set' },
  async () => {
    const job = `logbrief-connections-${Date.now()}`;
    const time = Math.floor(Date.now() / 1_000);
    const line = (at: number, text: string) => [`${at}000000000`, text];
    const values = [
      line(time - 2 * hour, 'client=203.0.113.7 host=a.example.org'),
      line(time - 2 * hour + 1, 'client=203.0.113.7 host=a.example.org'),
      line(time - 2, 'client=203.0.113.7 host=a.example.org'),
      line(time - 1, 'client=192.168.1.5'),
    ];
    const pushed = await fetch(`${url}/loki/api/v1/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ streams: [{ stream: { job }, values }] }),
    });
    assert.equal(pushed.status, 204, await pushed.text());
    const loki = createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {});
    const found = await readConnections(
      loki,
      config(visits.replace('"npm"', `"${job}"`)),
      time,
      origins,
    );
    assert.deepEqual(found.failures, []);
    const [first, second] = found.connections;
    assert.equal(first!.from, '203.0.113.7');
    assert.deepEqual(first!.hours.filter(Boolean).toSorted(), [1, 2]);
    assert.equal(second!.from, '192.168.1.5');
    assert.equal(second!.to, '–');
  },
);
