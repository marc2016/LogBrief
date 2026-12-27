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

Browsers SHALL load logos only from LogBrief. LogBrief SHALL bring the logos of well-known services
itself and SHALL ask others only for a logo whose address was set.

#### Scenario: Opening a report

- **WHEN** a page with logos is opened
- **THEN** the browser loads them only from LogBrief

### Requirement: Own logos

A service SHALL be able to have the address of a logo, at home or on the internet. LogBrief SHALL
download it once, keep it if it is a picture of at most 1 MB, and show it instead of any other logo.

#### Scenario: Saving an address

- **WHEN** somebody saves the address of a picture in the settings
- **THEN** the picture stands next to the service in reports, logs and on the map

#### Scenario: A wrong address

- **WHEN** there is no picture at a new address
- **THEN** nothing is saved and the form says why

#### Scenario: The server is gone

- **WHEN** a logo that is there cannot be renewed
- **THEN** it stays, and other changes are saved

#### Scenario: An SVG with a script

- **WHEN** somebody opens the logo on its own
- **THEN** the script does not run

#### Scenario: A file on GitHub

- **WHEN** the address is that of the page of a picture on GitHub, as the browser shows it
- **THEN** LogBrief gets the picture itself
