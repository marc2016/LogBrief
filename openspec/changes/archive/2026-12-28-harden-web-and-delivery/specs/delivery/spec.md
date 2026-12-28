## ADDED Requirements

### Requirement: No links from logs

LogBrief SHALL disable links in values from logs in the text of a report that it sends.

#### Scenario: A link in a log line

- **WHEN** a value contains `https://example.org/login`
- **THEN** the message has `hxxps://example.org/login`
