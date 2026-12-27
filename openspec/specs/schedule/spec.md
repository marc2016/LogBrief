# schedule Specification

## Purpose

When reports are made, and what happens with runs that were missed or failed.

## Requirements

### Requirement: Daily runs

LogBrief SHALL make a report every day at the configured time of the configured time zone,
also when the clocks change.

#### Scenario: Summer time begins

- **WHEN** the clocks change in the night
- **THEN** the report comes at 07:00 of the new time

#### Scenario: The machine was off

- **WHEN** LogBrief starts and the last run that was due did not happen
- **THEN** it is made up for at once

#### Scenario: Nothing could be sent

- **WHEN** no way of delivery works
- **THEN** the run is repeated after 15 minutes, up to three times

### Requirement: Nothing new gets lost

LogBrief SHALL remember values as seen only after a report has been delivered.

#### Scenario: A new opening while the internet is down

- **WHEN** a report with a new opening cannot be sent
- **THEN** the opening counts as new in the next run as well

### Requirement: Trying it out

`logbrief run --dry-run` SHALL show the report without sending or saving anything.

#### Scenario: A dry run

- **WHEN** somebody tries out the configuration with a dry run
- **THEN** the report is shown, and neither state nor reports change

### Requirement: Runs on request

LogBrief SHALL make a report at once when somebody asks for it, SHALL NOT make two at the same
time, and SHALL keep to the daily time.

#### Scenario: A report in between

- **WHEN** a report is asked for in the afternoon
- **THEN** it is made, saved and sent at once, and the next one comes in the morning as usual

#### Scenario: Asked for twice

- **WHEN** a report is asked for while one is being made or within a minute after its start
- **THEN** no further one is made

### Requirement: New settings while running

Settings from the web interface SHALL apply without a restart. A run that is being made SHALL
finish first, and new settings alone SHALL NOT cause a report.

#### Scenario: An earlier time

- **WHEN** at 12:00 the time is changed from 07:00 to 08:00
- **THEN** the next report comes at 08:00 the next day

### Requirement: Weekly runs

LogBrief SHALL make the weekly report after the daily one on the day set by `schedule.weekly`,
Monday by default, unless it is switched off.

#### Scenario: Monday morning

- **WHEN** the daily report of Monday has been made
- **THEN** the weekly report follows at once

#### Scenario: The machine was off on Monday

- **WHEN** LogBrief starts on Tuesday, and there is a weekly report from the week before
- **THEN** the missed one is made up for

#### Scenario: The weekly report cannot be sent

- **WHEN** no way of delivery works
- **THEN** it is repeated after 15 minutes, up to three times, and the daily reports keep their time

#### Scenario: Switched off

- **WHEN** `schedule.weekly` is `off`
- **THEN** there are only daily reports
