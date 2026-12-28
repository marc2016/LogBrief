// Checks config.yaml and the secrets from the environment, and names every mistake with
// its place, so that a typo shows at the start and not in the middle of the night.
import { BlockList, isIP } from 'node:net';
import { type Document, LineCounter, parseDocument } from 'yaml';
import { z } from 'zod';
import { examples } from './examples.ts';
import { weekdays } from './schedule.ts';
import { guides } from './steps.ts';

export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join('\n'));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Whether a text is an IP address or a network such as 192.168.0.0/16. */
export function isNetwork(text: string): boolean {
  const [address = '', prefix, ...rest] = text.split('/');
  const version = isIP(address);
  if (version === 0 || address.includes('%') || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return /^\d{1,3}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128);
}

/** A list of networks that addresses can be checked against. */
export function networkList(networks: readonly string[]): BlockList {
  const list = new BlockList();
  for (const network of networks) {
    const [address = '', prefix] = network.split('/');
    const type = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (prefix === undefined) list.addAddress(address, type);
    else list.addSubnet(address, Number(prefix), type);
  }
  return list;
}

function isTimezone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The names of the named groups of a regular expression. */
export function groupNames(regex: string): string[] {
  return [...regex.matchAll(/\(\?P?<([A-Za-z_]\w*)>/g)].map((match) => match[1]!);
}

const text = z.string().trim().min(1);
const field = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'must be a label name such as src');
const webAddress = (example: string) =>
  z
    .url({ protocol: /^https?$/, error: `must be an address such as ${example}` })
    .refine((url) => !URL.canParse(url) || new URL(url).username === '', {
      error: 'must not contain credentials, they belong in .env',
    });
const httpUrl = webAddress('http://loki:3100').transform((url) => url.replace(/\/+$/, ''));
const serviceName = text.pipe(z.string().max(60));
const network = z
  .string()
  .refine(isNetwork, 'must be an IP address or a network such as 192.168.0.0/16');
/** A host with an optional port, such as cloud.example.org or 192.168.1.5:8006. */
const host = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]([a-z0-9_.-]{0,251}[a-z0-9])?(:\d{1,5})?$/,
    'must be a domain or an address, perhaps with a port, such as cloud.example.org',
  )
  .refine((value) => {
    const port = value.split(':')[1];
    return port === undefined || (Number(port) >= 1 && Number(port) <= 65_535);
  }, 'must have a port from 1 to 65535');
const period = z
  .string()
  .regex(/^[1-9]\d{0,3}[hd]$/, 'must be a number of hours or days such as 24h or 7d')
  .transform((value) => Number.parseInt(value, 10) * (value.endsWith('d') ? 86_400 : 3_600));

const minutes = z
  .string()
  .regex(/^[1-9]\d{0,3}[mh]$/, 'must be a number of minutes or hours such as 5m or 1h')
  .transform((value) => Number.parseInt(value, 10) * (value.endsWith('h') ? 3_600 : 60));

const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time in quotes such as "07:00"');

/** Many lines with the same values within a short time. */
const burst = z.strictObject({
  lines: z.int().min(2).max(1_000_000),
  within: minutes.refine((seconds) => seconds <= 86_400, 'must be at most 24h').prefault('10m'),
});

const count = z.strictObject({
  by: z.array(field).min(1),
  title: text.optional(),
  top: z.int().min(1).max(50).default(10),
  new: z.enum(['mark', 'alert', 'ignore']).default('mark'),
  burst: burst.optional(),
  // Which of the fields tell whether it is new, if not all; the others are only shown.
  new_by: z.array(field).min(1).optional(),
  // Instead of compare.remember_days.
  remember_days: z.int().min(0).max(3_650).optional(),
});

/** What the lines of a query say about connections, for the map. */
const connections = z.strictObject({
  from: field,
  /** The service. Not needed for what a firewall blocks. */
  to: field.optional(),
  kind: z.enum(['reached', 'refused', 'blocked']),
});

/** Which fields of outgoing connections say what, to find conspicuous devices. */
const outgoing = z.strictObject({
  device: field,
  server: field,
  /** What tells the services of a server apart, such as protocol and port. */
  service: z.array(field).default([]),
});

