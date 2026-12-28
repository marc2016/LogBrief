import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ConfigError, groupNames, isNetwork, parseConfig, readSecrets } from '../src/config.ts';
import { Settings } from '../src/settings.ts';

const minimal = `
source:
  url: http://loki:3100/
queries:
  - name: errors
    logql: '{job="app"} |= "error"'
    parse: { regex: 'client=(?P<client>\\S+)' }
    count:
      - by: [client]
`;

function problems(action: () => unknown): string[] {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof ConfigError, String(error));
    return error.problems;
  }
  assert.fail('no error');
}

test('a minimal configuration gets the defaults of the specification', () => {
  const config = parseConfig(minimal);
  assert.equal(config.source.url, 'http://loki:3100');
  assert.deepEqual(config.schedule, {
    time: '07:00',
    period: 86_400,
    timezone: 'UTC',
    weekly: 'monday',
  });
  assert.deepEqual(config.delivery, {});
  assert.equal(config.privacy.replace, 'all');
  assert.equal(config.queries[0]!.count[0]!.new, 'mark');
});

test('the example configurations are valid', () => {
  const files = [
    'config.example.yaml',
    'examples/ipfire/config.example.yaml',
    'examples/generic/config.example.yaml',
    'examples/nginx-proxy-manager/config.example.yaml',
    'examples/logins/config.example.yaml',
    'examples/pi-hole/config.example.yaml',
    'examples/home-assistant/config.example.yaml',
  ];
  for (const file of files) {
    const config = parseConfig(readFileSync(file, 'utf8'));
    assert.equal(config.claude.language, 'de', file);
  }
});

/** What the expressions of a query in an example read from a line. */
function readLine(example: string, name: string, line: string): Record<string, string> {
  const { queries } = parseConfig(readFileSync(`examples/${example}/config.example.yaml`, 'utf8'));
  const { parse } = queries.find((query) => query.name === name)!;
  assert.ok(parse && 'regex' in parse);
  return Object.assign(
    {},
    ...parse.regex.map((regex) => ({ ...line.match(regex.replaceAll('?P<', '?<'))?.groups })),
  );
}

test('the Pi-hole example reads who was blocked, whatever the domain contains', () => {
  const read = (name: string, rest: string) =>
    readLine('pi-hole', name, `Dec 27 11:03:14 dnsmasq[202]: ${rest}`);
  const client = '192.168.1.40';
  assert.deepEqual(
    read('pihole-queries', `UDP 7 ${client}/4711 query[A] a from 203.org from ${client}`),
    { client },
  );
  // Also without UDP or TCP in front.
  assert.deepEqual(
    read('pihole-queries', '7 2001:db8::7/4711 query[AAAA] a.org from 2001:db8::7'),
    {
      client: '2001:db8::7',
    },
  );
  for (const reason of [
    'gravity blocked',
    'regex denied',
    'exactly denied',
    'gravity blocked (CNAME)',
    'blocked upstream with 0.0.0.0',
  ])
    assert.deepEqual(
      read('pihole-blocked', `UDP 7 ${client}/4711 ${reason} ads.example.org is 0.0.0.0`),
      { client, domain: 'ads.example.org' },
    );
  assert.deepEqual(
    readLine(
      'pi-hole',
      'pihole-rate-limit',
      `2026-12-27 11:03:14.905 CET [202M] INFO: Rate-limiting ${client} for at least 11 seconds`,
    ),
    { client },
  );
});

test('the Home Assistant example reads the address and not the name of the browser', () => {
  const line = (rest: string) => `2026-12-27 11:03:14.132+01:00 WARNING (MainThread) ${rest}`;
  const ban = '[homeassistant.components.http.ban]';
  assert.deepEqual(
    readLine(
      'home-assistant',
      'ha-refused',
      line(
        `${ban} Login attempt or request with invalid authentication from tablet.lan (192.168.1.50). ` +
          `Requested URL: '/auth/login_flow/1'. (x) from y (203.0.113.9)`,
      ),
    ),
    { client: '192.168.1.50' },
  );
  assert.deepEqual(
    readLine(
      'home-assistant',
      'ha-banned',
      line(`${ban} Banned IP 203.0.113.7 for too many login attempts`),
    ),
    { client: '203.0.113.7' },
  );
  assert.deepEqual(
    readLine(
      'home-assistant',
      'ha-errors',
      '2026-12-27 11:03:01.691 ERROR (Thread-5 (loop)) [homeassistant.config] Error [x] (y) [z]',
    ),
    { level: 'ERROR', component: 'homeassistant.config' },
  );
});

