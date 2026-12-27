// The map of connections: the only page with scripts. They come from LogBrief itself, and get
// the connections as data that they never treat as HTML.
import { readFileSync } from 'node:fs';
import { type ConnectionsOfDay, countryOf } from './connections.ts';
import { type Html, html } from './html.ts';
import { type Language, texts } from './texts.ts';
import * as ui from './ui.ts';

const read = (name: string) => readFileSync(new URL(`./map/${name}`, import.meta.url), 'utf8');

const script = 'text/javascript';
/** What the page may load, by its address. */
export const mapFiles: ReadonlyMap<string, { type: string; body: string }> = new Map(
  ['d3.min.js', 'page.js', 'scene.js', 'globe.js', 'flow.js', 'net.js', 'world.json'].map(
    (name) => [
      `/map/${name}`,
      { type: name.endsWith('.js') ? script : 'application/json', body: read(name) },
    ],
  ),
);

/** Scripts only as files from here, and no way to make HTML or scripts from texts. */
export const mapPolicy =
  "script-src 'self'; connect-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'; ";

const places = Object.keys(
  (JSON.parse(mapFiles.get('/map/world.json')!.body) as { places: object }).places,
);

const kinds = ['reached', 'refused', 'blocked'] as const;
const views = ['globe', 'flow', 'net'] as const;

const zoomButton = (id: string, name: string, shape: 'plus' | 'minus') =>
  html`<button
    id="${id}"
    type="button"
    aria-label="${name}"
    class="flex size-11 cursor-pointer items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
  >
    ${ui.icon(shape)}
  </button>`;

export function mapView(language: Language, hasQueries: boolean): Html {
  const t = texts[language].map;
  const heading = html`<h1 class="text-2xl font-semibold tracking-tight text-balance">
    ${t.title}
  </h1>`;
  if (!hasQueries)
    return html`${heading}${ui.card(ui.cardContent(html`<p class="wrap-anywhere">${t.noQueries}</p>`))}`;
  return html`${heading}
    <noscript>${ui.alert('attention', t.needsScript, html``)}</noscript>
    <div id="problems" class="grid gap-4" hidden>
      ${ui.alert('attention', texts[language].problems, html`<ul id="problem-list"></ul>`)}
    </div>
    <section class="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b p-3">
        <div
          id="views"
          role="group"
          aria-label="${t.view}"
          class="flex rounded-lg bg-muted p-1 max-sm:w-full"
        >
          ${views.map(
            (view) =>
              html`<button
                type="button"
                data-view="${view}"
                aria-pressed="${view === 'globe' ? 'true' : 'false'}"
                class="h-10 cursor-pointer rounded-md px-4 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-sm:flex-1 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
              >
                ${t.views[view]}
              </button>`,
          )}
        </div>
        <div
          id="kinds"
          role="group"
          aria-label="${t.kindsLabel}"
          class="grid grid-cols-3 gap-2 max-sm:w-full"
        >
          ${kinds.map(
            (kind) =>
              html`<button
                type="button"
                data-kind="${kind}"
                aria-pressed="true"
                class="flex min-h-11 cursor-pointer flex-wrap items-center justify-center gap-x-2 rounded-lg border px-3 py-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-sm:px-1 sm:text-sm aria-[pressed=false]:line-through aria-[pressed=false]:opacity-45"
              >
                <span class="size-2.5 rounded-full ${dots[kind]}"></span>${t.kinds[kind]}
                <span class="font-semibold tabular-nums max-sm:w-full max-sm:text-base"></span>
              </button>`,
          )}
        </div>
      </div>
      <div
        id="stage"
        data-failed="${t.failed}"
        class="relative h-[25rem] overflow-hidden sm:h-[37.5rem]"
      >
        <canvas
          id="graph"
          role="img"
          aria-label="${t.graph}"
          class="block touch-pan-y select-none [-webkit-touch-callout:none]"
        ></canvas>
        <p
          id="status"
          role="status"
          class="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground"
        >
          ${t.loading}
        </p>
        <div id="zoom" class="absolute right-3 bottom-3 rounded-lg border bg-card">
          ${zoomButton('closer', t.closer, 'plus')}${zoomButton('farther', t.farther, 'minus')}
        </div>
        <div
          id="tip"
          class="pointer-events-none absolute top-0 left-0 max-w-60 rounded-lg border bg-card px-3 py-2 text-sm shadow-lg wrap-anywhere"
          hidden
        ></div>
      </div>
      <p id="hint" class="border-t px-4 pt-3 text-sm text-muted-foreground"></p>
      <div class="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-4 gap-y-1 p-4">
        <button
          id="play"
          type="button"
          aria-label="${t.play}"
          class="group flex size-12 cursor-pointer items-center justify-center rounded-xl bg-primary text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span class="group-data-playing:hidden">${ui.icon('play')}</span
          ><span class="hidden group-data-playing:block">${ui.icon('pause')}</span>
        </button>
        <div id="hours" class="flex h-14 items-end gap-0.5" aria-hidden="true"></div>
        <span id="clock" class="text-center text-sm font-semibold tabular-nums"></span>
        <input
          id="hour"
          type="range"
          min="0"
          value="0"
          aria-label="${t.hour}"
          class="h-7 w-full accent-primary"
        />
      </div>
    </section>
    <section class="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
        <h2 id="chosen" class="leading-snug font-semibold wrap-anywhere"></h2>
        <div class="flex flex-wrap gap-2">
          <span id="about" hidden
            >${ui.linkButton('/map', html`${texts[language].address.about}${ui.icon('arrow-right')}`)}</span
          >
          <span id="clear" hidden>${ui.quietButton(t.clear)}</span>
        </div>
      </div>
      <div class="px-2 sm:px-4">
        ${ui.table(
          html`${ui.headCell(t.from)}${ui.headCell(t.service)}${ui.headCell(
            texts[language].web.count,
            'text-right',
          )}`,
          [],
        )}
      </div>
      <div class="flex flex-wrap items-center gap-4 border-t px-4 py-4 sm:px-6">
        <span id="more">${ui.quietButton('')}</span>
        <span id="cut" class="text-sm text-muted-foreground"></span>
      </div>
    </section>
    <script src="/map/d3.min.js" defer></script>
    <script src="/map/page.js" type="module"></script>`;
}

