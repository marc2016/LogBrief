import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Loki, LokiSeries } from '../src/loki.ts';

export const temporary = () => mkdtempSync(join(tmpdir(), 'logbrief-test-'));

export type FakeLoki = Loki & LokiSeries;

/** For tests in which the counts over the period do not matter. */
export const noSeries: LokiSeries = { series: async () => [] };

export interface ClaudeCall {
  args: string[];
  env: Record<string, string>;
  cwd: string;
  input: string;
}

/** A command that behaves like Claude Code and gives these answers one after the other. */
export function fakeClaude(...answers: unknown[]): { command: string; calls: () => ClaudeCall[] } {
  const directory = temporary();
  const command = join(directory, 'claude.ts');
  copyFileSync(join(import.meta.dirname, 'fake-claude.ts'), command);
  chmodSync(command, 0o755);
  writeFileSync(join(directory, 'answers.json'), JSON.stringify(answers));
  const calls = join(directory, 'calls');
  return {
    command,
    calls: () =>
      existsSync(calls)
        ? readFileSync(calls, 'utf8')
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as ClaudeCall)
        : [],
  };
}

export const answered = (rating: unknown) => ({
  code: 0,
  output: { type: 'result', is_error: false, result: 'done', structured_output: rating },
});

export const fine = { status: 'ok', headline: 'Alles ruhig', summary: 'Nichts los.', findings: [] };
