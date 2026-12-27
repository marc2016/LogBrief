## RENAMED Requirements

- FROM: `### Requirement: Claude can only read the summary`
- TO: `### Requirement: Claude gets only counts`

## MODIFIED Requirements

### Requirement: Claude gets only counts

LogBrief SHALL start Claude Code without tools, settings and extensions, in an empty
directory, and with no secret but its own. For the rating, Claude SHALL get the summary only, for
questions also counts over time, and never log lines. Texts from logs SHALL NOT be able to make
Claude Code read files.

#### Scenario: A file mentioned in a log

- **WHEN** a value from the logs contains `@/etc/passwd`
- **THEN** the content of the file is not sent

#### Scenario: Other secrets

- **WHEN** Claude Code is started
- **THEN** the access data for Loki and the delivery are not in its environment
