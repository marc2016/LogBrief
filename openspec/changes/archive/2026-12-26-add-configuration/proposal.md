# Set up the project and check the configuration

Issue: #1

## Why

LogBrief has to run unattended every morning. A typo in its settings must show when it is
started, with its place, and not as a missing report the next day.

## What Changes

- A Node.js project in TypeScript that runs without a build step, with tests and CI.
- The way of working of Boardcraft: issues, OpenSpec changes, status labels and the
  workflows that check them.
- `config.yaml` with source, queries, schedule, comparison, known entries, privacy, Claude,
  delivery and storage, checked by `logbrief check`.
- Secrets come only from the environment (`.env`).

## Capabilities

### New Capabilities

- `configuration`: reading and checking the settings and the secrets.
- `delivery-pipeline`: the checks every change passes.

## Impact

- New: `src/config.ts`, `src/cli.ts`, `config.example.yaml`, `.env.example`, `AGENTS.md`.
- Dependencies: `yaml` and `zod`.
