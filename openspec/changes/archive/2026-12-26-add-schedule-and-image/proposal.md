# Schedule, Docker image and failure messages

Issue: #6

## Why

The report should come every morning without anybody thinking of it. And if it cannot, that
has to be said, because no message looks the same as nothing to report.

## What Changes

- `logbrief run` makes one report, `logbrief serve` makes one every day at the set time.
- Missed runs are made up for, and runs whose report could not be sent are repeated.
- An empty or unreachable Loki is reported; a failure of Claude costs only the rating.
- Reports and state are kept in `/data`.
- A Docker image that runs without root and without write access, with a health check.

## Capabilities

### New Capabilities

- `schedule`: when runs happen.
- `failure-messages`: what is reported when something goes wrong.
- `container`: the image and its limits.

## Impact

- New: `src/run.ts`, `src/schedule.ts`, `src/serve.ts`, `src/storage.ts`, `Dockerfile`,
  `compose.yaml`, `scripts/smoke-test.sh`.
