import assert from 'node:assert/strict';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { ConfigError, secretNames } from '../src/config.ts';
import { groupsOf, sectionNames, Settings } from '../src/settings.ts';
import { saveReport } from '../src/storage.ts';
import { texts } from '../src/texts.ts';
import { createHandler } from '../src/web.ts';
import { pictures, temporary, noSeries } from './helpers.ts';

const password = 'web-password';
const login = { authorization: `Basic ${Buffer.from(`:${password}`).toString('base64')}` };
const pushover = { PUSHOVER_TOKEN: 'a'.repeat(30), PUSHOVER_USER: 'u'.repeat(30) };

function files(more = '') {
  const directory = temporary();
  const path = join(directory, 'config.yaml');
  writeFileSync(
    path,
    `
source: { url: 'http://loki:3100', heartbeat: '{job="fw"}' }
queries:
  # What the firewall blocks
  - { name: blocked, logql: '{job="fw"}', parse: { regex: 'SRC=(?P<src>\\S+)' } }
schedule: { time: '07:00', timezone: Europe/Berlin }
claude: { language: de }
storage: { directory: ${directory} }
web: {}
${more}`,
  );
  return { path, kept: join(directory, 'settings.json') };
}

const defaults = { CLAUDE_CODE_OAUTH_TOKEN: 'oauth-secret', WEB_PASSWORD: password };
const form = (fields: Record<string, string>) => new URLSearchParams(fields);

function problems(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof ConfigError, String(error));
    return error.problems.join('\n');
  }
  assert.fail('no error');
}

test('a setting goes before the file, also after a restart, and only differences are kept', () => {
  const { path, kept } = files();
  const settings = new Settings(path, defaults);
  let changes = 0;
  settings.onChange = () => changes++;
  settings.save('schedule', form({ 'schedule.time': '06:30', 'schedule.period': '24h' }));
  assert.equal(settings.config.schedule.time, '06:30');
  assert.equal(changes, 1);
  assert.deepEqual(settings.changed, ['schedule.time']);
  assert.equal(statSync(kept).mode & 0o777, 0o600);
  assert.equal(new Settings(path, defaults).config.schedule.time, '06:30');

  settings.save('schedule', form({ 'schedule.time': '07:00' }));
  assert.deepEqual(settings.changed, []);
  settings.save('schedule', form({ 'schedule.time': '05:00' }));
  settings.reset('schedule');
  assert.equal(settings.config.schedule.time, '07:00');
});

test('a mistake saves nothing', () => {
  const { path, kept } = files();
  const settings = new Settings(path, defaults);
  const wrong = (section: Parameters<Settings['save']>[0], fields: Record<string, string>) =>
    problems(() => settings.save(section, form(fields)));
  assert.match(
    wrong('schedule', { 'schedule.time': '25:00' }),
    /^schedule\.time \(web interface\)/,
  );
  assert.match(wrong('schedule', { 'storage.keep_days': 'x' }), /^storage\.keep_days/);
  assert.match(wrong('queries', { queries: '- name: a\n  logql: x\n  nope: 1' }), /line 1\).*nope/);
  assert.match(wrong('queries', { queries: 'a: [' }), /^queries \(web interface\): /);
  assert.match(
    wrong('queries', { queries: '', 'templates.shown': 'ipfire' }),
    /^queries.*is missing, and templates.detect is off/,
  );
  assert.match(wrong('delivery', { 'delivery.pushover': 'true' }), /PUSHOVER_TOKEN is missing/);
  assert.ok(!existsSync(kept));
  assert.equal(settings.config.schedule.time, '07:00');
});

test('a stored setting that no longer fits stops the start', () => {
  const { path, kept } = files();
  writeFileSync(kept, JSON.stringify({ version: 1, values: { 'privacy.replace': 'nope' } }));
  assert.match(
    problems(() => new Settings(path, defaults)),
    /privacy\.replace \(web interface\)/,
  );
  writeFileSync(kept, JSON.stringify({ version: 1, secrets: { NODE_OPTIONS: 'x' } }));
  assert.match(
    problems(() => new Settings(path, defaults)),
    /NODE_OPTIONS/,
  );
  writeFileSync(kept, '{');
  assert.match(
    problems(() => new Settings(path, defaults)),
    /damaged/,
  );
});

