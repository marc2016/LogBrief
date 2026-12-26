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

### Requirement: The daily report names an ongoing outage

While a reported outage of the logs goes on, the daily report SHALL name it and SHALL NOT have
the status "all fine".

#### Scenario: Logs stopped at noon the day before

- **WHEN** the period has lines, but none have arrived since noon
- **THEN** the report has the numbers and says since when no logs arrive
