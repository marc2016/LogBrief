import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { clean } from '../src/clean.ts';
import { parseConfig } from '../src/config.ts';
import { createLoki, type Loki, type Sample } from '../src/loki.ts';
import {
  countOverTime,
  countQuery,
  linesQuery,
  quote,
  runQuery,
  sectionsOf,
} from '../src/summary.ts';

const window = { start: 1_000, end: 4_600 };

function query(yaml: string) {
  return parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: q
    logql: '{job="fw"} |= "DROP"'
${yaml}`).queries[0]!;
}

const firewall = `
    parse:
      regex: ['SRC=(?P<src>\\S+)', 'DPT=(?P<dpt>\\d+)']
    count:
      - by: [src]
      - by: [src, dpt]
`;

/** Answers with the given samples and remembers the queries. */
function fake(...answers: Sample[][]): Loki & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    query: async (logql) => {
      asked.push(logql);
      return answers.shift() ?? [];
    },
  };
}

test('has Loki count with the fields that are needed only', () => {
  assert.equal(
    countQuery(linesQuery(query(firewall)), { by: ['src'] }, window, 500),
    'topk(500, sum by (src) (count_over_time({job="fw"} |= "DROP" ' +
      '| regexp `SRC=(?P<src>\\S+)` | regexp `DPT=(?P<dpt>\\d+)` | keep src [3600s])))',
  );
  assert.equal(
    linesQuery(query('    parse: { logfmt: [src, dpt] }')),
    '{job="fw"} |= "DROP" | logfmt src, dpt',
  );
  assert.equal(quote('a`b\\d'), '"a`b\\\\d"');
});

test('sorts the values and sets lines without fields apart', async () => {
  const loki = fake(
    [{ labels: {}, value: 10 }],
    [
      { labels: { src: '192.0.2.1' }, value: 2 },
      { labels: {}, value: 1 },
      { labels: { src: '192.0.2.2' }, value: 7 },
    ],
    [{ labels: { src: '192.0.2.2' }, value: 7 }],
  );
  const result = await runQuery(loki, query(firewall), window, 3);
  assert.equal(result.total, 10);
  assert.deepEqual(result.counts[0], {
    by: ['src'],
    entries: [
      { values: ['192.0.2.2'], count: 7 },
      { values: ['192.0.2.1'], count: 2 },
    ],
    without: 1,
    truncated: true,
  });
  assert.deepEqual(result.counts[1]!.entries, [{ values: ['192.0.2.2', ''], count: 7 }]);
  assert.equal(result.counts[1]!.truncated, false);
});

test('counts what the filter leaves out', async () => {
  const loki = fake([{ labels: {}, value: 4 }], [{ labels: {}, value: 9 }]);
  const result = await runQuery(loki, query(''), window, 500, '| src != "x"');
  assert.equal(result.total, 4);
  assert.equal(result.known, 5);
  assert.match(loki.asked[0]!, /"DROP" \| src != "x" \[3600s\]/);
});

test('counts in sections that fit the period exactly', async () => {
  const asked: unknown[] = [];
  const hour = 3_600;
  const loki = {
    ...fake([{ labels: {}, value: 3 }]),
    series: async (...question: [string, number, number, number]) => {
      asked.push(question);
      return [
        [question[1], 99],
        [question[2], 7],
      ] as [number, number][];
    },
  };
  // 25 hours and 10 minutes, ending 20 minutes after a full hour.
  const end = 100 * hour + 1_200;
  const period = { start: end - 25 * hour - 600, end };
  const timeline = await countOverTime(loki, '{a="b"}', period);
  assert.deepEqual(asked, [
    ['sum(count_over_time({a="b"} [3600s] offset 2400s))', 76 * hour, 101 * hour, hour],
  ]);
  // The first section is only 10 minutes long and counted on its own.
  assert.deepEqual(loki.asked, ['sum(count_over_time({a="b"} [600s]))']);
  assert.deepEqual(timeline, { step: hour, counts: [3, ...new Array<number>(24).fill(0), 7] });
  const sections = sectionsOf(timeline, period);
  assert.deepEqual(sections[0], { start: period.start, end: period.start + 600 });
  assert.deepEqual(sections.at(-1), { start: end - hour, end });
});

test('no lines are a total of zero', async () => {
  assert.equal((await runQuery(fake([]), query(''), window, 500)).total, 0);
});

