import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseConfig, type Query, type Secrets } from '../src/config.ts';
import { LokiError } from '../src/loki.ts';
import { renderText, reportTitle } from '../src/report.ts';
import type { RunOptions } from '../src/run.ts';
import { missedWeek, serve } from '../src/serve.ts';
import { earlierTotals, listReports, readReport, saveReport } from '../src/storage.ts';
import { develop, runWeek } from '../src/week.ts';
import { answered, type FakeLoki, fakeClaude, fine, noSeries, temporary } from './helpers.ts';

const day = 86_400;
const now = Date.UTC(2026, 0, 12, 7) / 1_000; // A Monday.
const secrets: Secrets = {
  claude: { variable: 'ANTHROPIC_API_KEY', value: 'k' },
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};

/** The lines of each value for the last 14 days, the oldest first; null is a day without logs. */
type Days = (number | null)[];

/** A Loki with these values of the field `host`. */
function lokiWith(values: Record<string, Days>, asked: string[] = []): FakeLoki {
  return {
    ...noSeries,
    query: async (logql, time) => {
      asked.push(logql);
      assert.match(logql, /\[86400s\]/);
      // Before that it was as on the first day.
      const i = Math.max(0, 13 - Math.round((now - time) / day));
      const rows = Object.entries(values).flatMap(([host, days]) =>
        days[i] ? [{ labels: { host }, value: days[i] }] : [],
      );
      if (logql.startsWith('topk')) return rows;
      return [{ labels: {}, value: rows.reduce((sum, { value }) => sum + value, 0) }];
    },
  };
}

