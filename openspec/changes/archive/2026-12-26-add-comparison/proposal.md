# Leave out known entries, compare with the last run, replace IP addresses

Issue: #3

## Why

A report is only read if it has what matters: not the backup server every day, but what was
not there yesterday. And Claude does not need the real addresses to judge the numbers.

## What Changes

- Known devices and addresses are left out of all numbers. How many lines that were is kept.
- What was seen is remembered, and values that are new are marked.
- A missed run is made up for by a longer period.
- IP addresses are replaced by placeholders and put back later.

## Capabilities

### New Capabilities

- `known-entries`: leaving out what is known.
- `comparison`: what is new since the last run.
- `privacy`: which addresses Claude sees.

## Impact

- New: `src/known.ts`, `src/compare.ts`, `src/privacy.ts`.
- A state file in the data directory.
