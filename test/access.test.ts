import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Guard, isHomeName } from '../src/access.ts';

test('after ten wrong passwords there is one attempt every ten seconds', () => {
  const lines: string[] = [];
  const guard = new Guard((line) => lines.push(line));
  for (let i = 0; i < 10; i++) {
    assert.equal(guard.waitFor('192.168.1.5', 100), 0);
    guard.wrong('192.168.1.5', `hash ${i}`, 100);
  }
  assert.equal(guard.waitFor('192.168.1.5', 100), 10);
  assert.equal(guard.waitFor('192.168.1.6', 100), 0, 'others are not affected');
  assert.equal(guard.waitFor('192.168.1.5', 104), 6);
  assert.equal(guard.waitFor('192.168.1.5', 110), 0);
  guard.wrong('192.168.1.5', 'hash 11', 110);
  assert.equal(guard.waitFor('192.168.1.5', 110), 10);
  assert.equal(guard.waitFor('192.168.1.5', 10_000), 0);
  assert.equal(lines.length, 11);
  assert.match(lines[0]!, /wrong password from 192\.168\.1\.5$/);
  assert.match(lines[9]!, /in 10 seconds$/);
  assert.ok(!lines.join().includes('hash'));
});

test('the same wrong password again, as by an open page, does not count', () => {
  const guard = new Guard();
  for (let i = 0; i < 50; i++) guard.wrong('192.168.1.5', 'old', 100);
  assert.equal(guard.waitFor('192.168.1.5', 100), 0);
});

test('the addresses of one IPv6 network count together', () => {
  const guard = new Guard();
  for (let i = 0; i < 10; i++) guard.wrong(`2001:db8:0:1::${i + 1}`, `${i}`, 100);
  assert.equal(guard.waitFor('2001:db8:0:1:aaaa::1', 100), 10);
  assert.equal(guard.waitFor('2001:db8:0:2::1', 100), 0);
  for (let i = 0; i < 10; i++) guard.wrong(`::ffff:192.168.1.5`, `${i}`, 100);
  assert.equal(guard.waitFor('192.168.1.5', 100), 10);
  assert.equal(guard.waitFor('::ffff:192.168.1.6', 100), 0);
});

test('names of the home network are told from those of the internet', () => {
  for (const host of [
    undefined,
    '192.168.1.10:8080',
    '[fd00::1]:8080',
    'localhost:8080',
    'core',
    'Core.lan:3101',
    'core.fritz.box',
    'core.home.arpa.',
  ])
    assert.ok(isHomeName(host), host);
  for (const host of [
    'evil.example',
    'evil.example:8080',
    'lan.evil.example',
    '',
    '192.168.1.10.evil.example',
  ])
    assert.ok(!isHomeName(host), host);
});
