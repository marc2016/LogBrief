# Mark wrong ratings

Issue: #78

## Why

Claude can be wrong, and so far nobody can tell how often. It also repeats the same mistake every
morning, because it does not learn that somebody found it wrong.

## What Changes

- Below the rating of a report and below each finding there is a link to mark it as wrong: too
  serious, too harmless or not true, with a note.
- The page of all reports shows in how many of them something was marked, and leads to a list.
- The newest corrections go along with the next ratings.

## Capabilities

### New Capabilities

- `rating-corrections`: marking, how often Claude was wrong, and what the next ratings get of it.

### Modified Capabilities

- `claude-rating`: Claude also gets the corrections for a rating.
- `web-interface`: it can now also change the corrections.

## Impact

- New `src/corrections.ts` and `src/correction-page.ts`; `src/claude.ts`, `src/run.ts`,
  `src/storage.ts`, `src/web.ts`, `src/texts.ts`, the README.
- Corrections are kept in `corrections.json` in the data directory.
