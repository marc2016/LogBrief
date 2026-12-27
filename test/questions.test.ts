import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseConfig } from '../src/config.ts';
import type { LokiGroups } from '../src/loki.ts';
import { askedLately, type AskOptions, Questions } from '../src/questions.ts';
import type { Report } from '../src/report.ts';
import { loadQuestions, removeOldReports, saveQuestions, saveReport } from '../src/storage.ts';
import { answered, fakeClaude, temporary } from './helpers.ts';

const hour = 3_600;
const created = Date.UTC(2026, 0, 2, 6, 20) / 1_000;
const name = '2026-01-02_0720';
const window = { start: created - 24 * hour, end: created };
const three = Date.UTC(2026, 0, 2, 3) / 1_000; // The end of the hour that begins at 3:00 in Berlin.

const report: Report = {
  version: 1,
  created,
  language: 'de',
  timezone: 'Europe/Berlin',
  window,
  status: 'ok',
  headline: 'Alles ruhig',
  alerts: [],
  baseline: [],
  problems: [],
  sections: ['blocked', 'gone'].map((one) => ({
    name: one,
    title: one,
    window,
    total: 40,
    known: 0,
    counts: [
      {
        title: 'Quelle',
        entries: [{ fields: [['Quelle', '203.0.113.7']], count: 40, isNew: false }],
        different: 1,
        otherNew: 0,
      },
    ],
  })),
};