test('cleans log text', () => {
  assert.equal(clean('a\n# b\u202e\u200b\u001b[31m\tc'), 'a # b [31m c');
  assert.equal(clean('x'.repeat(300)).length, 200);
  assert.equal(clean('Grüße 👋'), 'Grüße 👋');
});

// Against a real Loki with made-up logs: LOKI_TEST_URL=http://localhost:3100 npm test
const url = process.env.LOKI_TEST_URL;
test(
  'counts made-up logs in a real Loki',
  { skip: !url && 'LOKI_TEST_URL is not set' },
  async () => {
    const job = `logbrief-test-${Date.now()}`;
    const end = Math.floor(Date.now() / 1_000);
    const lines: string[] = [];
    // More lines than the 5,000 that Loki would return.
    for (let i = 0; i < 6_000; i++)
      lines.push(
        `DROP_INPUT IN=red0 SRC=203.0.113.${i % 200} PROTO=TCP SPT=${i} DPT=${i % 3 ? 22 : 23} `,
      );
    lines.push('DROP_INPUT IN=red0 SRC=192.168.5.7 PROTO=2 ', 'DROP without fields', 'ACCEPT');
    const values = lines.map((line, i) => [
      `${(end - 3_000) * 1_000 + Math.floor(i / 3)}000000`,
      line,
    ]);
    const pushed = await fetch(`${url}/loki/api/v1/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ streams: [{ stream: { job }, values }] }),
    });
    assert.equal(pushed.status, 204, await pushed.text());

    const loki = createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {});
    const wanted = query(firewall);
    wanted.logql = wanted.logql.replace('fw', job);
    const result = await runQuery(loki, wanted, { start: end - 3_600, end }, 500);
    assert.equal(result.total, 6_002);
    assert.equal(result.counts[0]!.entries.length, 201);
    assert.equal(result.counts[0]!.without, 1);
    assert.deepEqual(result.counts[0]!.entries.at(-1), { values: ['192.168.5.7'], count: 1 });
    assert.equal(
      result.counts[1]!.entries.reduce((sum, entry) => sum + entry.count, 0),
      6_001,
    );

    // The lines are within 2 seconds, 610 and 617 seconds after the start of the period.
    for (const later of [10, 17]) {
      const { step, counts } = await countOverTime(loki, linesQuery(wanted), {
        start: end - 3_600 - later,
        end: end - later,
      });
      assert.equal(step, 120);
      assert.equal(counts.length, 30);
      assert.equal(counts[5], 6_002);
      assert.equal(
        counts.reduce((sum, count) => sum + count, 0),
        6_002,
      );
    }
    const uneven = await countOverTime(loki, linesQuery(wanted), {
      start: end - 3_050,
      end: end + 10,
    });
    assert.equal(uneven.counts[0], 6_002);

    const example = parseConfig(readFileSync('examples/ipfire/config.example.yaml', 'utf8'));
    const devices = example.queries.find(({ name }) => name === 'devices')!;
    devices.logql = devices.logql.replace('job="ipfire"', `job="${job}-dhcp"`);
    const ack = 'dhcpd: DHCPACK on 192.168.1.50 to 02:00:5e:10:00:01';
    const faked = 'x) via blue0 dhcpd: DHCPACK on 192.168.1.9 to 02:00:5e:10:00:09 (y';
    const dhcp = [
      `${ack} (Chromecast) via green0`,
      `${ack} via green0`,
      `${ack} (${faked}) via green0`,
      'dhcpd: DHCPREQUEST for 192.168.1.50 from 02:00:5e:10:00:01 (Chromecast) via green0',
    ].map((line, i) => [`${end - 60 + i}000000000`, line]);
    const more = await fetch(`${url}/loki/api/v1/push`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ streams: [{ stream: { job: `${job}-dhcp` }, values: dhcp }] }),
    });
    assert.equal(more.status, 204, await more.text());
    const found = await runQuery(loki, devices, { start: end - 3_600, end }, 500);
    assert.equal(found.total, 3);
    const rest = ['192.168.1.50', '02:00:5e:10:00:01', 'green0'];
    assert.deepEqual(
      new Set(found.counts[0]!.entries.map(({ values }) => JSON.stringify(values))),
      new Set(['Chromecast', '', faked].map((name) => JSON.stringify([name, ...rest]))),
    );
  },
);
