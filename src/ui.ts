// The building blocks of the pages: the components of shadcn/ui as plain HTML, without React.
// Their class names are those of shadcn/ui; Tailwind makes src/web.css from them, so run
// `npm run css` after a change. The licences are in src/third-party.txt.
import { Html, html } from './html.ts';
import type { Service } from './services.ts';
import type { Severity, Status } from './texts.ts';

/** Icons of Lucide, the set shadcn/ui uses. */
const shapes = {
  'circle-check': '<circle cx="12" cy="12" r="10" /> <path d="m16 9-5.5 5.5L8 12" />',
  'circle-minus': '<circle cx="12" cy="12" r="10" /> <path d="M8 12h8" />',
  'triangle-alert':
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /> <path d="M12 9v4" /> <path d="M12 17h.01" />',
  'octagon-alert':
    '<path d="M12 16h.01" /> <path d="M12 8v4" /> <path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" />',
  'circle-x': '<circle cx="12" cy="12" r="10" /> <path d="m15 9-6 6" /> <path d="m9 9 6 6" />',
  info: '<circle cx="12" cy="12" r="10" /> <path d="M12 16v-4" /> <path d="M12 8h.01" />',
  'trending-up': '<path d="M16 7h6v6" /> <path d="m22 7-8.5 8.5-5-5L2 17" />',
  'trending-down': '<path d="M16 17h6v-6" /> <path d="m22 17-8.5-8.5-5 5L2 7" />',
  play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />',
  'loader-circle': '<path d="M21 12a9 9 0 1 1-6.219-8.56" />',
  'arrow-right': '<path d="M5 12h14" /> <path d="m12 5 7 7-7 7" />',
  'chevron-down': '<path d="m6 9 6 6 6-6" />',
  'chevron-right': '<path d="m9 18 6-6-6-6" />',
  'arrow-left': '<path d="m12 19-7-7 7-7" /> <path d="M19 12H5" />',
  settings:
    '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /> <circle cx="12" cy="12" r="3" />',
  pause:
    '<rect x="14" y="3" width="5" height="18" rx="1" /> <rect x="5" y="3" width="5" height="18" rx="1" />',
  plus: '<path d="M5 12h14" /> <path d="M12 5v14" />',
  minus: '<path d="M5 12h14" />',
  globe:
    '<circle cx="12" cy="12" r="10" /> <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /> <path d="M2 12h20" />',
  'bell-off':
    '<path d="M10.268 21a2 2 0 0 0 3.464 0" /> <path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742" /> <path d="m2 2 20 20" /> <path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05" />',
  flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528" />',
  search: '<path d="m21 21-4.34-4.34" /> <circle cx="11" cy="11" r="8" />',
};

export type Kind = Status | Severity;

export function icon(name: keyof typeof shapes, classes = 'size-4'): Html {
  return html`<svg
    class="${classes} shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${new Html(shapes[name])}
  </svg>`;
}

/** The logo of LogBrief: a log file whose corner is the spark of the AI. Once per page. */
export const logo = (classes: string): Html =>
  html`<svg class="${classes} shrink-0" viewBox="0 0 64 64" aria-hidden="true">
    <mask id="logo-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
      <path d="M0 0h64v64H0z" fill="#fff" />
      <path
        d="M17 27h10M17 38h19M17 49h24"
        fill="none"
        stroke="#000"
        stroke-width="5.5"
        stroke-linecap="round"
      />
      <path
        d="M48 3Q50.8 14.2 62 17Q50.8 19.8 48 31Q45.2 19.8 34 17Q45.2 14.2 48 3z"
        stroke="#000"
        stroke-width="10"
        stroke-linejoin="round"
      />
    </mask>
    <path
      d="M14 5h31a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V11a6 6 0 0 1 6-6z"
      fill="currentColor"
      mask="url(#logo-cut)"
    />
    <path
      class="fill-chart stroke-chart"
      d="M48 3Q50.8 14.2 62 17Q50.8 19.8 48 31Q45.2 19.8 34 17Q45.2 14.2 48 3z"
      stroke-width="2"
      stroke-linejoin="round"
    />
  </svg>`;

