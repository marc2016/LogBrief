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

### Requirement: A published image

After every push to `main` and once a week, CI SHALL publish the image for amd64 and
arm64 to the GitHub Container Registry, if all checks pass, as `latest` and with the ID of the
commit. The image SHALL NOT contain Claude Code.

#### Scenario: A merge

- **WHEN** a pull request is merged and all checks pass
- **THEN** `ghcr.io/marc2016/logbrief:latest` is the new version

#### Scenario: A failing check

- **WHEN** a check on `main` fails
- **THEN** no image is published

#### Scenario: A week without changes

- **WHEN** nothing was merged for a week
- **THEN** the image is built anew with the current base
