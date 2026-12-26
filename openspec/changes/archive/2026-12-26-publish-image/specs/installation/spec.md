## ADDED Requirements

### Requirement: Without the repository

`install.sh` SHALL work when it is downloaded alone: it gets the files it needs that are not
there yet, uses the published image, and updates it without Git.

#### Scenario: The script alone

- **WHEN** the script runs in a folder with no other files
- **THEN** it downloads them and sets LogBrief up

#### Scenario: Adapted files

- **WHEN** a file is already there
- **THEN** the script does not replace it by a downloaded one

## MODIFIED Requirements

### Requirement: Setting up with a menu

`install.sh` SHALL ask for the settings in a menu, in German or English, write `.env` and
`config.yaml`, and start LogBrief with Docker Compose: either everything for IPFire or
LogBrief alone next to an existing Loki.

#### Scenario: A first installation

- **WHEN** somebody runs the script in a fresh copy and answers its questions
- **THEN** LogBrief accepts the written files and is started

#### Scenario: Stopped in the middle

- **WHEN** the script is stopped before the last question
- **THEN** no settings have been written

#### Scenario: Docker is missing

- **WHEN** there is no Docker on a Linux machine
- **THEN** the script asks before it installs it
