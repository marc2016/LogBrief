// The settings of the files together with those of the web interface, which are kept in the
// data directory and go first. Only what differs from the files is kept.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, isNode, isSeq, parse, parseDocument, stringify } from 'yaml';
import { shortestPassword } from './access.ts';
import { writeWhole } from './compare.ts';
import type { Loki } from './loki.ts';
import {
  loadTemplates,
  saveTemplates,
  searchTemplates,
  type TemplateState,
  type TemplateView,
  viewTemplates,
  withTemplates,
} from './templates.ts';
import {
  type Config,
  ConfigError,
  findSecrets,
  type ReadConfig,
  readConfig,
  type SecretName,
  secretNames,
  type Secrets,
  type Values,
  valueAt,
  yamlPaths,
} from './config.ts';
import { weekdays } from './schedule.ts';

type Kind =
  | 'text'
  | 'number'
  | 'time'
  | 'timezone'
  | 'duration'
  | 'select'
  | 'switch'
  /** Switches a way of delivery on, together with its other settings. */
  | 'channel'
  | 'area'
  /** One entry in each line. */
  | 'list'
  /** A fixed choice or a list of networks. */
  | 'networks'
  /** Pairs of a domain and its service, each in fields for the domain, the name and the logo. */
  | 'services'
  /** What is used of the queries that LogBrief brings along. */
  | 'templates'
  /** A choice of the queries that send messages at once. */
  | 'queries'
  | 'yaml';

export interface Field {
  path: string;
  kind: Kind;
  options?: readonly string[];
  /** Only what the browser checks while typing; the configuration checks everything again. */
  range?: readonly [number, number];
  pattern?: string;
  /** What the web interface shows if neither a file nor a default says something. */
  fallback?: string;
}

export interface Group {
  /** The way of delivery that this group belongs to. */
  channel?: string;
  fields: readonly Field[];
  secrets: readonly SecretName[];
}

const longPeriod = '[1-9][0-9]{0,3}[hd]';
const shortPeriod = '[1-9][0-9]{0,3}[mh]';
const channel = (name: string, fields: Field[], secrets: SecretName[]): Group => ({
  channel: name,
  fields: [{ path: `delivery.${name}`, kind: 'channel' }, ...fields],
  secrets,
});

