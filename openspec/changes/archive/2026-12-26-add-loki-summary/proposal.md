# Query Loki and build the summary

Issue: #2

## Why

Loki returns at most 5,000 lines per query. For firewall logs that covered only about 1.5
hours of a day. A summary of the whole period needs counting in Loki itself.

## What Changes

- Each configured query yields a total and, per count, the most frequent values, all counted
  by Loki with `count_over_time` and `topk`.
- Fields are read with one or more regular expressions, or with `logfmt`.
- Texts from logs are cleaned before they are used any further.

## Capabilities

### New Capabilities

- `log-summary`: counting log lines in Loki and cleaning what comes back.

## Impact

- New: `src/loki.ts`, `src/summary.ts`, `src/clean.ts`.
- CI runs the tests a second time against a real Loki with made-up logs.