const icons: Record<Kind, keyof typeof shapes> = {
  ok: 'circle-check',
  unrated: 'circle-minus',
  attention: 'triangle-alert',
  critical: 'octagon-alert',
  failed: 'circle-x',
  info: 'info',
  warning: 'triangle-alert',
};

const neutral = 'border-border bg-muted text-muted-foreground';
const amber = 'border-amber-500/40 bg-amber-500/10 text-attention';
const red = 'border-critical/25 bg-critical/10 text-critical';
const tints: Record<Kind, string> = {
  ok: 'border-ok/25 bg-ok/10 text-ok',
  unrated: neutral,
  info: neutral,
  attention: amber,
  warning: amber,
  critical: red,
  failed: red,
};

export const badge = (content: Html | string, kind: Kind = 'info') =>
  html`<span
    class="inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tints[kind]}"
    >${content}</span
  >`;

/** A state is always an icon and words; the colour only supports them. */
export const state = (kind: Kind, name: string) =>
  badge(html`${icon(icons[kind], 'size-3')}${name}`, kind);

/** The icon of a state in a coloured circle, next to words that say the same. */
export const medal = (kind: Kind, large = false) =>
  html`<span
    class="shrink-0 items-center justify-center rounded-full border ${large ? 'hidden size-11 sm:flex' : 'flex size-8'} ${tints[kind]}"
    >${icon(icons[kind], large ? 'size-5' : 'size-4')}</span
  >`;

/** The logo of a service, its first letter if there is none, or a globe if it is not known. */
export function serviceTile(service: Service | undefined): Html {
  const look = 'size-8 shrink-0 rounded-lg object-contain';
  if (service?.logo)
    return html`<img
      src="/logos/${service.logo}"
      alt=""
      width="32"
      height="32"
      loading="lazy"
      class="${look}"
    />`;
  return html`<span
    class="flex items-center justify-center border bg-muted font-semibold text-muted-foreground ${look}"
    aria-hidden="true"
    >${service ? ([...service.name][0] ?? '').toUpperCase() : icon('globe')}</span
  >`;
}

const cardLook = 'rounded-xl border bg-card text-card-foreground shadow-sm';

export const card = (content: Html, classes = '') =>
  html`<section class="flex flex-col gap-5 py-5 sm:py-6 ${cardLook} ${classes}">
    ${content}
  </section>`;

/** The same distance from the edge for everything in a card. */
export const cardContent = (content: Html | Html[], classes = '') =>
  html`<div class="px-4 sm:px-6 ${classes}">${content}</div>`;

export const cardHeader = (title: Html | string, description?: string, action?: Html | false) =>
  html`<div class="flex items-start justify-between gap-4 px-4 sm:px-6">
    <div class="grid gap-1.5">
      <h2 class="leading-snug font-semibold">${title}</h2>
      ${description && html`<p class="text-sm text-muted-foreground">${description}</p>`}
    </div>
    ${action}
  </div>`;

/** A card with a single number that leads to its details. */
export const numberCard = (
  href: string,
  title: string,
  value: string,
  after: Html | false,
  note: string,
) =>
  html`<a
    href="${href}"
    class="flex flex-col gap-1 p-4 transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-6 sm:py-5 ${cardLook}"
  >
    <span class="text-sm text-muted-foreground">${title}</span>
    <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span class="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">${value}</span>
      ${after}
    </span>
    <span class="text-xs text-muted-foreground">${note}</span>
  </a>`;

export const alert = (kind: Kind, title: string, content: Html) =>
  html`<section class="flex gap-3 rounded-xl border p-4 shadow-sm sm:px-6 ${tints[kind]}">
    ${icon(icons[kind], 'mt-0.5 size-5')}
    <div class="grid min-w-0 gap-1">
      <h2 class="leading-snug font-semibold">${title}</h2>
      <div class="text-sm text-foreground">${content}</div>
    </div>
  </section>`;

const buttonLook =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

export const button = (content: Html | string) =>
  html`<button
    class="h-10 cursor-pointer bg-primary px-4 text-primary-foreground hover:bg-primary/90 sm:h-9 ${buttonLook}"
  >
    ${content}
  </button>`;