const query = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'must be lower case letters, digits, - and _'),
  title: text.optional(),
  logql: text,
  parse: z
    .union(
      [
        z.strictObject({
          regex: z.union([text.transform((one) => [one]), z.array(text).min(1)]),
        }),
        z.strictObject({ logfmt: z.array(field).min(1) }),
      ],
      { error: 'must have either regex (one or a list) or logfmt (a list of fields)' },
    )
    .optional(),
  labels: z.array(field).default([]),
  count: z.array(count).default([]),
  // Fields that Claude does not get to see, such as what somebody typed as user name.
  private: z.array(field).default([]),
  // Whether Claude gets the numbers of this query.
  claude: z.boolean().default(true),
  connections: z.union([connections, z.literal(false)]).optional(),
  outgoing: outgoing.optional(),
  // The instructions that the report shows with it, see src/steps.ts.
  steps: z.enum(guides).optional(),
});

const matchValue = z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1));

const templateQueries = () =>
  examples().flatMap(({ queries }) => queries.map((one) => query.parse(one)));

const schema = z
  .strictObject({
    source: z.strictObject({
      url: httpUrl,
      tenant: text.optional(),
      timeout_seconds: z.int().min(1).max(600).default(60),
      heartbeat: text.optional(),
      max_series: z.int().min(1).max(100_000).default(500),
    }),
    // May be missing if templates are used.
    queries: z
      .array(query)
      .nullish()
      .transform((queries) => queries ?? []),
    // The queries that LogBrief brings along, see src/templates.ts.
    templates: z
      .strictObject({
        // Whether those whose logs are in Loki are used.
        detect: z.boolean().default(true),
        // Names of queries or whole templates that are not wanted.
        off: z.array(text).default([]),
        // Names of queries whose numbers Claude does not get.
        without_claude: z.array(text).default([]),
      })
      .prefault({}),
    // How fields are called in the report, such as src: Source.
    field_names: z.record(field, text).default({}),
    schedule: z
      .strictObject({
        time: timeOfDay.default('07:00'),
        period: period.default(86_400),
        timezone: z
          .string()
          .refine(isTimezone, 'must be a time zone such as Europe/Berlin')
          .default('UTC'),
        // The day on which the weekly report follows the daily one.
        weekly: z
          .enum(['off', ...weekdays], { error: 'must be off or a day such as monday' })
          .default('monday'),
      })
      .prefault({}),
    // Checks between the daily runs.
    watch: z
      .strictObject({
        every: minutes.prefault('5m'),
        // Whether bursts, and new values of counts set to alert, are sent at once.
        alerts: z.boolean().default(true),
        // For how long the heartbeat may have no lines. Without it, that is not checked.
        silence: minutes.optional(),
        // When only what is urgent is sent at once. The rest waits for the daily report.
        quiet: z
          .strictObject({
            enabled: z.boolean().default(true),
            from: timeOfDay.default('22:00'),
            to: timeOfDay.default('07:00'),
            // Names of queries, here those for new ways in and for own devices that may be infected.
            urgent: z.array(text).default(['forwards', 'firewall-access', 'ips-inside']),
          })
          .prefault({}),
      })
      .prefault({}),
    compare: z.strictObject({ remember_days: z.int().min(0).max(365).default(0) }).prefault({}),
    known: z
      .array(
        z.strictObject({
          label: text,
          match: z
            .record(
              field,
              z.union([matchValue.transform((one) => [one]), z.array(matchValue).min(1)]),
            )
            .refine((match) => Object.keys(match).length > 0, 'must name at least one field'),
          queries: z.array(text).min(1).optional(),
        }),
      )
      .default([]),
    // The services behind domains, such as cloud.example.org: Nextcloud. "-" stands for none.
    // The logo is the address of a picture, which LogBrief downloads once.
    services: z
      .record(
        text,
        z.union(
          [
            serviceName,
            z.strictObject({
              name: serviceName.optional(),
              logo: webAddress('https://example.org/logo.png').max(2_000),
            }),
          ],
          {
            error:
              'must be a name, or have a logo with an address such as https://example.org/logo.png',
          },
        ),
      )
      .nullish()
      .transform((services) => services ?? {}),
    privacy: z
      .strictObject({
        replace: z
          .union([z.enum(['all', 'public', 'private', 'none']), z.array(network)], {
            error: 'must be all, public, private, none or a list of networks',
          })
          .default('all'),
        keep: z.array(network).default([]),
      })
      .prefault({}),
    // Country and provider of public addresses, from lists that are downloaded once a week.
    origin: z
      .strictObject({
        enabled: z.boolean().default(true),
        // Whether Claude gets them, also for addresses that it does not get to see.
        claude: z.boolean().default(false),
      })
      .prefault({}),
    // Marks addresses that are known for attacks, from a list that is downloaded once a day.
    blocklist: z.strictObject({ enabled: z.boolean().default(true) }).prefault({}),
    // The public address of the own connection, which is marked as such.
    own: z
      .strictObject({
        // Whether an online service is asked for it.
        detect: z.boolean().default(true),
        // Further ones, such as the own IPv6 network.
        addresses: z.array(network).default([]),
      })
      .prefault({}),
    // Warns of certificates of the own web services that expire soon.
    certificates: z
      .strictObject({
        enabled: z.boolean().default(true),
        // Whether the domains in the logs of the reverse proxy are checked.
        detect: z.boolean().default(true),
        // Further ones.
        domains: z.array(host).default([]),
        // The reverse proxy, if the domains are not to be reached by their public address.
        connect: host.optional(),
        days: z.int().min(1).max(90).default(14),
      })
      .prefault({}),
    claude: z
      .strictObject({
        enabled: z.boolean().default(true),
        model: z
          .string()
          .regex(/^[A-Za-z0-9][\w.:@[\]-]*$/, 'must be a model such as sonnet')
          .default('sonnet'),
        language: z.enum(['de', 'en']).default('en'),
        hints: z.string().trim().default(''),
        timeout_seconds: z.int().min(10).max(3_600).default(300),
        // How many questions about reports the web interface takes within 24 hours.
        questions_per_day: z.int().min(0).max(1_000).default(20),
      })
      .prefault({}),
    // Every way is optional. A section with only comments in it counts as empty.
    delivery: z
      .strictObject({
        pushover: z
          .strictObject({
            // The whole report instead of only the status, how many things there are and the link.
            full: z.boolean().default(false),
            // Where the phone finds the web interface. LogBrief cannot know that by itself.
            link: webAddress('http://192.168.1.10:8080')
              .max(400)
              .transform((url) => url.replace(/\/+$/, ''))
              .optional(),
          })
          .optional(),
        ntfy: z.strictObject({ server: httpUrl.default('https://ntfy.sh') }).optional(),
        email: z
          .strictObject({
            host: text,
            port: z.int().min(1).max(65_535).default(587),
            security: z.enum(['starttls', 'tls', 'none']).default('starttls'),
            from: z.email(),
            to: z.array(z.email()).min(1),
          })
          .optional(),
        webhook: z.strictObject({}).optional(),
        file: z.strictObject({ directory: text }).optional(),
      })
      .nullish()
      .transform((channels) => channels ?? {}),
    web: z.strictObject({ port: z.int().min(1).max(65_535).default(8_080) }).optional(),
    storage: z
      .strictObject({
        directory: text.default('/data'),
        keep_days: z.int().min(1).max(3_650).default(90),
      })
      .prefault({}),
  })
  .superRefine((config, context) => {
    const problem = (path: (string | number)[], message: string) =>
      context.addIssue({ code: 'custom', path, message });
    if (config.watch.silence !== undefined) {
      if (!config.source.heartbeat)
        problem(['watch', 'silence'], 'needs source.heartbeat, the lines that must always exist');
      if (config.watch.silence < 2 * config.watch.every)
        problem(['watch', 'silence'], 'must be at least twice as long as watch.every');
    }
    if (config.watch.quiet.from === config.watch.quiet.to)
      problem(['watch', 'quiet', 'to'], 'must be another time than watch.quiet.from');
    if (config.queries.length === 0 && !config.templates.detect)
      problem(['queries'], 'is missing, and templates.detect is off');
    const names = new Set<string>();
    config.queries.forEach((entry, q) => {
      if (names.has(entry.name)) problem(['queries', q, 'name'], `"${entry.name}" is used twice`);
      names.add(entry.name);
      const fields = queryFields(entry);
      if (entry.parse && 'regex' in entry.parse) {
        entry.parse.regex.forEach((regex) => {
          if (groupNames(regex).length === 0)
            problem(['queries', q, 'parse', 'regex'], 'needs a named group such as (?P<src>\\S+)');
        });
      }
      entry.private.forEach((name, p) => {
        if (!fields.includes(name))
          problem(['queries', q, 'private', p], `"${name}" is no field of this query`);
      });
      const groupings = new Set<string>();
      entry.count.forEach((one, c) => {
        one.by.forEach((name, b) => {
          if (!fields.includes(name))
            problem(
              ['queries', q, 'count', c, 'by', b],
              `"${name}" is no field of this query (it has ${fields.join(', ') || 'none'}); ` +
                'read it under parse, or name it under labels if Loki already has it',
            );
        });
        one.new_by?.forEach((name, b) => {
          if (!one.by.includes(name))
            problem(['queries', q, 'count', c, 'new_by', b], `"${name}" is not one of by`);
        });
        const grouping = one.by.join(',');
        if (new Set(one.by).size < one.by.length || groupings.has(grouping))
          problem(['queries', q, 'count', c, 'by'], `counts "${grouping}" twice`);
        groupings.add(grouping);
      });
      if (entry.outgoing) {
        const { device, server, service } = entry.outgoing;
        const used = [device, server, ...service];
        for (const name of used)
          if (!fields.includes(name))
            problem(['queries', q, 'outgoing'], `"${name}" is no field of this query`);
        if (new Set(used).size < used.length)
          problem(['queries', q, 'outgoing'], 'names a field twice');
      }
      if (entry.connections) {
        const { from, to, kind } = entry.connections;
        for (const [key, name] of Object.entries({ from, to }))
          if (name !== undefined && !fields.includes(name))
            problem(['queries', q, 'connections', key], `"${name}" is no field of this query`);
        if (to === undefined && kind !== 'blocked')
          problem(['queries', q, 'connections', 'to'], 'is missing');
      }
    });
    // Known entries may also be about templates, whether they are used at the moment or not.
    const all = config.known.length > 0 ? [...config.queries, ...templateQueries()] : [];
    config.known.forEach((entry, k) => {
      entry.queries?.forEach((name, n) => {
        if (!all.some((one) => one.name === name))
          problem(['known', k, 'queries', n], `there is no query "${name}"`);
      });
      const wanted = Object.keys(entry.match);
      const applies = all.some(
        (one) =>
          (entry.queries?.includes(one.name) ?? true) &&
          wanted.every((name) => queryFields(one).includes(name)),
      );
      if (!applies)
        problem(['known', k, 'match'], `no query has the fields ${wanted.join(', ')} together`);
    });
  });

