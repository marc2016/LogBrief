#!/usr/bin/env node
import { parseArgs } from 'node:util';
import packageJson from '../package.json' with { type: 'json' };
import { ConfigError, loadConfig } from './config.ts';

const usage = `Usage: logbrief <command> [options]

Commands:
  check      Check the configuration and the secrets, then stop

Options:
  -c, --config <file>  Configuration (default: LOGBRIEF_CONFIG or config.yaml)
  -h, --help           Show this help
  -v, --version        Show the version
`;

function main(): number {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    console.log(packageJson.version);
    return 0;
  }
  const command = positionals[0];
  if (values.help || command !== 'check' || positionals.length > 1) {
    (values.help ? console.log : console.error)(usage);
    return values.help ? 0 : 2;
  }
  const path = values.config ?? process.env.LOGBRIEF_CONFIG ?? 'config.yaml';
  const { config } = loadConfig(path, process.env);
  console.log(`${path} is fine: ${config.queries.map((query) => query.name).join(', ')}`);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error('The configuration has problems:');
    for (const problem of error.problems) console.error(`- ${problem}`);
  } else {
    console.error((error as Error).message);
  }
  process.exitCode = 2;
}
