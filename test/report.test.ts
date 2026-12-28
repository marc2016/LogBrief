import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, emptyState, remember } from '../src/compare.ts';
import { parseConfig } from '../src/config.ts';
import {
  draftReport,
  failureReport,
  finishReport,
  originsOf,
  renderText,
  reportTitle,
  summaryForClaude,
} from '../src/report.ts';
import type { QueryResult } from '../src/summary.ts';
import { fine } from './helpers.ts';

const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: forwards
    title: Freigaben
    logql: '{job="fw"}'
    labels: [dpt, dst]
    count: [{ by: [dpt, dst], title: Freigabe von außen, new: alert, top: 2 }]
  - name: blocked
    title: Geblockt
    logql: '{job="fw"}'
    labels: [src]
    count: [{ by: [src], top: 2 }]
field_names: { dpt: Port, dst: Ziel, src: Quelle }
schedule: { timezone: Europe/Berlin }
claude: { language: de }
`);
const end = Date.UTC(2026, 0, 2, 6) / 1_000;
const window = { start: end - 86_400, end };

function result(name: string, by: string[], ...rows: [string[], number][]): QueryResult {
  return {
    name,
    window,
    total: rows.reduce((sum, [, count]) => sum + count, 0),
    known: 0,
    counts: [
      {
        by,
        entries: rows.map(([values, count]) => ({ values, count })),
        without: 0,
        truncated: false,
      },
    ],
  };
}

const before = [
  result('forwards', ['dpt', 'dst'], [['443', '192.168.1.5'], 90]),
  result('blocked', ['src'], [['203.0.113.1'], 1_000]),
];
const today = [
  result('forwards', ['dpt', 'dst'], [['443', '192.168.1.5'], 80], [['22', '192.168.1.9'], 1]),
  result('blocked', ['src'], [['203.0.113.1'], 1_200], [['203.0.113.2'], 30], [['203.0.113.3'], 4]),
];

function draft(results = today, previous = before) {
  const state = remember(emptyState(), previous, 0);
  const compared = results.map((one) => compare(one, state.queries[one.name], 0));
  return draftReport(config, end, window, compared, []);
}

test('a new opening is on top, even if Claude finds everything fine', () => {
  const report = finishReport(draft(), fine as never);
  assert.equal(report.status, 'attention');
  assert.equal(reportTitle(report), 'LogBrief: Bitte ansehen');
  assert.equal(
    renderText(report),
    `NEU: Freigabe von außen
! Port 22, Ziel 192.168.1.9 (1×)

Etwas Neues ist aufgetaucht

Nichts los.

Zahlen, 01.01., 07:00 – 02.01., 07:00

Freigaben: 81 (vorher: 90)
  Freigabe von außen
  - Port 443, Ziel 192.168.1.5 (80×)
  - Port 22, Ziel 192.168.1.9 (1×) [neu]

Geblockt: 1.234 (vorher: 1.000)
  Quelle
  - 203.0.113.1 (1.200×)
  - 203.0.113.2 (30×) [neu]
    und 1 weitere (1 neu)
