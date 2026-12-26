// Sends a report on all configured ways. One that fails does not stop the others.
import { setTimeout as sleep } from 'node:timers/promises';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';
import { clean } from './clean.ts';
import { writeWhole } from './compare.ts';
import type { Config, Secrets } from './config.ts';
import { type Report, renderText, reportTitle } from './report.ts';
import { type Status, texts } from './texts.ts';

export type Channel = 'ntfy' | 'email' | 'webhook' | 'file';

export interface Delivered {
  channel: Channel;
  /** Why it failed, or undefined if it arrived. */
  error?: string;
}

const timeout = 30_000;
// ntfy turns longer messages into an attachment, or refuses them.
const ntfyLimit = 4_096;

/** Cuts a text at the end of a line so that it fits, and says so. */
export function shorten(text: string, bytes: number, note: string): string {
  if (Buffer.byteLength(text) <= bytes) return text;
  const room = bytes - Buffer.byteLength(`\n${note}`);
  let short = '';
  for (const line of text.split('\n')) {
    if (Buffer.byteLength(`${short}${line}\n`) > room) break;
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

async function post(url: string, body: unknown, token: string | undefined): Promise<void> {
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
  if (!response.ok) throw new Error(`answer ${response.status}: ${clean(answer)}`);
}

const ntfyLook: Record<Status, { priority: number; tags: string[] }> = {
  ok: { priority: 3, tags: ['white_check_mark'] },
  unrated: { priority: 3, tags: ['bar_chart'] },
  attention: { priority: 4, tags: ['warning'] },
  critical: { priority: 5, tags: ['rotating_light'] },
  failed: { priority: 4, tags: ['x'] },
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
          join(
            config.file!.directory,
            `${reportName(report)}${report.kind ? `_${report.kind}` : ''}.txt`,
          ),
          `${title}\n\n${text}`,
        );
  }
}

/** The reason of an error, without anything secret that was part of the request. */
function reason(error: unknown, secrets: Secrets): string {
  const { message, cause } = error as Error;
  let text = cause instanceof Error ? cause.message || message : message;
  for (const secret of [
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
  const channels = (['ntfy', 'email', 'webhook', 'file'] as const).filter((name) => config[name]);
  return Promise.all(
    channels.map(async (channel): Promise<Delivered> => {
      const send = sender(channel, report, config, secrets);
      for (let attempt = 0; ; attempt++) {
        try {
          await send();
          return { channel };
        } catch (error) {
          const wait = waits[attempt];
          if (wait === undefined) return { channel, error: reason(error, secrets) };
          await sleep(wait);
        }
      }
    }),
  );
}
