# configuration Specification

## Purpose

What can be set, where secrets come from and how mistakes in both are reported.

## Requirements

### Requirement: Checked settings

LogBrief SHALL read its settings from a YAML file and check them completely before it does
anything else. It SHALL report every problem at once with the setting and its line, and
SHALL refuse unknown settings.

#### Scenario: Several mistakes

- **WHEN** the file has a wrong time, an unknown time zone and a misspelt setting
- **THEN** all three are listed with their lines and LogBrief stops with an error

#### Scenario: Only the necessary settings

- **WHEN** the file names only the address of Loki and one query
- **THEN** it runs daily at 07:00 over the last 24 hours, replaces all IP addresses and keeps the reports without sending them

#### Scenario: Counting by a field that is not read

- **WHEN** a count names a field that its query neither reads nor has as a label
- **THEN** the problem names the field and the fields there are

### Requirement: Secrets only from the environment

LogBrief SHALL take tokens, passwords, the Pushover user key, the ntfy topic and the webhook address
only from environment variables or the web interface, and SHALL refuse them in the settings file.

#### Scenario: A secret in the settings file

- **WHEN** the file contains a token or credentials in an address
- **THEN** LogBrief refuses it and points to `.env`

#### Scenario: A secret is missing

- **WHEN** a configured way of delivery or Claude needs a secret that is not set or empty
- **THEN** the check names the variable

### Requirement: Settings from the web interface

What was set in the web interface SHALL go before the settings file and the environment, for all
commands. LogBrief SHALL name these settings, without their values, at the start and in the check.
If the combination has a mistake, it SHALL stop and name it.

#### Scenario: Both set a time

- **WHEN** the file says 07:00 and the web interface 06:30
- **THEN** the report comes at 06:30, also after a restart

### Requirement: Start without credentials

If nothing but credentials is missing and the web interface has a password, LogBrief SHALL start,
make no reports yet, and begin as soon as they are entered.

#### Scenario: Only the password is set

- **WHEN** the environment has only `WEB_PASSWORD`
- **THEN** the start page says what is missing and leads to the settings

### Requirement: Own queries are optional

The configuration SHALL need queries only if templates are switched off. If there is nothing to
count, the report SHALL say so.

#### Scenario: Only the address of Loki

- **WHEN** the file names only the address of Loki, and Loki has logs of IPFire
- **THEN** the report has the queries for IPFire

#### Scenario: Nothing to count

- **WHEN** there are no own queries and no logs of a template
- **THEN** the message says that there is nothing to count yet
