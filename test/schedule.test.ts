import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBetween, lastRun, nextRun } from '../src/schedule.ts';

const at = (iso: string) => Date.parse(iso) / 1_000;
const next = (iso: string, time = '07:00', zone = 'Europe/Berlin') =>
  new Date(nextRun(at(iso), time, zone) * 1_000).toISOString();

test('daily at the local time', () => {
  assert.equal(next('2026-01-10T05:59:59Z'), '2026-01-10T06:00:00.000Z');
  assert.equal(next('2026-01-10T06:00:00Z'), '2026-01-11T06:00:00.000Z');
  assert.equal(next('2026-01-10T23:30:00Z'), '2026-01-11T06:00:00.000Z');
  assert.equal(next('2026-01-10T12:00:00Z', '07:00', 'UTC'), '2026-01-11T07:00:00.000Z');
  assert.equal(
    next('2026-01-10T12:00:00Z', '01:00', 'Pacific/Auckland'),
    '2026-01-11T12:00:00.000Z',
  );
});

test('stays at the local time when the clocks change', () => {
  assert.equal(next('2026-03-28T12:00:00Z'), '2026-03-29T05:00:00.000Z');
  assert.equal(next('2026-10-24T12:00:00Z'), '2026-10-25T06:00:00.000Z');
});

test('a time that the clocks skip or show twice comes once', () => {
  assert.equal(next('2026-03-28T12:00:00Z', '02:30'), '2026-03-29T01:30:00.000Z');
  assert.equal(next('2026-10-24T12:00:00Z', '02:30'), '2026-10-25T00:30:00.000Z');
  assert.equal(next('2026-10-25T00:30:00Z', '02:30'), '2026-10-26T01:30:00.000Z');
});

test('the last run that was due', () => {
  assert.equal(
    lastRun(at('2026-01-10T05:59:00Z'), '07:00', 'Europe/Berlin'),
    at('2026-01-09T06:00:00Z'),
  );
  assert.equal(
    lastRun(at('2026-01-10T06:00:00Z'), '07:00', 'Europe/Berlin'),
    at('2026-01-10T06:00:00Z'),
  );
});

test('hours over midnight, by the local clock', () => {
  const isNight = (iso: string, from = '22:00', to = '07:00') =>
    isBetween(at(iso), from, to, 'Europe/Berlin');
  assert.equal(isNight('2026-01-10T20:59:00Z'), false);
  assert.equal(isNight('2026-01-10T21:00:00Z'), true);
  assert.equal(isNight('2026-01-11T05:59:00Z'), true);
  assert.equal(isNight('2026-01-11T06:00:00Z'), false);
  assert.equal(isNight('2026-07-11T05:00:00Z'), false, 'in summer');
  assert.equal(isNight('2026-01-10T12:00:00Z', '12:00', '14:00'), true);
  assert.equal(isNight('2026-01-10T13:00:00Z', '12:00', '14:00'), false);
});
