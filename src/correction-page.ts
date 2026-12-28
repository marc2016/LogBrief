// Marks ratings by Claude as wrong: the link next to them, the form that it leads to, and the page
// with how often that happened.
import { clean } from './clean.ts';
import {
  accuracy,
  type Claim,
  claimOf,
  type Correction,
  longestNote,
  namesIn,
  type Verdict,
  verdicts,
} from './corrections.ts';
import { type Html, html } from './html.ts';
import { formatters, type Report } from './report.ts';
import type { Settings } from './settings.ts';
import { loadCorrections, readReport, saveCorrections, savedName } from './storage.ts';
import { texts } from './texts.ts';
import * as ui from './ui.ts';

const formPath = '/correct';

type Part = Correction['part'];

export interface CorrectionPages {
  /** Whether a form can be sent to an address. */
  takes(address: string): boolean;
  /** The form for what a link names; undefined if there is no such rating. */
  show(parameters: URLSearchParams): Html | undefined;
  /** Saves or removes what a sent form says, or shows what is missing in it. */
  take(form: URLSearchParams): { location: string } | { content: Html };
  /** What was marked in a part of a report, and the link to mark it. */
  mark(report: Report, part: Part): Html | false;
  /** How often Claude was wrong, in short; false if there is nothing to tell yet. */
  card(): Html | false;
  /** All corrections. */
  list(): Html;
}

const partOf = (text: string | null): Part | undefined =>
  text === 'rating' ? text : /^\d{1,2}$/.test(text ?? '') ? Number(text) : undefined;

/** The place of a part on the page of its report. */
export const anchorOf = (part: Part) => (part === 'rating' ? 'rating' : `finding-${part}`);

