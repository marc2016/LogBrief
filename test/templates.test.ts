import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { ConfigError, fieldName, parseConfig } from '../src/config.ts';
import { exampleTitles, examples } from '../src/examples.ts';
import { runOnce } from '../src/run.ts';
import { Settings } from '../src/settings.ts';
import { english, saveTemplates, sourceOf, unknownTemplates } from '../src/templates.ts';
import { createHandler } from '../src/web.ts';
import { type FakeLoki, noSeries, temporary } from './helpers.ts';

const env = { CLAUDE_CODE_OAUTH_TOKEN: 'x', WEB_PASSWORD: 'web-password' };
const now = 1_800_000_000;
const ipfire = examples().find(({ id }) => id === 'ipfire')!;
/** The queries of the example as somebody would paste them. */
const pasted = ipfire.text.slice(ipfire.text.indexOf('queries:'), ipfire.text.indexOf('schedule:'));

function settingsWith(more = '', language = 'de') {
  const directory = temporary();
  const path = join(directory, 'config.yaml');
  writeFileSync(
    path,
    `source: { url: 'http://loki:3100' }
claude: { language: ${language}, hints: Eigener Hinweis }
storage: { directory: ${directory} }
web: {}
${more}`,
  );
  return { directory, path, open: () => new Settings(path, env) };
}

/** A Loki that has lines for sources with one of these texts, and keeps what it was asked. */
function lokiWith(...sources: string[]): FakeLoki & { asked: string[] } {
  const asked: string[] = [];
  return {
    ...noSeries,
    asked,
    query: async (logql) => {
      asked.push(logql);
      return sources.some((one) => logql.includes(one)) ? [{ labels: {}, value: 5 }] : [];
    },
  };
}

const namesOf = ({ config }: Settings) => config.queries.map(({ name }) => name);
const ipfireNames = parseConfig(ipfire.text).queries.map(({ name }) => name);

test('every example is a template or needs adapting, and has English texts', () => {
  const folders = readdirSync(new URL('../examples', import.meta.url));
  for (const folder of folders)
    assert.ok(folder === 'generic' || Object.hasOwn(exampleTitles, folder), folder);
  const names = examples().flatMap(({ id, text }) => {
    const { queries, field_names: fields, claude } = parseConfig(text);
    assert.equal(claude.language, 'de');
    const texts = queries.flatMap(({ title, count }) => [title, ...count.map((one) => one.title)]);
    for (const one of [...texts, ...Object.values(fields)])
      assert.ok(one === undefined || english[one], `${id}: ${one}`);
    return [id, ...queries.map(({ name }) => name)];
  });
  assert.equal(new Set(names).size, names.length, 'a name is used twice');
});

test('the source of a query is its labels', () => {
  assert.equal(sourceOf('{job="a", f=~".*/x-.*"} |= "}"'), '{job="a", f=~".*/x-.*"}');
  assert.equal(sourceOf('{a="}\\"", b=`}`} | json'), '{a="}\\"", b=`}`}');
});

test('templates are used once Loki has their logs, and stay after a restart', async () => {
  const { open } = settingsWith();
  const settings = open();
  let changes = 0;
  settings.onChange = () => changes++;
  assert.deepEqual(namesOf(settings), []);
  const loki = lokiWith('job="ipfire"');
  const added = await settings.findTemplates(loki, now);
  assert.equal(added.length, ipfireNames.length);
  assert.ok(
    loki.asked.every((logql) => logql.endsWith('[604800s]))')),
    loki.asked[0],
  );
  assert.deepEqual(namesOf(settings), ipfireNames);
  assert.equal(changes, 1);
  // The hint is for Claude, but does not become a setting of the person.
  assert.match(settings.config.claude.hints, /^Eigener Hinweis\nDie Logs stammen von einer IPFire/);
  assert.equal(settings.text({ path: 'claude.hints', kind: 'area' }), 'Eigener Hinweis');

  assert.deepEqual(await settings.findTemplates(lokiWith(), now + 3_600), []);
  assert.deepEqual(namesOf(open()), ipfireNames);
  assert.equal(changes, 1);
});

