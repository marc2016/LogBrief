# instant-alerts Specification

## Purpose

How new values are noticed and reported between the daily runs.

## Requirements

### Requirement: New values are reported at once

Between the daily runs, LogBrief SHALL check the counts set to `alert` at the configured
interval and SHALL send a message when they have a value that counts as new compared with the
last daily run. Known entries SHALL be left out, and Claude SHALL NOT be asked.

#### Scenario: A new opening in the morning

- **WHEN** a port forwarding is used at 08:00 that the report of 07:00 did not know
- **THEN** a message that names it arrives within one interval

#### Scenario: Several at once

- **WHEN** one check finds several new values
- **THEN** they come in one message

#### Scenario: Before the first daily run

- **WHEN** there has been no daily run to compare with
- **THEN** no alert is sent

#### Scenario: Switched off

- **WHEN** alerts are switched off
- **THEN** new values come only in the daily report

### Requirement: Each value once

LogBrief SHALL send an alert for a value only once until the next daily report, also across
restarts. The daily report SHALL still list the value as new.

#### Scenario: The opening is used all day

- **WHEN** a value was sent at 08:15 and appears again at noon
- **THEN** no second alert is sent, and the next daily report has it as new

### Requirement: No alert gets lost

A check SHALL cover the time since the last check that succeeded, and a value SHALL count as
sent only after a message has been delivered.

#### Scenario: The internet is down

- **WHEN** an alert cannot be sent on any way
- **THEN** the next check sends it

#### Scenario: No way of delivery

- **WHEN** no way of delivery is configured
- **THEN** the alert is remembered and shown on the start page, and nothing is repeated

#### Scenario: Loki does not answer for a while

- **WHEN** a query fails in one check and succeeds in the next
- **THEN** the next one also covers the time of the failed one

### Requirement: Alerts on the start page

The start page SHALL show above the last report what was sent since then.

#### Scenario: All was fine in the morning

- **WHEN** the last report says that all is fine and a new opening was sent since
- **THEN** the start page shows the opening first

### Requirement: Bursts are reported at once

Between the daily runs, LogBrief SHALL send a message when a value of a count with `burst` has at
least the configured number of lines within the configured time, whether the value is new or not.
Known entries SHALL be left out, and Claude SHALL NOT be asked. The same value SHALL be sent at most
once a day, also across restarts.

#### Scenario: Somebody tries passwords

- **WHEN** an address has five failed logins within ten minutes and `burst` is set to that
- **THEN** a message with the address and the number arrives within one interval

#### Scenario: It goes on

- **WHEN** the attempts continue for hours
- **THEN** no second message comes before a day has passed

#### Scenario: Between two checks

- **WHEN** a burst falls into the time of two checks, or a check failed during it
- **THEN** the next check that succeeds finds it

#### Scenario: Before the first daily run

- **WHEN** there has been no daily run
- **THEN** bursts are reported nevertheless

#### Scenario: Nobody could be told

- **WHEN** the message cannot be sent on any way
- **THEN** the next check sends it

#### Scenario: Switched off

- **WHEN** alerts are switched off
- **THEN** bursts are not reported either