/** For what is not the main thing to do on a page. */
export const quietButton = (content: Html | string, more: Html | false = false) =>
  html`<button
    ${more}
    class="h-10 cursor-pointer border bg-background px-4 shadow-xs hover:bg-accent hover:text-accent-foreground sm:h-9 dark:border-input dark:bg-input/30 dark:hover:bg-input/50 ${buttonLook}"
  >
    ${content}
  </button>`;

export const linkButton = (href: string, content: Html | string) =>
  html`<a
    href="${href}"
    class="h-8 border bg-background px-3 shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50 ${buttonLook}"
    >${content}</a
  >`;

/** A value that leads to more about it. */
export const textLink = (href: string, text: string) =>
  html`<a
    href="${href}"
    class="rounded-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >${text}</a
  >`;

/** Only an icon, for tables; the name is for the mouse and for screen readers. */
export const iconLink = (href: string, name: keyof typeof shapes, title: string) =>
  html`<a
    href="${href}"
    title="${title}"
    aria-label="${title}"
    class="-my-2 size-9 text-muted-foreground hover:bg-accent hover:text-accent-foreground ${buttonLook}"
    >${icon(name)}</a
  >`;

export const navLink = (href: string, name: Html | string, current: boolean) =>
  html`<a
    href="${href}"
    class="h-9 px-2 text-muted-foreground hover:text-foreground aria-[current]:bg-accent aria-[current]:text-accent-foreground sm:px-3 ${buttonLook}"
    ${current && html` aria-current="page"`}
    >${name}</a
  >`;

/** Below 16 pixels iPhones zoom in on a field, so the text is smaller only on wide screens. */
export const field =
  'h-10 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-9 sm:text-sm dark:bg-input/30';

export const label = (name: string, content: Html, classes = '') =>
  html`<label class="grid gap-2 text-sm leading-none font-medium ${classes}"
    >${name}${content}</label
  >`;

/** A text of several lines, as wide as its place. */
export const textArea = (name: string, text: string, rows: number, classes: string, more: Html) =>
  html`<textarea
    name="${name}"
    rows="${rows}"
    spellcheck="false"
    autocapitalize="off"
    autocorrect="off"
    class="w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-critical sm:text-sm dark:bg-input/30 ${classes}"
    ${more}
  >
${text}</textarea>`;

/** A checkbox that looks like a switch. */
export const toggle = (name: string, on: boolean, more: Html | false = false) =>
  html`<input
    type="checkbox"
    role="switch"
    name="${name}"
    value="true"
    class="relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-input transition-colors outline-none before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:bg-background before:shadow-sm before:transition-transform checked:bg-primary checked:before:translate-x-4 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    ${on && html` checked`}
    ${more}
  />`;

export const select = (name: string, options: Html[], more: Html | false = false) =>
  html`<span class="relative">
    <select name="${name}" class="appearance-none pr-9 ${field}" ${more}>
      ${options}
    </select>
    <span
      class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
      >${icon('chevron-down')}</span
    >
  </span>`;

export const table = (head: Html | Html[], rows: Html[], classes = '') =>
  html`<div class="relative w-full overflow-x-auto">
    <table class="w-full text-sm ${classes}">
      <thead class="[&_tr]:border-b">
        <tr>
          ${head}
        </tr>
      </thead>
      <tbody
        class="[&_tr]:border-b [&_tr]:transition-colors [&_tr:hover]:bg-muted/50 [&_tr:last-child]:border-0"
      >
        ${rows}
      </tbody>
    </table>
  </div>`;

export const headCell = (name: string, classes = 'text-left') =>
  html`<th
    class="h-9 px-2 align-middle font-medium whitespace-nowrap text-muted-foreground ${classes}"
  >
    ${name}
  </th>`;

export const tableCell = (content: Html | string, classes = '') =>
  html`<td class="p-2 align-top ${classes}">${content}</td>`;

/** How big a share is, from 0 to 100. */
export const bar = (share: number) =>
  html`<svg
    class="mt-1.5 block h-2 w-full overflow-hidden rounded-full bg-muted"
    viewBox="0 0 100 10"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <rect class="fill-chart" width="${share.toFixed(1)}" height="10" />
  </svg>`;