type Checked = z.output<typeof schema>;
export type Known = Checked['known'][number];
export type Query = z.output<typeof query> & {
  /** Only of a template: how its fields are called. */
  fieldNames?: Record<string, string>;
  /** Only of a template: entries to leave out besides those of the configuration. */
  known?: Known[];
};
export type Config = Omit<Checked, 'queries'> & { queries: Query[] };
export type Count = Query['count'][number];
export type Connections = z.output<typeof connections>;
export type Outgoing = z.output<typeof outgoing>;

/** How a field of a query is called in the report. */
export const fieldName = (config: Config, query: Query | undefined, field: string): string =>
  query?.fieldNames?.[field] ?? config.field_names[field] ?? field;

/** The fields that a query can count by. */
export function queryFields(entry: Pick<z.output<typeof query>, 'parse' | 'labels'>): string[] {
  const parsed = !entry.parse
    ? []
    : 'regex' in entry.parse
      ? entry.parse.regex.flatMap(groupNames)
      : entry.parse.logfmt;
  return [...new Set([...parsed, ...entry.labels])];
}

const secretName = /token|password|passwd|secret|api_?key|topic|user/i;

function describe(issue: z.core.$ZodIssue): string {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys
      .map((key) =>
        secretName.test(key)
          ? `"${key}" does not belong here, secrets are set in .env`
          : `unknown setting "${key}"`,
      )
      .join('; ');
  }
  if (issue.code === 'invalid_type' && issue.input === undefined && /undefined/.test(issue.message))
    return 'is missing';
  return issue.message;
}

