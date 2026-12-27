import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, logoPicture, mayBeService, servicesIn } from '../src/services.ts';

const names = (values: string[], set: Record<string, string> = {}) =>
  values.map((value) => servicesIn(set, '')(value)?.name);

test('well-known services are recognised by their domain', () => {
  assert.deepEqual(
    names([
      'nextcloud.example.org',
      'NextCloud.example.org.',
      'home-assistant.example.org:443',
      'ha.home.example.org',
      'my-nextcloud.example.org',
      'jellyfin2.example.org',
      'n8n.example.org',
      'fritz.box',
      'paperless.lan',
    ]),
    [
      'Nextcloud',
      'Nextcloud',
      'Home Assistant',
      'Home Assistant',
      'Nextcloud',
      'Jellyfin',
      'n8n',
      undefined,
      'Paperless-ngx',
    ],
  );
});

test('other values are not taken for a service', () => {
  for (const value of [
    '',
    'nextcloud',
    'docker.com',
    'cloud.example.org',
    'ha-old.example.org',
    '203.0.113.7',
    '2001:db8::7',
    'nextcloud.example.org/<script>',
    'constructor.example.org',
    `nextcloud.${'a'.repeat(300)}.example.org`,
  ])
    assert.equal(servicesIn({}, '')(value), undefined, value);
});

test('what is set goes first, also for values that are no domain', () => {
  const set = {
    'Cloud.example.org': 'nextcloud',
    'photos.example.org': 'Our photos',
    'plex.example.org': '-',
    '192.0.2.10:8123': 'Home Assistant',
  };
  assert.deepEqual(names(Object.keys(set), set), [
    'Nextcloud',
    'Our photos',
    undefined,
    'Home Assistant',
  ]);
  assert.equal(servicesIn(set, '')('cloud.example.org')?.logo, 'nextcloud.svg');
  assert.equal(servicesIn(set, '')('photos.example.org')?.logo, undefined);
});

test('a domain or an address with a port may be a service', () => {
  for (const value of ['cloud.example.org', '192.0.2.10:8123']) assert.ok(mayBeService(value));
  for (const value of ['example.org', '192.0.2.10', 'tcp']) assert.ok(!mayBeService(value));
});

test('every logo of the catalog is there', () => {
  for (const [name, logo] of catalog)
    if (logo)
      assert.match(logoPicture(`${logo}.svg`) ?? '', /^<svg [^]* d="[^"]+"\/><\/svg>$/, name);
  assert.equal(logoPicture('constructor.svg'), undefined);
});
