## ADDED Requirements

### Requirement: Starting a report

The start page SHALL have a button that starts a report, SHALL say while one is being made,
and SHALL show it when it is ready. Only the page itself SHALL be able to start one.

#### Scenario: Pressing the button

- **WHEN** somebody presses the button
- **THEN** the page says that a report is being made, and shows it as soon as it is ready

#### Scenario: Another web page tries it

- **WHEN** a request to start a report does not have the token of the page
- **THEN** it is refused and no report is made

## MODIFIED Requirements

### Requirement: Safe to show

The web interface SHALL NOT change anything other than starting a report, SHALL show texts from
logs as text only, SHALL allow no scripts, and SHALL ask for the password if one is set.

#### Scenario: HTML in a log line

- **WHEN** a value contains a script element
- **THEN** it is shown as text

#### Scenario: Without the password

- **WHEN** a password is set and a request does not have it
- **THEN** nothing of the reports or logs is sent, and no report can be started
