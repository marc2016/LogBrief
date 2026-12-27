## MODIFIED Requirements

### Requirement: Safe to show

The web interface SHALL NOT change anything other than starting a report and, with a password,
the settings. It SHALL show texts from logs as text only, SHALL allow no scripts, and SHALL ask
for the password if one is set.

#### Scenario: HTML in a log line

- **WHEN** a value contains a script element
- **THEN** it is shown as text

#### Scenario: Without the password

- **WHEN** a password is set and a request does not have it
- **THEN** nothing of the reports, logs or settings is sent, no report can be started and no setting changed

## ADDED Requirements

### Requirement: Changing settings

The web interface SHALL offer the settings and credentials sorted by topic, SHALL check a change
like the files and SHALL apply it at once. Only the pages themselves SHALL be able to change
something. The port, the data directory and delivery to files SHALL stay in the file.

#### Scenario: Another time

- **WHEN** somebody changes the time of the report and saves
- **THEN** the page confirms it and the start page names the new time of the next report

#### Scenario: A mistake

- **WHEN** a value does not fit
- **THEN** nothing is saved, the field is marked and what was typed is still there, except for credentials

#### Scenario: Back to the files

- **WHEN** somebody resets a topic
- **THEN** its settings and credentials are those of the files again

### Requirement: Settings need a password

Without a password for the web interface, its settings pages SHALL neither show nor change
anything, and SHALL say how to set one.

#### Scenario: No password

- **WHEN** no password is set and somebody opens the settings
- **THEN** the page explains `WEB_PASSWORD` and has no form

### Requirement: Credentials stay hidden

The web interface SHALL never show a credential, only whether it is set.

#### Scenario: Opening the page of the delivery

- **WHEN** a token for Pushover is set
- **THEN** the page says so and does not contain the token

### Requirement: Taking over the credentials

The settings SHALL list the credentials that come from the environment and SHALL take them over
with one button, so that they are no longer needed there.

#### Scenario: Without the file afterwards

- **WHEN** the credentials were taken over and LogBrief starts without them in the environment
- **THEN** it works as before, with the same password for the web interface
