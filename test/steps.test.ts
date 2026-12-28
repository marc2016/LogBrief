import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rating } from '../src/claude.ts';
import { compare, emptyState, remember } from '../src/compare.ts';
import { ConfigError, parseConfig } from '../src/config.ts';
import { examples } from '../src/examples.ts';
import { alertMessage, draftReport, finishReport, renderText } from '../src/report.ts';
import { guides, stepTexts, targetOf } from '../src/steps.ts';
import type { QueryResult } from '../src/summary.ts';

const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: forwards
    title: Weiterleitungen
    logql: '{job="fw"}'
    labels: [proto, dpt, dst]
    steps: ipfire-forward
    count: [{ by: [proto, dpt, dst], title: Freigabe, new: alert }]
  - name: ips
    title: Angriffe
    logql: '{job="fw"}'
    labels: [signature]
    steps: ipfire-ips
claude: { language: de }
`);
const window = { start: 0, end: 86_400 };

function draft(...openings: string[][]) {
  const result = (rows: string[][]): QueryResult => ({
    name: 'forwards',
    window,
    total: rows.length,
    known: 0,
    counts: [
      {
        by: ['proto', 'dpt', 'dst'],
        entries: rows.map((values) => ({ values, count: 1 })),
        without: 0,
        truncated: false,
      },
    ],
  });
  const old = ['TCP', '443', '192.168.1.5'];
  const state = remember(emptyState(), [result([old])], 0);
  const ips: QueryResult = { name: 'ips', window, total: 1, known: 0, counts: [] };
  const results = [result([old, ...openings]), ips];
  const compared = results.map((one) => compare(one, state.queries[one.name], 0));
  return draftReport(config, window.end, window, compared, []);
}

const rating = (...steps: Rating['findings'][number]['steps'][]): Rating => ({
  status: 'attention',
  headline: 'x',
  summary: 'x',
  findings: steps.map((one, i) => ({
    severity: 'warning',
    title: `Hinweis ${i + 1}`,
    detail: '',
    action: '',
    steps: one,
  })),
});

const opening = ['TCP', '22', '192.168.1.9'];

test('a new opening comes with the rule to look for, also at once and without Claude', () => {
  const expected =
    /So prüfst du es in IPFire, Freigabe:\n1\. Öffne Firewall → Firewallregeln und suche die Regel zu 192\.168\.1\.9, Port 22 \(TCP\)\./;
  assert.match(renderText(finishReport(draft(opening), undefined)), expected);
  assert.match(renderText(alertMessage(config, draft(opening))), expected);
  assert.ok(!renderText(finishReport(draft(), undefined)).includes('IPFire'));
});

test('Claude can add instructions only for queries of the report, and each once', () => {
  const report = finishReport(
    draft(opening),
    rating('ipfire-forward', 'ipfire-ips', 'ipfire-ips', 'ipfire-device', undefined),
  );
  assert.deepEqual(
    report.rating!.findings.map(({ steps }) => steps),
    [undefined, 'ipfire-ips', undefined, undefined, undefined],
  );
  const text = renderText(report);
  assert.equal(text.split('So prüfst du es in IPFire').length, 3);
  assert.match(text, /in IPFire, Hinweis 2:\n1\. Öffne Protokolldateien/);
});

test('several things share their instructions, and many are not all named', () => {
  const steps = [1, 2, 3, 4, 5].map((port) => ({
    guide: 'ipfire-access' as const,
    target: targetOf({ proto: 'TCP', dpt: String(port) }),
  }));
  assert.match(
    stepTexts('en', steps)[0]!,
    /opens Port 1 \(TCP\); Port 2 \(TCP\); Port 3 \(TCP\) and 2 more on/,
  );
  assert.equal(targetOf({}), undefined);
  assert.deepEqual(stepTexts('de', []), []);
  assert.deepEqual(stepTexts('de', [{ guide: 'gone' as never }]), []);
});

test('all instructions exist in both languages and are used by the IPFire example', () => {
  for (const guide of guides)
    for (const language of ['de', 'en'] as const)
      assert.equal(stepTexts(language, [{ guide }]).length, 3, guide);
  const { queries } = parseConfig(examples().find(({ id }) => id === 'ipfire')!.text);
  assert.deepEqual(new Set(queries.flatMap(({ steps }) => steps ?? [])), new Set(guides));
  assert.throws(
    () => parseConfig(`source: { url: 'http://l' }\nqueries: [{ name: a, logql: '{}', steps: b }]`),
    ConfigError,
  );
});
