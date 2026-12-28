// The pages that change the settings: a list of topics, and a form for each of them.
import { parse } from 'yaml';
import {
  type Config,
  ConfigError,
  fieldName,
  type Known,
  queryFields,
  type SecretName,
  secretNames,
} from './config.ts';
import { loadCertificates } from './certificates.ts';
import { type Channel, channelsOf, deliver } from './delivery.ts';
import { type Html, html } from './html.ts';
import { fetchLogo, hasLogo, type LogoError, logoAddresses } from './logos.ts';
import { testMessage } from './report.ts';
import { catalog, mayBeService, servicesIn } from './services.ts';
import { shortestPassword } from './access.ts';
import {
  enterAgain,
  type Field,
  type Group,
  groupsOf,
  removal,
  type SectionName,
  sectionNames,
  sentText,
  shownMark,
  type Settings,
  templateOn,
  templateUse,
} from './settings.ts';
import { listReports, readReport } from './storage.ts';
import type { TemplateQuery, TemplateView } from './templates.ts';
import { texts } from './texts.ts';
import * as ui from './ui.ts';

interface Page {
  title: string;
  content: Html;
  /** Of the answer to a form; without it, the form was refused. */
  status?: number;
}

/** How the test of a way of delivery ended, with the reason if it failed. */
interface Tested {
  channel: string;
  error?: string | undefined;
}

/** What was wrong, and what the form had that was refused. */
interface Refused {
  form?: URLSearchParams;
  problems: string[];
}

export interface SettingsPages {
  /** The page at an address, if it is one of the settings. */
  show(path: string, saved: boolean): Page | undefined;
  /** Whether forms can be sent to an address. */
  takes(path: string): boolean;
  /** Does what a form asks for, and says where to go on or shows the form again. */
  take(path: string, form: URLSearchParams): Promise<Page | { location: string }>;
  /** A note while missing secrets keep reports from being made. */
  waiting(): Html | string;
}

const adoptPath = '/settings/adopt';
const removePath = '/settings/known/remove';
const searchPath = '/settings/queries/search';
/** How many reports are searched for services, and how many of these are listed at most. */
const [searched, listed] = [5, 60];
const mono = 'font-mono leading-5';

