// The queries that LogBrief brings along. A template is used as soon as Loki has lines of its
// source, and what somebody has set up on their own goes before it.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeWhole } from './compare.ts';
import { type Config, parseConfig, type Query, type ReadConfig } from './config.ts';
import { examples } from './examples.ts';
import type { Loki } from './loki.ts';
import { countLines } from './summary.ts';
import type { Language } from './texts.ts';

/** What is remembered in the data directory. */
export interface TemplateState {
  version: 1;
  /** The template queries whose source had lines, with the time when that was noticed. */
  found: Record<string, number>;
  /**
   * Fingerprints of all template queries that this installation has ever brought along. A query
   * of the configuration that is one of them was only copied, so the newest one replaces it.
   */
  shipped: string[];
}

export type Use =
  /** The template is used. */
  | 'found'
  /** It is used in place of an unchanged copy in the configuration. */
  | 'copy'
  /** The configuration has a query of its own instead. */
  | 'own'
  /** Loki has no lines for it. */
  | 'missing';

export interface TemplateQuery {
  query: Query;
  use: Use;
}

export interface TemplateView {
  id: string;
  title: string;
  /** What Claude is told about its logs. */
  hints: string;
  queries: TemplateQuery[];
}

interface Template {
  id: string;
  title: string;
  config: Config;
  prints: string[];
}

const day = 86_400;
/** For how many days back lines are looked for; some services are quiet for days. */
const lookBack = 7;