/** The pages of the settings. What depends on the container is not here. */
export const sections = {
  delivery: [
    channel(
      'pushover',
      [
        { path: 'delivery.pushover.link', kind: 'text' },
        { path: 'delivery.pushover.full', kind: 'switch', fallback: 'false' },
      ],
      ['PUSHOVER_TOKEN', 'PUSHOVER_USER'],
    ),
    channel(
      'ntfy',
      [{ path: 'delivery.ntfy.server', kind: 'text', fallback: 'https://ntfy.sh' }],
      ['NTFY_TOPIC', 'NTFY_TOKEN'],
    ),
    channel(
      'email',
      [
        { path: 'delivery.email.host', kind: 'text' },
        { path: 'delivery.email.port', kind: 'number', range: [1, 65_535], fallback: '587' },
        {
          path: 'delivery.email.security',
          kind: 'select',
          options: ['starttls', 'tls', 'none'],
          fallback: 'starttls',
        },
        { path: 'delivery.email.from', kind: 'text' },
        { path: 'delivery.email.to', kind: 'list' },
      ],
      ['SMTP_USERNAME', 'SMTP_PASSWORD'],
    ),
    channel('webhook', [], ['WEBHOOK_URL', 'WEBHOOK_TOKEN']),
  ],
  claude: [
    {
      fields: [
        { path: 'claude.enabled', kind: 'switch' },
        { path: 'claude.model', kind: 'text' },
        { path: 'claude.language', kind: 'select', options: ['de', 'en'] },
        { path: 'claude.hints', kind: 'area' },
        { path: 'claude.timeout_seconds', kind: 'number', range: [10, 3_600] },
        { path: 'claude.questions_per_day', kind: 'number', range: [0, 1_000] },
      ],
      secrets: ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY'],
    },
  ],
  schedule: [
    {
      fields: [
        { path: 'schedule.time', kind: 'time' },
        { path: 'schedule.period', kind: 'duration', pattern: longPeriod },
        { path: 'schedule.timezone', kind: 'timezone' },
        {
          path: 'schedule.weekly',
          kind: 'select',
          // The week begins on Monday here.
          options: ['off', ...weekdays.slice(1), weekdays[0]],
        },
        { path: 'compare.remember_days', kind: 'number', range: [0, 365] },
        { path: 'storage.keep_days', kind: 'number', range: [1, 3_650] },
      ],
      secrets: [],
    },
  ],
  watch: [
    {
      fields: [
        { path: 'watch.alerts', kind: 'switch' },
        { path: 'watch.every', kind: 'duration', pattern: shortPeriod },
        { path: 'watch.silence', kind: 'duration', pattern: shortPeriod },
      ],
      secrets: ['WATCHDOG_URL'],
    },
    {
      fields: [
        { path: 'watch.quiet.enabled', kind: 'switch' },
        { path: 'watch.quiet.from', kind: 'time' },
        { path: 'watch.quiet.to', kind: 'time' },
        { path: 'watch.quiet.urgent', kind: 'queries' },
      ],
      secrets: [],
    },
  ],
  known: [{ fields: [{ path: 'known', kind: 'yaml' }], secrets: [] }],
  services: [{ fields: [{ path: 'services', kind: 'services' }], secrets: [] }],
  certificates: [
    {
      fields: [
        { path: 'certificates.enabled', kind: 'switch' },
        { path: 'certificates.days', kind: 'number', range: [1, 90] },
        { path: 'certificates.detect', kind: 'switch' },
        { path: 'certificates.connect', kind: 'text' },
        { path: 'certificates.domains', kind: 'list' },
      ],
      secrets: [],
    },
  ],
  privacy: [
    {
      fields: [
        {
          path: 'privacy.replace',
          kind: 'networks',
          options: ['all', 'public', 'private', 'none', 'list'],
        },
        { path: 'privacy.keep', kind: 'list' },
        { path: 'origin.enabled', kind: 'switch' },
        { path: 'origin.claude', kind: 'switch' },
        { path: 'blocklist.enabled', kind: 'switch' },
        { path: 'own.detect', kind: 'switch' },
        { path: 'own.addresses', kind: 'list' },
      ],
      secrets: [],
    },
  ],
  queries: [
    { fields: [{ path: 'templates', kind: 'templates' }], secrets: [] },
    {
      fields: [
        { path: 'queries', kind: 'yaml' },
        { path: 'field_names', kind: 'yaml' },
      ],
      secrets: [],
    },
  ],
  source: [
    {
      fields: [
        { path: 'source.url', kind: 'text' },
        { path: 'source.heartbeat', kind: 'area' },
        { path: 'source.tenant', kind: 'text' },
        { path: 'source.timeout_seconds', kind: 'number', range: [1, 600] },
        { path: 'source.max_series', kind: 'number', range: [1, 100_000] },
      ],
      secrets: ['LOKI_USERNAME', 'LOKI_PASSWORD', 'LOKI_TOKEN'],
    },
  ],
  access: [{ fields: [], secrets: ['WEB_PASSWORD'] }],
} as const satisfies Record<string, readonly Group[]>;

export type SectionName = keyof typeof sections;
export const sectionNames = Object.keys(sections) as SectionName[];
export const groupsOf = (section: SectionName): readonly Group[] => sections[section];

const allPaths = new Set(
  sectionNames.flatMap((name) =>
    groupsOf(name).flatMap(({ fields }) => fields.map(({ path }) => path)),
  ),
);

interface Kept {
  values: Values;
  secrets: Partial<Record<SecretName, string>>;
}

function readKept(file: string): Kept {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { values: {}, secrets: {} };
    throw new ConfigError([`Cannot read ${file}: ${(error as Error).message}`]);
  }
  let kept: (Partial<Kept> & { version?: unknown }) | null;
  try {
    kept = JSON.parse(text) as typeof kept;
  } catch {
    throw new ConfigError([`${file} is damaged; without it, only the files count`]);
  }
  const { values = {}, secrets = {} } = kept ?? {};
  const unknown = [
    ...Object.keys(values).filter((path) => !allPaths.has(path)),
    ...Object.keys(secrets).filter((name) => !secretNames.includes(name as SecretName)),
  ];
  if (kept?.version !== 1 || unknown.length > 0)
    throw new ConfigError([`${file} is from another version of LogBrief ${unknown.join(', ')}`]);
  return { values, secrets };
}

/** 5400 seconds are 90m, 86400 are 24h. */
const duration = (seconds: number) =>
  seconds % 3_600 === 0 ? `${seconds / 3_600}h` : `${seconds / 60}m`;

/** Pairs as a text, without comments, so that the same pairs are always the same text. */
const pairsText = (pairs: object) =>
  Object.keys(pairs).length > 0 ? stringify(pairs, { lineWidth: 0 }).trim() : '';

