## ADDED Requirements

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
