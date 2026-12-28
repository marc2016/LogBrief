// Looks at the certificates of the own web services, so that a failed renewal shows before
// browsers refuse them. Only a TLS handshake is made; nothing is asked for.
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { connect, type TLSSocket } from 'node:tls';
import { writeWhole } from './compare.ts';
import type { Config } from './config.ts';
import { connectionsOf } from './connections.ts';
import { originsSince, watchOwnAddress } from './own.ts';
import { isInternal } from './privacy.ts';
import { isDomain } from './services.ts';
import type { QueryResult } from './summary.ts';
import { texts } from './texts.ts';

const day = 86_400;
const timeout = 10_000;
const attempts = 2;
/** How long a domain from the logs is still checked if nobody visits it. */
const rememberedFor = 30 * day;
/** Visitors choose the names in the logs, so there may be any number of them. */
const mostFound = 50;
const atOnce = 8;

/** What a report says about certificates. */
export interface CertificateWarning {
  /** All that have this certificate. */
  domains: string[];
  /** In seconds since 1970. Missing if the certificate could not be read. */
  expires?: number | undefined;
  failure?: string | undefined;
}

/** What is known about a domain from the last check. */
export interface CheckedDomain {
  /** When it was last in the logs, in seconds since 1970. Missing if it is only configured. */
  seen?: number | undefined;
  /** Until when its certificate is valid. After a failure, that of the last success. */
  expires?: number | undefined;
  failure?: string | undefined;
}

type Checked = Record<string, CheckedDomain>;

interface Certificate {
  starts: number;
  expires: number;
  fingerprint: string;
}

export interface CheckOptions {
  config: Config;
  now: number;
  dryRun?: boolean;
  log: (message: string) => void;
  /** Replaced in the tests. */
  resolve?: (host: string) => Promise<string[]>;
  port?: number;
}

const pathOf = (directory: string) => join(directory, 'certificates.json');

/** The domains of the last check. */
export function loadCertificates(directory: string): Checked {
  try {
    const kept = JSON.parse(readFileSync(pathOf(directory), 'utf8')) as {
      version?: number;
      domains?: Checked;
    } | null;
    if (kept?.version === 1 && kept.domains) return kept.domains;
  } catch {
    // Nothing was checked yet, or the file is damaged; the next check replaces it.
  }
  return {};
}

/** The domains of services in the logs, the most frequent first. */
export function domainsIn(config: Config, results: readonly QueryResult[]): string[] {
  const found = new Map<string, number>();
  for (const { name, counts } of results) {
    const query = config.queries.find((one) => one.name === name);
    const to = query && connectionsOf(query)?.to;
    if (to === undefined) continue;
    // Each count has all lines, so one that names the service is enough.
    const count = counts.find(({ by }) => by.includes(to));
    const place = count?.by.indexOf(to) ?? -1;
    for (const { values, count: lines } of count?.entries ?? []) {
      const domain = (values[place] ?? '').toLowerCase().replace(/\.$/, '');
      if (isDomain(domain)) found.set(domain, (found.get(domain) ?? 0) + lines);
    }
  }
  return [...found].sort(([, a], [, b]) => b - a).map(([domain]) => domain);
}

function split(address: string): { host: string; port?: number } {
  const [host = '', port] = address.split(':');
  return port === undefined ? { host } : { host, port: Number(port) };
}

/** Makes a TLS handshake and hangs up. */
function readCertificate(
  target: { host: string; port: number },
  domain: string,
  otherNames: string,
): Promise<Certificate> {
  return new Promise((resolve, reject) => {
    const byName = isIP(domain) === 0;
    let socket: TLSSocket | undefined = undefined;
    const timer = setTimeout(() => done(new Error(`no answer in ${timeout / 1_000} s`)), timeout);
    function done(result: Certificate | Error): void {
      clearTimeout(timer);
      socket?.destroy();
      if (result instanceof Error) reject(result);
      else resolve(result);
    }
    socket = connect({
      ...target,
      ...(byName && { servername: domain }),
      // Also those that have expired are to be read. Nothing is sent or believed.
      rejectUnauthorized: false,
    });
    socket.on('error', done);
    socket.on('close', () => done(new Error('the connection was closed')));
    socket.on('secureConnect', () => {
      const certificate = socket.getPeerX509Certificate();
      if (!certificate) return done(new Error('there is no certificate'));
      if (byName && !certificate.checkHost(domain)) return done(new Error(otherNames));
      done({
        starts: Date.parse(certificate.validFrom) / 1_000,
        expires: Date.parse(certificate.validTo) / 1_000,
        fingerprint: certificate.fingerprint256,
      });
    });
  });
}

