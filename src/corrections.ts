// What the person marked as wrong in the ratings by Claude. It shows how often Claude is wrong, and
// goes along with the next ratings.
import type { Rating } from './claude.ts';
import type { Config } from './config.ts';
import { type Draft, privateValues, type Report } from './report.ts';
import { listReports, loadCorrections, readReport } from './storage.ts';

/** What is wrong: rated as too serious, as too harmless, or simply not true. */
export const verdicts = ['strict', 'harmless', 'wrong'] as const;
export type Verdict = (typeof verdicts)[number];

/** What Claude said, so that a correction outlives its report. */
export interface Claim {
  /** The status of a whole rating, or the severity of a finding. */
  rated: Rating['status'] | Rating['findings'][number]['severity'];
  title: string;
  detail: string;
}

export interface Correction {
  /** The name of the report. */
  report: string;
  /** When the report was made, in seconds since 1970. */
  created: number;
  /** The whole rating, or the place of a finding in it. */
  part: 'rating' | number;
  claim: Claim;
  verdict: Verdict;
  note: string;
  /** The private values in the texts, so that Claude does not get them later either. */
  names?: string[] | undefined;
}

export const longestNote = 300;
/** So many corrections go along with a rating, the newest ones. */
export const sentCorrections = 30;

/** What Claude said in a part of a report; undefined if there is no such part. */
export function claimOf({ rating }: Report, part: Correction['part']): Claim | undefined {
  if (!rating) return undefined;
  if (part === 'rating')
    return { rated: rating.status, title: rating.headline, detail: rating.summary };
  const finding = rating.findings[part];
  if (!finding) return undefined;
  const { severity, title, detail, action } = finding;
  return { rated: severity, title, detail: [detail, action].filter(Boolean).join(' ') };
}

const textOf = ({ claim, note }: Correction) => [claim.title, claim.detail, note].join('\n');

/** The private values of a report that are in the texts of a correction. */
export function namesIn(correction: Correction, report: Draft, config: Config): string[] {
  const text = textOf(correction);
  return [...new Set(privateValues(report, config))].filter((name) => text.includes(name));
}

export interface SentCorrections {
  corrections: unknown[];
  /** All values in them that Claude must not get. */
  names: string[];
}

/** The newest corrections as Claude gets them for a report. Addresses are still in them. */
export function correctionsForClaude(draft: Draft, config: Config): SentCorrections {
  const { directory } = config.storage;
  const newest = loadCorrections(directory)
    .sort((a, b) => b.created - a.created)
    .slice(0, sentCorrections);
  const names = newest.flatMap((one) => {
    // A field may have become private since.
    const report = readReport(directory, one.report);
    return [
      ...(one.names ?? []),
      ...(report ? namesIn(one, report, config) : []),
      // A note may name what is private in this report.
      ...namesIn(one, draft, config),
    ];
  });
  return {
    corrections: newest.map(({ created, part, claim, verdict, note }) => ({
      day: new Date(created * 1_000).toISOString().slice(0, 10),
      about: part === 'rating' ? 'the whole rating' : 'a finding',
      you_said: claim,
      verdict: { strict: 'too serious', harmless: 'too harmless', wrong: 'not true' }[verdict],
      ...(note && { note }),
    })),
    names: [...new Set(names)],
  };
}

export interface Accuracy {
  /** Reports with a rating that are still kept. */
  rated: number;
  /** Those of them in which something was marked as wrong. */
  wrong: number;
  /** The corrections in them by what was wrong. */
  verdicts: Record<Verdict, number>;
}

/** How often Claude was wrong, as far as the person marked it. */
export function accuracy(directory: string): Accuracy {
  const rated = new Set(
    listReports(directory).filter((name) => readReport(directory, name)?.rating),
  );
  const kept = loadCorrections(directory).filter(({ report }) => rated.has(report));
  const count = (verdict: Verdict) => kept.filter((one) => one.verdict === verdict).length;
  return {
    rated: rated.size,
    wrong: new Set(kept.map(({ report }) => report)).size,
    verdicts: { strict: count('strict'), harmless: count('harmless'), wrong: count('wrong') },
  };
}