/** @param search looks for logs that templates are for, and tells what was added */
export function createSettingsPages(
  settings: Settings,
  token: string,
  search: () => Promise<string[]>,
): SettingsPages {
  const { config } = settings;
  const { language } = config.claude;
  const { settings: t, known: k } = texts[language];

  const sectionAt = (path: string): SectionName | undefined =>
    sectionNames.find((name) => path === `/settings/${name}`);
  const testPath = (channel: string) => `/settings/delivery/test/${channel}`;
  /** The way of delivery that is tested at an address. */
  const testAt = (path: string): Group | undefined =>
    groupsOf('delivery').find(({ channel }) => channel && path === testPath(channel));
  const resetAt = (path: string): SectionName | undefined =>
    sectionNames.find((name) => path === `/settings/${name}/reset`);

  const hidden = html`<input type="hidden" name="token" value="${token}" />`;
  const heading = (title: string, description: string) =>
    html`<div class="grid gap-1">
      <h1 class="text-2xl font-semibold tracking-tight">${title}</h1>
      <p class="text-sm text-muted-foreground">${description}</p>
    </div>`;

  const note = (text: string, bad = false) =>
    html`<span
      class="text-sm leading-snug font-normal ${bad ? 'text-critical' : 'text-muted-foreground'}"
      >${text}</span
    >`;

  /** The problems of a setting, without its name, which the page says already. */
  function problemsOf(name: string, refused: Refused | undefined): string[] {
    return (refused?.problems ?? []).flatMap((problem) => {
      const rest = problem.startsWith(name) ? problem.slice(name.length) : '';
      return /^[ .:[]/.test(rest) ? [rest.replace(/^[ :]+/, '')] : [];
    });
  }

  function control(field: Field, text: string, bad: boolean): Html {
    const { path, kind } = field;
    const invalid = html`${bad && html` aria-invalid="true"`}`;
    const input = (type: string, more: Html | false = false) =>
      html`<input
        type="${type}"
        name="${path}"
        value="${text}"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        class="${ui.field} aria-invalid:border-critical"
        ${more}
        ${invalid}
      />`;
    const choice = (options: readonly string[], chosen: string) =>
      ui.select(
        path,
        options.map(
          (option) =>
            html`<option value="${option}" ${option === chosen && html` selected`}>
              ${t.options[option] ?? option}
            </option>`,
        ),
      );
    switch (kind) {
      case 'number': {
        const [least, most] = field.range ?? [0, 1];
        return input('number', html` inputmode="numeric" min="${least}" max="${most}"`);
      }
      case 'time':
        return input('time', html` required`);
      case 'duration':
        return input('text', field.pattern !== undefined && html` pattern="${field.pattern}"`);
      case 'timezone':
        return html`${input('text', html` list="timezones"`)}
          <datalist id="timezones">
            ${Intl.supportedValuesOf('timeZone').map((zone) => html`<option value="${zone}"></option>`)}
          </datalist>`;
      case 'select':
        return choice(field.options ?? [], text);
      case 'networks': {
        const options = field.options ?? [];
        const listed = !options.includes(text) || text === 'list';
        return html`${choice(options, listed ? 'list' : text)}
          <span class="hidden gap-2 group-has-[option[value=list]:checked]/field:grid"
            >${note(t.listed)}
            ${ui.textArea(
              `${path}.list`,
              listed && text !== 'list' ? text : '',
              4,
              mono,
              html` aria-label="${t.listed}"${invalid}`,
            )}</span
          >`;
      }
      case 'area':
        return ui.textArea(path, text, 4, path === 'claude.hints' ? '' : mono, invalid);
      case 'list':
        return ui.textArea(path, text, 3, mono, invalid);
      case 'yaml': {
        const rows = Math.min(Math.max(text.split('\n').length + 2, 8), 30);
        return ui.textArea(path, text, rows, `${mono} overflow-x-auto whitespace-pre`, invalid);
      }
      default:
        return input('text');
    }
  }

  /** Everything in the last reports that may be a service. */
  function servicesSeen(): string[] {
    const { directory } = config.storage;
    const entries = listReports(directory)
      .slice(0, searched)
      .flatMap((name) => readReport(directory, name)?.sections ?? [])
      .flatMap(({ counts }) => counts.flatMap((count) => count.entries));
    const values = entries.flatMap(({ fields }) => fields.map(([, value]) => value));
    return [...new Set(values.filter(mayBeService))].slice(0, listed).sort();
  }

  /** What was seen or set, each with the service it is taken for, and room for one more. */
  function servicesView(field: Field, text: string, problems: string[]): Html {
    const services = (parse(text) as Config['services'] | null) ?? {};
    const set = new Map(Object.entries(services));
    const { directory } = config.storage;
    const automatic = servicesIn({}, directory);
    const find = servicesIn(services, directory);
    const seen = servicesSeen().filter((value) => !set.has(value));
    const [label = '', hint = ''] = t.fields[field.path] ?? [];
    const fields = (value: string) => {
      const one = set.get(value) ?? '';
      const { name = '', logo = '' } = typeof one === 'string' ? { name: one } : one;
      return html`<div class="grid min-w-0 gap-2">
        ${nameField(value, name)}${logoField(value, logo)}
      </div>`;
    };
    const about = (what: string, value: string) => (value ? `${what}: ${value}` : what);
    const logoField = (value: string, given: string) =>
      html`<details ${given && html` open`}>
        <summary
          class="w-fit cursor-pointer rounded-sm py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          ${t.ownLogo}
        </summary>
        <input
          type="text"
          inputmode="url"
          name="${field.path}.logo"
          value="${given}"
          maxlength="2000"
          placeholder="https://example.org/logo.png"
          aria-label="${about(t.logoAddress, value)}"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          class="mt-1 ${ui.field}"
        />
      </details>`;
    const nameField = (value: string, given: string) =>
      html`<input
        type="text"
        name="${field.path}.name"
        value="${given}"
        list="services"
        maxlength="60"
        placeholder="${(value && automatic(value)?.name) || t.service}"
        aria-label="${about(t.service, value)}"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        class="${ui.field}"
      />`;
    const row = 'grid items-start gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-2 sm:gap-4';
    return html`<div class="grid gap-4">
      ${note(hint)} ${problems.map((one) => note(one, true))}
      <datalist id="services">
        ${catalog.map(([one]) => html`<option value="${one}"></option>`)}
      </datalist>
      <ul class="divide-y">
        ${[...set.keys(), ...seen].map(
          (value) =>
            html`<li class="${row}">
              <span class="flex min-h-9 min-w-0 items-center gap-3 text-sm font-medium"
                >${ui.serviceTile(find(value))}<span class="min-w-0 wrap-anywhere"
                  >${value}</span
                ></span
              >
              <input type="hidden" name="${field.path}.value" value="${value}" />
              ${fields(value)}
            </li>`,
        )}
        <li class="${row}">
          <input
            type="text"
            name="${field.path}.value"
            placeholder="${label}"
            aria-label="${label}"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            class="${ui.field}"
          />
          ${fields('')}
        </li>
      </ul>
    </div>`;
  }

  /** The queries that LogBrief brings along, each with what it is used for. */
  function templatesView(text: string, problems: string[]): Html {
    const { templates: words } = t;
    const set = (parse(text) ?? {}) as Partial<Config['templates']>;
    const off = new Set(set.off);
    const views = settings.templates;
    const found = views.filter(({ queries }) => queries.some(({ use }) => use !== 'missing'));
    const missing = views.filter((view) => !found.includes(view));
    const titles = (wanted: string) =>
      found
        .flatMap(({ queries }) => queries.filter(({ use }) => use === wanted))
        .map(({ query }) => query.title ?? query.name)
        .join(', ');
    const [copies, owns] = [titles('copy'), titles('own')];

    const queryView = ({ query, use }: TemplateQuery) => {
      const { name, title = name, count } = query;
      const withClaude = query.claude && config.claude.enabled;
      const uses = withClaude ? ['on', 'report', 'off'] : ['on', 'off'];
      const chosen = off.has(name)
        ? 'off'
        : withClaude && set.without_claude?.includes(name)
          ? 'report'
          : 'on';
      const label = (one: string) =>
        one === 'off' ? words.off : one === 'on' && withClaude ? words.on : words.report;
      const counted = count.map(
        (one) => one.title ?? one.by.map((by) => fieldName(config, query, by)).join(', '),
      );
      return html`<li class="grid items-center gap-2 py-3 sm:grid-cols-[1fr_13rem] sm:gap-4">
        <span class="grid min-w-0 gap-0.5 text-sm">
          <span class="font-medium wrap-anywhere">${title}</span>
          <span class="text-muted-foreground wrap-anywhere">${counted.join(' · ')}</span>
        </span>
        ${
          use === 'own' || use === 'missing'
            ? html`<span>${ui.badge(words[use])}${keep(name)}</span>`
            : ui.select(
                templateUse(name),
                uses.map(
                  (one) =>
                    html`<option value="${one}" ${one === chosen && html` selected`}>
                      ${label(one)}
                    </option>`,
                ),
                html` aria-label="${title}: ${words.title}"`,
              )
        }
      </li>`;
    };
    /** Keeps what is set for a query that has no choice on the page. */
    const keep = (name: string) => {
      const use = off.has(name) ? 'off' : set.without_claude?.includes(name) ? 'report' : '';
      return use && html`<input type="hidden" name="${templateUse(name)}" value="${use}" />`;
    };
    const templateView = ({ id, title, hints, queries }: TemplateView) =>
      html`<section class="group/template border-t pt-5">
        <input type="hidden" name="templates.shown" value="${id}" />
        <label class="flex items-center justify-between gap-4 font-semibold"
          >${title}${ui.toggle(templateOn(id), !off.has(id), html` data-template`)}</label
        >
        <div class="hidden group-has-[[data-template]:checked]/template:block">
          <ul class="mt-2 divide-y">
            ${queries.map(queryView)}
          </ul>
          ${
            hints &&
            config.claude.enabled &&
            html`<details class="mt-1 text-sm text-muted-foreground">
              <summary
                class="w-fit cursor-pointer rounded-sm py-1 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                ${words.hints}
              </summary>
              <p class="mt-1 leading-snug">${hints}</p>
            </details>`
          }
        </div>
      </section>`;
    return html`<div class="group/templates grid gap-5">
      <div class="grid gap-2">
        <label class="flex items-center justify-between gap-4 font-semibold"
          >${words.detect}${ui.toggle('templates.detect', set.detect !== false, html` data-detect`)}</label
        >
        ${note(words.note)} ${problems.map((one) => note(one, true))}
      </div>
      <div class="hidden gap-5 group-has-[[data-detect]:checked]/templates:grid">
        ${found.map(templateView)}
        ${missing.map(
          ({ id, queries }) =>
            html`<input type="hidden" name="templates.shown" value="${id}" />${
                !off.has(id) && html`<input type="hidden" name="${templateOn(id)}" value="true" />`
              }${queries.map(({ query }) => keep(query.name))}`,
        )}
        ${
          (missing.length > 0 || copies || owns) &&
          html`<div class="grid gap-2 border-t pt-5">
            ${copies && note(words.copies(copies))} ${owns && note(words.owns(owns))}
            ${missing.length > 0 && note(words.notFound(missing.map(({ title }) => title).join(', ')))}
          </div>`
        }
        <div>${ui.quietButton(words.search, html`formaction="${searchPath}"`)}</div>
      </div>
    </div>`;
  }

  /** The queries that send something at once, each with a box to tick. */
  function urgentView(field: Field, text: string, problems: string[]): Html {
    const chosen = text.split('\n').filter(Boolean);
    const [label = '', hint = ''] = t.fields[field.path] ?? [];
    const sending = config.queries.filter(({ count }) =>
      count.some((one) => one.new === 'alert' || one.burst),
    );
    const others = chosen.filter((name) => !sending.some((query) => query.name === name));
    return html`<fieldset class="grid gap-2 text-sm">
      <legend class="mb-2 leading-none font-medium">${label}</legend>
      <input type="hidden" name="${shownMark(field)}" value="true" />
      ${others.map((name) => html`<input type="hidden" name="${field.path}" value="${name}" />`)}
      ${sending.map(
        ({ name, title }) =>
          html`<label class="flex min-h-8 items-center gap-3"
            ><input
              type="checkbox"
              name="${field.path}"
              value="${name}"
              class="size-4 shrink-0 accent-primary"
              ${chosen.includes(name) && html` checked`}
            /><span class="min-w-0 wrap-anywhere">${title ?? name}</span></label
          >`,
      )}
      ${problems.map((one) => note(one, true))} ${note(sending.length > 0 ? hint : t.nothingUrgent)}
    </fieldset>`;
  }

  function fieldView(field: Field, refused: Refused | undefined): Html {
    const text = (refused?.form && sentText(field, refused.form)) ?? settings.text(field);
    const problems = problemsOf(field.path, refused);
    if (field.kind === 'services') return servicesView(field, text, problems);
    if (field.kind === 'templates') return templatesView(text, problems);
    if (field.kind === 'queries') return urgentView(field, text, problems);
    const [label = field.path, hint] = t.fields[field.path] ?? [];
    if (field.kind === 'switch')
      return html`<label class="flex items-center justify-between gap-4 text-sm font-medium"
        >${label}${ui.toggle(field.path, text === 'true')}</label
      >`;
    // What is wrong in a YAML text cannot be guessed, unlike in a field with a hint.
    const wrong = field.kind === 'yaml' ? problems : problems.length > 0 ? [t.wrong] : [];
    return html`<label class="group/field grid gap-2 text-sm leading-none font-medium"
      >${label}${control(field, text, problems.length > 0)}${wrong.map((one) => note(one, true))}${
        hint && note(hint)
      }</label
    >`;
  }

  function secretView(name: SecretName, refused: Refused | undefined): Html {
    const [label = name, hint] = t.fields[name] ?? [];
    const isSet = settings.hasSecret(name);
    const problems = (refused?.problems ?? []).filter((one) => one.split(/\W+/).includes(name));
    const wrong = problems.some((one) => one.startsWith(`${name} is missing`))
      ? t.missing
      : problems.some((one) => one.startsWith(`${name} ${enterAgain}`))
        ? t.again
        : name === 'WEB_PASSWORD'
          ? t.tooShort(shortestPassword)
          : t.wrong;
    return html`<div class="grid gap-2">
      <label class="grid gap-2 text-sm leading-none font-medium"
        >${label}<input
          type="password"
          name="${name}"
          autocomplete="new-password"
          placeholder="${isSet && '••••••••'}"
          class="${ui.field} aria-invalid:border-critical"
          ${problems.length > 0 && html` aria-invalid="true"`}
      /></label>
      ${problems.length > 0 && note(wrong, true)} ${hint && note(hint)}
      <div class="flex min-h-6 items-center justify-between gap-4">
        ${note(isSet ? t.set : t.notSet)}
        ${
          isSet &&
          name !== 'WEB_PASSWORD' &&
          html`<label class="flex shrink-0 items-center gap-2 text-sm"
            ><input type="checkbox" name="${removal(name)}" class="size-4 accent-primary" />${
              t.remove
            }</label
          >`
        }
      </div>
    </div>`;
  }

  function groupView(group: Group, refused: Refused | undefined): Html {
    const fields = group.fields.filter(({ kind }) => kind !== 'channel');
    const content = html`${fields.map((field) => fieldView(field, refused))}
    ${group.secrets.map((name) => secretView(name, refused))}`;
    const { channel } = group;
    if (!channel) return ui.card(ui.cardContent(content, 'grid gap-6'));
    const path = `delivery.${channel}`;
    const on = refused?.form?.has(path) ?? settings.text({ path, kind: 'channel' }) === 'true';
    return ui.card(
      html`<label class="flex items-center justify-between gap-4 px-4 font-semibold sm:px-6"
          >${t.channels[channel]}${ui.toggle(path, on, html` data-channel`)}</label
        >
        <div
          class="hidden gap-6 border-t px-4 pt-5 group-has-[[data-channel]:checked]/channel:grid sm:px-6"
        >
          ${content}
          <div>${ui.quietButton(t.saveAndTest, html`formaction="${testPath(channel)}"`)}</div>
        </div>`,
      'group/channel',
    );
  }

  /** All known entries, each with a button to remove it. */
  function knownList(): Html | false {
    const { known } = config;
    const queryWith = (entry: Known, field: string) =>
      config.queries.find(
        (query) =>
          (entry.queries?.includes(query.name) ?? true) && queryFields(query).includes(field),
      );
    const titleOf = (name: string) =>
      config.queries.find((query) => query.name === name)?.title ?? name;
    return (
      known.length > 0 &&
      html`<ul class="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
        ${known.map(
          (entry, index) =>
            html`<li class="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
              <span class="grid min-w-0 gap-0.5">
                <span class="font-medium wrap-anywhere">${entry.label}</span>
                ${Object.entries(entry.match).map(
                  ([field, values]) =>
                    html`<span class="text-sm wrap-anywhere text-muted-foreground"
                      >${fieldName(config, queryWith(entry, field), field)}:
                      ${values.join(', ')}</span
                    >`,
                )}
                ${
                  entry.queries &&
                  html`<span class="text-sm wrap-anywhere text-muted-foreground"
                    >${k.onlyIn(entry.queries.map(titleOf).join(', '))}</span
                  >`
                }
              </span>
              <form method="post" action="${removePath}" class="shrink-0">
                ${hidden}<input type="hidden" name="index" value="${index}" />
                <input type="hidden" name="entry" value="${JSON.stringify(entry)}" />
                ${ui.quietButton(html`${k.remove}<span class="sr-only">: ${entry.label}</span>`)}
              </form>
            </li>`,
        )}
      </ul>`
    );
  }

  /** What came out for each domain in the last check. */
  function certificateList(): Html | false {
    if (!config.certificates.enabled) return false;
    const domains = Object.entries(loadCertificates(config.storage.directory));
    const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', {
      timeZone: config.schedule.timezone,
      dateStyle: 'medium',
    });
    return ui.card(html`
      ${ui.cardHeader(t.checked.title, domains.length === 0 ? t.checked.nothing : undefined)}
      ${
        domains.length > 0 &&
        ui.cardContent(
          html`<ul class="divide-y">
            ${domains.map(
              ([domain, { expires, failure }]) =>
                html`<li class="grid gap-0.5 py-3 first:pt-0 last:pb-0">
                  <span class="text-sm font-medium wrap-anywhere">${domain}</span>
                  ${
                    failure !== undefined
                      ? note(texts[language].certificates.unreadable(failure))
                      : expires !== undefined && note(t.checked.until(date.format(expires * 1_000)))
                  }
                </li>`,
            )}
          </ul>`,
        )
      }
    `);
  }

  /** Sends a test message with what is saved, once, because somebody is waiting for it. */
  async function test({ channel = '', secrets }: Group): Promise<Page> {
    const missing = secrets.filter((name) =>
      settings.problems.some((one) => one.split(/\W+/).includes(name)),
    );
    let error: string | undefined;
    if (missing.length > 0)
      error = t.stillMissing(missing.map((name) => t.fields[name]?.[0] ?? name).join(', '));
    else {
      const { delivery } = settings.config;
      const only = { [channel]: delivery[channel as Channel] };
      const message = testMessage(settings.config, Math.floor(Date.now() / 1_000));
      error = (await deliver(message, only, settings.secrets, []))[0]?.error;
    }
    return {
      ...sectionPage('delivery', false, undefined, testedView({ channel, error })),
      status: 200,
    };
  }

  /** Looks for logs with what is saved. */
  async function searchLogs(): Promise<Page> {
    const { templates: words } = t;
    let result: Html;
    try {
      const added = await search();
      result =
        added.length > 0
          ? ui.alert('ok', words.found(added.join(', ')), html``)
          : ui.alert('ok', words.nothing, html``);
    } catch (error) {
      const { message } = error as Error;
      result = ui.alert('failed', words.failed, html`<p class="wrap-anywhere">${message}</p>`);
    }
    return { ...sectionPage('queries', false, undefined, result), status: 200 };
  }

  function testedView({ channel, error }: Tested): Html {
    const name = t.channels[channel] ?? channel;
    return error === undefined
      ? ui.alert('ok', t.tested(name), html`<p>${t.testedNote}</p>`)
      : ui.alert('failed', t.testFailed(name), html`<p class="wrap-anywhere">${error}</p>`);
  }

  function sectionPage(
    section: SectionName,
    saved: boolean,
    refused?: Refused,
    result?: Html,
  ): Page {
    const [title, description] = t.sections[section];
    const groups = groupsOf(section);
    const names = groups.flatMap(({ fields, secrets }) => [
      ...fields.map(({ path }) => path),
      ...secrets,
    ]);
    const elsewhere = refused?.problems.filter(
      (problem) =>
        !names.some((name) => problemsOf(name, refused).length > 0 && problem.startsWith(name)) &&
        !names.some((name) => problem.split(/\W+/).includes(name)),
    );
    const typedSecret = groups.some(({ secrets }) =>
      secrets.some((name) => refused?.form?.get(name)),
    );
    const content = html`<a
        href="/settings"
        class="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >${ui.icon('arrow-left')}${t.back}</a
      >
      ${heading(title, description)} ${saved && ui.alert('ok', t.saved, html``)} ${result}
      ${
        refused &&
        ui.alert(
          'failed',
          t.notSaved,
          html`<p>${t.lookAgain} ${typedSecret && t.typeAgain}</p>
            ${elsewhere?.map((problem) => html`<p class="wrap-anywhere">${problem}</p>`)}`,
        )
      }
      ${section === 'known' && knownList()} ${section === 'certificates' && certificateList()}
      <form method="post" action="/settings/${section}" class="grid gap-4 sm:gap-6">
        ${hidden}
        ${
          // The return key presses the first button, which must not be one that does more than save.
          (section === 'delivery' || section === 'queries') && html`<button hidden></button>`
        }
        ${groups.map((group) => groupView(group, refused))}
        <div>${ui.button(t.save)}</div>
      </form>
      ${
        settings.isChanged(section) &&
        section !== 'access' &&
        html`<form
          method="post"
          action="/settings/${section}/reset"
          class="flex flex-wrap items-center justify-between gap-3 border-t pt-4 sm:pt-6"
        >
          ${hidden}<span class="text-sm text-muted-foreground">${t.resetNote}</span>
          ${ui.quietButton(t.reset)}
        </form>`
      }`;
    return { title, content };
  }

  /** What is set for a topic, in a few words. */
  function summary(section: SectionName): string {
    const { claude, delivery, known, privacy, queries, schedule, services, source, watch } = config;
    switch (section) {
      case 'delivery':
        return (
          channelsOf(delivery)
            .map((one) => t.channels[one] ?? one)
            .join(', ') || t.nowhere
        );
      case 'claude':
        return claude.enabled ? `${claude.model}, ${t.options[claude.language]}` : t.off;
      case 'schedule':
        return `${schedule.time}, ${schedule.timezone}`;
      case 'watch':
        return watch.alerts || watch.silence !== undefined ? t.on : t.off;
      case 'known':
        return t.entries(known.length);
      case 'services':
        return t.assigned(Object.keys(services).length);
      case 'certificates':
        return config.certificates.enabled ? t.on : t.off;
      case 'privacy':
        return typeof privacy.replace === 'string'
          ? t.options[privacy.replace]!
          : privacy.replace.join(', ');
      case 'queries':
        return queries.map(({ name, title }) => title ?? name).join(', ') || t.entries(0);
      case 'source':
        return source.url;
      case 'access':
        return '••••••••';
    }
  }

  /**
   * Gets the logos of a form before it is saved, so that a wrong address shows at once. Saving
   * again renews them; if that fails, the ones that are there stay.
   */
  async function getLogos(form: URLSearchParams): Promise<void> {
    const { directory } = config.storage;
    const services = settings.check('services', form).services;
    const failed = await Promise.all(
      logoAddresses(services).map(async (url) => {
        try {
          await fetchLogo(directory, url);
        } catch (error) {
          if (hasLogo(directory, url)) return [];
          const { reason, message } = error as LogoError;
          return [`services: ${t.logoFailed(url, reason ? t[reason] : message)}`];
        }
        return [];
      }),
    );
    const problems = failed.flat();
    if (problems.length > 0) throw new ConfigError(problems);
  }

  function overview(saved: boolean, problems: string[] = []): Page {
    const left = settings.fromEnvironment;
    const content = html`<h1 class="text-2xl font-semibold tracking-tight">${t.title}</h1>
      ${saved && ui.alert('ok', t.saved, html``)}
      ${
        problems.length > 0 &&
        ui.alert(
          'failed',
          t.notSaved,
          html`${problems.map((one) => html`<p class="wrap-anywhere">${one}</p>`)}`,
        )
      }
      ${waiting(false)}
      <ul class="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
        ${sectionNames.map(
          (section) =>
            html`<li>
              <a
                href="/settings/${section}"
                class="flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent/50 focus-visible:bg-accent sm:gap-4 sm:px-6"
              >
                <span class="grid min-w-0 flex-1 gap-0.5">
                  <span class="font-medium">${t.sections[section][0]}</span>
                  <span class="truncate text-sm text-muted-foreground">${summary(section)}</span>
                </span>
                ${settings.isChanged(section) && ui.badge(t.changed)}
                <span class="text-muted-foreground">${ui.icon('chevron-right')}</span>
              </a>
            </li>`,
        )}
      </ul>
      ${ui.card(
        left.length > 0
          ? html`${ui.cardHeader(t.adopt, t.adoptNote)}
            ${ui.cardContent(
              html`<ul class="flex flex-wrap gap-2">
                  ${left.map((name) => html`<li>${ui.badge(name)}</li>`)}
                </ul>
                <form method="post" action="${adoptPath}">
                  ${hidden}${ui.quietButton(t.adoptButton)}
                </form>`,
              'grid gap-4',
            )}`
          : ui.cardContent(html`<p class="text-sm">${t.allHere}</p>`),
      )}
      <p class="text-sm text-muted-foreground">${t.note}</p>`;
    return { title: t.title, content };
  }

  function waiting(link = true): Html | string {
    if (settings.problems.length === 0) return '';
    return ui.alert(
      'attention',
      t.waiting,
      html`<ul class="mt-1 flex flex-wrap gap-2">
          ${secretNames
            .filter((name) => settings.problems.some((one) => one.split(/\W+/).includes(name)))
            .map((name) => html`<li>${ui.badge(name)}</li>`)}
        </ul>
        ${link && html`<p class="mt-3">${ui.linkButton('/settings', t.open)}</p>`}`,
    );
  }

  const locked = (): Page => ({
    title: t.title,
    content: html`<h1 class="text-2xl font-semibold tracking-tight">${t.title}</h1>
      ${ui.alert(
        'attention',
        t.noPassword,
        html`<p>${t.noPasswordNote}</p>
          <pre
            class="mt-3 overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs leading-5"
          >
WEB_PASSWORD=…
docker compose up -d --force-recreate logbrief</pre>`,
      )}`,
  });

  return {
    waiting,
    takes: (path) =>
      path === adoptPath ||
      path === removePath ||
      path === searchPath ||
      sectionAt(path) !== undefined ||
      resetAt(path) !== undefined ||
      testAt(path) !== undefined,
    show(path, saved) {
      // A browser may ask for the address of a test again, which only shows the page.
      const section = testAt(path) ? 'delivery' : path === searchPath ? 'queries' : sectionAt(path);
      if (path !== '/settings' && !section) return undefined;
      if (!settings.secrets.web) return locked();
      return section ? sectionPage(section, saved) : overview(saved);
    },
    async take(path, form) {
      if (path === removePath) {
        let problems = [k.changed];
        try {
          if (settings.removeKnown(Number(form.get('index')), form.get('entry') ?? ''))
            return { location: '/settings/known?saved' };
        } catch (error) {
          problems = error instanceof ConfigError ? error.problems : [(error as Error).message];
        }
        return sectionPage('known', false, { problems });
      }
      const tested = testAt(path);
      const section = tested
        ? 'delivery'
        : path === searchPath
          ? 'queries'
          : (sectionAt(path) ?? resetAt(path));
      try {
        if (!section) settings.adopt();
        else if (resetAt(path)) settings.reset(section);
        else {
          if (section === 'services') await getLogos(form);
          settings.save(section, form);
        }
      } catch (error) {
        const problems = error instanceof ConfigError ? error.problems : [(error as Error).message];
        if (!section) return overview(false, problems);
        return sectionPage(section, false, resetAt(path) ? { problems } : { form, problems });
      }
      if (tested && settings.config.delivery[tested.channel as Channel]) return test(tested);
      if (path === searchPath && settings.config.templates.detect) return searchLogs();
      return { location: `${section ? `/settings/${section}` : '/settings'}?saved` };
    },
  };
}
