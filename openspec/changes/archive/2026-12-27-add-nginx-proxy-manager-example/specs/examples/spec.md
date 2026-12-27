## ADDED Requirements

### Requirement: The Nginx Proxy Manager example

The example for Nginx Proxy Manager SHALL report which address reached which service, and SHALL
let the machine with the proxy deliver its logs without being able to read any.

#### Scenario: Somebody opens a service

- **WHEN** a request to a service is answered with a status below 400
- **THEN** the report has the service together with the address of the visitor

#### Scenario: A visitor fakes a log line

- **WHEN** the path or the browser name contains text that looks like another address or status
- **THEN** the real address and status are counted

#### Scenario: The proxy is taken over

- **WHEN** the machine with the proxy sends lines with the label of the firewall, or asks for logs
- **THEN** the lines are filed under the proxy, and no logs are handed out