function setUp(more = '', count = '{ by: [host], title: Dienst }') {
  const directory = temporary();
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - { name: errors, title: Fehler, logql: '{job="x"}', labels: [host], count: [${count}] }
storage: { directory: ${join(directory, 'data')} }
origin: { enabled: false }
own: { detect: false }
delivery: { file: { directory: ${join(directory, 'sent')} } }
${more || 'claude: { language: de, enabled: false }'}`);
  const claude = fakeClaude(answered(fine));
  const options = (loki: FakeLoki): RunOptions => ({
    config,
    secrets,
    loki,
    now,
    log: () => {},
    claudeCommand: claude.command,
    deliveryWaits: [],
  });
  return { directory, config, claude, options };
}

const same = (count: number | null, days = 7): Days => new Array<number | null>(days).fill(count);

test('tells growth from chance and single peaks', () => {
  const flat = [100, 104, 98, 101, 97, 103, 99];
  assert.deepEqual(develop(flat, flat), { perDay: 702 / 7, before: 702 / 7 });
  const rising = develop([20, 26, 31, 38, 45, 52, 60], [18, 20, 19, 21, 20, 19, 20]);
  assert.equal(rising.trend, 'more');
  assert.equal(rising.steady, 'up');
  assert.equal(develop([60, 52, 45, 38, 31, 26, 20], []).steady, 'down');
  assert.equal(develop([20, 21, 19, 300, 20, 18, 22], []).steady, undefined);
  assert.equal(develop([20, 21, 22, 23, 24, 25, 26], []).steady, undefined, 'too little');
  assert.equal(develop([1, 0, 2, 1, 0, 1, 0], [0, 1, 0, 0, 1, 0, 0]).trend, undefined);
  assert.equal(develop(flat, same(400) as number[]).trend, 'less');
});

test('a week with a slow rise and a new value', async () => {
  const { directory, config, options } = setUp();
  const asked: string[] = [];
  const { report, arrived } = await runWeek(
    options(
      lokiWith(
        {
          cloud: [...same(20), 20, 26, 31, 38, 45, 52, 60],
          mail: same(1_000, 14),
          wiki: [...same(null), ...same(10)],
        },
        asked,
      ),
    ),
  );
  assert.equal(arrived, true);
  assert.equal(reportTitle(report), 'LogBrief, Wochenbericht: Ohne Bewertung');
  assert.equal(
    renderText(report).replaceAll('\u00a0', ' '),
    `Mehr geworden: Fehler

Zahlen, 05.01., 07:00 – 12.01., 07:00

Fehler: 7.342 (1.049 je Tag, Woche davor: 1.020, +3 %)
  Mehr geworden: Dienst
  - host cloud (39 je Tag, Woche davor: 20, +94 %, steigt über die Woche)
  - host wiki (10 je Tag, Woche davor: 0) [neu]
`,
  );
  assert.equal(asked.length, 15 + 14 * 2);
  // It is kept and sent beside a daily one of the same minute, and changes nothing for it.
  assert.deepEqual(listReports(config.storage.directory), ['2026-01-12_0700_week']);
  assert.deepEqual(readdirSync(join(directory, 'sent')), ['2026-01-12_0700_week.txt']);
  assert.ok(!existsSync(join(config.storage.directory, 'state.json')));
});

test('days without logs are left out, and so is what they cut off', async () => {
  const { options } = setUp();
  const days = [null, null, null, 3, 100, 100, 100, 100, 100, null, 5, 100, 100, 100];
  const { report } = await runWeek(options(lokiWith({ cloud: days })));
  const { week, total } = report.sections[0]!;
  assert.equal(week!.perDay, 100);
  assert.equal(week!.before, 100);
  assert.equal(total, 505);
  assert.deepEqual(
    week!.days.map(({ count }) => count ?? null),
    days,
  );
  assert.equal(report.note, undefined);
});

test('without enough of the week before there is no comparison, and the report says so', async () => {
  const { options } = setUp();
  const { report } = await runWeek(options(lokiWith({ cloud: [...same(null), ...same(50)] })));
  assert.equal(report.sections[0]!.week!.before, undefined);
  assert.deepEqual(report.sections[0]!.counts[0]!.entries, []);
  assert.match(report.note!, /keinen Vergleich/);
  assert.equal(report.headline, 'Nichts ist deutlich mehr geworden');
});

test('on the first day, that day is the average', async () => {
  const { options } = setUp();
  const { report } = await runWeek(options(lokiWith({ cloud: [...same(null, 13), 40] })));
  assert.equal(report.sections[0]!.week!.perDay, 40);
  assert.match(report.note!, /weniger als drei Tage/);
});

test('new values of ignored counts are not listed, but older ones that rise are', async () => {
  const { options } = setUp('', '{ by: [host], new: ignore }');
  const loki = lokiWith({
    cloud: [...same(20), ...same(50)],
    scanner: [...same(null), ...same(500)],
  });
  const [count] = (await runWeek(options(loki))).report.sections[0]!.counts;
  assert.deepEqual(
    count!.entries.map(({ fields }) => fields[0]![1]),
    ['cloud'],
  );
});

test('what a list that was cut off lacks is no rise', async () => {
  const { config, options } = setUp();
  config.source.max_series = 2;
  // Loki gives only the two most frequent values, so b is missing in the week before.
  const loki = lokiWith({
    a: same(100, 14),
    b: [...same(null), ...same(60)],
    c: [...same(60), ...same(null)],
  });
  const { report } = await runWeek(options(loki));
  assert.deepEqual(report.sections[0]!.counts[0]!.entries, []);
});

test('Claude gets the development without addresses, and its failure leaves the numbers', async () => {
  const { claude, options } = setUp('claude: { language: de }');
  const loki = lokiWith({ '192.168.1.5': [...same(20), ...same(50)] });
  const { report } = await runWeek(options(loki));
  assert.equal(report.headline, 'Alles ruhig');
  const { input } = claude.calls()[0]!;
  assert.match(input, /"weekly": true/);
  assert.match(input, /"average_per_day": 50,\s+"week_before_per_day": 20/);
  assert.ok(!input.includes('192.168.1.5'));

  const failing = options(loki);
  failing.claudeCommand = '/nowhere';
  const without = (await runWeek(failing)).report;
  assert.equal(without.sections[0]!.total, 350);
  assert.equal(without.problems.length, 1);
});

test('what is not for Claude stays out of the weekly summary as well', async () => {
  const loki = lokiWith({ hunter2: [...same(20), ...same(50)] });
  const inputOf = async (change: (query: Query) => void) => {
    const { config, claude, options } = setUp('claude: { language: de }');
    change(config.queries[0]!);
    const { report } = await runWeek(options(loki));
    assert.deepEqual(report.sections[0]!.counts[0]!.entries[0]!.fields, [['host', 'hunter2']]);
    return claude.calls()[0]!.input;
  };
  const hidden = await inputOf((query) => (query.private = ['host']));
  assert.match(hidden, /"average_per_day": 50/);
  assert.ok(!hidden.includes('hunter2'));
  const without = await inputOf((query) => (query.claude = false));
  assert.ok(!/hunter2|Fehler/.test(without));
});

test('no logs or no Loki is a failed weekly report', async () => {
  const { options } = setUp();
  const empty = (await runWeek(options(lokiWith({})))).report;
  assert.deepEqual([empty.kind, empty.status], ['week', 'failed']);
  const dead: FakeLoki = { ...noSeries, query: () => Promise.reject(new LokiError('gone')) };
  assert.deepEqual((await runWeek(options(dead))).report.problems, ['gone']);
});

test('weekly reports take no part in the comparison of daily ones', async () => {
  const { config, options } = setUp();
  const { report } = await runWeek(options(lokiWith({ cloud: same(5, 14) })));
  const daily = { ...report, kind: undefined, created: now + day };
  assert.deepEqual(earlierTotals(config.storage.directory, daily)(daily.sections[0]!), []);
});

/** The runs of ten days from a Friday at noon on. */
async function tenDays(more: string, prepare: (directory: string) => Promise<void> | void) {
  const { config, options } = setUp(more);
  const { report } = await runWeek({ ...options(lokiWith({ a: same(5, 14) })), dryRun: true });
  await prepare(config.storage.directory);
  let time = now - 3 * day + 5 * 3_600;
  const start = time;
  const ran: string[] = [];
  const stop = new AbortController();
  const run = (kind: string) => async (at: number) => {
    ran.push(`${kind} ${new Date(at * 1_000).toISOString().slice(5, 16)}`);
    return { report, arrived: !(kind === 'week' && ran.at(-2)?.startsWith('day')) };
  };
  await serve({
    config,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
      if (time > start + 10 * day) stop.abort();
    },
    run: run('day'),
    runWeek: run('week'),
  });
  return ran;
}

test('the weekly report follows the daily one, and is repeated by itself', async () => {
  const ran = await tenDays('', () => {});
  assert.equal(ran.filter((one) => one.startsWith('day')).length, 10);
  assert.deepEqual(ran.slice(2, 5), ['day 01-12T07:00', 'week 01-12T07:00', 'week 01-12T07:15']);
  assert.equal(ran[5], 'day 01-13T07:00');
  assert.equal(ran.filter((one) => one.startsWith('week')).length, 4);
});

test('it can be on another day, or off', async () => {
  const sunday = await tenDays('schedule: { weekly: sunday }', () => {});
  assert.deepEqual(sunday.slice(1, 3), ['day 01-11T07:00', 'week 01-11T07:00']);
  const off = await tenDays('schedule: { weekly: off }', () => {});
  assert.ok(off.every((one) => one.startsWith('day')));
});

test('a missed weekly report is made up for, but not before the first one', async () => {
  const { config, options } = setUp();
  const { directory } = config.storage;
  assert.equal(missedWeek(config, now + day), false);
  await runWeek(options(lokiWith({ a: same(5, 14) })));
  assert.equal(missedWeek(config, now + 6 * day), false);
  assert.equal(missedWeek(config, now + 7 * day), true);
  const [name] = listReports(directory);
  const last = readReport(directory, name!)!;
  const ran = await tenDays('', (other) => saveReport(other, { ...last, created: now - 14 * day }));
  assert.equal(ran[0], 'week 01-09T12:00');
});