test('only the queries whose source has lines are used', async () => {
  const settings = settingsWith().open();
  await settings.findTemplates(lokiWith('/proxy-host-'), now);
  assert.deepEqual(namesOf(settings), ['npm-visits', 'npm-refused']);
});

test('pasted queries count once, and an update replaces unchanged copies', async () => {
  const { directory, open } = settingsWith(pasted);
  const settings = open();
  assert.deepEqual(namesOf(settings), ipfireNames);
  await settings.findTemplates(lokiWith('job="ipfire"'), now);
  assert.deepEqual(namesOf(settings), ipfireNames);
  assert.deepEqual([...new Set(settings.templates[0]!.queries.map(({ use }) => use))], ['copy']);

  // An older version of LogBrief brought another query of that name, which was pasted.
  const state = JSON.parse(readFileSync(join(directory, 'templates.json'), 'utf8'));
  const older = settingsWith(
    'queries:\n  - { name: forwards, logql: \'{job="ipfire"} |= "OLD"\', title: Alt }',
  );
  const own = older.open();
  assert.deepEqual(
    own.config.queries.map(({ title }) => title),
    ['Alt'],
  );
  const print = createHash('sha256')
    .update('{"logql":"{job=\\"ipfire\\"} |= \\"OLD\\"","name":"forwards","title":"Alt"}')
    .digest('hex')
    .slice(0, 16);
  saveTemplates(older.directory, { ...state, found: {}, shipped: [print] });
  const [updated] = older.open().config.queries;
  assert.equal(updated!.title, 'Weiterleitungen von außen');
});

test('a changed query stays as it is, also under another name', async () => {
  const { logql } = parseConfig(ipfire.text).queries[2]!;
  const settings = settingsWith(`queries:
  - { name: forwards, title: Meine, logql: '{job="ipfire"} |= "MINE"' }
  - { name: mine, logql: ${JSON.stringify(logql)} }`).open();
  await settings.findTemplates(lokiWith('job="ipfire"'), now);
  assert.equal(settings.config.queries[0]!.title, 'Meine');
  assert.deepEqual(
    namesOf(settings).sort(),
    ['mine', ...ipfireNames.filter((name) => name !== 'blocked')].sort(),
  );
});

test('queries can be switched off or kept from Claude, copies as well', async () => {
  for (const more of ['', pasted]) {
    const { open } = settingsWith(
      `templates: { off: [firewall-access], without_claude: [forwards] }\n${more}`,
    );
    const settings = open();
    await settings.findTemplates(lokiWith('job="ipfire"'), now);
    assert.deepEqual(
      namesOf(settings),
      ipfireNames.filter((name) => name !== 'firewall-access'),
    );
    const claude = Object.fromEntries(settings.config.queries.map((one) => [one.name, one.claude]));
    assert.equal(claude.forwards, false);
    assert.equal(claude.devices, false);
    assert.equal(claude.blocked, true);
  }
  const settings = settingsWith('templates: { off: [ipfire, nope] }').open();
  await settings.findTemplates(lokiWith('job="ipfire"'), now);
  assert.deepEqual(namesOf(settings), []);
  assert.equal(settings.config.claude.hints, 'Eigener Hinweis');
  assert.deepEqual(unknownTemplates(settings.config), ['nope']);
});

test('without templates, Loki is not asked, and own queries are needed', async () => {
  const settings = settingsWith(`templates: { detect: false }\n${pasted}`).open();
  const loki = lokiWith('job');
  await settings.findTemplates(loki, now);
  assert.deepEqual(loki.asked, []);
  assert.deepEqual(namesOf(settings), ipfireNames);
  assert.throws(() => settingsWith('templates: { detect: false }').open(), ConfigError);
});

test('fields are called as in their template, or as somebody chose', async () => {
  // The name of host was only copied from the template of the proxy.
  const settings = settingsWith('field_names: { host: Dienst, src: Herkunft }', 'en').open();
  await settings.findTemplates(lokiWith('job="ipfire"'), now);
  const query = settings.config.queries[0]!;
  assert.equal(query.title, 'Forwardings from the outside');
  assert.equal(fieldName(settings.config, query, 'src'), 'Herkunft');
  assert.equal(fieldName(settings.config, query, 'dst'), 'Destination');
  assert.equal(query.fieldNames!.host, undefined);
});

