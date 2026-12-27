## ADDED Requirements

### Requirement: Choosing an example

For a Loki that already runs, `install.sh` SHALL offer the queries of every example that comes with
LogBrief, and SHALL say where to read how the logs get into Loki.

#### Scenario: Pi-hole

- **WHEN** somebody chooses the example for Pi-hole
- **THEN** `config.yaml` has its queries, and the script names the page of the example