const resolveAll = async (host: string) =>
  (await lookup(host, { all: true })).map(({ address }) => address);

/**
 * Checks the certificates of all domains that are configured, in the logs or remembered.
 * @param found the domains in the logs, the most frequent first
 */
export async function checkCertificates(
  options: CheckOptions,
  found: readonly string[],
): Promise<CertificateWarning[]> {
  const { config, now, log, resolve = resolveAll, port: usualPort = 443 } = options;
  const { enabled, detect, domains, connect: proxy, days } = config.certificates;
  const { directory } = config.storage;
  if (!enabled) return [];
  const t = texts[config.claude.language].certificates;
  const before = loadCertificates(directory);
  const listed = new Set(domains);

  const seen = new Map<string, number | undefined>(domains.map((domain) => [domain, undefined]));
  if (detect) {
    const remembered = Object.entries(before).filter(
      ([, one]) => one.expires !== undefined && (one.seen ?? -Infinity) > now - rememberedFor,
    );
    // The remembered ones first: they had a certificate, unlike what a visitor made up.
    const all = new Map(remembered.map(([domain, one]) => [domain, one.seen]));
    for (const domain of found) all.set(domain, now);
    for (const [domain, last] of [...all].filter(([one]) => !listed.has(one)).slice(0, mostFound))
      seen.set(domain, last);
  }
  if (seen.size === 0) return [];
  await watchOwnAddress(config, now, log);
  const findOrigin = originsSince(config, now);

  /** Where to connect to for a domain. */
  async function targetOf(domain: string): Promise<{ host: string; port: number }> {
    const { host, port } = split(domain);
    if (port !== undefined) return { host, port };
    if (proxy !== undefined) return { port: usualPort, ...split(proxy) };
    if (listed.has(domain)) return { host, port: usualPort };
    // A visitor could otherwise send LogBrief to any address.
    const addresses = await resolve(host);
    const own = addresses.find((one) => isInternal(one) || findOrigin(one)?.own);
    if (own === undefined) throw new Error(t.notOwn);
    return { host: own, port: usualPort };
  }

  const read = new Map<string, Certificate | Error>();
  const waiting = [...seen.keys()];
  const work = async () => {
    for (let domain = waiting.shift(); domain !== undefined; domain = waiting.shift()) {
      for (let left = listed.has(domain) ? attempts : 1; left > 0; left--)
        try {
          const target = await targetOf(domain);
          read.set(domain, await readCertificate(target, split(domain).host, t.otherNames));
          break;
        } catch (error) {
          read.set(domain, error as Error);
        }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));

  const checked: Checked = {};
  const expiring = new Map<string, CertificateWarning & { expires: number }>();
  const failed: CertificateWarning[] = [];
  for (const [domain, last] of seen) {
    const result = read.get(domain)!;
    if (result instanceof Error) {
      const failure = result.message || (result as NodeJS.ErrnoException).code || result.name;
      const expires = Object.hasOwn(before, domain) ? before[domain]!.expires : undefined;
      checked[domain] = { seen: last, expires, failure };
      log(`Certificate of ${domain}: ${failure}`);
      if (listed.has(domain)) failed.push({ domains: [domain], failure });
      continue;
    }
    const { starts, expires, fingerprint } = result;
    checked[domain] = { seen: last, expires };
    if (expires - now > Math.min(days * day, (expires - starts) / 3)) continue;
    const same = expiring.get(fingerprint);
    if (same) same.domains.push(domain);
    else expiring.set(fingerprint, { domains: [domain], expires });
  }
  if (!options.dryRun)
    try {
      writeWhole(pathOf(directory), JSON.stringify({ version: 1, domains: checked }));
    } catch (error) {
      log(`The checked certificates could not be saved: ${(error as Error).message}`);
    }
  return [...[...expiring.values()].sort((a, b) => a.expires - b.expires), ...failed];
}
