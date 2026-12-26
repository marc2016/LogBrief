# failure-messages Specification

## Purpose

What is reported when logs or parts of a run are missing.

## Requirements

### Requirement: Failures are reported

LogBrief SHALL send a message when no logs arrive or Loki cannot be read, on the same ways as
the reports.

#### Scenario: An empty Loki

- **WHEN** there are no lines at all, or none for the configured heartbeat
- **THEN** the message says that no logs arrive

#### Scenario: Loki cannot be reached

- **WHEN** no query succeeds
- **THEN** the message names the reason

#### Scenario: One query fails

- **WHEN** one of several queries fails
- **THEN** the report has the others and names the one that failed
