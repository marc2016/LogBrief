# Restyle the web interface with shadcn/ui

Issue: #34

## Why

The web interface works, but looks plain, and on a phone the log lines are hard to read.

## What Changes

- All pages get the look of shadcn/ui: its cards, badges, buttons, tables, fields and colours,
  with the icons of Lucide, in a light and a dark theme.
- The totals of all queries stand side by side, each with its change since the last run.
- On a phone a log line is shown below its fields.
- `src/web.css` is written by Tailwind CSS and kept in the repository.

## Capabilities

### Modified Capabilities

- `web-interface`: themes, phones, and the change of a total.

## Impact

- `src/web.ts`, `src/ui.ts`, `src/web.tailwind.css`, `src/web.css`, `src/texts.ts` and CI.
- Two new development dependencies; nothing more in the image or in the browser.
