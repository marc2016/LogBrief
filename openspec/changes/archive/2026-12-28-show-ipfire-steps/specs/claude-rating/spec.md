## ADDED Requirements

### Requirement: Choosing instructions

Claude SHALL be able to choose instructions of LogBrief for a finding, and SHALL NOT be able to change
their text. The report SHALL show only those that belong to one of its queries, and each at most once.

#### Scenario: A blocked device

- **WHEN** a finding is about a device that the firewall blocked and Claude chooses the instructions
- **THEN** the report shows them with this finding

#### Scenario: Instructions that do not fit

- **WHEN** Claude chooses instructions that no query of the report has
- **THEN** the finding is shown without them
