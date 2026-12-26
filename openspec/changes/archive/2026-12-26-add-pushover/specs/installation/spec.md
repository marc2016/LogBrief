## MODIFIED Requirements

### Requirement: Setting up with a menu

`install.sh` SHALL ask for the settings in a menu, in German or English, write `.env` and
`config.yaml`, and start LogBrief with Docker Compose: either everything for IPFire or
LogBrief alone next to an existing Loki.

#### Scenario: A first installation

- **WHEN** somebody runs the script in a fresh copy and answers its questions
- **THEN** LogBrief accepts the written files and is started

#### Scenario: Without delivery

- **WHEN** somebody chooses that the report is not sent
- **THEN** LogBrief is set up with the web interface alone

#### Scenario: Stopped in the middle

- **WHEN** the script is stopped before the last question
- **THEN** no settings have been written

#### Scenario: Docker is missing

- **WHEN** there is no Docker on a Linux machine
- **THEN** the script asks before it installs it