export function createCorrectionPages(settings: Settings, token: string): CorrectionPages {
  const { config } = settings;
  const { language } = config.claude;
  const { directory } = config.storage;
  const t = texts[language];
  const c = t.corrections;
  // What is saved here changes later ratings, like the settings.
  const canSave = settings.secrets.web !== undefined;
  const { number, time } = formatters({ language, timezone: config.schedule.timezone });

  const place = (part: Part) => (part === 'rating' ? -1 : part);

  const linkTo = (report: string, part: Part) =>
    `${formPath}?${new URLSearchParams({ report, part: String(part) })}`;
  const rated = ({ rated }: Claim) =>
    ui.state(rated, rated === 'ok' || rated === 'attention' ? t.status[rated] : t.severity[rated]);
  const verdictBadge = (verdict: Verdict) => ui.badge(c.verdicts[verdict], 'attention');

  /** What a link or a form is about: a part of a report, or a correction whose report is gone. */
  function read(parameters: URLSearchParams) {
    const name = parameters.get('report') ?? '';
    const part = partOf(parameters.get('part'));
    if (part === undefined) return undefined;
    const saved = loadCorrections(directory).find(
      (one) => one.report === name && one.part === part,
    );
    const report = readReport(directory, name);
    const claim = saved?.claim ?? (report && claimOf(report, part));
    if (!claim) return undefined;
    const created = saved?.created ?? report!.created;
    const back = report ? `/reports/${name}#${anchorOf(part)}` : '/corrections';
    return { name, part, saved, report, claim, created, back };
  }

  function view(parameters: URLSearchParams, problem?: string): Html | undefined {
    const asked = read(parameters);
    if (!asked) return undefined;
    const { name, part, saved, claim, back } = asked;
    const verdict = parameters.get('verdict') ?? saved?.verdict;
    return html`<div class="grid gap-1">
        <h1 class="text-2xl font-semibold tracking-tight">${c.title}</h1>
        <p class="text-sm text-muted-foreground">${c.description}</p>
      </div>
      ${problem && ui.alert('failed', t.settings.notSaved, html`<p>${problem}</p>`)}
      <form method="post" action="${formPath}" class="grid gap-4 sm:gap-6">
        <input type="hidden" name="token" value="${token}" />
        <input type="hidden" name="report" value="${name}" />
        <input type="hidden" name="part" value="${String(part)}" />
        ${ui.card(
          ui.cardContent(
            html`<div class="grid gap-2 text-sm">
                <p class="text-muted-foreground">${c.said}</p>
                ${rated(claim)}
                <p class="text-base leading-snug font-medium wrap-anywhere">${claim.title}</p>
                ${claim.detail && html`<p class="wrap-anywhere text-muted-foreground">${claim.detail}</p>`}
              </div>
              <fieldset>
                <legend class="text-sm leading-snug font-medium">${c.what}</legend>
                ${verdicts.map(
                  (one) =>
                    html`<label class="mt-3 flex items-center gap-3 text-sm"
                      ><input
                        type="radio"
                        name="verdict"
                        value="${one}"
                        required
                        class="size-4 shrink-0 accent-primary"
                        ${one === verdict && html` checked`}
                      />${c.choices[one]}</label
                    >`,
                )}
              </fieldset>
              <div class="grid gap-2">
                ${ui.label(
                  c.note,
                  html`<input
                    type="text"
                    name="note"
                    value="${parameters.get('note') ?? saved?.note ?? ''}"
                    maxlength="${String(longestNote)}"
                    placeholder="${c.noteExample}"
                    autocomplete="off"
                    class="${ui.field}"
                  />`,
                )}
                <p class="text-sm text-muted-foreground">${c.noteHint}</p>
              </div>`,
            'grid gap-6',
          ),
        )}
        <div class="flex flex-wrap items-center gap-3">
          ${ui.button(c.save)}
          ${saved && ui.quietButton(c.remove, html`name="action" value="remove" formnovalidate`)}
          <a
            href="${back}"
            class="rounded-sm px-2 py-2 text-sm text-muted-foreground hover:text-foreground"
            >${t.known.cancel}</a
          >
        </div>
      </form>`;
  }

  return {
    takes: (address) => canSave && address === formPath,
    show: (parameters) => (canSave ? view(parameters) : undefined),

    take(form) {
      const asked = read(form);
      if (!asked)
        return { content: ui.alert('failed', t.settings.notSaved, html`<p>${c.gone}</p>`) };
      const { name, part, saved, report, claim, created, back } = asked;
      const others = loadCorrections(directory).filter(
        (one) => one.report !== name || one.part !== part,
      );
      if (form.get('action') === 'remove') {
        saveCorrections(directory, others);
        return { location: back };
      }
      const verdict = verdicts.find((one) => one === form.get('verdict'));
      if (!verdict) return { content: view(form, c.chooseOne)! };
      const note = clean(form.get('note') ?? '', longestNote);
      const correction: Correction = { report: name, created, part, claim, verdict, note };
      const names = report ? namesIn(correction, report, config) : (saved?.names ?? []);
      if (names.length > 0) correction.names = names;
      saveCorrections(directory, [...others, correction]);
      return { location: back };
    },

    mark(report, part) {
      const name = savedName(report);
      const saved = loadCorrections(directory).find(
        (one) => one.report === name && one.part === part,
      );
      const link = (text: string) =>
        html`<a
          href="${linkTo(name, part)}"
          class="inline-flex items-center gap-1.5 rounded-sm py-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >${ui.icon('flag', 'size-3.5')}${text}</a
        >`;
      if (!saved) return canSave && link(part === 'rating' ? c.title : c.short);
      return html`<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        ${verdictBadge(saved.verdict)}
        ${saved.note && html`<span class="min-w-0 wrap-anywhere">${saved.note}</span>`}
        ${canSave && link(c.change)}
      </div>`;
    },

    card() {
      const { rated, wrong } = accuracy(directory);
      if (rated === 0 || (wrong === 0 && !canSave)) return false;
      return ui.numberCard(
        '/corrections',
        c.name,
        c.of(number(wrong), number(rated)),
        wrong > 0 && ui.badge(c.share(Math.round((wrong / rated) * 100))),
        c.reports,
      );
    },

    list() {
      const { rated: all, wrong, verdicts: counts } = accuracy(directory);
      const corrections = loadCorrections(directory).sort(
        (a, b) => b.created - a.created || place(a.part) - place(b.part),
      );
      return html`<div class="grid gap-1">
          <h1 class="text-2xl font-semibold tracking-tight">${c.name}</h1>
          <p class="text-sm text-muted-foreground">${c.countNote}</p>
        </div>
        ${ui.card(
          ui.cardContent(
            html`<p class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="text-3xl font-semibold tracking-tight tabular-nums"
                  >${c.of(number(wrong), number(all))}</span
                >
                ${all > 0 && ui.badge(c.share(Math.round((wrong / all) * 100)))}
              </p>
              <p class="text-sm text-muted-foreground">${c.reports}</p>
              ${
                wrong > 0 &&
                html`<ul class="mt-2 flex flex-wrap gap-2">
                  ${verdicts
                    .filter((one) => counts[one] > 0)
                    .map(
                      (one) =>
                        html`<li>${ui.badge(`${number(counts[one])}× ${c.verdicts[one]}`)}</li>`,
                    )}
                </ul>`
              }`,
            'grid gap-1',
          ),
        )}
        ${
          corrections.length === 0
            ? ui.card(ui.cardContent(html`<p>${canSave ? c.none : c.needsPassword}</p>`))
            : ui.card(
                html`${ui.cardHeader(c.yours, c.sent)}
                ${ui.cardContent(
                  html`<ul class="divide-y">
                    ${corrections.map(({ report, part, created, claim, verdict, note }) => {
                      const kept = readReport(directory, report) !== undefined;
                      return html`<li class="grid gap-2 py-4 text-sm first:pt-0 last:pb-0">
                        <div class="flex flex-wrap items-center gap-2">
                          ${verdictBadge(verdict)}
                          <span class="text-muted-foreground"
                            >${kept ? ui.textLink(`/reports/${report}#${anchorOf(part)}`, time(created)) : time(created)}</span
                          >
                        </div>
                        <p class="text-base leading-snug font-medium wrap-anywhere">
                          ${claim.title}
                        </p>
                        ${note && html`<p class="wrap-anywhere">${note}</p>`}
                        ${canSave && html`<p>${ui.textLink(linkTo(report, part), c.change)}</p>`}
                      </li>`;
                    })}
                  </ul>`,
                )}`,
              )
        }`;
    },
  };
}