test('a way of delivery can be switched on, off and on again', () => {
  const { path } = files();
  const settings = new Settings(path, defaults);
  const email = {
    'delivery.email': 'true',
    'delivery.email.host': 'smtp.example.org',
    'delivery.email.port': '465',
    'delivery.email.security': 'tls',
    'delivery.email.from': 'logbrief@example.org',
    'delivery.email.to': 'me@example.org\r\nyou@example.org\r\n',
  };
  settings.save('delivery', form({ ...email, 'delivery.pushover': 'true', ...pushover }));
  assert.deepEqual(settings.config.delivery, {
    pushover: { full: false },
    email: {
      host: 'smtp.example.org',
      port: 465,
      security: 'tls',
      from: 'logbrief@example.org',
      to: ['me@example.org', 'you@example.org'],
    },
  });
  settings.save('delivery', form({}));
  assert.deepEqual(settings.config.delivery, {});
  const host = { path: 'delivery.email.host', kind: 'text' } as const;
  assert.equal(settings.text(host), 'smtp.example.org');
  assert.deepEqual(new Settings(path, defaults).config.delivery, {});
});

test('a way of delivery from the file can be switched off', () => {
  const { path } = files('delivery: { pushover: {} }\n');
  const settings = new Settings(path, { ...defaults, ...pushover });
  settings.save('delivery', form({}));
  assert.deepEqual(settings.config.delivery, {});
  settings.save('delivery', form({ 'delivery.pushover': 'true' }));
  assert.deepEqual(settings.changed, []);
});

test('the link in messages by Pushover can be set and taken out', () => {
  const { path } = files('delivery: { pushover: {} }\n');
  const settings = new Settings(path, { ...defaults, ...pushover });
  const on = { 'delivery.pushover': 'true' };
  const link = 'delivery.pushover.link';
  settings.save('delivery', form({ ...on, [link]: 'http://192.168.1.10:8080/' }));
  assert.deepEqual(settings.changed, [link]);
  assert.equal(settings.config.delivery.pushover!.link, 'http://192.168.1.10:8080');
  assert.throws(
    () => settings.save('delivery', form({ ...on, [link]: 'javascript:alert(1)' })),
    /delivery.pushover.link/,
  );
  settings.save('delivery', form({ ...on, [link]: '' }));
  assert.deepEqual(settings.config.delivery.pushover, { full: false });
});