test('known entries may name a template that is not used yet', () => {
  const known = (name: string) =>
    settingsWith(`known: [{ label: TV, match: { src: 192.168.1.50 }, queries: [${name}] }]`).open();
  assert.equal(known('blocked-inside').config.known.length, 1);
  assert.throws(() => known('nope'), /there is no query "nope"/);
});

test('without any query, the report says so', async () => {
  const { config, secrets } = settingsWith().open();
  const log = () => {};
  const { report } = await runOnce({ config, secrets, loki: lokiWith(), now, dryRun: true, log });
  assert.equal(report.status, 'failed');
  assert.match(report.problems.join(), /noch nichts zu zählen/);
});

async function browser(context: TestContext, settings: Settings, loki: FakeLoki) {
  const lines = { lines: async () => [] };
  const handler = () =>
    createHandler({ settings, loki: { ...loki, ...lines, ...noSeries, query: loki.query } });
  let current = handler();
  settings.onChange = () => (current = handler());
  const server = createServer((request, response) => current(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = { authorization: `Basic ${Buffer.from(':web-password').toString('base64')}` };
  const get = async (path: string) => (await fetch(url + path, { headers: login })).text();
  const token = /name="token" value="([^"]+)"/.exec(await get('/settings/queries'))![1]!;
  const post = (path: string, fields: [string, string][]) =>
    fetch(url + path, {
      method: 'POST',
      headers: { ...login, origin: url },
      body: new URLSearchParams([['token', token], ...fields]),
      redirect: 'manual',
    });
  return { get, post };
}

test('the page finds logs, shows the queries and changes what they are for', async (context) => {
  const { open } = settingsWith();
  const settings = open();
  const { get, post } = await browser(context, settings, lokiWith('job="ipfire"'));
  assert.match(await get('/logs'), /noch nichts zu zählen/);
  const shown: [string, string][] = examples().flatMap(({ id }): [string, string][] => [
    ['templates.shown', id],
    [`templates.on.${id}`, 'true'],
  ]);
  const answer = await post('/settings/queries/search', [['templates.detect', 'true'], ...shown]);
  assert.equal(answer.status, 200);
  assert.match(await answer.text(), /Gefunden und eingerichtet: Weiterleitungen von außen/);
  const page = await get('/settings/queries');
  assert.match(page, /name="templates\.use\.forwards"/);
  assert.match(page, /Keine Logs in den letzten sieben Tagen: Nginx Proxy Manager/);
  assert.deepEqual(settings.changed, []);

  const saved = await post('/settings/queries', [
    ['templates.detect', 'true'],
    ...shown,
    ['templates.use.forwards', 'report'],
    ['templates.use.blocked', 'off'],
    ['queries', ''],
  ]);
  assert.equal(saved.status, 303);
  const { off, without_claude: withoutClaude } = open().config.templates;
  assert.deepEqual([off, withoutClaude], [['blocked'], ['forwards']]);
  assert.ok(!namesOf(open()).includes('blocked'));
  assert.match(await get('/settings/queries'), /value="off"\s+selected/);

  await post('/settings/queries', [['templates.detect', 'true'], ...shown.slice(0, 1)]);
  assert.ok(open().config.templates.off.includes('ipfire'));
  assert.deepEqual(namesOf(open()), []);
});

test('the page says when Loki cannot be asked', async (context) => {
  const loki = { ...noSeries, query: () => Promise.reject(new Error('Loki is <away>')) };
  const { post } = await browser(context, settingsWith().open(), loki);
  const answer = await post('/settings/queries/search', [
    ['templates.detect', 'true'],
    ['templates.shown', 'ipfire'],
    ['templates.on.ipfire', 'true'],
  ]);
  assert.match(await answer.text(), /Loki is &lt;away&gt;/);
});
