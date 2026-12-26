# container Specification

## Purpose

What the Docker image may do and how it shows that it is well.

## Requirements

### Requirement: A container with few rights

The image SHALL run as an unprivileged user, and SHALL work with a read-only file system and
without any capabilities, writing only to `/data` and `/tmp`.

#### Scenario: Checked in CI

- **WHEN** the image has been built
- **THEN** it is started with these limits and checked from the outside

### Requirement: Health

The container SHALL report whether the schedule is still running, and SHALL stop at once when
asked to.

#### Scenario: A healthy container

- **WHEN** `logbrief serve` waits for its next run
- **THEN** the health check succeeds
