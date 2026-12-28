// The short version of a report for services that everything passes through as readable text.
// It has only fixed texts and numbers: never values from the logs, reasons of errors, or what
// Claude wrote, since all of these may contain addresses and names.
import { formatters, type Report, reportTitle, risingOf } from './report.ts';
import { type Status, texts } from './texts.ts';

const light: Record<Status, string> = {
  ok: '🟢',
  unrated: '⚪',
  attention: '🟡',
  critical: '🔴',
  failed: '🔴',
};

export const shortTitle = (report: Report) => `${light[report.status]} ${reportTitle(report)}`;

/** How many things there are of each kind, one kind in each line. */
export function renderShort(report: Report): string {
  const t = texts[report.language];
  const { number } = formatters(report);
  const { alerts, certificates = [], gotThrough = [], problems, rating, kind, status } = report;
  const expiring = certificates.length > 0 && t.short.certificates(number(certificates.length));
  // Without values and rating, the headline is one of the fixed texts.
  if (status === 'failed' || kind === 'logs' || kind === 'test')
    return `${[report.headline, expiring].filter(Boolean).join('\n')}\n`;

  const piled = alerts.filter(({ within }) => within !== undefined).length;
  const fresh = alerts.length - piled;
  const findings = rating?.findings.length ?? 0;
  const rising = kind === 'week' ? risingOf(report).length : 0;
  const lines = [
    piled > 0 && t.burstHeadline(piled),
    fresh > 0 && t.newHeadline(fresh),
    rising > 0 && t.short.rising(number(rising)),
    gotThrough.length > 0 && t.short.gotThrough(number(gotThrough.length)),
    expiring,
    findings > 0 && t.short.findings(number(findings)),
    problems.length > 0 && t.short.problems(number(problems.length)),
  ].filter((line) => typeof line === 'string');
  if (lines.length === 0) {
    if (kind === 'week') lines.push(t.week.noTrends);
    else if (!rating) lines.push(t.numbersOnly);
    else lines.push(status === 'ok' ? t.nothingTodo : t.short.details);
  }
  return `${lines.join('\n')}\n`;
}
