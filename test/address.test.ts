import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressLines, readAddress } from '../src/address.ts';
import { parseConfig } from '../src/config.ts';
import { createLoki, type Loki, type LokiLines, type LokiSeries } from '../src/loki.ts';

const address = '203.0.113.7';
const end = Date.UTC(2026, 0, 8) / 1_000;
const window = { start: end - 7 * 86_400, end };

const config = (job = 'x') =>
  parseConfig(`
source: { url: 'http://loki:3100' }
field_names: { host: Dienst }
queries:
  - name: npm-visits
    title: Zugriffe
    logql: '{job="${job}"} |= "visit"'
    parse: { regex: ['client=(?P<client>\\S+)', 'host=(?P<host>\\S+)'] }
    count: [{ by: [host, client], title: Wer war wo }, { by: [host] }, { by: [client] }]
  - name: npm-streams
    logql: '{job="${job}"} |= "stream"'
    parse: { regex: ['client=(?P<client>\\S+)', 'target=(?P<target>\\S+)'] }
    count: [{ by: [client] }]
  - name: ips
    logql: '{job="${job}"} |= "alert"'
    parse: { regex: 'src=(?P<src>\\S+) dst=(?P<dst>\\S+)' }
    count: [{ by: [src, dst] }]
  - { name: quiet, logql: '{job="${job}"} |= "nothing"', parse: { logfmt: [src] } }
  - { name: plain, logql: '{job="${job}"}' }`);

test('asks only for lines in which a field is the address', () => {
  const [visits, , , , plain] = config().queries;
  assert.equal(
    addressLines(visits!, address),
    '{job="x"} |= "visit" |= "203.0.113.7" | regexp `client=(?P<client>\\S+)`' +
      ' | regexp `host=(?P<host>\\S+)` | (client = "203.0.113.7" or host = "203.0.113.7")',
  );
  assert.equal(addressLines(plain!, address), undefined);
  // A label need not be in the text of the line.
  assert.equal(
    addressLines({ ...plain!, labels: ['ip'] }, '2001:db8::7'),
    '{job="x"} | (ip = "2001:db8::7")',
  );
});

test('a query that fails does not take the others along', async () => {
  const loki: Loki & LokiLines & LokiSeries = {
    series: async (logql) => {
      if (logql.includes('stream')) throw new Error('too slow');
      return logql.includes('visit') ? [[end, 4]] : [];
    },
    lines: async (_, __, ___, ____, direction) => [
      { time: direction === 'forward' ? end - 500 : end - 5, labels: {}, text: '' },
    ],
    query: async (logql) =>
      logql.includes('sum by (host, client)')
        ? [{ labels: { host: 'a.example.org', client: address }, value: 4 }]
        : logql.includes('sum by (host)')
          ? [{ labels: { host: 'a.example.org' }, value: 4 }]
          : [{ labels: { client: address }, value: 4 }],
  };
  const { sections, failures } = await readAddress(loki, config(), address, window);
  assert.deepEqual(
    failures.map(({ query, reason }) => [query.name, reason]),
    [['npm-streams', 'too slow']],
  );
  assert.equal(sections.length, 1);
  const [{ timeline, ...visits }] = sections as [(typeof sections)[number]];
  assert.equal(timeline.counts.at(-1), 4);
  // The address itself is no column, and what is left is there only once.
  assert.deepEqual(visits, {
    name: 'npm-visits',
    title: 'Zugriffe',
    total: 4,
    first: end - 500,
    last: end - 5,
    counts: [
      {
        title: 'Dienst',
        entries: [{ fields: [['Dienst', 'a.example.org']], count: 4, isNew: false }],
        different: 1,
        otherNew: 0,
      },
    ],
  });
});

const url = process.env.LOKI_TEST_URL;
test('finds an address in a real Loki', { skip: !url && 'LOKI_TEST_URL is not set' }, async () => {
  const job = `logbrief-address-${Date.now()}`;
  const time = Math.floor(Date.now() / 1_000);
  const line = (at: number, text: string) => [`${at}000000000`, text];
  const values = [
    line(time - 7_200, `visit client=${address} host=a.example.org`),
    line(time - 3_600, `alert src=${address} dst=192.168.1.5`),
    line(time - 60, `visit client=${address} host=b.example.org`),
    line(time - 50, 'visit client=203.0.113.70 host=b.example.org'),
    line(time - 40, `stream client=${address} target=192.168.1.5:22`),
    line(time - 30, `visit client=192.168.1.5 host=b.example.org agent=${address}`),
  ];
  const pushed = await fetch(`${url}/loki/api/v1/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ streams: [{ stream: { job }, values }] }),
  });
  assert.equal(pushed.status, 204, await pushed.text());
  const loki = createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {});
  for (const days of [1, 7, 30]) {
    const period = { start: time - days * 86_400, end: time };
    const found = await readAddress(loki, config(job), address, period);
    assert.deepEqual(found.failures, []);
    const [visits, streams, ips] = found.sections;
    assert.equal(found.sections.length, 3);
    assert.deepEqual([visits!.total, visits!.first, visits!.last], [2, time - 7_200, time - 60]);
    assert.deepEqual(
      visits!.counts.map(({ entries }) => entries.map(({ fields }) => fields[0]![1])),
      [['a.example.org', 'b.example.org']],
    );
    // The service is counted even if the report does not ask for it.
    assert.deepEqual(streams!.counts[0]!.entries[0]!.fields, [['target', '192.168.1.5:22']]);
    assert.deepEqual(ips!.counts[0]!.entries[0]!.fields, [['dst', '192.168.1.5']]);
  }
});
