import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPrivacy } from '../src/privacy.ts';

test('replaces all addresses and puts them back', () => {
  const privacy = createPrivacy({ replace: 'all', keep: [] });
  const text =
    'SRC=203.0.113.9 DST=192.168.1.5, 203.0.113.9:443 from 2001:db8::1. [fe80::1]:22 ' +
    'client:2001:db8::1 ::ffff:198.51.100.7';
  const hidden = privacy.hide(text);
  assert.equal(hidden, 'SRC=EXT-1 DST=INT-2, EXT-1:443 from EXT-3. [INT-4]:22 client:EXT-3 EXT-5');
  assert.equal(privacy.restore(hidden), text);
});

test('leaves alone what is no address', () => {
  const privacy = createPrivacy({ replace: 'all', keep: [] });
  for (const text of ['07:00:01', 'aa:bb:cc:dd:ee:ff', 'v1.2.3', '1.2.3.400', 'cafe'])
    assert.equal(privacy.hide(text), text);
});

test('replaces only what is configured', () => {
  const text = '192.168.1.1 192.168.1.2 203.0.113.9 fd00::1';
  const hide = (replace: Parameters<typeof createPrivacy>[0]['replace'], keep: string[] = []) =>
    createPrivacy({ replace, keep }).hide(text);
  assert.equal(hide('none'), text);
  assert.equal(hide('public'), '192.168.1.1 192.168.1.2 EXT-1 fd00::1');
  assert.equal(hide('private', ['192.168.1.1']), '192.168.1.1 INT-1 203.0.113.9 INT-2');
  assert.equal(hide(['203.0.113.0/24']), '192.168.1.1 192.168.1.2 EXT-1 fd00::1');
});

test('a placeholder in a log line does not turn into an address', () => {
  const privacy = createPrivacy({ replace: 'all', keep: [] });
  privacy.hide('203.0.113.9');
  assert.equal(privacy.restore(privacy.hide('user EXT-1')), 'user EXT_1');
  assert.equal(privacy.restore('EXT-1 EXT-10'), '203.0.113.9 EXT-10');
});
