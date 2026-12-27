# Bring queries as templates that are found by themselves

Issue: #75

## Why

Every new feature so far means pasting queries into the settings by hand, and pasted queries do not
get better with an update.

## What Changes

- LogBrief brings the queries of its examples along and uses them once Loki has the matching logs.
- The settings show what was found. Each query can be switched off or kept from Claude.
- Pasted queries do not count twice. Unchanged copies are replaced by the template, changed ones
  stay as they are.
- `queries` in the configuration may be missing.

## Capabilities

### New Capabilities

- `templates`: finding, using and switching off the queries that LogBrief brings along.

### Modified Capabilities

- `configuration`: own queries are optional.

## Impact

- New `src/examples.ts` and `src/templates.ts`; `src/settings.ts`, the page of the queries and the
  image, which now contains the configurations of the examples.
- After the update, existing installations also use templates that they had not set up, if their
  logs are in Loki.
- Builds on #67, which brings `claude: false`.
