# service-names Specification

## Purpose

Which service a domain stands for, and how it is shown.

## Requirements

### Requirement: Services by name and logo

The web interface SHALL recognise well-known services by their domain and show name and logo next
to it in reports and logs. A service without a logo SHALL have its first letter instead.

#### Scenario: A well-known service

- **WHEN** a count has the value `nextcloud.example.org`
- **THEN** the name and logo of Nextcloud stand next to it

#### Scenario: The site of a project

- **WHEN** a value is `docker.com` or no domain at all
- **THEN** no service is shown

### Requirement: Services can be set

What is set under `services` SHALL go before what is recognised, also for values that are no
domain. The settings SHALL list the domains of the last reports with the service they are taken for.

#### Scenario: A domain that says nothing

- **WHEN** somebody sets `cloud.example.org` to Nextcloud
- **THEN** it has the name and logo of Nextcloud, also in older reports

#### Scenario: An own name

- **WHEN** the name is of no well-known service
- **THEN** it is shown with its first letter

#### Scenario: Not a service

- **WHEN** a domain is set to `-`
- **THEN** no service is shown for it

### Requirement: Logos stay at home

Logos SHALL come from LogBrief itself. Neither LogBrief nor the browser SHALL ask anybody else for
them.

#### Scenario: Opening a report

- **WHEN** a page with logos is opened
- **THEN** the browser loads them only from LogBrief
