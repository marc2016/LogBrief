## ADDED Requirements

### Requirement: A short version by Pushover

By Pushover, LogBrief SHALL send only the status, how many things there are of each kind, and a link
to the web interface if its address is configured. The message SHALL NOT contain values from the
logs, reasons of errors or texts by Claude. The whole report SHALL be sent only if that is configured.

#### Scenario: Something needs attention

- **WHEN** a report has new values and findings by Claude
- **THEN** the message has the status and the number of both, but no address, name or text of them

#### Scenario: From the message to the report

- **WHEN** the address of the web interface is configured
- **THEN** the message of a daily or weekly report links to that report, and any other to the start page

#### Scenario: Loki cannot be read

- **WHEN** a message says that the logs could not be read
- **THEN** it leaves out the reason, which may contain addresses

#### Scenario: The whole report is wanted

- **WHEN** `full` is set for Pushover
- **THEN** the message has the text of the report, cut to the length that Pushover allows
