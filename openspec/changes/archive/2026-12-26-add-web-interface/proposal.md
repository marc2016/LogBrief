# Add a small web interface for reports and logs

Issue: #8

## Why

A message on the phone is gone quickly. For looking things up in the home network there
should be a page that shows at a glance whether all is fine or what has to be done, and that
shows the logs in a readable form.

## What Changes

- `logbrief serve` serves a web interface if `web` is configured: the last report with state,
  rating, next steps and numbers, a list of all kept reports, and the logs of each query with
  their fields as columns.
- It can ask for a password (`WEB_PASSWORD`).

## Capabilities

### New Capabilities

- `web-interface`: looking at reports and logs in the browser.

## Impact

- New: `src/web.ts`, `src/web.css`, `src/html.ts`; `web` in the configuration.
- `src/loki.ts` can read lines, for this page only.
- `compose.yaml` publishes the port on 127.0.0.1 unless `WEB_BIND` says otherwise.
