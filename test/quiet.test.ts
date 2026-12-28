import assert from 'node:assert/strict';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAlertWatch } from '../src/alerts.ts';
import { parseConfig, type Secrets } from '../src/config.ts';
import { runOnce } from '../src/run.ts';
import { listReports, loadAlerts, readReport } from '../src/storage.ts';
import { type FakeLoki, noSeries, temporary } from './helpers.ts';

const minute = 60;
const hour = 60 * minute;
/** The first daily report. The quiet hours begin 15 hours later. */
const morning = Date.UTC(2026, 0, 2, 7) / 1_000;
const night = morning + 18 * hour;
const nextMorning = morning + 24 * hour;

const secrets: Secrets = {
  claude: undefined,
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};

/** Seen by the fake Loki: a query by its job, a value and a time. */
type Line = [job: string, value: string, time: number];

function setUp(lines: Line[], { quiet = '', time = '07:00' } = {}) {
  const directory = temporary();
  const data = join(directory, 'data');
  const sentTo = join(directory, 'sent');
  const config = parseConfig(`
own: { detect: false }
origin: { enabled: false }
blocklist: { enabled: false }
claude: { enabled: false }
source: { url: 'http://loki:3100' }
schedule: { time: '${time}' }
queries:
  - { name: forwards, logql: '{job="forwards"}', labels: [v], count: [{ by: [v], new: alert }] }
  - { name: devices, logql: '{job="devices"}', labels: [v], count: [{ by: [v], new: alert }] }
  - { name: logins, logql: '{job="logins"}', labels: [v], count: [{ by: [v], new: ignore, burst: { lines: 5 } }] }
watch: { quiet: { ${quiet} } }
storage: { directory: ${data} }
delivery: { file: { directory: ${sentTo} } }`);
  const all: Line[] = [
    ['forwards', '443', morning - hour],
    ['devices', 'phone', morning - hour],
    ['logins', '192.0.2.1', morning - hour],
    ...lines,
  ];
  const matching = (logql: string) => all.filter(([job]) => job === /job="(\w+)"/.exec(logql)![1]);
  const values = (list: Line[]) => [...new Set(list.map(([, value]) => value))];
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql, end) => {
      const start = end - Number(/\[(\d+)s\]/.exec(logql)![1]);
      const found = matching(logql).filter(([, , at]) => at > start && at <= end);
      if (!logql.startsWith('topk')) return [{ labels: {}, value: found.length }];
      return values(found).map((v) => ({
        labels: { v },
        value: found.filter(([, value]) => value === v).length,
      }));
    },
    groups: async (logql, from, to, step) =>
      values(matching(logql)).flatMap((v) => {
        const points: [number, number][] = [];
        for (let at = from; at <= to; at += step) {
          const count = matching(logql).filter(
            ([, value, time]) => value === v && time > at - 10 * minute && time <= at,
          ).length;
          if (count >= 5) points.push([at, count]);
        }
        return points.length > 0 ? [{ labels: { v }, points }] : [];
      }),
  };
  const options = { config, secrets, loki, log: () => {}, deliveryWaits: [] };
  /** What was sent since the last look, with the names of the files as keys. */
  const taken = (): string[] => {
    let names: string[] = [];
    try {
      names = readdirSync(sentTo).sort();
    } catch {
      // Nothing was sent.
    }
    return names.map((name) => {
      const text = readFileSync(join(sentTo, name), 'utf8');
      rmSync(join(sentTo, name));
      return text;
    });
  };
  return {
    data,
    sentTo,
    taken,
    run: (now: number) => runOnce({ ...options, now }),
    // A new one each time, as after a restart.
    check: (now: number) => createAlertWatch(options)(now),
  };
}

const tries = (from: number): Line[] =>
  Array.from({ length: 6 }, (_, i) => ['logins', '203.0.113.9', from + i * 10]);

