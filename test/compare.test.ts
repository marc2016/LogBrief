import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  compare,
  emptyState,
  loadState,
  nextWindow,
  remember,
  saveState,
  type State,
} from '../src/compare.ts';
import type { QueryResult } from '../src/summary.ts';

const day = 86_400;

function result(end: number, ...ports: string[]): QueryResult {
  return {
    name: 'forwards',
    window: { start: end - day, end },
    total: ports.length,
    known: 0,
    counts: [
      {
        by: ['dpt'],
        entries: ports.map((port) => ({ values: [port], count: 1 })),
        without: 0,
        truncated: false,
      },
    ],
  };
}

function newOnes(state: State, one: QueryResult, days = 0): string[] {
  return compare(one, state.queries.forwards, days)
    .counts[0]!.entries.filter((entry) => entry.isNew)
    .map((entry) => entry.values[0]!);
}

test('the first run has nothing new', () => {
  const compared = compare(result(day, '443'), undefined, 0);
  assert.equal(compared.counts[0]!.first, true);
  assert.equal(compared.counts[0]!.entries[0]!.isNew, false);
  assert.equal(compared.previousTotal, undefined);
});

test('new is what the last run did not have', () => {
  let state = remember(emptyState(), [result(10 * day, '443')], 0);
  assert.deepEqual(newOnes(state, result(11 * day, '443', '22')), ['22']);
  assert.equal(compare(result(11 * day), state.queries.forwards, 0).previousTotal, 1);

  state = remember(state, [result(11 * day, '22')], 0);
  assert.deepEqual(newOnes(state, result(12 * day, '443', '22')), ['443']);
});

test('with remember_days, what was seen in these days is not new', () => {
  let state = remember(emptyState(), [result(10 * day, '443')], 3);
  state = remember(state, [result(11 * day)], 3);
  state = remember(state, [result(12 * day)], 3);
  assert.deepEqual(newOnes(state, result(13 * day, '443'), 3), []);
  state = remember(state, [result(14 * day)], 3);
  assert.deepEqual(newOnes(state, result(15 * day, '443'), 3), ['443']);
});

test('a query that failed keeps its state', () => {
  const state = remember(emptyState(), [result(10 * day, '443')], 0);
  assert.deepEqual(remember(state, [], 0), state);
});

test('the period reaches back over missed runs, up to a week', () => {
  const now = 100 * day;
  assert.deepEqual(nextWindow(now, day, undefined), { start: 99 * day, end: now });
  assert.deepEqual(nextWindow(now, day, now - 60), { start: 99 * day, end: now });
  assert.deepEqual(nextWindow(now, day, 97 * day), { start: 97 * day, end: now });
  assert.deepEqual(nextWindow(now, day, 1), { start: 93 * day, end: now });
});

test('the state survives on disk, and a broken one is noticed', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'logbrief-')), 'deep', 'state.json');
  assert.equal(loadState(path), undefined);
  const state = remember(emptyState(), [result(day, '443')], 0);
  saveState(path, state);
  assert.deepEqual(loadState(path), state);
  writeFileSync(path, '{"version":1');
  assert.throws(() => loadState(path));
});

test('with newBy, the other fields may change, and the values can be remembered for longer', () => {
  const devices = (end: number, ...entries: [ip: string, mac: string][]): QueryResult => {
    const one = result(end);
    const values = entries.map((entry) => ({ values: entry, count: 1 }));
    one.counts = [
      { ...one.counts[0]!, by: ['ip', 'mac'], newBy: ['mac'], rememberDays: 365, entries: values },
    ];
    return one;
  };
  let state = remember(emptyState(), [devices(10 * day, ['.5', 'aa'])], 0);
  state = remember(state, [devices(11 * day)], 0);
  // Away for a month, and back with another address.
  const later = devices(40 * day, ['.6', 'aa'], ['.7', 'bb'], ['.8', 'bb']);
  assert.deepEqual(newOnes(state, later, 0), ['.7']);
  assert.deepEqual(newOnes(state, devices(400 * day, ['.5', 'aa'])), []);
  state = remember(state, [devices(400 * day)], 0);
  assert.deepEqual(newOnes(state, devices(401 * day, ['.5', 'aa'])), ['.5']);
});
