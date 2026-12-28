# delivery Specification

## Purpose

How a finished report is sent.

## Requirements

### Requirement: Sending on all configured ways

LogBrief SHALL send every report on each configured way: Pushover, ntfy, email, webhook and
file. All of them are optional. It SHALL repeat failed attempts, and a way that fails SHALL NOT keep the others from sending.

#### Scenario: One way fails

- **WHEN** ntfy cannot be reached and a webhook is configured as well
- **THEN** the webhook gets the report and the failure of ntfy is logged with its reason

#### Scenario: No way is configured

- **WHEN** no way of delivery is configured
- **THEN** LogBrief starts, keeps the reports for the web interface and counts a saved report as delivered

#### Scenario: Pushover refuses a message

- **WHEN** Pushover answers that the request itself is wrong
- **THEN** the attempt is not repeated at once and the reason is logged without the token and the user key

#### Scenario: A long report by Pushover or ntfy

- **WHEN** a report is longer than the service allows for a message
- **THEN** it is cut at the end of a line and says that it was shortened

#### Scenario: Something needs attention

- **WHEN** the status is "please have a look" or worse
- **THEN** the message by Pushover or ntfy has a higher priority than on a quiet day

### Requirement: No secrets on the way

LogBrief SHALL NOT log secrets, and SHALL NOT send email credentials without encryption
unless that is configured.

#### Scenario: The mail server offers no encryption

- **WHEN** `starttls` is configured and the server does not offer it
- **THEN** nothing is sent and the failure is reported

### Requirement: No links from logs

LogBrief SHALL disable links in values from logs in the text of a report that it sends.

#### Scenario: A link in a log line

- **WHEN** a value contains `https://example.org/login`
- **THEN** the message has `hxxps://example.org/login`