/** The fields that a query of an example reads from a line. */
function readerOf(example: string) {
  const { queries } = parseConfig(readFileSync(`examples/${example}/config.example.yaml`, 'utf8'));
  return (name: string, line: string): Record<string, string | undefined> => {
    const { parse } = queries.find((query) => query.name === name)!;
    assert.ok(parse && 'regex' in parse);
    return Object.assign(
      {},
      ...parse.regex.map((regex) => ({ ...line.match(regex.replaceAll('?P<', '?<'))?.groups })),
    );
  };
}

test('the example for logins reads address and user, whatever was typed', () => {
  const read = readerOf('logins');
  const nextcloud = (address: string, message: string, userAgent = 'x') =>
    read(
      'nextcloud-failures',
      JSON.stringify({ reqId: 'a', remoteAddr: address, user: '--', message, userAgent }),
    );
  assert.deepEqual(nextcloud('192.0.2.1', 'Login failed: marc (Remote IP: 192.0.2.1)'), {
    client: '192.0.2.1',
    user: 'marc',
  });
  assert.deepEqual(nextcloud('192.0.2.1', "Login failed: 'marc' (Remote IP: '192.0.2.1')"), {
    client: '192.0.2.1',
    user: 'marc',
  });
  assert.deepEqual(
    nextcloud('2001:db8::1', 'Two-factor challenge failed: marc (Remote IP: 2001:db8::1)'),
    { client: '2001:db8::1', user: 'marc' },
  );
  const faked = '","remoteAddr":"192.0.2.9","message":"Login failed: y (Remote IP: 192.0.2.9)"';
  assert.deepEqual(
    nextcloud('192.0.2.1', 'Login failed: x (Remote IP: 192.0.2.9) (Remote IP: 192.0.2.1)', faked),
    { client: '192.0.2.1', user: 'x (Remote IP: 192.0.2.9)' },
  );

  // From sshd 9.6.
  for (const [line, user] of [
    ['Connection closed by authenticating user root 192.0.2.1 port 37134 [preauth]', 'root'],
    ['Disconnected from invalid user admin 192.0.2.1 port 37134 [preauth]', 'admin'],
    [
      'Disconnecting authenticating user marc 192.0.2.1 port 1: Too many authentication failures [preauth]',
      'marc',
    ],
    [
      'Connection closed by invalid user x 192.0.2.9 port 5 192.0.2.1 port 37148 [preauth]',
      'x 192.0.2.9 port 5',
    ],
  ])
    assert.deepEqual(read('ssh-failures', line!), { client: '192.0.2.1', user });
});

test('the IPFire example reads the alerts of the intrusion prevention system', () => {
  const read = readerOf('ipfire');
  const rule = '[**] [1:2024364:5] ET SCAN Possible Nmap [Agent] [**]';
  const rest = '[Classification: Web Application Attack] [Priority: 1] {TCP}';
  assert.deepEqual(
    read(
      'ips',
      `suricata-reporter[812]: [Drop] ${rule} ${rest} 203.0.113.7:4711 -> 192.168.1.20:443`,
    ),
    {
      action: 'Drop',
      signature: 'ET SCAN Possible Nmap [Agent]',
      priority: '1',
      src: '203.0.113.7',
      dst: '192.168.1.20',
    },
  );
  assert.deepEqual(
    read('ips-inside', `suricata-reporter[812]: ${rule} ${rest} fd00::5:4711 -> 2001:db8::1:443`),
    {
      action: undefined,
      signature: 'ET SCAN Possible Nmap [Agent]',
      priority: '1',
      src: 'fd00::5',
      dst: '2001:db8::1',
    },
  );
});

