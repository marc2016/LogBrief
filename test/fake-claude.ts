#!/usr/bin/env node
// Stands in for Claude Code in the tests: remembers how it was called and answers with
// what is in FAKE next to it.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[1]!.replace(/\/[^/]+$/, '');
const input = readFileSync(0, 'utf8');
const calls = join(directory, 'calls');
appendFileSync(
  calls,
  `${JSON.stringify({ args: process.argv.slice(2), env: process.env, cwd: process.cwd(), input })}\n`,
);
const answers = JSON.parse(readFileSync(join(directory, 'answers.json'), 'utf8')) as (
  { hang: true } | { code: number; output: unknown }
)[];
const call = readFileSync(calls, 'utf8').trim().split('\n').length - 1;
const answer = answers[Math.min(call, answers.length - 1)]!;
if ('hang' in answer) setTimeout(() => {}, 60_000);
else {
  process.stdout.write(
    typeof answer.output === 'string' ? answer.output : JSON.stringify(answer.output),
  );
  process.exitCode = answer.code;
}
