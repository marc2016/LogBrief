import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isIP } from 'node:net';
import type { Loki, LokiGroups, LokiLines, LokiSeries } from '../src/loki.ts';

export const temporary = () => mkdtempSync(join(tmpdir(), 'logbrief-test-'));

export type FakeLoki = Loki & LokiSeries & LokiGroups & LokiLines;

/** For tests in which the counts over the period do not matter. */
export const noSeries: LokiSeries & LokiGroups & LokiLines = {
  lines: async () => [],
  series: async () => [],
  groups: async () => [],
};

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

/** A list in the format of MaxMind that has a text for each address, under one name. */
export function addressList(name: string, entries: Record<string, string>): Buffer {
  const text = (value: string) => {
    const bytes = Buffer.from(value);
    if (bytes.length >= 285) throw new Error('too long for this');
    const size = bytes.length < 29 ? [0x40 | bytes.length] : [0x40 | 29, bytes.length - 29];
    return Buffer.concat([Buffer.from(size), bytes]);
  };
  const map = (pairs: [string, Buffer][]) =>
    Buffer.concat([
      Buffer.from([0xe0 | pairs.length]),
      ...pairs.flatMap(([key, value]) => [text(key), value]),
    ]);
  const short = (value: number) => Buffer.from([0xa2, value >> 8, value & 255]);
  const long = (value: number) => Buffer.from([0xc4, 0, 0, value >> 8, value & 255]);
  const bitsOf = (address: string): string => {
    const hex =
      isIP(address) === 4
        ? address
            .split('.')
            .map((part) => Number(part).toString(16).padStart(2, '0'))
            .join('')
            .padStart(32, '0')
        : (() => {
            const [head = '', tail = ''] = address.split('::').map((side) =>
              side
                .split(':')
                .filter(Boolean)
                .map((part) => part.padStart(4, '0'))
                .join(''),
            );
            return head.padEnd(32 - tail.length, '0') + tail;
          })();
    return [...hex].map((digit) => parseInt(digit, 16).toString(2).padStart(4, '0')).join('');
  };

  // Each node has two branches: a number leads to another node, a negative one to an entry.
  const nodes: [number?, number?][] = [[]];
  const data: Buffer[] = [];
  let used = 0;
  for (const [address, value] of Object.entries(entries)) {
    const bits = [...bitsOf(address)].map(Number);
    const last = bits.pop()!;
    let node = nodes[0]!;
    for (const bit of bits) {
      node[bit] ??= nodes.push([]) - 1;
      node = nodes[node[bit]]!;
    }
    node[last] = -1 - used;
    const entry = map([[name, text(value)]]);
    data.push(entry);
    used += entry.length;
  }
  const tree = Buffer.alloc(nodes.length * 6);
  nodes.forEach((node, i) => {
    for (const side of [0, 1]) {
      const to = node[side] ?? nodes.length;
      tree.writeUIntBE(to < 0 ? nodes.length + 16 - 1 - to : to, i * 6 + side * 3, 3);
    }
  });
  return Buffer.concat([
    tree,
    Buffer.alloc(16),
    ...data,
    Buffer.from([0xab, 0xcd, 0xef]),
    Buffer.from('MaxMind.com'),
    map([
      ['binary_format_major_version', short(2)],
      ['binary_format_minor_version', short(0)],
      ['database_type', text('test')],
      ['ip_version', short(6)],
      ['node_count', long(nodes.length)],
      ['record_size', short(24)],
    ]),
  ]);
}

export const countryList = addressList('country_code', {
  '203.0.113.7': 'NL',
  '2001:db8::7': 'DE',
  '192.168.1.5': 'US',
});
export const providerList = addressList('autonomous_system_organization', {
  '203.0.113.7': 'EXAMPLE-NET - Example <b>Hosting</b> B.V.',
  '203.0.113.8': 'ONLYHANDLE',
});

/** Puts the lists for the origin of addresses into a data directory. */
export function placeLists(directory: string): void {
  mkdirSync(join(directory, 'origins'), { recursive: true });
  writeFileSync(join(directory, 'origins', 'user-country.mmdb'), countryList);
  writeFileSync(join(directory, 'origins', 'iptoasn-asn.mmdb'), providerList);
}

/** Puts a list of known attackers into a data directory. */
export function placeBlocklist(directory: string, ...addresses: string[]): void {
  mkdirSync(join(directory, 'blocklist'), { recursive: true });
  writeFileSync(join(directory, 'blocklist', 'ipsum.txt'), `${addresses.join('\n')}\n`);
}

/** The smallest pictures; the second one would run a script if it were a page. */
export const pictures = {
  png: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script></svg>',
};