const dots = { reached: 'bg-chart', refused: 'bg-critical', blocked: 'bg-muted-foreground' };

export interface MapOptions {
  language: Language;
  timezone: string;
  /** What a service is called, and the name of its logo if it has one. */
  serviceOf: (value: string) => { name: string; logo?: string | undefined } | undefined;
  time: (seconds: number) => string;
  /** Why the countries are missing, if so. */
  problem?: string | undefined;
}

/** Everything that the scripts need, as JSON. */
export function mapData(
  { starts, connections, failures }: ConnectionsOfDay,
  { language, timezone, serviceOf, time, problem }: MapOptions,
): string {
  const t = texts[language];
  const {
    kinds,
    kindsLong,
    hints,
    all,
    wholeDay,
    fewer,
    nothing,
    lan,
    unknown,
    others,
    otherAddresses,
    tooMany,
    firewall,
    home,
    play,
    pause,
    noOrigins,
    everything,
    firstOnly,
  } = t.map;
  const names = new Intl.DisplayNames(language, { type: 'region', style: 'short' });
  const codes = [...new Set(connections.map(({ country }) => country))].filter((code) =>
    /^[A-Z]{2}$/.test(code),
  );
  const to = [...new Set(connections.map((one) => one.to))].filter(Boolean);
  const mark = '{}';
  return JSON.stringify({
    locale: language === 'de' ? 'de-DE' : 'en-GB',
    // Without a hint in the time zone, the language is the best guess.
    home: countryOf(timezone, places) ?? (language === 'de' ? 'DE' : 'GB'),
    times: [...starts, starts.at(-1)! + 3_600].map(time),
    countries: Object.fromEntries(codes.map((code) => [code, names.of(code) ?? code])),
    services: Object.fromEntries(
      to.flatMap((one) => {
        const service = serviceOf(one);
        return service ? [[one, service]] : [];
      }),
    ),
    connections: connections.map(({ own, ...one }) =>
      own ? { ...one, provider: t.ownAddress } : one,
    ),
    problems: [
      ...(problem ? [problem] : []),
      ...failures.map(({ query, reason }) => t.queryFailed(query.title ?? query.name, reason)),
    ],
    words: {
      kinds,
      kindsLong,
      hints,
      all,
      wholeDay,
      fewer,
      nothing,
      lan,
      unknown,
      others,
      otherAddresses,
      tooMany,
      firewall,
      home,
      play,
      pause,
      noOrigins,
      listed: t.listed,
      everything: everything(mark),
      firstOnly: firstOnly(mark),
    },
  });
}