/** A setting as the text that its field in the web interface has. */
function show(field: Field, { data, config }: ReadConfig): string {
  let value = valueAt(data, field.path);
  if (field.kind === 'channel') value = valueAt(config, field.path) !== undefined;
  if (field.kind === 'services') return pairsText(config.services);
  if (field.kind === 'templates') return pairsText(config.templates);
  value ??= valueAt(config, field.path) ?? field.fallback ?? '';
  if (field.kind === 'duration' && typeof value === 'number') return duration(value);
  return (Array.isArray(value) ? value.join('\n') : String(value)).trim();
}

/** A part of config.yaml as a text of its own, with its comments. */
function partOf({ document, data }: ReadConfig, path: string): string {
  const node: unknown = document.get(path, true);
  if (!isNode(node)) return '';
  try {
    const part = new Document();
    part.contents = node as typeof part.contents;
    return part.toString({ lineWidth: 0 }).trim();
  } catch {
    // It refers to an anchor in another part.
    return stringify(valueAt(data, path), { lineWidth: 0 }).trim();
  }
}

/** What to keep for the text of a field; null takes the setting out. */
function valueOf(field: Field, text: string): unknown {
  if (field.kind === 'switch' || field.kind === 'channel') return text === 'true';
  // Choosing none is not the same as the default.
  if (field.kind === 'queries') return text.split('\n').filter(Boolean);
  if (text === '') return null;
  if (field.kind === 'services' || field.kind === 'templates') return parse(text) as unknown;
  if (field.kind === 'number') return /^\d+$/.test(text) ? Number(text) : text;
  if (field.kind === 'list' || (field.kind === 'networks' && !field.options?.includes(text)))
    return text.split(/[\s,;]+/).filter(Boolean);
  return text;
}

/** The names in a form for whether a template is used, and what one of its queries is for. */
export const templateOn = (id: string) => `templates.on.${id}`;
export const templateUse = (query: string) => `templates.use.${query}`;

/** Tells in a form that a choice was shown, even if nothing is chosen. */
export const shownMark = ({ path }: Field) => `${path}.shown`;

/** The text of a field in a sent form; undefined if the form does not have it. */
export function sentText(field: Field, form: URLSearchParams): string | undefined {
  if (field.kind === 'services') {
    const values = form.getAll(`${field.path}.value`);
    const names = form.getAll(`${field.path}.name`);
    const logos = form.getAll(`${field.path}.logo`);
    const pairs = values.flatMap((one, i): [string, unknown][] => {
      const [value, name, logo] = [one, names[i], logos[i]].map((text) => text?.trim());
      if (!value || (!name && !logo)) return [];
      return [[value, logo ? { ...(name && { name }), logo } : name]];
    });
    return pairsText(Object.fromEntries(pairs));
  }
  if (field.kind === 'templates') {
    // Only the page has this; without it, the form is about something else.
    const shown = form.getAll('templates.shown');
    if (shown.length === 0) return undefined;
    const queries = [...form].filter(([name]) => name.startsWith(templateUse('')));
    const having = (use: string) =>
      queries.filter(([, one]) => one === use).map(([name]) => name.slice(templateUse('').length));
    return pairsText({
      detect: form.has('templates.detect'),
      off: [...shown.filter((id) => !form.has(templateOn(id))), ...having('off')],
      without_claude: having('report'),
    });
  }
  if (field.kind === 'queries')
    return form.has(shownMark(field)) ? form.getAll(field.path).join('\n') : undefined;
  const text = form.get(field.path)?.replaceAll('\r\n', '\n').trim();
  if (field.kind === 'switch' || field.kind === 'channel') return String(text !== undefined);
  if (field.kind === 'networks' && text === 'list')
    return (form.get(`${field.path}.list`) ?? '').replaceAll('\r\n', '\n').trim();
  return text;
}

/** Where secrets are sent: a setting, or a secret that is an address itself. */
const destinations: readonly {
  of: SectionName;
  address: string;
  secrets: readonly SecretName[];
}[] = [
  { of: 'source', address: 'source.url', secrets: ['LOKI_PASSWORD', 'LOKI_TOKEN'] },
  { of: 'delivery', address: 'delivery.ntfy.server', secrets: ['NTFY_TOPIC', 'NTFY_TOKEN'] },
  { of: 'delivery', address: 'delivery.email.host', secrets: ['SMTP_PASSWORD'] },
  { of: 'delivery', address: 'WEBHOOK_URL', secrets: ['WEBHOOK_TOKEN'] },
];
/** How the problem goes on after the name of the secret. */
export const enterAgain = 'has to be entered again, because its address is another one';

/** Marks in a form that a secret is to be taken out. */
export const removal = (name: SecretName) => `remove.${name}`;

