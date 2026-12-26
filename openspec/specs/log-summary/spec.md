# log-summary Specification

## Purpose

How log lines are counted in Loki and what is done with the text that comes back.

## Requirements

### Requirement: Counting in Loki

LogBrief SHALL have Loki count the lines of every configured query over the whole period,
in total and by the configured fields, and SHALL NOT depend on the number of lines Loki
returns. It SHALL only read from Loki.

#### Scenario: More lines than Loki returns

- **WHEN** a query matches 6,000 lines
- **THEN** the total is 6,000 and the counts by field add up to the lines that have the field

#### Scenario: Lines without the fields

- **WHEN** some lines have none of the fields counted by
- **THEN** they are counted apart and are no value of their own

#### Scenario: Too many different values

- **WHEN** Loki refuses a query because of too many different values
- **THEN** the error names the setting `max_query_series`

#### Scenario: Loki is not ready

- **WHEN** Loki cannot be reached or answers with a server error
- **THEN** LogBrief tries again twice before it gives up

### Requirement: Untrusted log text

LogBrief SHALL clean every value from the logs before using it: one line, without control,
invisible and direction-changing characters, and of limited length.

#### Scenario: A value with line breaks

- **WHEN** a value contains line breaks or invisible characters
- **THEN** it is used as one line without them