`,
  );
});

test('a quiet day', () => {
  const report = finishReport(draft(before), fine as never);
  assert.equal(report.status, 'ok');
  assert.match(renderText(report), /^Alles ruhig\n\nNichts los\.\n\nNichts zu tun\.\n/);
});

test('the first run lists what exists instead of raising an alarm', () => {
  const report = finishReport(draft(today, []), fine as never);
  assert.equal(report.status, 'ok');
  assert.equal(report.alerts.length, 0);
  assert.match(
    renderText(report),
    /Erster Lauf, das gibt es bereits: Freigabe von außen\n- Port 443/,
  );
});

test('without Claude the numbers still arrive', () => {
  const report = finishReport(draft(before), { failed: 'Not logged in' });
  assert.equal(report.status, 'attention');
  const text = renderText(report);
  assert.match(text, /Bewertung durch Claude fehlt/);
  assert.match(text, /nicht bewerten: Not logged in/);
  assert.match(text, /Geblockt: 1\.000/);
  assert.equal(finishReport(draft(before), undefined).status, 'unrated');
});

test('Claude sees counts and what is new', () => {
  const summary = JSON.stringify(summaryForClaude(draft(), config));
  assert.match(summary, /"alerts":\[\{"what":"Freigabe von außen","Port":"22"/);
  assert.match(summary, /"previous_total":1000/);
  assert.ok(!summary.includes('203.0.113.3'), 'only what is shown');
});

test('private fields are in the report, but not in what Claude gets', () => {
  const secretive = structuredClone(config);
  secretive.queries[0]!.private = ['dst'];
  const [address] = today[0]!.counts[0]!.entries.map(({ values }) => values[1]!);
  assert.ok(JSON.stringify(summaryForClaude(draft(), config)).includes(address!));
  const summary = JSON.stringify(summaryForClaude(draft(), secretive));
  assert.ok(!summary.includes(address!));
  assert.match(summary, /"Port":"22"/);
});

test('counts that are cut off or never match are named as problems', () => {
  const [forwards, blocked] = structuredClone(today) as [QueryResult, QueryResult];
  forwards.counts[0]!.truncated = true;
  blocked.counts[0] = { by: ['src'], entries: [], without: 7, truncated: false };
  const { problems } = draft([forwards, blocked]);
  assert.match(problems[0]!, /Freigabe von außen“ hat zu viele/);
  assert.match(problems[1]!, /Keine Zeile hat die gesuchten Felder/);
});

test('says when no logs arrive', () => {
  const report = failureReport(config, end, window, 'empty', []);
  assert.equal(reportTitle(report), 'LogBrief: Kein Bericht möglich');
  assert.match(renderText(report), /^Es kommen keine Logs an/);
});

test('listed addresses that got through are named, however rare', () => {
  const visits = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: npm-visits
    title: Zugriffe
    logql: '{job="npm"}'
    labels: [host, client]
    count: [{ by: [client] }, { by: [host, client], top: 1 }]
  - name: npm-refused
    logql: '{job="npm"}'
    labels: [host, client]
    count: [{ by: [client] }]
field_names: { host: Dienst, client: Von }
claude: { language: de }
`);
  const rows: [string[], number][] = [
    [['cloud.example.org', '203.0.113.1'], 90],
    [['nas.example.org', '203.0.113.7'], 1],
  ];
  const clients = result('', ['client'], [['203.0.113.1'], 90], [['203.0.113.7'], 1]).counts;
  const found = [
    {
      ...result('npm-visits', ['host', 'client'], ...rows),
      counts: [...clients, ...result('', ['host', 'client'], ...rows).counts],
    },
    { ...result('npm-refused', ['client']), counts: clients },
  ];
  const compared = found.map((one) => compare(one, undefined, 0));
  const find = (address: string) => (address === '203.0.113.7' ? { listed: true } : undefined);
  const made = draftReport(visits, end, window, compared, [], find);
  assert.deepEqual(
    made.gotThrough!.map(({ title, fields }) => ({ title, fields })),
    [
      {
        title: 'Zugriffe',
        fields: [
          ['Dienst', 'nas.example.org'],
          ['Von', '203.0.113.7'],
        ],
      },
    ],
  );
  made.origins = originsOf(made, find);
  const report = finishReport(made, fine as never);
  assert.equal(report.status, 'ok');
  assert.match(
    renderText(report),
    /Durchgekommen trotz Angreiferliste: Zugriffe\n- Dienst nas\.example\.org, Von 203\.0\.113\.7 \[auf Angreiferliste\] \(1×\)/,
  );
  const summary = summaryForClaude(made, visits) as { reached_from_blocklist: unknown[] };
  assert.equal(summary.reached_from_blocklist.length, 1);
});

test('the text that is sent has no links from logs', () => {
  const link = result(
    'forwards',
    ['dpt', 'dst'],
    [['https://evil.example/login', 'www.evil.example'], 5],
  );
  const report = finishReport(draft([link, today[1]!]), fine as never);
  report.problems = ['http://loki:3100 does not answer'];
  report.certificates = [{ domains: ['www.evil.example'], failure: 'see https://evil.example' }];
  report.alerts[0]!.steps = { guide: 'ipfire-device', target: 'https://evil.example/device' };
  const text = renderText(report);
  for (const path of ['/login', '/device', '\n', ' does not']) assert.ok(text.includes(path));
  assert.match(text, /hxxps:\/\/evil\.example\/login/);
  assert.match(text, /www\[\.\]evil\.example/);
  assert.doesNotMatch(text, /https?:\/\/|www\./);
});