function setUp(claude: ReturnType<typeof fakeClaude>, more: Partial<AskOptions> = {}) {
  const directory = temporary();
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: blocked
    logql: '{job="fw"}'
    parse: { regex: 'SRC=(?P<src>\\S+) DPT=(?P<port>\\d+)' }
    count: [{ by: [src, port], title: Versuche }]
known: [{ label: NAS, match: { src: 192.168.1.5 } }]
field_names: { src: Quelle }
schedule: { timezone: Europe/Berlin }
claude: { language: de }
storage: { directory: ${directory} }
`);
  saveReport(directory, report);
  const asked: string[] = [];
  const loki: LokiGroups = {
    groups: async (logql, start, end, step) => {
      asked.push(`${logql} ${start} ${end} ${step}`);
      return logql.startsWith('topk')
        ? [
            { labels: { src: '203.0.113.7', port: '22' }, points: [[three, 30]] },
            { labels: { src: '203.0.113.9', port: '@/etc/passwd' }, points: [[three, 40]] },
          ]
        : [{ labels: {}, points: [[three, 70]] }];
    },
  };
  const options: AskOptions = {
    config,
    secret: { variable: 'ANTHROPIC_API_KEY', value: 'k' },
    loki,
    name,
    report,
    question: 'Was war um drei mit 203.0.113.9?',
    now: created + 60,
    log: () => {},
    claudeCommand: claude.command,
    ...more,
  };
  const questions = new Questions();
  const ask = async (changed: Partial<AskOptions> = {}) => {
    const started = questions.ask({ ...options, ...changed });
    while (questions.open) await new Promise((resolve) => setTimeout(resolve, 20));
    return started;
  };
  return { directory, asked, questions, options, ask };
}

test('Claude gets counts by the hour, without addresses, and the answer has them', async () => {
  const claude = fakeClaude(answered({ paragraphs: ['EXT-2 war es.', 'http://evil.example'] }));
  const { directory, asked, ask } = setUp(claude);
  assert.ok(await ask());
  assert.deepEqual(loadQuestions(directory, name), [
    {
      asked: created + 60,
      question: 'Was war um drei mit 203.0.113.9?',
      answer: ['203.0.113.9 war es.', 'hxxp://evil.example'],
    },
  ]);

  // Full hours, and known devices are left out as in the report.
  assert.equal(asked.length, 2);
  const end = Date.UTC(2026, 0, 2, 7) / 1_000;
  for (const one of asked) {
    assert.ok(one.endsWith(` ${end - 24 * hour} ${end} ${hour}`), one);
    assert.match(one, /src != ip\("192\.168\.1\.5"\)/);
  }

  const { input, args } = claude.calls()[0]!;
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(!/203\.0\.113|@/.test(input));
  const data = JSON.parse(/<data>\n(.*)\n<\/data>/.exec(input)![1]!);
  assert.deepEqual(data.over_time[0].sections, [
    {
      from: '2026-01-02 03:00',
      to: '2026-01-02 04:00',
      lines: 70,
      top: {
        Versuche: [
          ['EXT-2', '@/etc/passwd', 40],
          ['EXT-1', '22', 30],
        ],
      },
    },
  ]);
  assert.deepEqual(data.over_time_missing, ['gone']);
  assert.match(input, /<question>\n"Was war um drei mit EXT-2\?"\n<\/question>/);
});

test('a further question comes with those before it', async () => {
  const claude = fakeClaude(answered({ paragraphs: ['Ein Scan von 203.0.113.9.'] }));
  const { directory, ask } = setUp(claude);
  await ask();
  await ask({ question: 'Und um vier?' });
  const { input } = claude.calls()[1]!;
  assert.match(
    input,
    /"earlier":\[\{"question":"Was war um drei mit EXT-2\?","answer":\["Ein Scan/,
  );
  assert.equal(loadQuestions(directory, name).length, 2);
});

test('without Loki the summary has to do, and without Claude the reason is kept', async () => {
  const claude = fakeClaude(answered({ paragraphs: ['Das sagen die Zahlen nicht.'] }));
  const broken = { groups: () => Promise.reject(new Error('Loki cannot be reached')) };
  const { directory, ask } = setUp(claude, { loki: broken });
  await ask();
  assert.match(
    claude.calls()[0]!.input,
    /"over_time":\[\],"over_time_missing":\["gone","blocked"\]/,
  );
  await ask({ claudeCommand: '/nope/claude' });
  const [first, second] = loadQuestions(directory, name);
  assert.ok(first!.answer);
  assert.match(second!.failed!, /cannot be started/);
});

test('one question at a time, and only so many within 24 hours', async () => {
  const claude = fakeClaude(answered({ paragraphs: ['x'] }));
  const { directory, questions, options, ask } = setUp(claude);
  assert.ok(!(await ask({ question: ' \n ' })));
  const old = { asked: options.now - 86_400, question: 'x', answer: ['x'] };
  const { questions_per_day: limit } = options.config.claude;
  saveQuestions(directory, name, [
    old,
    ...Array.from({ length: limit - 1 }, () => ({ ...old, asked: options.now - 60 })),
  ]);
  assert.equal(askedLately(directory, options.now), limit - 1);
  assert.ok(questions.ask(options));
  assert.ok(!questions.ask(options), 'another one is open');
  while (questions.open) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!(await ask()), 'the limit is reached');
  assert.equal(claude.calls().length, 1);
});

test('questions go together with their report', async () => {
  const { directory, ask } = setUp(fakeClaude(answered({ paragraphs: ['x'] })));
  await ask();
  const file = join(directory, 'questions', `${name}.json`);
  assert.ok(existsSync(file));
  removeOldReports(directory, created + 100 * 86_400, 90);
  assert.ok(!existsSync(file));
});

test('what Claude does not get for the report, it does not get for a question', async () => {
  const claude = fakeClaude(
    answered({ paragraphs: ['NAME-1 kam von EXT-2.'] }),
    answered({ paragraphs: ['Mehr nicht.'] }),
  );
  const { directory, asked, ask, options } = setUp(claude);
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: logins
    logql: '{job="logins"}'
    parse: { regex: 'user (?P<user>\\S+) from (?P<src>\\S+)' }
    private: [user]
    count: [{ by: [user, src], title: Wer }]
  - { name: devices, logql: '{job="dhcp"}', labels: [device], claude: false, count: [{ by: [device] }] }
field_names: { user: Benutzer, device: Name }
privacy: { replace: all }
storage: { directory: ${directory} }
`);
  const entry = (fields: [string, string][]) => ({ fields, count: 3, isNew: true });
  const user = entry([['Benutzer', 'hunter2']]);
  const device = entry([['Name', 'Annas Handy']]);
  const count = { title: 'Wer', different: 1, otherNew: 0 };
  const section = { window, total: 3, known: 0 };
  const secretive: Report = {
    ...report,
    headline: 'hunter2 fällt auf',
    alerts: [
      { title: 'Gerät', query: 'devices', ...device },
      { title: 'Alt', ...device },
    ],
    sections: [
      { name: 'logins', title: 'Logins', ...section, counts: [{ ...count, entries: [user] }] },
      { name: 'devices', title: 'Geräte', ...section, counts: [{ ...count, entries: [device] }] },
      { name: 'gone', title: 'Weg', ...section, counts: [{ ...count, entries: [device] }] },
    ],
  };
  const loki: LokiGroups = {
    groups: async (logql) => {
      asked.push(logql);
      return logql.startsWith('topk')
        ? [{ labels: { user: 'other-secret', src: '203.0.113.7' }, points: [[three, 3]] }]
        : [{ labels: {}, points: [[three, 3]] }];
    },
  };
  assert.ok(await ask({ ...options, config, report: secretive, loki }));
  assert.ok(await ask({ ...options, config, report: secretive, loki, question: 'Und hunter2?' }));
  assert.ok(asked.every((logql) => logql.includes('logins')));
  const [first] = loadQuestions(directory, name);
  const [value] = first!.names!;
  assert.match(first!.answer![0]!, new RegExp(`^${value} kam von`));
  assert.equal(claude.calls().length, 2);
  for (const { input } of claude.calls()) {
    assert.doesNotMatch(input, /hunter2|other-secret|Annas|203\.0\.113/);
    assert.match(input, /NAME-1/);
  }
  assert.match(claude.calls()[1]!.input, /"answer":\["NAME-1 kam von/);
});
