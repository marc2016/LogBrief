# Show graphs in the web interface

Issue: #39

## Why

The web interface only has numbers and tables. They do not show when something happened, for
example a wave of blocked connections at night, nor whether today is unusual.

## What Changes

- Each query in a report gets a graph of its lines over the period.
- Next to it, a second graph compares its total with those of the earlier reports.
- The logs page shows how many lines match the search over the chosen period.

## Capabilities

### Modified Capabilities

- `log-summary`: lines counted by section of the period.
- `web-interface`: the graphs.

## Impact

- `src/loki.ts`, `src/summary.ts`, `src/run.ts`, `src/report.ts`, `src/ui.ts`, `src/web.ts`,
  `src/texts.ts`, `src/web.css` and the README.
- One more query to Loki per configured query and report, and one per look at the logs.
- Reports made before have no graph over the period, but count for the comparison.
- Messages, and what Claude gets to see, stay as they are. A weekly report is #19.
