// Sends a report on all configured ways. One that fails does not stop the others.
import { setTimeout as sleep } from 'node:timers/promises';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';
import { clean } from './clean.ts';
import { writeWhole } from './compare.ts';
import type { Config, Secrets } from './config.ts';
import { type Report, renderText, reportTitle } from './report.ts';
import { renderShort, shortTitle } from './short.ts';
import { type Status, texts } from './texts.ts';

const allChannels = ['pushover', 'ntfy', 'email', 'webhook', 'file'] as const;
export type Channel = (typeof allChannels)[number];

export interface Delivered {
  channel: Channel;
  /** Why it failed, or undefined if it arrived. */
  error?: string;
}

const timeout = 30_000;
// ntfy turns longer messages into an attachment, or refuses them.
const ntfyLimit = 4_096;
const pushoverUrl = 'https://api.pushover.net/1/messages.json';
// Pushover counts characters, not bytes.
const pushoverLimit = 1_024;
const characters = (text: string) => [...text].length;

/** The configured ways of delivery, possibly none. */
export function channelsOf(config: Config['delivery']): Channel[] {
  return allChannels.filter((name) => config[name]);
}

/** An answer that another attempt would not change. */
class Refused extends Error {}

/** Cuts a text at the end of a line so that it fits, and says so. */
export function shorten(
  text: string,
  limit: number,
  note: string,
  size: (text: string) => number = Buffer.byteLength,
): string {
  if (size(text) <= limit) return text;
  const room = limit - size(`\n${note}`);
  let short = '';
  for (const line of text.split('\n')) {
    if (size(`${short}${line}\n`) > room) break;
    short += `${line}\n`;
  }
  return `${short.trimEnd()}\n${note}`;
}

/** The name of a report in files, in its own time zone: 2026-01-31_0700. */
export function reportName(report: Pick<Report, 'created' | 'timezone'>): string {
  const time = new Intl.DateTimeFormat('sv-SE', {
    timeZone: report.timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(report.created * 1_000);
  return time.replace(' ', '_').replace(':', '');
}

/** The name of a file or page for a report, with what kind it is. */
const fullName = (report: Report) => `${reportName(report)}${report.kind ? `_${report.kind}` : ''}`;

/** The page of a report. Messages between the reports are not kept, but the start page has them. */
const pageOf = (report: Report) =>
  report.kind === undefined || report.kind === 'week' ? `/reports/${fullName(report)}` : '/';

/** What a service says is wrong. Pushover gives a list of reasons among other things. */
function reasonIn(answer: string): string {
  try {
    const { errors } = JSON.parse(answer) as { errors?: unknown };
    if (Array.isArray(errors) && errors.length > 0) return errors.join(', ');
  } catch {
    // It is not JSON, so it is shown as it is.
  }
  return answer;
}

async function post(
  url: string,
  body: unknown,
  token?: string,
  finalErrors = false,
): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  const answer = await response.text();
  if (response.ok) return;
  const message = `answer ${response.status}: ${clean(reasonIn(answer))}`;
  if (finalErrors && response.status >= 400 && response.status < 500) throw new Refused(message);
  throw new Error(message);
}

const ntfyLook: Record<Status, { priority: number; tags: string[] }> = {
  ok: { priority: 3, tags: ['white_check_mark'] },
  unrated: { priority: 3, tags: ['bar_chart'] },
  attention: { priority: 4, tags: ['warning'] },
  critical: { priority: 5, tags: ['rotating_light'] },
  failed: { priority: 4, tags: ['x'] },
};

// 1 also sounds in the quiet hours. 2 would repeat until somebody confirms it.
const pushoverPriority: Record<Status, number> = {
  ok: 0,
  unrated: 0,
  attention: 1,
  critical: 1,
  failed: 1,
};

function sender(
  channel: Channel,
  report: Report,
  config: Config['delivery'],
  secrets: Secrets,
): () => Promise<void> {
  const title = reportTitle(report);
  const text = renderText(report);
  switch (channel) {
    case 'pushover': {
      const { full, link } = config.pushover!;
      // Pushover asks not to repeat what it refused, and blocks those who do.
      return () =>
        post(
          pushoverUrl,
          {
            ...secrets.pushover!,
            title: full ? title : shortTitle(report),
            message: full
              ? shorten(text, pushoverLimit, texts[report.language].cut, characters)
              : renderShort(report),
            priority: pushoverPriority[report.status],
            ...(link && {
              url: link + pageOf(report),
              url_title: texts[report.language].short.open,
            }),
          },
          undefined,
          true,
        );
    }
    case 'ntfy':
      return () =>
        post(
          `${config.ntfy!.server}/`,
          {
            topic: secrets.ntfy!.topic,
            title,
            message: shorten(text, ntfyLimit, texts[report.language].cut),
            ...ntfyLook[report.status],
          },
          secrets.ntfy!.token,
        );
    case 'email': {
      const { host, port, security, from, to } = config.email!;
      return async () => {
        const transport = createTransport({
          host,
          port,
          secure: security === 'tls',
          requireTLS: security === 'starttls',
          ignoreTLS: security === 'none',
          ...(secrets.smtp
            ? { auth: { user: secrets.smtp.username, pass: secrets.smtp.password } }
            : {}),
          connectionTimeout: timeout,
          greetingTimeout: timeout,
          socketTimeout: timeout,
        });
        try {
          await transport.sendMail({ from, to, subject: `${title} – ${report.headline}`, text });
        } finally {
          transport.close();
        }
      };
    }
    case 'webhook':
      return () =>
        post(
          secrets.webhook!.url,
          { title, status: report.status, text, report },
          secrets.webhook!.token,
        );
    case 'file':
      return async () =>
        writeWhole(
          // A message may come in the same minute as the daily report.
          join(config.file!.directory, `${fullName(report)}.txt`),
          `${title}\n\n${text}`,
        );
  }
}

/** The reason of an error, without anything secret that was part of the request. */
function reason(error: unknown, secrets: Secrets): string {
  const { message, cause } = error as Error;
  let text = cause instanceof Error ? cause.message || message : message;
  for (const secret of [
    secrets.pushover?.token,
    secrets.pushover?.user,
    secrets.ntfy?.topic,
    secrets.ntfy?.token,
    secrets.smtp?.password,
    secrets.webhook?.url,
    secrets.webhook?.token,
  ])
    if (secret) text = text.replaceAll(secret, '***');
  return clean(text);
}

export async function deliver(
  report: Report,
  config: Config['delivery'],
  secrets: Secrets,
  waits: readonly number[] = [5_000, 30_000],
): Promise<Delivered[]> {
  return Promise.all(
    channelsOf(config).map(async (channel): Promise<Delivered> => {
      const send = sender(channel, report, config, secrets);
      for (let attempt = 0; ; attempt++) {
        try {
          await send();
          return { channel };
        } catch (error) {
          const wait = waits[attempt];
          if (wait === undefined || error instanceof Refused)
            return { channel, error: reason(error, secrets) };
          await sleep(wait);
        }
      }
    }),
  );
}
