# Send a test message when setting up a way of delivery

Issue: #60

## Why

Whoever enters the credentials of Pushover only learns with the next report whether they are right.

## What Changes

- Each way of delivery in the settings has a button that saves and sends a test message at once.
- The page says whether the service took it, or why not.
- Of an answer by Pushover, only its reasons are shown instead of the whole JSON.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-interface`: a test message from the settings.

## Impact

- `src/settings-page.ts`, `src/report.ts`, `src/delivery.ts`, `src/texts.ts`, `src/ui.ts`,
  `src/web.ts`, README.
