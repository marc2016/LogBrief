# templates Specification

## Purpose

Queries that LogBrief brings along, so that nobody has to enter them.

## Requirements

### Requirement: Queries that set themselves up

LogBrief SHALL bring along the queries of its examples and use each of them once Loki has lines from
its source within the last seven days. It SHALL look at the start, before a report asked for on the
command line, and once an hour, and SHALL keep using what was found.

#### Scenario: A new service

- **WHEN** the logs of the Nginx Proxy Manager reach Loki for the first time
- **THEN** its queries are part of the next report, without any change to the settings

#### Scenario: Loki is away

- **WHEN** Loki cannot be asked
- **THEN** the queries found before are still used, and it is tried again at the next check

### Requirement: Own queries go first

A query of the configuration SHALL be used instead of a template with the same name or the same
`logql`. If it is an unchanged copy of a template, also of an earlier version, the template SHALL
take its place. No query SHALL count twice, and the settings SHALL keep what was entered.

#### Scenario: Pasted earlier

- **WHEN** the queries of the IPFire example were pasted and an update changes one of them
- **THEN** the report has each query once, in its new version

#### Scenario: Changed by hand

- **WHEN** a pasted query was changed
- **THEN** it stays as it is, and the settings say so

### Requirement: Choosing what templates do

The settings SHALL show each template that was found with its queries, and what Claude is told about
it. Each query SHALL be able to go to the report and Claude, only to the report, or nowhere. Whole
templates and all of them together SHALL be possible to switch off.

#### Scenario: Not for Claude

- **WHEN** a query is set to "Report only"
- **THEN** its numbers are in the report, but not in what Claude gets

#### Scenario: Looking at once

- **WHEN** somebody presses the button to look for logs
- **THEN** the page says which queries were added, or why Loki could not be asked
