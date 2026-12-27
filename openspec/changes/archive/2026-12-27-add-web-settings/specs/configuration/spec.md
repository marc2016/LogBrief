## MODIFIED Requirements

### Requirement: Secrets only from the environment

LogBrief SHALL take tokens, passwords, the Pushover user key, the ntfy topic and the webhook address
only from environment variables or the web interface, and SHALL refuse them in the settings file.

#### Scenario: A secret in the settings file

- **WHEN** the file contains a token or credentials in an address
- **THEN** LogBrief refuses it and points to `.env`

#### Scenario: A secret is missing

- **WHEN** a configured way of delivery or Claude needs a secret that is not set or empty
- **THEN** the check names the variable

## ADDED Requirements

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
