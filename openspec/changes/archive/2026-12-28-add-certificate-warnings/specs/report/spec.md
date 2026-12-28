## ADDED Requirements

### Requirement: Warnings about certificates

A report SHALL name certificates that need attention in a place of its own, before the rating.
They SHALL raise the status to "please have a look" at least, and SHALL be the headline if there
is nothing new and the rating is calm or missing. Claude SHALL NOT get them.

#### Scenario: A calm rating

- **WHEN** a certificate expires soon and Claude rates everything as fine
- **THEN** the status is "please have a look" and the headline speaks of the certificate