export interface Column {
  name: string;
  count: number;
  /** Paler, so that the others stand out. */
  pale?: boolean;
}

export interface Graph {
  title: string;
  columns: Column[];
  /** Below the graph: at its start, in the middle and at its end, or only at two places. */
  marks: { at: number; name: string }[];
  /** There is room for at least so many columns; missing ones leave it empty at the start. */
  places?: number;
  number: (value: number) => string;
  /** The words for the table with the same numbers. */
  table: { show: string; name: string; count: string };
}

/** The next round number to end a scale with. */
function roundUp(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((factor) => factor * size).find((one) => one >= value)!;
}

const plotTop = 22;
const plotHeight = 96;

/**
 * Columns over time. Positions are percentages and heights pixels, so that it fits every width.
 * The value of a column appears at the top right when it is pointed at or, on a phone, tapped.
 */
export function graph({ title, columns, marks, places = 0, number, table: words }: Graph): Html {
  const highest = roundUp(Math.max(1, ...columns.map(({ count }) => count)));
  const slots = Math.max(columns.length, places);
  const slot = 100 / slots;
  const percent = (value: number) => `${Number(value.toFixed(3))}%`;
  const line = (y: number) =>
    html`<line class="stroke-border" x1="0" x2="100%" y1="${y}" y2="${y}" />`;
  const anchor = (at: number) => (at <= 0 ? 'start' : at >= 100 ? 'end' : 'middle');
  return html`<div class="min-w-0 px-2">
    <h3 class="text-sm font-medium">${title}</h3>
    <svg class="mt-1 block w-full text-xs" height="${plotTop + plotHeight + 20}" aria-hidden="true">
      <text class="fill-muted-foreground tabular-nums" y="14">${number(highest)}</text>
      ${line(plotTop + 0.5)}${line(plotTop + plotHeight / 2 + 0.5)}
      ${columns.map(({ name, count, pale }, i) => {
        const x = (slots - columns.length + i) * slot;
        const height = count > 0 ? Math.max(2, (count / highest) * plotHeight) : 0;
        // The lower corners are round as well, but below the edge of the inner picture.
        return html`<g class="group/column outline-none" tabindex="-1">
          <svg y="${plotTop}" width="100%" height="${plotHeight}">
            <rect
              class="fill-transparent group-hover/column:fill-foreground/10 pointer-coarse:group-focus/column:fill-foreground/10"
              x="${percent(x)}"
              width="${percent(slot)}"
              height="100%"
            />
            ${
              height > 0 &&
              html`<rect
                class="${pale ? 'fill-chart/45' : 'fill-chart'}"
                x="${percent(x + slot * 0.15)}"
                y="${(plotHeight - height).toFixed(1)}"
                width="${percent(slot * 0.7)}"
                height="${(height + 4).toFixed(1)}"
                rx="3"
              />`
            }
          </svg>
          <text
            class="pointer-events-none fill-foreground font-medium tabular-nums opacity-0 group-hover/column:opacity-100 pointer-coarse:group-focus/column:opacity-100"
            x="100%"
            y="14"
            text-anchor="end"
          >
            ${name}: ${number(count)}
          </text>
        </g>`;
      })}
      ${line(plotTop + plotHeight + 0.5)}
      ${marks.map(
        ({ at, name }) =>
          html`<text
            class="fill-muted-foreground tabular-nums"
            x="${percent(at)}"
            y="${plotTop + plotHeight + 16}"
            text-anchor="${anchor(at)}"
          >
            ${name}
          </text>`,
      )}
    </svg>
    <details class="mt-1 text-sm">
      <summary
        class="w-fit cursor-pointer rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        ${words.show}<span class="sr-only">: ${title}</span>
      </summary>
      ${table(
        html`${headCell(words.name)}${headCell(words.count, 'text-right')}`,
        columns.map(
          ({ name, count }) =>
            html`<tr>
              ${tableCell(name, 'tabular-nums')}${tableCell(number(count), 'text-right tabular-nums')}
            </tr>`,
        ),
      )}
    </details>
  </div>`;
}
