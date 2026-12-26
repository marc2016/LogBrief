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
