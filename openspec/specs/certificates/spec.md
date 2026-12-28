# certificates Specification

## Purpose

How LogBrief warns before certificates of the own web services expire.

## Requirements

### Requirement: Warning before a certificate expires

With each daily report, LogBrief SHALL look at the certificates of the known web services and
SHALL warn of those that expire within `certificates.days` days, or within a third of their
lifetime if that is shorter. It SHALL also name those that have expired. Domains with the same
certificate SHALL share one warning. `certificates.enabled: false` SHALL turn all of it off.

#### Scenario: A failed renewal

- **WHEN** a certificate of 90 days has 12 days left
- **THEN** the report names the domain, the date and the days left

#### Scenario: Enough time left

- **WHEN** a certificate has 40 days left
- **THEN** the report does not mention it

#### Scenario: Short-lived certificates

- **WHEN** a certificate of six days has four days left
- **THEN** the report does not mention it

#### Scenario: Loki does not answer

- **WHEN** no report on logs is possible
- **THEN** the message about that still has the warnings

### Requirement: Services from the logs

LogBrief SHALL check the domains that queries with connections name as reached or refused, and
SHALL remember those with a certificate for 30 days, unless `certificates.detect` is off. It SHALL
only connect to the own public address, to internal ones or to `certificates.connect` for them,
and SHALL NOT report a domain that has no certificate of its own there.

#### Scenario: A made-up name

- **WHEN** a visitor asks the proxy for a domain that belongs to somebody else
- **THEN** LogBrief does not connect to the address of that domain and reports nothing

#### Scenario: A quiet day

- **WHEN** nobody visited a service today, but it was found last week
- **THEN** its certificate is still checked

### Requirement: Services from the configuration

LogBrief SHALL check the domains under `certificates.domains`, with a port if one is given, and
SHALL report those whose certificate could not be read or is for other names.

#### Scenario: A service that does not answer

- **WHEN** a domain of the configuration cannot be reached in two attempts
- **THEN** the report says so with the reason

### Requirement: What was checked

The settings in the web interface SHALL list the checked domains with the date until which their
certificate is valid, or with the reason why it could not be read.

#### Scenario: After a report

- **WHEN** a report was made and the page about certificates is opened
- **THEN** it shows each domain with its date
