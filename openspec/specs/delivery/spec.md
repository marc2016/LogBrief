# delivery Specification

## Purpose

How a finished report is sent.

## Requirements

### Requirement: Sending on all configured ways

LogBrief SHALL send every report on each configured way: ntfy, email, webhook and file. It
SHALL repeat failed attempts, and a way that fails SHALL NOT keep the others from sending.

#### Scenario: One way fails

- **WHEN** ntfy cannot be reached and a webhook is configured as well
- **THEN** the webhook gets the report and the failure of ntfy is logged with its reason

#### Scenario: A long report by ntfy

- **WHEN** a report is longer than ntfy allows for a message
- **THEN** it is cut at the end of a line and says that it was shortened

#### Scenario: Something needs attention

- **WHEN** the status is "please have a look" or worse
- **THEN** the ntfy message has a higher priority than on a quiet day

### Requirement: No secrets on the way

LogBrief SHALL NOT log secrets, and SHALL NOT send email credentials without encryption
unless that is configured.

#### Scenario: The mail server offers no encryption

- **WHEN** `starttls` is configured and the server does not offer it
- **THEN** nothing is sent and the failure is reported
