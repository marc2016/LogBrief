# log-watch Specification

## Purpose

How missing logs are noticed between the daily runs, and when a message is sent.

## Requirements

### Requirement: Missing logs are noticed during the day

If `watch.silence` is configured, `logbrief serve` SHALL check at the interval `watch.every` whether
Loki has lines for the heartbeat, and SHALL send a message when there were none for the time
`watch.silence`, on the same ways as the reports.

#### Scenario: Logs stop at noon

- **WHEN** the last line arrives at 12:00 and `silence` is one hour
- **THEN** a message at about 13:00 says that no logs arrive and since when

#### Scenario: Loki cannot be read

- **WHEN** every check fails for the time `silence`
- **THEN** a message names the reason and since when

#### Scenario: A short interruption

- **WHEN** Loki cannot be read for less than `silence`
- **THEN** no message is sent

#### Scenario: The machine was off

- **WHEN** LogBrief starts, or goes on after a pause longer than `silence`
- **THEN** missing lines are reported only after `silence` has passed since then

### Requirement: One message per outage

LogBrief SHALL send one message when logs stop and one when they are back, also across a
restart, and SHALL repeat only a message that did not arrive.

#### Scenario: Logs come back

- **WHEN** lines arrive again after an outage was reported
- **THEN** one message says so and since when they were missing

#### Scenario: A restart during an outage

- **WHEN** LogBrief is restarted while a reported outage goes on
- **THEN** the message is not sent again

#### Scenario: The message cannot be sent

- **WHEN** no way of delivery works
- **THEN** the message is tried again at the next check

#### Scenario: No way of delivery

- **WHEN** no way of delivery is configured
- **THEN** the outage is remembered and shown on the start page, and nothing is repeated

### Requirement: Checked watch settings

LogBrief SHALL refuse `watch.silence` without `source.heartbeat`, and a `silence` shorter than two
intervals.

#### Scenario: No heartbeat

- **WHEN** `watch.silence` is set and `source.heartbeat` is not
- **THEN** the check of the configuration says that it is needed

#### Scenario: Only alerts

- **WHEN** `watch` has no `silence`
- **THEN** no heartbeat is needed, and missing logs are not checked during the day
