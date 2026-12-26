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
only from environment variables, and SHALL refuse them in the settings file.

#### Scenario: A secret in the settings file

- **WHEN** the file contains a token or credentials in an address
- **THEN** LogBrief refuses it and points to `.env`

#### Scenario: A secret is missing

- **WHEN** a configured way of delivery or Claude needs a secret that is not set or empty
- **THEN** the check names the variable
