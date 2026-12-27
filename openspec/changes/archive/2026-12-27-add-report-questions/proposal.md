# Ask Claude about a report

Issue: #23

## Why

A report raises questions, such as "What was that at three o'clock last night?". So far they lead
to searching the logs by hand.

## What Changes

- Each report in the web interface has a field to ask Claude about it, and keeps the answers.
- For a question, LogBrief counts the queries of the report once more by the hour. Claude gets
  these counts together with the summary, and still no log lines and no IP addresses.
- The number of questions within 24 hours is limited, 20 unless set otherwise.

## Capabilities

### New Capabilities

- `report-questions`: asking, what Claude gets for it, the limit and keeping the answers.

### Modified Capabilities

- `claude-rating`: Claude gets counts over time for questions, not only the summary.
- `web-interface`: it can now also send a question to Claude.

## Impact

- New `src/questions.ts`; `src/claude.ts`, `src/web.ts`, `src/storage.ts`, `src/config.ts`,
  `src/settings.ts`, `src/cli.ts`, `src/texts.ts`, the README.
- Answers are kept in `questions/` in the data directory.
- Each question uses some of the Claude subscription or API credit.
