# claude-rating Specification

## Purpose

What Claude gets to see, what it can do, and what is accepted from it.

## Requirements

### Requirement: Claude gets only counts

LogBrief SHALL start Claude Code without tools, settings and extensions, in an empty
directory, and with no secret but its own. For the rating, Claude SHALL get the summary and the
corrections of earlier ratings only, for questions the summary and counts over time, and never log
lines. Texts from logs SHALL NOT be able to make
Claude Code read files.

#### Scenario: A file mentioned in a log

- **WHEN** a value from the logs contains `@/etc/passwd`
- **THEN** the content of the file is not sent

#### Scenario: Other secrets

- **WHEN** Claude Code is started
- **THEN** the access data for Loki and the delivery are not in its environment

### Requirement: A checked answer

LogBrief SHALL accept only an answer with a status, a headline, a summary and findings, and
SHALL clean its texts and disable links in them.

#### Scenario: Another format

- **WHEN** the answer does not have the format twice in a row
- **THEN** it counts as a failure of Claude

#### Scenario: A link from a log

- **WHEN** the answer repeats a link
- **THEN** the report contains it in a form that cannot be opened

### Requirement: Failures of Claude

LogBrief SHALL try once more after a passing failure, and SHALL send the report without a
rating and with the reason if there is none.

#### Scenario: The login has expired

- **WHEN** Claude Code reports that it is not logged in
- **THEN** the report has the numbers, what is new, and that the rating is missing

### Requirement: Choosing instructions

Claude SHALL be able to choose instructions of LogBrief for a finding, and SHALL NOT be able to change
their text. The report SHALL show only those that belong to one of its queries, and each at most once.

#### Scenario: A blocked device

- **WHEN** a finding is about a device that the firewall blocked and Claude chooses the instructions
- **THEN** the report shows them with this finding

#### Scenario: Instructions that do not fit

- **WHEN** Claude chooses instructions that no query of the report has
- **THEN** the finding is shown without them
