// Marks what was seen in a report or in the logs as known: the link next to the values, and the
// form that it leads to. The link only proposes something; the sent form saves it.
import { type Config, ConfigError, isNetwork, type Query, queryFields } from './config.ts';
import { type Html, html } from './html.ts';
import { isKnown } from './known.ts';
import type { Settings } from './settings.ts';
import { texts } from './texts.ts';
import * as ui from './ui.ts';

const path = '/known';
/** The pages with such links. Nothing else may be where the form leads back to. */
const origins = /^\/(?:reports\/[\d_-]{1,20}|logs\?[\w=&%+.*-]{0,1000})?(?:#numbers-\d{1,3})?$/;
const longest = 200;

// A network would hide far more than the line it was found in, and anyone can write one into a
// log. A value that was cut is no longer the one in Loki.
const canMark = (value: string) =>
  value !== '' &&
  value.length <= longest &&
  !value.endsWith('…') &&
  !(value.includes('/') && isNetwork(value));

/** The name of a field in the pages. */
export const fieldName = (config: Config, field: string) => config.field_names[field] ?? field;

/** The values of a report by their fields; undefined if a name could mean several fields. */
export function fieldsOf(
  config: Config,
  query: Query,
  named: readonly [string, string][],
): Map<string, string> | undefined {
  const fields = queryFields(query);
  const found = new Map<string, string>();
  for (const [name, value] of named) {
    const [field, ...others] = fields.filter((one) => fieldName(config, one) === name);
    if (field === undefined || others.length > 0) return undefined;
    found.set(field, value);
  }
  return found;
}

export interface Row {
  query: Query;
  values: ReadonlyMap<string, string>;
  /** The page with the row, to come back to. */
  from: string;
  /** The fields that are chosen at first; without it, all of them. */
  chosen?: string[] | undefined;
}

export interface KnownPages {
  /** Whether a form can be sent to an address. */
  takes(address: string): boolean;
  /** The page for what a link proposes; undefined if there is nothing in it to mark. */
  show(parameters: URLSearchParams): Html | undefined;
  /** Saves a sent form and says where to go on, or shows what is wrong with it. */
  take(form: URLSearchParams): { location: string } | { content: Html };
  /** Says that a row is known, or links to the form; false if it cannot be marked. */
  mark(row: Row): { known: boolean; link: Html | false };
}

export function createKnownPages(settings: Settings, token: string): KnownPages {
  const { config } = settings;
  const t = texts[config.claude.language];
  const k = t.known;
  const canSave = settings.secrets.web !== undefined;

  /** What a link or a form is about. */
  function read(parameters: URLSearchParams) {
    const query = config.queries.find(({ name }) => name === parameters.get('query'));
    if (!query) return undefined;
    const values = new Map(
      queryFields(query).flatMap((field): [string, string][] => {
        const value = parameters.get(`match.${field}`) ?? '';
        return canMark(value) ? [[field, value]] : [];
      }),
    );
    if (values.size === 0) return undefined;
    const from = parameters.get('from') ?? '';
    return { query, values, from: origins.test(from) ? from : '/settings/known' };
  }

  function view(parameters: URLSearchParams, problems: string[] = []): Html | undefined {
    const asked = read(parameters);
    if (!asked) return undefined;
    const { query, values, from } = asked;
    const chosen = parameters.has('pick') ? parameters.getAll('pick') : [...values.keys()];
    const elsewhere = config.queries.some(
      (one) => one !== query && queryFields(one).some((field) => values.has(field)),
    );
    const scope = parameters.get('scope');
    const only = [...values.values()].join(', ');
    return html`<div class="grid gap-1">
        <h1 class="text-2xl font-semibold tracking-tight">${k.title}</h1>
        <p class="text-sm text-muted-foreground">${k.description}</p>
      </div>
      ${
        problems.length > 0 &&
        ui.alert(
          'failed',
          t.settings.notSaved,
          html`${problems.map((one) => html`<p class="wrap-anywhere">${one}</p>`)}`,
        )
      }
      <form method="post" action="${path}" class="grid gap-4 sm:gap-6">
        <input type="hidden" name="token" value="${token}" />
        <input type="hidden" name="query" value="${query.name}" />
        <input type="hidden" name="from" value="${from}" />
        ${ui.card(
          ui.cardContent(
            html`<fieldset>
                <legend class="text-sm leading-snug font-medium">${k.fields}</legend>
                ${[...values].map(
                  ([field, value]) =>
                    html`<label class="mt-3 flex items-center gap-3 text-sm"
                      ><input
                        type="checkbox"
                        name="pick"
                        value="${field}"
                        class="size-4 shrink-0 accent-primary"
                        ${chosen.includes(field) && html` checked`} /><span
                        class="min-w-0 wrap-anywhere"
                        ><span class="text-muted-foreground">${fieldName(config, field)}:</span>
                        ${value}</span
                      ><input type="hidden" name="match.${field}" value="${value}"
                    /></label>`,
                )}
              </fieldset>
              ${
                elsewhere &&
                ui.label(
                  k.scope,
                  ui.select('scope', [
                    html`<option value="all">${k.everywhere}</option>`,
                    html`<option value="this" ${scope === 'this' && html` selected`}>
                      ${k.onlyIn(query.title ?? query.name)}
                    </option>`,
                  ]),
                )
              }
              ${ui.label(
                k.label,
                html`<input
                  type="text"
                  name="label"
                  value="${parameters.get('label') ?? ''}"
                  maxlength="60"
                  placeholder="${only}"
                  class="${ui.field}"
                />`,
              )}`,
            'grid gap-6',
          ),
        )}
        <div class="flex flex-wrap items-center gap-3">
          ${ui.button(k.title)}
          <a
            href="${from}"
            class="rounded-sm px-2 py-2 text-sm text-muted-foreground hover:text-foreground"
            >${k.cancel}</a
          >
        </div>
      </form>`;
  }

  return {
    takes: (address) => canSave && address === path,
    show: (parameters) => (canSave ? view(parameters) : undefined),

    take(form) {
      const asked = read(form);
      const nothing = { content: ui.alert('failed', t.settings.notSaved, html`<p>${k.gone}</p>`) };
      if (!asked) return nothing;
      const { query, values, from } = asked;
      // A form without any chosen field has none of them.
      const picked = form.getAll('pick');
      const match = Object.fromEntries([...values].filter(([field]) => picked.includes(field)));
      const chosen = Object.values(match);
      if (chosen.length === 0) {
        form.append('pick', '');
        return { content: view(form, [k.chooseOne]) ?? nothing.content };
      }
      try {
        settings.addKnown({
          label: (form.get('label') ?? '').trim().slice(0, 60) || chosen.join(', '),
          match,
          ...(form.get('scope') === 'this' && { queries: [query.name] }),
        });
      } catch (error) {
        const problems = error instanceof ConfigError ? error.problems : [(error as Error).message];
        return { content: view(form, problems) ?? nothing.content };
      }
      return { location: from };
    },

    mark({ query, values, from, chosen }) {
      const known = isKnown(query, values, config.known);
      const fields = [...values].filter(([, value]) => canMark(value));
      if (known || !canSave || fields.length === 0) return { known, link: false };
      const parameters = new URLSearchParams({ query: query.name, from });
      for (const [field, value] of fields) parameters.append(`match.${field}`, value);
      for (const field of chosen ?? []) parameters.append('pick', field);
      const name = `${k.title}: ${fields.map(([, value]) => value).join(', ')}`;
      return { known, link: ui.iconLink(`${path}?${parameters}`, 'bell-off', name) };
    },
  };
}
