# web-interface Specification

## Purpose

Looking at reports and logs in the browser.

## Requirements

### Requirement: The state at a glance

The start page SHALL show the last report: whether all is fine or what has to be done, what
is new, the rating by Claude, the numbers, and when the next report comes.

#### Scenario: A quiet day

- **WHEN** the last report has the status "all fine"
- **THEN** the page says so and that nothing has to be done

#### Scenario: Something new

- **WHEN** the last report has a new opening
- **THEN** it is shown above the numbers, together with the next step from the rating

#### Scenario: No report yet

- **WHEN** there has not been a run
- **THEN** the page says when the first report comes

### Requirement: Looking things up

The web interface SHALL list all kept reports and show each of them, and SHALL show the
newest lines of a query with their fields as columns, for a chosen period and search text.

#### Scenario: Searching the logs

- **WHEN** somebody searches a query for an address
- **THEN** the newest lines that contain it are shown, the text being searched literally

### Requirement: Safe to show

The web interface SHALL NOT change anything other than starting a report, SHALL show texts from
logs as text only, SHALL allow no scripts, and SHALL ask for the password if one is set.

#### Scenario: HTML in a log line

- **WHEN** a value contains a script element
- **THEN** it is shown as text

#### Scenario: Without the password

- **WHEN** a password is set and a request does not have it
- **THEN** nothing of the reports or logs is sent, and no report can be started

### Requirement: Starting a report

The start page SHALL have a button that starts a report, SHALL say while one is being made,
and SHALL show it when it is ready. Only the page itself SHALL be able to start one.

#### Scenario: Pressing the button

- **WHEN** somebody presses the button
- **THEN** the page says that a report is being made, and shows it as soon as it is ready

#### Scenario: Another web page tries it

- **WHEN** a request to start a report does not have the token of the page
- **THEN** it is refused and no report is made

### Requirement: Missing logs on the start page

While a reported outage of the logs goes on, the start page SHALL say so above the last report.

#### Scenario: All was fine in the morning

- **WHEN** the last report says that all is fine and logs have stopped since
- **THEN** the start page first says that no logs arrive and since when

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