/** Settings by their path such as schedule.time; null takes one out. */
export type Values = Record<string, unknown>;
type Data = Record<string, unknown>;

/** Settings that the web interface keeps as a YAML text of their own. */
export const yamlPaths: readonly string[] = ['queries', 'field_names', 'known'];
/** Ways of delivery that the web interface can switch on and off. */
export const switchable: readonly string[] = ['pushover', 'ntfy', 'email', 'webhook'];

const isData = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function valueAt(data: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((part, key) => (isData(part) ? part[key] : undefined), data);
}

function setAt(data: Data, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  let place = data;
  for (const key of keys) {
    const next = place[key];
    place = isData(next) ? next : ((place[key] = {}) as Data);
  }
  if (value === null) delete place[last];
  else place[last] = value;
}

interface Parsed {
  document: Document;
  lines: LineCounter;
}

function parseYaml(source: string, name = ''): Parsed {
  const lines = new LineCounter();
  const document = parseDocument(source, { lineCounter: lines });
  if (document.errors.length > 0)
    throw new ConfigError(document.errors.map((error) => name + error.message.split('\n')[0]!));
  return { document, lines };
}

export interface ReadConfig {
  config: Config;
  document: Document;
  /** As written, before the defaults, and also with ways of delivery that are switched off. */
  data: Data;
}