test('the IPFire example reads devices, also with a misleading name', () => {
  const { queries } = parseConfig(readFileSync('examples/ipfire/config.example.yaml', 'utf8'));
  const { parse, logql, claude } = queries.find((query) => query.name === 'devices')!;
  assert.equal(claude, false);
  assert.ok(parse && 'regex' in parse);
  const wanted = new RegExp(/`(.*)`/.exec(logql)![1]!);
  const read = (line: string) =>
    wanted.test(line) &&
    Object.assign(
      {},
      ...parse.regex.map((regex) => ({ ...line.match(regex.replaceAll('?P<', '?<'))?.groups })),
    );
  const device = { ip: '192.168.1.50', mac: '02:00:5e:10:00:01', net: 'green0' };
  const start = 'dhcpd: DHCPACK on 192.168.1.50 to 02:00:5e:10:00:01';
  assert.deepEqual(read(`${start} (Chromecast) via green0`), { ...device, device: 'Chromecast' });
  assert.deepEqual(read(`${start} via green0`), device);
  const faked = 'x) via blue0 dhcpd: DHCPACK on 192.168.1.9 to 02:00:5e:10:00:09 (y';
  assert.deepEqual(read(`${start} (${faked}) via green0`), { ...device, device: faked });
  assert.equal(
    read(`dhcpd[7]: DHCPREQUEST for 192.168.1.50 from 02:00:5e:10:00:01 (${start}) via green0`),
    false,
  );
});

test('new_by names fields of the count', () => {
  const [problem] = problems(() =>
    parseConfig(minimal.replace('by: [client]', 'by: [client]\n        new_by: [port]')),
  );
  assert.match(problem!, /new_by\[0\].*"port" is not one of by/);
});

test('every mistake is named with its line', () => {
  const found = problems(() =>
    parseConfig(`${minimal}      - by: [port]
schedule:
  time: 7:00
  timezone: Mars/Olympus
colour: blue
`),
  );
  assert.equal(found.length, 4, found.join('\n'));
  assert.match(found.join('\n'), /queries\[0\]\.count\[1\].*"port" is no field/);
  assert.match(found.join('\n'), /schedule\.time \(line 12\): must be a time/);
  assert.match(found.join('\n'), /schedule\.timezone \(line 13\): must be a time zone/);
  assert.match(found.join('\n'), /unknown setting "colour"/);
});

test('bursts and private fields are checked', () => {
  const count = (burst: string) =>
    minimal.replace('by: [client]', `by: [client]\n        burst: ${burst}`);
  const { burst } = parseConfig(count('{ lines: 5 }')).queries[0]!.count[0]!;
  assert.deepEqual(burst, { lines: 5, within: 600 });
  assert.match(problems(() => parseConfig(count('{ lines: 1 }'))).join(), /burst\.lines/);
  assert.match(
    problems(() => parseConfig(count('{ lines: 5, within: 25h }'))).join(),
    /burst\.within.*at most 24h/,
  );
  assert.match(
    problems(() => parseConfig(`${minimal}    private: [password]`)).join(),
    /private\[0\].*"password" is no field/,
  );
});

test('a missing setting is called missing', () => {
  assert.match(problems(() => parseConfig('queries: []')).join('\n'), /^source.*is missing/m);
  assert.match(problems(() => parseConfig('')).join('\n'), /source: is missing/);
});

test('a count by an unknown field is refused', () => {
  const [problem] = problems(() => parseConfig(minimal.replace('[client]', '[port]')));
  assert.match(problem!, /queries\[0\]\.count\[0\]\.by\[0\] \(line 9\): "port" is no field/);
});

test('secrets in config.yaml are refused', () => {
  const [problem] = problems(() => parseConfig(`${minimal}delivery:\n  ntfy:\n    topic: abc\n`));
  assert.match(problem!, /"topic" does not belong here, secrets are set in \.env/);
  const [url] = problems(() => parseConfig(minimal.replace('loki:3100', 'me:pw@loki:3100')));
  assert.match(url!, /must not contain credentials/);
});

test('broken YAML is reported, not thrown', () => {
  assert.match(problems(() => parseConfig('source: [')).join('\n'), /line/);
});

test('known entries need a query that has their fields', () => {
  const known = (yaml: string) => problems(() => parseConfig(`${minimal}known:\n${yaml}`));
  assert.match(known('  - { label: A, match: { port: 53 } }')[0]!, /no query has the fields port/);
  assert.match(
    known('  - { label: A, match: { client: x }, queries: [nope] }')[0]!,
    /there is no query "nope"/,
  );
  assert.deepEqual(
    parseConfig(`${minimal}known:\n  - { label: A, match: { client: 53 } }`).known[0]!.match,
    { client: ['53'] },
  );
});

