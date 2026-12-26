# Let Claude rate the summary in a fixed report format

Issue: #4

## Why

Numbers alone do not tell whether something has to be done. Claude can say so in plain words,
but it reads texts that strangers can write into the logs. So it must not be able to do
anything, and it must not decide whether a new opening is reported.

## What Changes

- `claude -p` rates the summary: status, headline, summary and findings with a next step.
- It runs without tools, files, settings and foreign secrets, in an empty directory.
- LogBrief builds the report: new openings and problems first, then the rating, then numbers.
- Report texts in German and English; fields can be given names with `field_names`.

## Capabilities

### New Capabilities

- `claude-rating`: what Claude gets, what it can do and what is accepted from it.
- `report`: what a report contains and in which order.

## Impact

- New: `src/claude.ts`, `src/report.ts`, `src/texts.ts`.