const spaceless = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The same for the same query, however it is written in YAML. */
function fingerprint(query: unknown): string {
  const sorted = JSON.stringify(query, (_, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
  return createHash('sha256').update(sorted).digest('hex').slice(0, 16);
}

let read: Template[] | undefined;
const templates = (): readonly Template[] =>
  (read ??= examples().map(({ id, title, text, queries }) => ({
    id,
    title,
    config: parseConfig(text),
    prints: queries.map(fingerprint),
  })));

const statePath = (directory: string) => join(directory, 'templates.json');

export function loadTemplates(directory: string): TemplateState {
  try {
    const state = JSON.parse(readFileSync(statePath(directory), 'utf8')) as TemplateState | null;
    if (state?.version === 1 && Array.isArray(state.shipped) && typeof state.found === 'object')
      return state;
  } catch {
    // Without it, the templates are looked for again.
  }
  return { version: 1, found: {}, shipped: [] };
}

export const saveTemplates = (directory: string, state: TemplateState): void =>
  writeWhole(statePath(directory), JSON.stringify(state));

/** The labels at the start of a log query, which name its source. */
export const sourceOf = (logql: string): string =>
  /^\s*(\{(?:[^"`}]|"(?:[^"\\]|\\.)*"|`[^`]*`)*\})/.exec(logql)?.[1] ?? logql;

/** Looks in Loki for the sources of templates that were not found yet. */
export async function searchTemplates(
  loki: Loki,
  state: TemplateState,
  now: number,
): Promise<TemplateState> {
  const missing = templates()
    .flatMap(({ config }) => config.queries)
    .filter(({ name }) => !Object.hasOwn(state.found, name));
  const found = { ...state.found };
  const window = { start: now - lookBack * day, end: now };
  for (const source of new Set(missing.map(({ logql }) => sourceOf(logql)))) {
    if ((await countLines(loki, source, window)) === 0) continue;
    for (const { name, logql } of missing) if (sourceOf(logql) === source) found[name] = now;
  }
  const shipped = [...new Set([...state.shipped, ...templates().flatMap(({ prints }) => prints)])];
  return { version: 1, found, shipped };
}

/** The names in the configuration that only are copies of template queries. */
function copiesIn({ config, data }: ReadConfig, { shipped }: TemplateState): Set<string> {
  const written = Array.isArray(data.queries) ? (data.queries as unknown[]) : [];
  const prints = new Set([...shipped, ...templates().flatMap((one) => one.prints)]);
  return new Set(
    config.queries
      .filter((_, i) => written[i] !== undefined && prints.has(fingerprint(written[i])))
      .map(({ name }) => name),
  );
}

/** What is used of each template, and what not. */
export function viewTemplates(read: ReadConfig, state: TemplateState): TemplateView[] {
  const copies = copiesIn(read, state);
  const own = read.config.queries.filter(({ name }) => !copies.has(name));
  const names = new Set(own.map(({ name }) => name));
  const lines = new Set(own.map(({ logql }) => spaceless(logql)));
  const useOf = ({ name, logql }: Query): Use => {
    if (names.has(name) || lines.has(spaceless(logql))) return 'own';
    if (copies.has(name)) return 'copy';
    return Object.hasOwn(state.found, name) ? 'found' : 'missing';
  };
  const { language } = read.config.claude;
  return templates().map(({ id, title, config }) => ({
    id,
    title,
    hints: config.claude.hints,
    queries: config.queries.map((query) => ({
      query: translated(query, config.field_names, language),
      use: useOf(query),
    })),
  }));
}

/** The configuration together with the queries of the templates that are used. */
export function withTemplates(read: ReadConfig, state: TemplateState): Config {
  const { config } = read;
  const { detect, off, without_claude: withoutClaude } = config.templates;
  if (!detect) return config;

  // Names that were only copied from a template are no reason to change those of another one.
  const chosen = Object.entries(config.field_names).filter(
    ([field, name]) => !templates().some((one) => one.config.field_names[field] === name),
  );
  const views = viewTemplates(read, state);
  const used = new Map<string, Query>();
  const replaced = new Set<string>();
  const hints = [config.claude.hints];
  for (const { id, queries } of views) {
    const template = templates().find((one) => one.id === id)!.config;
    let active = false;
    for (const { query, use } of queries) {
      const { name } = query;
      if (use === 'copy') replaced.add(name);
      if (use === 'own' || use === 'missing' || off.includes(id) || off.includes(name)) continue;
      active = true;
      used.set(name, {
        ...query,
        claude: query.claude && !withoutClaude.includes(name),
        fieldNames: { ...query.fieldNames, ...Object.fromEntries(chosen) },
        known: template.known.filter((entry) => entry.queries?.includes(name) ?? true),
      });
    }
    const hint = template.claude.hints;
    if (active && !spaceless(hints.join(' ')).includes(spaceless(hint))) hints.push(hint);
  }
  // A template takes the place of its copy, the others come after the own queries.
  const inPlace = config.queries.flatMap((query) =>
    replaced.has(query.name) ? (used.get(query.name) ?? []) : [query],
  );
  const further = [...used.values()].filter(({ name }) => !replaced.has(name));
  return {
    ...config,
    claude: { ...config.claude, hints: hints.filter(Boolean).join('\n') },
    queries: [...inPlace, ...further],
  };
}

/** What is named under templates or as urgent, but does not exist. */
export function unknownNames({ templates: set, watch, queries }: Config): string[] {
  const names = new Set(
    templates().flatMap(({ id, config }) => [id, ...config.queries.map(({ name }) => name)]),
  );
  const own = new Set(queries.map(({ name }) => name));
  return [
    ...[...set.off, ...set.without_claude].filter((name) => !names.has(name)),
    ...watch.quiet.urgent.filter((name) => !names.has(name) && !own.has(name)),
  ];
}

const inLanguage = (text: string, language: Language): string =>
  language === 'en' ? (english[text] ?? text) : text;

function translated(query: Query, fieldNames: Config['field_names'], language: Language): Query {
  const title = query.title && inLanguage(query.title, language);
  return {
    ...query,
    ...(title && { title }),
    fieldNames: Object.fromEntries(
      Object.entries(fieldNames).map(([field, name]) => [field, inLanguage(name, language)]),
    ),
    count: query.count.map((count) =>
      count.title ? { ...count, title: inLanguage(count.title, language) } : count,
    ),
  };
}

/** The examples are in German. */
export const english: Readonly<Record<string, string>> = {
  Abgewiesen: 'Refused',
  'Abgewiesene Anmeldungen an Home Assistant': 'Refused logins to Home Assistant',
  Adresse: 'Address',
  Aktion: 'Action',
  Angriffserkennung: 'Intrusion prevention',
  'Auffällige eigene Geräte': 'Conspicuous own devices',
  'Auffälliges Gerät': 'Conspicuous device',
  Benutzer: 'User',
  Bereich: 'Component',
  Dienst: 'Service',
  'Dienst und Status': 'Service and status',
  'DNS-Anfragen': 'DNS queries',
  Domain: 'Domain',
  'Erkannter Angriff': 'Detected attack',
  'Fehler in Home Assistant': 'Errors in Home Assistant',
  'Fehlgeschlagene Anmeldungen an Nextcloud': 'Failed logins to Nextcloud',
  'Fehlgeschlagene Anmeldungen per SSH': 'Failed logins by SSH',
  'Freigabe von außen': 'Opening to the outside',
  Gerät: 'Device',
  'Gerät und Port': 'Device and port',
  'Geräte im Netz': 'Devices in the network',
  'Geräte mit zu vielen Anfragen': 'Devices with too many queries',
  Gesperrt: 'Banned',
  'IP-Adresse': 'IP address',
  'MAC-Adresse': 'MAC address',
  Meldung: 'Message',
  'Meldungen von Pi-hole': 'Messages of Pi-hole',
  Name: 'Name',
  Netz: 'Network',
  'Offener Port der Firewall': 'Open port of the firewall',
  Port: 'Port',
  Protokoll: 'Protocol',
  Quelle: 'Source',
  Rechner: 'Machine',
  Regel: 'Rule',
  Status: 'Status',
  Stufe: 'Level',
  'Verbindungen ins Internet': 'Connections to the internet',
  'Verbindungen über Streams': 'Connections through streams',
  Von: 'From',
  'Von außen geblockt': 'Blocked from the outside',
  'Von Home Assistant gesperrte Adressen': 'Addresses banned by Home Assistant',
  'Von innen geblockt': 'Blocked from the inside',
  'Von Pi-hole geblockt': 'Blocked by Pi-hole',
  'Vom Proxy oder Dienst abgewiesen': 'Refused by the proxy or a service',
  'Weiterleitungen von außen': 'Forwardings from the outside',
  'Wer hat es versucht': 'Who tried',
  'Wer war wo': 'Who was where',
  Ziel: 'Destination',
  'Ziel der Versuche': 'Target of the attempts',
  'Zugriffe über den Proxy': 'Access through the proxy',
  'Zugriffe von außen auf die Firewall': 'Access from the outside to the firewall',
};
