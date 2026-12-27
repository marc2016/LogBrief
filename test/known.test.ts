import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Known, parseConfig, type Query } from '../src/config.ts';
import { isKnown, knownFilter } from '../src/known.ts';
import { createLoki } from '../src/loki.ts';
import { runQuery } from '../src/summary.ts';

const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: blocked
    logql: '{job="fw"}'
    parse: { regex: ['SRC=(?P<src>\\S+)', 'DPT=(?P<dpt>\\d+)'] }
    count: [{ by: [src] }]
  - name: other
    logql: '{job="other"}'
known:
  - { label: Scanner, match: { src: [192.0.2.0/24, '2001:db8::1'] } }
  - { label: DNS of the router, match: { src: 192.168.1.1, dpt: 53 }, queries: [blocked] }
  - { label: Name, match: { src: 'a"b' } }
`);

test('builds a filter from the entries that apply', () => {
  assert.equal(
    knownFilter(config.queries[0]!, config.known),
    '| (src = "" or (src != ip("192.0.2.0/24") and src != ip("2001:db8::1"))) ' +
      '| (src = "" or src != ip("192.168.1.1") or dpt != "53") ' +
      '| (src != "a\\"b")',
  );
  assert.equal(knownFilter(config.queries[1]!, config.known), '');
});

const url = process.env.LOKI_TEST_URL;
test(
  'leaves out known lines in a real Loki',
  { skip: !url && 'LOKI_TEST_URL is not set' },
  async () => {
    const job = `logbrief-known-${Date.now()}`;
    const end = Math.floor(Date.now() / 1_000);
    const lines = [
      'SRC=192.0.2.9 DPT=1',
      'SRC=2001:db8::1 DPT=1',
      'SRC=2001:db8::2 DPT=1',
      'SRC=192.168.1.1 DPT=53',
      'SRC=192.168.1.1 DPT=80',
      'SRC=192.168.1.1 no port',
      'SRC=not-an-address DPT=1',
      'nothing',
    ];
    const pushed = await fetch(`${url}/loki/api/v1/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        streams: [
          { stream: { job }, values: lines.map((line, i) => [`${end - 60 + i}000000000`, line]) },
        ],
      }),
    });
    assert.equal(pushed.status, 204);
    const result = await runQuery(
      createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {}),
      { ...config.queries[0]!, logql: `{job="${job}"}` },
      { start: end - 3_600, end },
      500,
      knownFilter(config.queries[0]!, config.known),
    );
    assert.equal(result.known, 3);
    assert.deepEqual(result.counts[0]!.entries, [
      { values: ['192.168.1.1'], count: 2 },
      { values: ['2001:db8::2'], count: 1 },
      { values: ['not-an-address'], count: 1 },
    ]);
    assert.equal(result.counts[0]!.without, 1);
  },
);

test('a row is known only if all that an entry names is in it', () => {
  const [query, other] = config.queries as [Query, Query];
  const entry = (match: Record<string, string[]>, queries?: string[]): Known => ({
    label: 'x',
    match,
    queries,
  });
  const row = new Map([
    ['src', '192.168.5.7'],
    ['dpt', '53'],
  ]);
  const known = (...entries: Known[]) => isKnown(query, row, entries);
  assert.ok(known(entry({ src: ['192.168.5.0/24'] })));
  assert.ok(known(entry({ src: ['10.0.0.1', '192.168.5.7'], dpt: ['53'] })));
  assert.ok(!known(entry({ src: ['192.168.5.7'], dpt: ['80'] })));
  assert.ok(!known(entry({ src: ['192.168.5.7'], proto: ['UDP'] })));
  assert.ok(!known(entry({ src: ['192.168.5.7'] }, [other.name])));
  assert.ok(!isKnown(query, new Map([['src', 'host']]), [entry({ src: ['0.0.0.0/0'] })]));
});
