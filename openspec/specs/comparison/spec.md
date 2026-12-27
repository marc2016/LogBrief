# comparison Specification

## Purpose

What counts as new, and which period a run covers.

## Requirements

### Requirement: What is new

LogBrief SHALL mark values that the last run did not have, or that were not seen for the
configured number of days. In the first run nothing SHALL count as new.

#### Scenario: A value that was not there before

- **WHEN** a value appears that the last run did not have
- **THEN** it is marked as new

#### Scenario: Seen some days ago

- **WHEN** seven days are configured and a value was last seen three days ago
- **THEN** it is not marked as new

#### Scenario: A failed query

- **WHEN** a query fails in one run
- **THEN** the next run compares it with the last one that succeeded

### Requirement: No gaps

The period of a run SHALL reach back to the end of the last one if that is longer ago than
the configured period, up to seven days.

#### Scenario: The machine was off for two days

- **WHEN** the last run ended three days ago
- **THEN** the next run covers three days

### Requirement: New by some of the fields

A count SHALL be able to name those of its fields that tell whether an entry is new, and for how
many days its values are remembered. A new value SHALL be marked only once per run.

#### Scenario: Another field changes

- **WHEN** a count by device and address is new by device, and a known device has a new address
- **THEN** the entry is not marked as new

#### Scenario: A new value with several entries

- **WHEN** a new device appears with two addresses in one run
- **THEN** only the more frequent entry is marked as new

#### Scenario: Remembered for longer

- **WHEN** a count remembers 365 days, all others seven, and a value was last seen a month ago
- **THEN** it is not marked as new