test('at night only what is urgent comes at once, the rest is in the morning report', async () => {
  const { check, run, taken, data } = setUp([
    ['forwards', '22', night],
    ['devices', 'tablet', night],
    ...tries(night),
  ]);
  await run(morning);
  taken();
  await check(night - 5 * minute);
  await check(night + 5 * minute);
  const [urgent, ...more] = taken();
  assert.equal(more.length, 0);
  assert.match(urgent!, /! 22 /);
  assert.doesNotMatch(urgent!, /tablet|203\.0\.113\.9|quiet/);
  assert.deepEqual(
    loadAlerts(data).alerts.map(({ query, held }) => [query, held]),
    [
      ['logins', true],
      ['forwards', undefined],
      ['devices', true],
    ],
    'the start page has all of it',
  );

  // The check may be ahead of the report at the same time of day.
  await check(nextMorning);
  assert.deepEqual(taken(), []);
  await run(nextMorning);
  const [report] = taken();
  assert.match(report!, /10 minutes.*\n! .*203\.0\.113\.9 \(6×\)/);
  assert.match(report!, /! tablet/);
  assert.match(report!, /! 22 /);
  const saved = readReport(data, listReports(data)[0]!)!;
  assert.equal(saved.status, 'attention');
  assert.equal(saved.alerts.length, 3);

  await check(nextMorning + 5 * minute);
  await check(nextMorning + 2 * hour);
  assert.deepEqual(taken(), [], 'told already');
  assert.deepEqual(loadAlerts(data).alerts, []);
});

test('if the report comes much later, one message has what was held', async () => {
  const { check, run, taken, data } = setUp([['devices', 'tablet', night], ...tries(night)], {
    time: '12:00',
  });
  await run(morning);
  taken();
  await check(night - 5 * minute);
  await check(night + 5 * minute);
  assert.deepEqual(taken(), []);
  await check(nextMorning);
  const messages = taken();
  assert.equal(messages.length, 1);
  assert.match(messages[0]!, /tablet/);
  assert.match(messages[0]!, /203\.0\.113\.9/);
  assert.match(messages[0]!, /found during the quiet hours/);
  await check(nextMorning + 5 * minute);
  assert.deepEqual(taken(), []);
  assert.equal(loadAlerts(data).alerts.length, 2);
  assert.ok(loadAlerts(data).alerts.every(({ held }) => held === undefined));
});

test('without the morning report, what was held comes an hour later', async () => {
  const { check, run, taken, sentTo } = setUp([['devices', 'tablet', night]]);
  await run(morning);
  taken();
  await check(night + 5 * minute);
  await check(nextMorning + 55 * minute);
  assert.deepEqual(taken(), []);
  rmSync(sentTo, { recursive: true });
  writeFileSync(sentTo, 'a file in the way');
  await check(nextMorning + 60 * minute);
  rmSync(sentTo);
  await check(nextMorning + 65 * minute);
  assert.match(taken().join(), /tablet/, 'tried again');
});

test('the choice of what is urgent can be changed, and quiet hours switched off', async () => {
  const lines: Line[] = [
    ['forwards', '22', night],
    ['devices', 'tablet', night],
  ];
  for (const [quiet, expected] of [
    ['urgent: [devices]', ['tablet']],
    ['urgent: []', []],
    ['enabled: false', ['22', 'tablet']],
    ["from: '02:00', to: '05:00'", ['22', 'tablet']],
  ] as const) {
    const { check, run, taken } = setUp(lines, { quiet });
    await run(morning);
    taken();
    await check(night + 5 * minute);
    const text = taken().join();
    assert.deepEqual(
      [...text.matchAll(/^! (\S+)/gm)].map((match) => match[1]),
      expected,
      quiet,
    );
  }
});

test('quiet hours without a length are refused', () => {
  assert.throws(() => setUp([], { quiet: "from: '07:00'" }), /watch\.quiet\.to.*another time/);
});
