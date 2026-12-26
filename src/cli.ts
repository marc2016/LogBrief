#!/usr/bin/env node
import { parseArgs } from 'node:util';
import packageJson from '../package.json' with { type: 'json' };
import { createAlertWatch } from './alerts.ts';
import { claudeCode } from './claude-code.ts';
import { ConfigError, loadConfig } from './config.ts';
import { channelsOf } from './delivery.ts';
import { createLoki } from './loki.ts';
import { renderText, reportTitle } from './report.ts';
import { reportFailure, type RunOptions, runOnce, type RunResult } from './run.ts';
import { isAlive, Runs, serve } from './serve.ts';
import { createLogWatch } from './watch.ts';
import { startWeb } from './web.ts';

const usage = `Usage: logbrief <command> [options]

Commands:
  serve      Stay running and report at the configured time
  run        Make and send a report now
  check      Check the configuration and the secrets, then stop
  health     Tell whether serve is running well, for the health check of the container

Options:
  -c, --config <file>  Configuration (default: LOGBRIEF_CONFIG or config.yaml)
      --dry-run        With run: show the report, but send and save nothing
  -h, --help           Show this help
  -v, --version        Show the version
`;

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);
const now = () => Math.floor(Date.now() / 1_000);

/** A run that reports even its own unexpected failure. */
async function run(options: RunOptions): Promise<RunResult> {
  try {
    return await runOnce(options);
  } catch (error) {
    log(`The run failed: ${(error as Error).stack}`);
    return reportFailure(options, error);
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    console.log(packageJson.version);
    return 0;
  }
  const command = positionals[0] ?? '';
  if (
    values.help ||
    positionals.length !== 1 ||
    !['serve', 'run', 'check', 'health'].includes(command)
  ) {
    (values.help ? console.log : console.error)(usage);
    return values.help ? 0 : 2;
  }
  if (command === 'health') return isAlive() ? 0 : 1;

  const path = values.config ?? process.env.LOGBRIEF_CONFIG ?? 'config.yaml';
  const { config, secrets } = loadConfig(path, process.env);
  const options = { config, secrets, loki: createLoki(config.source, secrets.loki), log };
  const channels = channelsOf(config.delivery);
  const delivery =
    channels.length > 0
      ? `Reports are sent by ${channels.join(', ')}`
      : `Reports are not sent, only kept${config.web ? ' and shown in the web interface' : ''}`;
  if (command === 'check') {
    console.log(`${path} is fine: ${config.queries.map((query) => query.name).join(', ')}`);
    console.log(delivery);
    return 0;
  }
  if (command === 'run') {
    const dryRun = values['dry-run'];
    const { report, arrived } = await run({ ...options, now: now(), dryRun });
    if (dryRun) console.log(`${reportTitle(report)}\n\n${renderText(report)}`);
    return report.status === 'failed' || !(arrived || dryRun) ? 1 : 0;
  }
  const stop = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      log('Stopping');
      stop.abort();
      process.exit(0); // Also in the middle of a run; the next one makes up for it.
    });
  log(`LogBrief ${packageJson.version}`);
  const runs = new Runs();
  log(delivery);
  if (config.web) {
    // Without repetition: somebody is waiting for the page.
    const loki = createLoki(config.source, secrets.loki, []);
    await startWeb({ config, password: secrets.web?.password, loki, runs }, config.web.port);
    log(`Web interface on port ${config.web.port}${secrets.web ? '' : ', without a password'}`);
  }
  // Ahead of the first report. If it fails, the next run tries again and reports it.
  if (config.claude.enabled && secrets.claude)
    claudeCode(config.storage.directory, log).catch((error: Error) => log(error.message));
  // Without repetition: the next check comes soon.
  const watched = { ...options, loki: createLoki(config.source, secrets.loki, []) };
  const watchLogs = createLogWatch(watched);
  const watchAlerts = createAlertWatch(watched);
  await serve({
    config,
    runs,
    log,
    signal: stop.signal,
    run: (at) => run({ ...options, now: at }),
    check: async (at) => {
      // Without logs there is nothing new to find, and the message about that is enough.
      if (await watchLogs(at)) await watchAlerts(at);
    },
  });
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error('The configuration has problems:');
    for (const problem of error.problems) console.error(`- ${problem}`);
  } else {
    console.error((error as Error).message);
  }
  process.exitCode = 2;
}
