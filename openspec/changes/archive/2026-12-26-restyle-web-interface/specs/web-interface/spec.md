## ADDED Requirements

### Requirement: Readable on every device

The web interface SHALL follow the light or dark theme of the device, and SHALL be usable on a
phone without scrolling sideways through the page. A state SHALL never be shown by colour alone.

#### Scenario: Logs on a phone

- **WHEN** the logs are opened on a phone
- **THEN** each line is shown below its fields, within the width of the screen

### Requirement: Change since the last run

The page of a report SHALL show the total of each query together with its change since the last
run, if that covered about the same time.

#### Scenario: More than the day before

- **WHEN** a query has 1234 lines and had 1000 the day before
- **THEN** the page shows 1234, the change of +23 % and the 1000 of before
