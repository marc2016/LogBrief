## ADDED Requirements

### Requirement: Keeping a query from Claude

LogBrief SHALL leave out the numbers and new values of a query from what Claude gets if
`claude: false` is set on it. The report SHALL still have them.

#### Scenario: Names of devices

- **WHEN** a query with names of devices has `claude: false` and finds a new one
- **THEN** the report has the device at the top, and Claude does not get its name
