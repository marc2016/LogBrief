## ADDED Requirements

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