/** Checks the text of a config.yaml. Throws a ConfigError that lists every problem. */
export const parseConfig = (source: string): Config => readConfig(source).config;

/** The same with values of the web interface, which go before those of the text. */
export function readConfig(source: string, values: Values = {}): ReadConfig {
  const file = parseYaml(source);
  const own = new Map<string, Parsed>();
  const read = (): unknown => {
    const data: unknown = file.document.toJS() ?? {};
    if (!isData(data)) return data;
    for (const [path, value] of Object.entries(values)) {
      if (switchable.some((name) => path === `delivery.${name}`)) continue;
      const parsed = own.get(path);
      setAt(data, path, parsed ? parsed.document.toJS() : value);
    }
    return data;
  };
  for (const path of yamlPaths) {
    const text = values[path];
    if (typeof text === 'string') own.set(path, parseYaml(text, `${path} (web interface): `));
  }
  const input = read();
  for (const name of switchable) {
    const path = `delivery.${name}`;
    const on = values[path] ?? valueAt(file.document.toJS(), path) !== undefined;
    if (!on) {
      if (valueAt(input, path) !== undefined) setAt(input as Data, path, null);
    } else if (valueAt(input, path) === undefined) setAt(input as Data, path, {});
  }

  const result = schema.safeParse(input);
  if (result.success) {
    const data = read();
    return { config: result.data, document: file.document, data: isData(data) ? data : {} };
  }
  /** Where a setting is: the line of it, or of the closest one around it that exists. */
  const origin = (path: (string | number)[]): string => {
    const names = path.map((_, i) => path.slice(0, i + 1).join('.'));
    const web = names.some((name) => values[name] !== undefined);
    const parsed = own.get(String(path[0])) ?? (web ? undefined : file);
    const inside = parsed === file ? path : path.slice(1);
    for (let depth = inside.length; parsed && depth > 0; depth--) {
      const node = parsed.document.getIn(inside.slice(0, depth), true) as
        { range?: [number, number, number] | null } | undefined;
      if (!node?.range) continue;
      const { line } = parsed.lines.linePos(node.range[0]);
      return ` (${web ? 'web interface, ' : ''}line ${line})`;
    }
    return web ? ' (web interface)' : '';
  };
  throw new ConfigError(
    result.error.issues.map((issue) => {
      const path = issue.path.filter((part) => typeof part !== 'symbol');
      const place = path
        .map((part, i) => (typeof part === 'number' ? `[${part}]` : i > 0 ? `.${part}` : part))
        .join('');
      return `${place || 'config'}${origin(path)}: ${describe(issue)}`;
    }),
  );
}

export interface Secrets {
  claude: { variable: 'CLAUDE_CODE_OAUTH_TOKEN' | 'ANTHROPIC_API_KEY'; value: string } | undefined;
  loki: {
    token?: string | undefined;
    username?: string | undefined;
    password?: string | undefined;
  };
  pushover?: { token: string; user: string } | undefined;
  ntfy: { topic: string; token?: string | undefined } | undefined;
  smtp: { username: string; password: string } | undefined;
  webhook: { url: string; token?: string | undefined } | undefined;
  web?: { password: string } | undefined;
  /** Where signs of life go, see src/watchdog.ts. */
  watchdog?: { url: string } | undefined;
}

/** Every environment variable that LogBrief takes a secret from. */
export const secretNames = [
  'CLAUDE_CODE_OAUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'PUSHOVER_TOKEN',
  'PUSHOVER_USER',
  'NTFY_TOPIC',
  'NTFY_TOKEN',
  'SMTP_USERNAME',
  'SMTP_PASSWORD',
  'WEBHOOK_URL',
  'WEBHOOK_TOKEN',
  'WATCHDOG_URL',
  'LOKI_TOKEN',
  'LOKI_USERNAME',
  'LOKI_PASSWORD',
  'WEB_PASSWORD',
] as const;
export type SecretName = (typeof secretNames)[number];

