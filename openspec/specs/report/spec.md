# report Specification

## Purpose

What a report contains and in which order.

## Requirements

### Requirement: The most important first

A report SHALL begin with the new values of counts set to `alert`, followed by headline,
problems, rating and numbers. The rating SHALL NOT be able to remove or play down what is new.

#### Scenario: A new opening and a calm rating

- **WHEN** a new port forwarding was used and Claude rates everything as fine
- **THEN** the forwarding is at the top and the status is "please have a look"

#### Scenario: A quiet day

- **WHEN** nothing is new and Claude finds nothing
- **THEN** the report says that all is fine and nothing has to be done

#### Scenario: The first run

- **WHEN** there is nothing to compare with
- **THEN** the report lists what exists and raises no alarm

### Requirement: Naming what is missing

A report SHALL name queries that failed, counts that may be incomplete and expressions that
match no line.

#### Scenario: An expression that does not fit

- **WHEN** lines were found but none has the fields asked for
- **THEN** the report asks whether the expression fits

### Requirement: Listed addresses that got through

A report SHALL name in a place of its own the accesses that reached a service from an address on
the blocklist, also if they are not among the most frequent ones. They alone SHALL NOT change the
status, and SHALL NOT be sent before the daily report.

#### Scenario: One visit among thousands

- **WHEN** a listed address reached a service once and is not among the values shown
- **THEN** the report names the address and the service

#### Scenario: Only blocked

- **WHEN** the firewall blocked a listed address
- **THEN** it is marked among the numbers, but not named as one that got through

### Requirement: Warnings about certificates

A report SHALL name certificates that need attention in a place of its own, before the rating.
They SHALL raise the status to "please have a look" at least, and SHALL be the headline if there
is nothing new and the rating is calm or missing. Claude SHALL NOT get them.

#### Scenario: A calm rating

- **WHEN** a certificate expires soon and Claude rates everything as fine
- **THEN** the status is "please have a look" and the headline speaks of the certificate