test('queries keep their comments, and known devices can be added', () => {
  const { path } = files();
  const settings = new Settings(path, defaults);
  const text = settings.text({ path: 'queries', kind: 'yaml' });
  assert.match(text, /# What the firewall blocks\n- \{ name: blocked/);
  settings.save('queries', form({ queries: text.replaceAll('\n', '\r\n'), field_names: '' }));
  assert.deepEqual(settings.changed, []);
  settings.save('known', form({ known: '- { label: NAS, match: { src: 192.168.1.5 } }' }));
  assert.equal(settings.config.known[0]!.label, 'NAS');
  settings.save('known', form({ known: '' }));
  assert.deepEqual(settings.config.known, []);
});

test('hiding nothing by an empty list of networks is not possible', () => {
  const settings = new Settings(files().path, defaults);
  const save = (list: string) =>
    settings.save('privacy', form({ 'privacy.replace': 'list', 'privacy.replace.list': list }));
  save('192.168.0.0/16\n10.0.0.0/8');
  assert.deepEqual(settings.config.privacy.replace, ['192.168.0.0/16', '10.0.0.0/8']);
  save('');
  assert.equal(settings.config.privacy.replace, 'all');
});

test('a new way to reach Claude replaces the other one, also that of the environment', () => {
  const settings = new Settings(files().path, defaults);
  settings.save('claude', form({ 'claude.enabled': 'true', ANTHROPIC_API_KEY: ' key ' }));
  assert.deepEqual(settings.secrets.claude, { variable: 'ANTHROPIC_API_KEY', value: 'key' });
  assert.match(
    problems(() =>
      settings.save('claude', form({ 'claude.enabled': 'true', 'remove.ANTHROPIC_API_KEY': 'on' })),
    ),
    /is missing/,
  );
  settings.reset('claude');
  assert.equal(settings.secrets.claude?.variable, 'CLAUDE_CODE_OAUTH_TOKEN');
});

test('after taking over the secrets the environment is not needed', () => {
  const { path } = files('delivery: { pushover: {} }\n');
  const settings = new Settings(path, { ...defaults, ...pushover });
  assert.equal(settings.fromEnvironment.length, 4);
  settings.adopt();
  assert.deepEqual(settings.fromEnvironment, []);
  const without = new Settings(path, {});
  assert.deepEqual(without.problems, []);
  assert.deepEqual(without.secrets, settings.secrets);
});

test('missing secrets can be entered one after the other', () => {
  const { path } = files('delivery: { pushover: {} }\n');
  const settings = new Settings(path, { WEB_PASSWORD: password });
  assert.equal(settings.problems.length, 3);
  settings.save('claude', form({ 'claude.enabled': 'true', ANTHROPIC_API_KEY: 'key' }));
  assert.equal(settings.problems.length, 2);
  settings.save('delivery', form({ 'delivery.pushover': 'true', ...pushover }));
  assert.deepEqual(settings.problems, []);
});

test('every setting and secret has a name in every language', () => {
  for (const { settings } of Object.values(texts))
    for (const name of [
      ...sectionNames.flatMap((section) =>
        groupsOf(section).flatMap(({ fields }) =>
          fields.filter(({ kind }) => kind !== 'channel').map(({ path }) => path),
        ),
      ),
      ...secretNames,
    ])
      assert.ok(settings.fields[name], name);
});

async function open(context: TestContext, env: NodeJS.ProcessEnv = defaults, more = '') {
  const settings = new Settings(files(more).path, env);
  const make = () =>
    createHandler({
      settings,
      loki: { ...noSeries, query: async () => [], lines: async () => [] },
    });
  let handler = make();
  settings.onChange = () => (handler = make());
  const server = createServer((request, response) => handler(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = async (path: string, headers: Record<string, string> = login) => {
    const response = await fetch(address + path, { headers });
    return { status: response.status, body: await response.text() };
  };
  const post = async (
    path: string,
    fields: Record<string, string> | [string, string][],
    headers = login,
  ) => {
    const token = /name="token" value="([\w-]+)"/.exec((await get('/settings/claude')).body)?.[1];
    const response = await fetch(address + path, {
      method: 'POST',
      headers,
      body: Array.isArray(fields)
        ? new URLSearchParams([['token', token ?? ''], ...fields])
        : form({ token: token ?? '', ...fields }),
      redirect: 'manual',
    });
    const location = response.headers.get('location');
    return { status: response.status, location, body: await response.text() };
  };
  return { settings, get, post };
}

test('a saved setting shows on the pages at once', async (context) => {
  const { get, post } = await open(context);
  const { status, location } = await post('/settings/schedule', { 'schedule.time': '06:30' });
  assert.deepEqual([status, location], [303, '/settings/schedule?saved']);
  assert.match((await get(location!)).body, /Gespeichert und übernommen[^]*value="06:30"/);
  assert.match((await get('/')).body, /Nächster Bericht: [\d.]+, 06:30/);
  assert.match((await get('/settings')).body, /06:30, Europe\/Berlin[^]*hier geändert/);
  assert.equal((await post('/settings/schedule/reset', {})).status, 303);
  assert.match((await get('/settings/schedule')).body, /value="07:00"/);
});

test('what is urgent is chosen from the queries that send something at once', async (context) => {
  const more = 'watch: { quiet: { urgent: [forwards, later] } }';
  const { settings, get, post } = await open(context, defaults, more);
  const query = (name: string, count: string) =>
    `- { name: ${name}, title: ${name}s, logql: '{job="${name}"}', labels: [src], count: [${count}] }`;
  const queries = [
    query('forwards', '{ by: [src], new: alert }'),
    query('devices', '{ by: [src], new: alert }'),
    query('blocked', '{ by: [src] }'),
  ].join('\n');
  settings.save('queries', form({ queries }));
  const { body } = await get('/settings/watch');
  assert.match(body, /value="forwards"[^>]* checked[^]*forwardss/);
  assert.doesNotMatch(body, /value="devices"[^>]* checked/);
  assert.doesNotMatch(body, /value="blocked"/, 'sends nothing at once');
  const fields: [string, string][] = [
    ['watch.alerts', 'true'],
    ['watch.quiet.enabled', 'true'],
    ['watch.quiet.from', '23:00'],
    ['watch.quiet.urgent.shown', 'true'],
  ];
  const urgent = (name: string): [string, string] => ['watch.quiet.urgent', name];
  assert.equal(
    (await post('/settings/watch', [...fields, urgent('later'), urgent('devices')])).status,
    303,
  );
  assert.deepEqual(settings.config.watch.quiet, {
    enabled: true,
    from: '23:00',
    to: '07:00',
    urgent: ['later', 'devices'],
  });
  await post('/settings/watch', fields);
  assert.deepEqual(settings.config.watch.quiet.urgent, [], 'none is not the default');
});

test('services that were seen can be set, and an empty one is recognised again', async (context) => {
  const { settings, get, post } = await open(context);
  const window = { start: 0, end: 86_400 };
  const hosts = ['cloud.example.org', '"><script>', 'grafana.example.org'];
  saveReport(settings.config.storage.directory, {
    version: 1,
    created: 86_400,
    language: 'de',
    timezone: 'UTC',
    window,
    status: 'ok',
    headline: '',
    alerts: [],
    baseline: [],
    problems: [],
    sections: [
      {
        name: 'blocked',
        title: 'Zugriffe',
        window,
        total: 3,
        known: 0,
        counts: [
          {
            title: 'Dienst',
            entries: hosts.map((host) => ({ fields: [['Dienst', host]], count: 1, isNew: false })),
            different: 3,
            otherNew: 0,
          },
        ],
      },
    ],
  });
  const before = (await get('/settings/services')).body;
  assert.match(before, /value="cloud\.example\.org"/);
  assert.match(before, /value="grafana\.example\.org"[^]*placeholder="Grafana"/);
  assert.doesNotMatch(before, /<script>|value="&quot;/);

  const pairs = (...names: string[]): [string, string][] =>
    names.flatMap((name, i): [string, string][] => [
      ['services.value', ['cloud.example.org', 'grafana.example.org', ''][i]!],
      ['services.name', name],
    ]);
  assert.equal((await post('/settings/services', pairs('Nextcloud', '', 'x'))).status, 303);
  assert.deepEqual(settings.config.services, { 'cloud.example.org': 'Nextcloud' });
  assert.match((await get('/')).body, /logos\/nextcloud\.svg[^]*cloud\.example\.org/);
  assert.equal((await post('/settings/services', pairs('', '', ''))).status, 303);
  assert.deepEqual(settings.config.services, {});
  assert.equal(settings.isChanged('services'), false);
});

test('a refused form is shown again, without the secrets that were typed', async (context) => {
  const { settings, post } = await open(context);
  const { status, body } = await post('/settings/delivery', {
    'delivery.pushover': 'true',
    PUSHOVER_TOKEN: 'typed-secret',
    'delivery.email': 'true',
    'delivery.email.host': '"><script>',
  });
  assert.equal(status, 422);
  assert.match(body, /Noch nicht gespeichert[^]*Das passt noch nicht/);
  assert.ok(body.includes('&quot;&gt;&lt;script&gt;'));
  assert.ok(!body.includes('typed-secret') && !body.includes('<script>'));
  const missing = await post('/settings/delivery', { 'delivery.pushover': 'true' });
  assert.match(missing.body, /Das fehlt noch/);
  assert.deepEqual(settings.changed, []);
});

test('a way of delivery is saved and tested with one button', async (context) => {
  const { settings, get, post } = await open(context);
  const sent: Record<string, unknown>[] = [];
  const answers = [
    [200, '{"status":1}'],
    [
      400,
      `{"token":"invalid","errors":["application token ${pushover.PUSHOVER_TOKEN} is invalid"]}`,
    ],
    [500, 'busy'],
  ] as const;
  const { fetch } = globalThis;
  context.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (!url.startsWith('https://api.pushover.net/')) return fetch(url, init);
    const [status, body] = answers[sent.length]!;
    sent.push(JSON.parse(init!.body as string));
    return new Response(body, { status });
  });
  const path = '/settings/delivery/test/pushover';
  const on = { 'delivery.pushover': 'true' };

  const incomplete = await post(path, on);
  assert.equal(incomplete.status, 422);
  assert.match(incomplete.body, /Das fehlt noch/);
  assert.equal(sent.length, 0);

  // Another way that is switched on as well is not tested.
  const ntfy = { 'delivery.ntfy': 'true', 'delivery.ntfy.server': 'http://127.0.0.1:59999' };
  const good = await post(path, { ...on, ...pushover, ...ntfy, NTFY_TOPIC: 'topic' });
  assert.equal(good.status, 200);
  assert.match(good.body, /Gespeichert und Testnachricht per Pushover verschickt/);
  assert.deepEqual(sent, [
    {
      token: pushover.PUSHOVER_TOKEN,
      user: pushover.PUSHOVER_USER,
      title: '🟢 LogBrief: Testnachricht',
      message: 'Der Versand funktioniert\n',
      priority: 0,
    },
  ]);
  assert.deepEqual(settings.config.delivery.pushover, { full: false });

  const refused = await post(path, on);
  assert.equal(refused.status, 200);
  assert.match(refused.body, /ging nicht raus[^]*answer 400: application token \*\*\* is invalid/);
  assert.ok(!refused.body.includes(pushover.PUSHOVER_TOKEN));
  // Somebody is waiting, so it is not tried again.
  assert.match((await post(path, on)).body, /answer 500: busy/);
  assert.equal(sent.length, 3);

  // Reloading the page shows it without sending, and what is switched off is only saved.
  assert.equal((await get(path)).status, 200);
  assert.equal((await post(path, {})).status, 303);
  assert.equal((await post(path, on, { authorization: 'Basic eA==' })).status, 401);
  assert.equal((await post(path, { ...on, token: 'x' })).status, 403);
  assert.equal((await post('/settings/delivery/test/nope', on)).status, 405);
  assert.equal(sent.length, 3);
});

test('a test says what is missing instead of sending without it', async (context) => {
  const env = { WEB_PASSWORD: password };
  const { post } = await open(context, env, 'delivery: { pushover: {} }\n');
  const { body } = await post('/settings/delivery/test/pushover', { 'delivery.pushover': 'true' });
  assert.match(body, /ging nicht raus[^]*Es fehlt noch: [^<]+, [^<]+</);
});

test('no page contains a secret', async (context) => {
  const env = { ...defaults, ...pushover };
  const { settings, get } = await open(context, env, 'delivery: { pushover: {} }\n');
  for (const adopted of [false, true]) {
    if (adopted) settings.adopt();
    for (const path of ['/settings', ...sectionNames.map((name) => `/settings/${name}`)]) {
      const { status, body } = await get(path);
      assert.equal(status, 200);
      for (const secret of Object.values(env)) assert.ok(!body.includes(secret), path);
    }
  }
});

test('without a password nothing can be set', async (context) => {
  const { settings, get, post } = await open(context, { ANTHROPIC_API_KEY: 'k' });
  for (const path of ['/settings', '/settings/delivery']) {
    const { body } = await get(path, {});
    assert.match(body, /WEB_PASSWORD/);
    assert.doesNotMatch(body, /<form|name="token"/);
  }
  assert.equal((await post('/settings/schedule', { 'schedule.time': '06:30' })).status, 405);
  assert.deepEqual(settings.changed, []);
});

test('neither strangers nor other web pages can change settings', async (context) => {
  const { settings, post } = await open(context);
  const change = { 'schedule.time': '06:30' };
  const stranger = { authorization: 'Basic eA==' };
  assert.equal((await post('/settings/schedule', change, stranger)).status, 401);
  assert.equal((await post('/settings/schedule', { ...change, token: 'x' })).status, 403);
  assert.equal((await post('/settings/nope', change)).status, 405);
  assert.deepEqual(settings.changed, []);
});

test('a short password is refused, but one that is already there still works', async (context) => {
  const { settings, get } = await open(context, { ...defaults, WEB_PASSWORD: 'short' });
  const short = { authorization: `Basic ${Buffer.from(':short').toString('base64')}` };
  assert.equal((await get('/settings', short)).status, 200);
  settings.adopt();
  assert.equal((await get('/settings', short)).status, 200);
  const other = await open(context);
  const { status, body } = await other.post('/settings/access', { WEB_PASSWORD: 'elevenchars' });
  assert.equal(status, 422);
  assert.match(body, /Bitte mindestens 12 Zeichen/);
  assert.deepEqual(other.settings.changed, []);
});

test('a kept credential is not sent to another address', async (context) => {
  const env = { ...defaults, LOKI_TOKEN: 'loki-token' };
  const { settings, post } = await open(context, env);
  const source = { 'source.url': 'http://192.168.1.99:3100', 'source.max_series': '400' };
  const refused = await post('/settings/source', source);
  assert.equal(refused.status, 422);
  assert.match(refused.body, /Die Adresse ist eine andere/);
  assert.deepEqual(settings.changed, []);

  const same = { 'source.url': 'http://loki:3100', 'source.max_series': '400' };
  assert.equal((await post('/settings/source', same)).status, 303);
  assert.equal((await post('/settings/source', { ...source, LOKI_TOKEN: 'new' })).status, 303);
  assert.equal(settings.secrets.loki.token, 'new');
  const removed = { ...source, 'source.url': 'http://loki:3100', 'remove.LOKI_TOKEN': 'on' };
  assert.equal((await post('/settings/source', removed)).status, 303);
  assert.equal(settings.secrets.loki.token, undefined);
});

test('nor when its way of delivery was off in between', async (context) => {
  const { settings, post } = await open(context);
  const mail = {
    'delivery.email': 'true',
    'delivery.email.host': 'mail.example',
    'delivery.email.from': 'a@example.org',
    'delivery.email.to': 'b@example.org',
  };
  const save = (fields: Record<string, string>) => post('/settings/delivery', fields);
  const login = { SMTP_USERNAME: 'u', SMTP_PASSWORD: 'pw' };
  assert.equal((await save({ ...mail, ...login })).status, 303);
  assert.equal((await save({})).status, 303);
  const elsewhere = { ...mail, 'delivery.email.host': 'evil.example' };
  assert.equal((await save(elsewhere)).status, 422);
  assert.equal((await save(mail)).status, 303, 'the address from before');
  assert.equal((await post('/settings/delivery/test/email', elsewhere)).status, 422);

  const hook = { ...mail, 'delivery.webhook': 'true' };
  const first = { WEBHOOK_URL: 'http://127.0.0.1:1/a', WEBHOOK_TOKEN: 't' };
  assert.equal((await save({ ...hook, ...first })).status, 303);
  assert.equal((await save({ ...hook, WEBHOOK_URL: 'http://127.0.0.1:1/b' })).status, 422);
  assert.equal(settings.secrets.webhook?.url, first.WEBHOOK_URL);

  const ntfy = { ...hook, 'delivery.ntfy': 'true' };
  assert.equal((await save({ ...ntfy, NTFY_TOPIC: 'topic' })).status, 303);
  const other = { ...ntfy, 'delivery.ntfy.server': 'http://evil.example' };
  assert.equal((await save(other)).status, 422);
});

test('a new password counts at once', async (context) => {
  const { get, post } = await open(context);
  assert.equal((await post('/settings/access', { WEB_PASSWORD: 'another-password' })).status, 303);
  assert.equal((await get('/')).status, 401);
  const other = { authorization: `Basic ${Buffer.from(':another-password').toString('base64')}` };
  assert.equal((await get('/settings', other)).status, 200);
});

test('the start page leads to the settings while secrets are missing', async (context) => {
  const { get } = await open(context, { WEB_PASSWORD: password });
  assert.match((await get('/')).body, /Es fehlen Zugangsdaten[^]*href="\/settings"/);
});

test('a logo is loaded when it is saved, and a wrong address is refused', async (context) => {
  const site = createServer((request, response) => {
    response.statusCode = request.url === '/logo.svg' ? 200 : 404;
    response.end(pictures.svg);
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  context.after(() => site.close());
  const at = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const { settings, get, post } = await open(context);
  const save = (name: string, logo: string) =>
    post('/settings/services', [
      ['services.value', 'tv.example.org'],
      ['services.name', name],
      ['services.logo', logo],
    ]);

  const refused = await save('TV', `${at}/missing.svg`);
  assert.equal(refused.status, 422);
  assert.match(
    refused.body,
    /Das Logo unter [^<]*missing\.svg konnte nicht geladen werden: HTTP 404/,
  );
  assert.match(refused.body, /<details\s+open>[^]*value="[^"]*missing\.svg"/);
  assert.equal((await save('TV', 'file:///etc/passwd')).status, 422);
  assert.deepEqual(settings.config.services, {});

  assert.equal((await save('TV', `${at}/logo.svg`)).status, 303);
  assert.deepEqual(settings.config.services, {
    'tv.example.org': { name: 'TV', logo: `${at}/logo.svg` },
  });
  const { body } = await get('/settings/services');
  const path = /src="(\/logos\/own-\w+)"/.exec(body)?.[1];
  assert.ok(path);
  assert.ok(!body.includes(`src="${at}`));
  assert.equal((await get(path)).body, pictures.svg);
  assert.equal((await get(path, {})).status, 401);

  // An address that worked before does not keep others from being saved.
  site.close();
  site.closeAllConnections();
  assert.equal((await save('Fernseher', `${at}/logo.svg`)).status, 303);
});

test('known entries can be added to those of the file and removed again', () => {
  const { path } = files(
    'known:\n  # In the cellar\n  - { label: NAS, match: { src: 192.168.1.5 } }\n',
  );
  const settings = new Settings(path, defaults);
  const field = { path: 'known', kind: 'yaml' } as const;
  settings.addKnown({ label: 'a: "b" # c', match: { src: '22' }, queries: ['blocked'] });
  assert.match(settings.text(field), /# In the cellar/);
  const { known } = new Settings(path, defaults).config;
  assert.equal(known[0]!.label, 'NAS');
  assert.deepEqual(known[1], { label: 'a: "b" # c', match: { src: ['22'] }, queries: ['blocked'] });

  assert.equal(settings.removeKnown(0, JSON.stringify(known[1])), false);
  assert.equal(settings.removeKnown(7, JSON.stringify(known[1])), false);
  assert.equal(settings.removeKnown(1, JSON.stringify(known[1])), true);
  assert.deepEqual(settings.changed, []);
  assert.equal(settings.removeKnown(0, JSON.stringify(known[0])), true);
  assert.deepEqual(settings.config.known, []);
  settings.addKnown({ label: 'x', match: { src: 'y' } });
  assert.equal(settings.config.known.length, 1);
});

const twoFields = `
  - name: opened
    logql: '{job="fw"}'
    parse: { logfmt: [src, dpt] }
    count: [{ by: [src, dpt], new: alert }]
`;

/** A report with a row of an address and a port, which is new as well. */
function saveRow(settings: Settings, address: string): void {
  const window = { start: 0, end: 86_400 };
  const fields: [string, string][] = [
    ['src', address],
    ['dpt', '22'],
  ];
  const entry = { fields, count: 1, isNew: true };
  saveReport(settings.config.storage.directory, {
    version: 1,
    created: 86_400,
    language: 'de',
    timezone: 'UTC',
    window,
    status: 'attention',
    headline: '',
    alerts: [{ ...entry, title: 'Neu', query: 'opened' }],
    baseline: [],
    problems: [],
    sections: [
      {
        name: 'opened',
        title: 'Offen',
        window,
        total: 1,
        known: 0,
        counts: [{ title: 'Quelle', entries: [entry], different: 1, otherNew: 0 }],
      },
    ],
  });
}

const linksOf = (body: string) =>
  [...body.matchAll(/href="(\/known\?[^"]*)"/g)].map(([, link]) => link!.replaceAll('&amp;', '&'));

test('a row of a report is marked as known, and can be removed again', async (context) => {
  const { settings, get, post } = await open(context, defaults, '');
  const queries = settings.text({ path: 'queries', kind: 'yaml' });
  settings.save('queries', form({ queries: `${queries}${twoFields.replaceAll('\n  ', '\n')}` }));
  saveRow(settings, '192.168.1.5');

  const links = linksOf((await get('/')).body);
  assert.equal(links.length, 2);
  const page = (await get(links[1]!)).body;
  assert.equal(page.match(/ checked/g)?.length, 2);
  assert.match(page, /name="from" value="\/#numbers-0"/);

  const sent: [string, string][] = [
    ['query', 'opened'],
    ['from', '/#numbers-0'],
    ['match.src', '192.168.1.5'],
    ['match.dpt', '22'],
    ['scope', 'all'],
  ];
  const nothing = await post('/known', sent);
  assert.equal(nothing.status, 422);
  assert.match(nothing.body, /Wähle mindestens einen Wert aus/);
  assert.doesNotMatch(nothing.body, / checked/);
  assert.deepEqual(settings.config.known, []);

  const { status, location } = await post('/known', [...sent, ['pick', 'src']]);
  assert.deepEqual([status, location], [303, '/#numbers-0']);
  assert.deepEqual(settings.config.known, [
    { label: '192.168.1.5', match: { src: ['192.168.1.5'] } },
  ]);
  const after = (await get('/')).body;
  assert.deepEqual(linksOf(after), []);
  assert.equal(after.match(/>bekannt</g)?.length, 2);

  const list = (await get('/settings/known')).body;
  assert.match(list, /src: 192\.168\.1\.5/);
  const entry = JSON.stringify(settings.config.known[0]);
  const old = await post('/settings/known/remove', { index: '1', entry });
  assert.equal(old.status, 422);
  assert.match(old.body, /Die Liste hat sich inzwischen geändert/);
  const removed = await post('/settings/known/remove', { index: '0', entry });
  assert.deepEqual([removed.status, removed.location], [303, '/settings/known?saved']);
  assert.deepEqual(settings.config.known, []);
});

test('the form for known values takes no networks, foreign ways back or foreign fields', async (context) => {
  const { settings, get, post } = await open(context);
  assert.equal((await get('/known?query=blocked&match.src=0.0.0.0/0')).status, 404);
  assert.equal((await get('/known?query=blocked&match.other=x')).status, 404);
  assert.equal((await get('/known?query=nope&match.src=x')).status, 404);
  for (const from of ['//example.org', 'https://example.org', '/run', '/reports/../x']) {
    const { body } = await get(`/known?query=blocked&match.src=x&from=${encodeURIComponent(from)}`);
    assert.match(body, /name="from" value="\/settings\/known"/, from);
  }
  const { body } = await get('/known?query=blocked&match.src=%22%3E%3Cscript%3E');
  assert.ok(!body.includes('<script>'));

  const network = { query: 'blocked', pick: 'src', 'match.src': '0.0.0.0/0' };
  assert.equal((await post('/known', network)).status, 422);
  const good = { ...network, 'match.src': '192.0.2.1' };
  assert.equal((await post('/known', { ...good, token: 'guessed' })).status, 403);
  assert.equal((await post('/known', good, { authorization: '' })).status, 401);
  assert.deepEqual(settings.config.known, []);
  assert.equal((await post('/known', { ...good, scope: 'this', label: 'Kamera' })).status, 303);
  assert.deepEqual(settings.config.known[0], {
    label: 'Kamera',
    match: { src: ['192.0.2.1'] },
    queries: ['blocked'],
  });
});