/** Takes the secrets that the configuration needs from the environment. */
export function readSecrets(config: Config, env: NodeJS.ProcessEnv): Secrets {
  const { secrets, problems } = findSecrets(config, env);
  if (problems.length > 0) throw new ConfigError(problems);
  return secrets;
}

/** The same, but names what is wrong next to the secrets that are there. */
export function findSecrets(
  config: Config,
  env: NodeJS.ProcessEnv,
): { secrets: Secrets; problems: string[] } {
  const problems: string[] = [];
  // An empty value, as left over from .env.example, counts as not set.
  const get = (name: SecretName) => env[name]?.trim() || undefined;
  const pair = (first: SecretName, second: SecretName) => {
    if ((get(first) === undefined) !== (get(second) === undefined))
      problems.push(`${first} and ${second} must be set together`);
  };

  let claude: Secrets['claude'];
  if (config.claude.enabled) {
    const oauth = get('CLAUDE_CODE_OAUTH_TOKEN');
    const key = get('ANTHROPIC_API_KEY');
    if (oauth && key) {
      problems.push('Set only one of CLAUDE_CODE_OAUTH_TOKEN and ANTHROPIC_API_KEY');
    } else if (oauth) claude = { variable: 'CLAUDE_CODE_OAUTH_TOKEN', value: oauth };
    else if (key) claude = { variable: 'ANTHROPIC_API_KEY', value: key };
    else {
      problems.push(
        'CLAUDE_CODE_OAUTH_TOKEN (from `claude setup-token`) or ANTHROPIC_API_KEY is missing',
      );
    }
  }

  pair('LOKI_USERNAME', 'LOKI_PASSWORD');
  const loki: Secrets['loki'] = {
    token: get('LOKI_TOKEN'),
    username: get('LOKI_USERNAME'),
    password: get('LOKI_PASSWORD'),
  };
  if (loki.token && loki.username) problems.push('Set either LOKI_TOKEN or LOKI_USERNAME');

  let pushover: Secrets['pushover'];
  if (config.delivery.pushover) {
    const key = (name: SecretName) => {
      const value = get(name);
      if (!value) problems.push(`${name} is missing, delivery.pushover needs it`);
      else if (!/^[A-Za-z0-9]{30}$/.test(value))
        problems.push(`${name} must be the 30 letters and digits that Pushover shows`);
      return value ?? '';
    };
    pushover = { token: key('PUSHOVER_TOKEN'), user: key('PUSHOVER_USER') };
  }

  let ntfy: Secrets['ntfy'];
  if (config.delivery.ntfy) {
    const topic = get('NTFY_TOPIC');
    if (!topic) problems.push('NTFY_TOPIC is missing, delivery.ntfy needs it');
    else if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic))
      problems.push('NTFY_TOPIC may only have letters, digits, - and _, at most 64');
    else ntfy = { topic, token: get('NTFY_TOKEN') };
  }

  let smtp: Secrets['smtp'];
  if (config.delivery.email) {
    pair('SMTP_USERNAME', 'SMTP_PASSWORD');
    const username = get('SMTP_USERNAME');
    const password = get('SMTP_PASSWORD');
    if (username && password) smtp = { username, password };
  }

  let webhook: Secrets['webhook'];
  if (config.delivery.webhook) {
    const url = get('WEBHOOK_URL');
    if (!url || !/^https?:\/\//.test(url) || !URL.canParse(url))
      problems.push('WEBHOOK_URL is missing or no web address, delivery.webhook needs it');
    else webhook = { url, token: get('WEBHOOK_TOKEN') };
  }

  let watchdog: Secrets['watchdog'];
  const url = get('WATCHDOG_URL');
  if (url && /^https?:\/\//.test(url) && URL.canParse(url) && !new URL(url).username)
    watchdog = { url };
  else if (url) problems.push('WATCHDOG_URL must be a web address without user name and password');

  const password = config.web ? get('WEB_PASSWORD') : undefined;

  const web = password ? { password } : undefined;
  return { secrets: { claude, loki, pushover, ntfy, smtp, webhook, web, watchdog }, problems };
}