export class Settings {
  /** Called when something was saved. */
  onChange: () => void = () => {};
  readonly #source: string;
  readonly #env: NodeJS.ProcessEnv;
  readonly #file: string;
  /** What the files alone say. */
  readonly #base: ReadConfig;
  #kept: Kept;
  #read: ReadConfig;
  #templates: TemplateState;
  /** With the queries of the templates. */
  #active: Config;
  #secrets: Secrets;
  #problems: string[];

  /** Reads and checks config.yaml, the environment and what the web interface has kept. */
  constructor(path: string, env: NodeJS.ProcessEnv) {
    try {
      this.#source = readFileSync(path, 'utf8');
    } catch (error) {
      throw new ConfigError([`Cannot read ${path}: ${(error as Error).message}`]);
    }
    this.#env = env;
    this.#base = readConfig(this.#source);
    this.#file = join(this.#base.config.storage.directory, 'settings.json');
    this.#kept = readKept(this.#file);
    this.#read = readConfig(this.#source, this.#kept.values);
    this.#templates = loadTemplates(this.#base.config.storage.directory);
    this.#active = withTemplates(this.#read, this.#templates);
    ({ secrets: this.#secrets, problems: this.#problems } = this.#find(this.#read, this.#kept));
  }

  get config(): Config {
    return this.#active;
  }

  /** The queries that LogBrief brings along, and which of them are used. */
  get templates(): TemplateView[] {
    return viewTemplates(this.#read, this.#templates);
  }

  /**
   * Looks for logs that templates are for, and uses these from now on. Fails if Loki cannot
   * be asked.
   * @returns the titles of the queries that were added
   */
  async findTemplates(loki: Loki, now: number, save = true): Promise<string[]> {
    if (!this.config.templates.detect) return [];
    const { directory } = this.config.storage;
    const state = await searchTemplates(loki, this.#templates, now);
    const before = new Set(this.config.queries.map(({ name }) => name));
    const changed = JSON.stringify(state) !== JSON.stringify(this.#templates);
    this.#templates = state;
    this.#active = withTemplates(this.#read, state);
    const added = this.config.queries.filter(({ name }) => !before.has(name));
    if (added.length > 0) this.onChange();
    if (changed && save) saveTemplates(directory, state);
    return added.map(({ name, title }) => title ?? name);
  }

  get secrets(): Secrets {
    return this.#secrets;
  }

  /** What is wrong with the secrets. No report can be made until it is solved. */
  get problems(): readonly string[] {
    return this.#problems;
  }

  /** The names of everything that the web interface sets. */
  get changed(): string[] {
    return [...Object.keys(this.#kept.values), ...Object.keys(this.#kept.secrets)];
  }

  /** The secrets that are still taken from the environment. */
  get fromEnvironment(): SecretName[] {
    return secretNames.filter(
      (name) => this.#env[name]?.trim() && this.#kept.secrets[name] === undefined,
    );
  }

  text(field: Field): string {
    return this.#text(field, this.#read, this.#kept.values);
  }

  hasSecret(name: SecretName): boolean {
    return Boolean((this.#kept.secrets[name] ?? this.#env[name])?.trim());
  }

  isChanged(section: SectionName): boolean {
    return groupsOf(section).some(
      ({ fields, secrets }) =>
        fields.some(({ path }) => path in this.#kept.values) ||
        secrets.some((name) => name in this.#kept.secrets),
    );
  }

  /** Saves what a form has for a page. Throws a ConfigError and saves nothing if it is wrong. */
  save(section: SectionName, form: URLSearchParams): void {
    const kept = this.#with(section, form);
    this.#checkSecrets(section, form, kept);
    this.#keep(kept);
  }

  /** Adds an entry to the known ones, after those that are there. */
  addKnown(entry: { label: string; match: Record<string, string>; queries?: string[] }): void {
    this.#editKnown((document) => {
      const node = document.createNode(entry);
      if (isSeq(document.contents) && document.contents.items.length > 0)
        document.contents.add(node);
      else document.contents = document.createNode([node]);
    });
  }

  /**
   * Takes out the known entry at a place, if it is still the expected one.
   * @param expected the entry as in the configuration, as JSON
   */
  removeKnown(index: number, expected: string): boolean {
    if (JSON.stringify(this.config.known[index]) !== expected) return false;
    this.#editKnown((document) => document.delete(index));
    return true;
  }

  #editKnown(edit: (document: Document) => void): void {
    const document: Document = parseDocument(this.text({ path: 'known', kind: 'yaml' }));
    edit(document);
    const { contents } = document;
    const isEmpty = isSeq(contents) && contents.items.length === 0;
    const text = isEmpty ? '' : document.toString({ lineWidth: 0 });
    this.save('known', new URLSearchParams({ known: text }));
  }

  /**
   * Whoever knows the password of the web interface may use the other credentials, but not find
   * them out. So those that are kept do not go to another address.
   */
  #checkSecrets(section: SectionName, form: URLSearchParams, kept: Kept): void {
    const password = form.get('WEB_PASSWORD')?.trim();
    if (section === 'access' && password && password.length < shortestPassword)
      throw new ConfigError([`WEB_PASSWORD must have at least ${shortestPassword} characters`]);
    const read = readConfig(this.#source, kept.values);
    const secretOf = ({ secrets }: Kept, name: SecretName) =>
      (secrets[name] ?? this.#env[name])?.trim() ?? '';
    const problems = destinations.flatMap(({ of, address, secrets }) => {
      if (of !== section) return [];
      const field = groupsOf(section)
        .flatMap(({ fields }) => fields)
        .find(({ path }) => path === address);
      const [before, after] = field
        ? [this.text(field), this.#text(field, read, kept.values)]
        : [this.#kept, kept].map((one) => secretOf(one, address as SecretName));
      if (before === after) return [];
      return secrets
        .filter((name) => secretOf(kept, name) && !form.get(name)?.trim())
        .map((name) => `${name} ${enterAgain}`);
    });
    if (problems.length > 0) throw new ConfigError(problems);
  }

  /** The configuration as it would be with a form. Throws a ConfigError if it is wrong. */
  check(section: SectionName, form: URLSearchParams): Config {
    return readConfig(this.#source, this.#with(section, form).values).config;
  }

  #with(section: SectionName, form: URLSearchParams): Kept {
    const { values, secrets } = this.#copy();
    for (const group of groupsOf(section)) {
      const off = group.channel && !form.has(`delivery.${group.channel}`);
      for (const field of group.fields) {
        // What is switched off keeps its settings for later.
        if (off && field.kind !== 'channel') continue;
        const text = sentText(field, form);
        if (text === undefined) continue;
        if (text === this.#text(field, this.#base, {})) delete values[field.path];
        else values[field.path] = valueOf(field, text);
      }
      const sent = group.secrets.filter((name) => {
        const secret = form
          .get(name)
          ?.replace(/\p{Cc}/gu, '')
          .trim();
        if (secret) secrets[name] = secret;
        return secret;
      });
      // Only one of the two may be set, so a new one replaces the other.
      const replaced = section === 'claude' && sent.length === 1;
      for (const name of group.secrets) {
        if (sent.includes(name) || name === 'WEB_PASSWORD') continue;
        if (!replaced && !form.has(removal(name))) continue;
        if (this.#env[name]?.trim()) secrets[name] = '';
        else delete secrets[name];
      }
    }
    return { values, secrets };
  }

  /** Goes back to what the files say for a page. */
  reset(section: SectionName): void {
    const { values, secrets } = this.#copy();
    for (const group of groupsOf(section)) {
      for (const { path } of group.fields) delete values[path];
      for (const name of group.secrets) delete secrets[name];
    }
    this.#keep({ values, secrets });
  }

  /** Takes over the secrets of the environment, which are not needed there afterwards. */
  adopt(): void {
    const { values, secrets } = this.#copy();
    for (const name of this.fromEnvironment) secrets[name] = this.#env[name]!.trim();
    this.#keep({ values, secrets });
  }

  #copy(): Kept {
    return { values: { ...this.#kept.values }, secrets: { ...this.#kept.secrets } };
  }

  #text(field: Field, read: ReadConfig, values: Values): string {
    if (!yamlPaths.includes(field.path)) return show(field, read);
    const own = values[field.path];
    if (own === null) return '';
    return typeof own === 'string' ? own : partOf(this.#base, field.path);
  }

  #find({ config }: ReadConfig, { secrets }: Kept) {
    return findSecrets(config, { ...this.#env, ...secrets });
  }

  #keep(kept: Kept): void {
    const read = readConfig(this.#source, kept.values);
    const { secrets, problems } = this.#find(read, kept);
    // What is missing already may be entered one after the other.
    const added = problems.filter((problem) => !this.#problems.includes(problem));
    if (!secrets.web) added.push('WEB_PASSWORD is missing');
    if (added.length > 0) throw new ConfigError(added);
    writeWhole(this.#file, JSON.stringify({ version: 1, ...kept }, undefined, 2));
    this.#kept = kept;
    this.#read = read;
    this.#active = withTemplates(read, this.#templates);
    this.#secrets = secrets;
    this.#problems = problems;
    this.onChange();
  }
}
