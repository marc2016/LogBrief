# Start a report from the web interface

Issue: #32

## Why

Whoever wants a report now, for example after a change to the firewall, needs a shell on the
machine and `docker compose exec logbrief logbrief run`.

## What Changes

- The start page has a button that makes and sends a report at once.
- While a report is being made, the page says so and shows it when it is ready.
- The web interface no longer "changes nothing": it can start a run, and only that.

## Capabilities

### Modified Capabilities

- `web-interface`: a button to start a report, protected against other web pages.
- `schedule`: runs that somebody asked for, one at a time with the daily ones.

## Impact

- `src/serve.ts`, `src/web.ts`, `src/cli.ts`, `src/texts.ts`, `src/web.css` and the README.
- Each press sends a message and uses some of the Claude subscription or API credit.
