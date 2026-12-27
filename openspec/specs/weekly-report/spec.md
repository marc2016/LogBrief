# weekly-report Specification

## Purpose

What the weekly report counts, and what it calls a trend.

## Requirements

### Requirement: The development over a week

The weekly report SHALL have, for each query without its known lines, the lines per day of the
last seven days, their average, and the average of the week before.

#### Scenario: More than the week before

- **WHEN** 1,000 connections a day were blocked in one week and 1,600 a day in the next
- **THEN** the report has both averages and says that it is 60 % more

#### Scenario: Loki has only the last days

- **WHEN** fewer than three days of the week before have logs
- **THEN** the report says so, and has the last seven days without a comparison

#### Scenario: Days without logs

- **WHEN** no logs arrived on one of the days
- **THEN** that day is left out of the averages instead of counting as zero

### Requirement: Naming trends

The weekly report SHALL name queries and values that have clearly more lines than the week
before, and those that rise over the week. This SHALL be decided by comparing the numbers.

#### Scenario: A service with more errors every day

- **WHEN** a service has 20 errors on the first day and more each day, up to 60 on the last
- **THEN** the report lists it as rising over the week

#### Scenario: A single peak

- **WHEN** a value has many lines on one day and as many as usual on the others
- **THEN** it is not called rising

#### Scenario: Small numbers

- **WHEN** a value had 2 lines in one week and 5 in the next
- **THEN** it is not listed

### Requirement: Rated and sent like the daily report

Claude SHALL rate the weekly report under the same rules for privacy, and it SHALL be sent the
same ways. It SHALL NOT change what the daily report remembers as seen.

#### Scenario: Claude fails

- **WHEN** Claude cannot rate the weekly report
- **THEN** it comes with its numbers and trends

#### Scenario: Something new on Monday

- **WHEN** the weekly report is made before the next daily one
- **THEN** what is new in the daily report is still marked as new there
