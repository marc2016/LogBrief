# Mark devices and addresses as known in the web interface

Issue: #21

## Why

Whoever sees a harmless device in a report has to write it into `known` by hand, as YAML and with
the right field names, before it is left out. That is hardly possible on a phone.

## What Changes

- Each value in a report, in the messages since then and in the logs has a button that leads to a
  short form: which of its fields count, for which queries, and a name.
- What is marked is left out from the next report on, and has the mark "known" until then.
- The settings list all known entries, each with a button to remove it.
- All of this needs `WEB_PASSWORD`, like the other settings.

## Capabilities

### Modified Capabilities

- `known-entries`: marking in the web interface, and listing and removing entries there.

## Impact

- New `src/known-page.ts`; `src/known.ts`, `src/settings.ts`, `src/settings-page.ts`, `src/web.ts`,
  `src/report.ts`, `src/ui.ts`, `src/texts.ts`, the README.
- New messages in a report keep the name of their query, which reports from before do not have.