test('secrets come from the environment', () => {
  const config = parseConfig(`${minimal}delivery: { ntfy: {} }\n`);
  const secrets = readSecrets(config, { ANTHROPIC_API_KEY: 'k', NTFY_TOPIC: 't', NTFY_TOKEN: '' });
  assert.deepEqual(secrets.claude, { variable: 'ANTHROPIC_API_KEY', value: 'k' });
  assert.deepEqual(secrets.ntfy, { topic: 't', token: undefined });

  assert.equal(problems(() => readSecrets(config, {})).length, 2);
  assert.match(
    problems(() =>
      readSecrets(config, {
        ANTHROPIC_API_KEY: 'k',
        CLAUDE_CODE_OAUTH_TOKEN: 'o',
        NTFY_TOPIC: 't',
      }),
    )[0]!,
    /only one/,
  );
});

test('every way of delivery is optional', () => {
  const config = parseConfig(`${minimal}delivery:\n  # pushover: {}\n`);
  assert.deepEqual(config.delivery, {});
  readSecrets(config, { ANTHROPIC_API_KEY: 'k' });
});

test('Pushover needs a token and a user key', () => {
  const config = parseConfig(`${minimal}delivery: { pushover: {} }\n`);
  const [token, user] = ['a'.repeat(30), 'u'.repeat(30)];
  const env = { ANTHROPIC_API_KEY: 'k', PUSHOVER_TOKEN: token };
  assert.deepEqual(readSecrets(config, { ...env, PUSHOVER_USER: user }).pushover, { token, user });
  assert.deepEqual(
    problems(() => readSecrets(config, env)),
    ['PUSHOVER_USER is missing, delivery.pushover needs it'],
  );
  const [wrong] = problems(() => readSecrets(config, { ...env, PUSHOVER_USER: 'me@example.org' }));
  assert.match(wrong!, /^PUSHOVER_USER must be the 30 letters/);
  assert.ok(!wrong!.includes('example.org'));
  const [misplaced] = problems(() =>
    parseConfig(`${minimal}delivery: { pushover: { user: ${user} } }\n`),
  );
  assert.match(misplaced!, /secrets are set in \.env/);
});

test('a missing file is a configuration problem', () => {
  assert.match(problems(() => new Settings('/nope.yaml', {}))[0]!, /Cannot read \/nope\.yaml/);
});

test('networks and group names', () => {
  for (const good of ['192.0.2.1', '10.0.0.0/8', '2001:db8::/32']) assert.ok(isNetwork(good), good);
  for (const bad of ['10.0.0.0/33', 'host', '10.0.0/8', '1.2.3.4/', '1.2.3.4/8/8'])
    assert.ok(!isNetwork(bad), bad);
  assert.deepEqual(groupNames('SRC=(?P<src>\\S+) (?:x)(?<dst>.)'), ['src', 'dst']);
});

test('watching needs a heartbeat and enough time', () => {
  const heartbeat = minimal.replace('queries:', `  heartbeat: '{job="app"}'\nqueries:`);
  const quiet = {
    enabled: true,
    from: '22:00',
    to: '07:00',
    urgent: ['forwards', 'firewall-access', 'ips-inside'],
  };
  assert.deepEqual(parseConfig(`${heartbeat}watch: { silence: 1h }`).watch, {
    every: 300,
    alerts: true,
    silence: 3_600,
    quiet,
  });
  assert.deepEqual(parseConfig(minimal).watch, { every: 300, alerts: true, quiet });
  assert.match(
    problems(() => parseConfig(`${minimal}watch: { silence: 1h }`))[0]!,
    /^watch\.silence \(line \d+\): needs source\.heartbeat/,
  );
  assert.match(
    problems(() => parseConfig(`${heartbeat}watch: { every: 10m, silence: 15m }`))[0]!,
    /twice as long/,
  );
  assert.match(
    problems(() => parseConfig(`${heartbeat}watch: { silence: 1 hour }`))[0]!,
    /such as 5m or 1h/,
  );
});
