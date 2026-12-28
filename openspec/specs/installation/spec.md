# installation Specification

## Purpose

How LogBrief gets onto a machine, and how its settings are changed later.

## Requirements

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

### Requirement: Running it again

On an existing installation the script SHALL offer a trial report, changing settings,
restarting and updating, and SHALL keep every setting that is not changed.

#### Scenario: Only another time

- **WHEN** only the time of the report is changed
- **THEN** everything else in `.env` and `config.yaml` stays as it was

### Requirement: Careful with secrets

The script SHALL NOT show secrets that are typed in, SHALL write them only to `.env`, readable
by its owner alone, and SHALL suggest topics and passwords that cannot be guessed.

#### Scenario: Typing a token

- **WHEN** a token is entered
- **THEN** it does not appear on the screen

### Requirement: Without the repository

`install.sh` SHALL work when it is downloaded alone: it gets the files it needs that are not
there yet, uses the published image, and updates it without Git.

#### Scenario: The script alone

- **WHEN** the script runs in a folder with no other files
- **THEN** it downloads them and sets LogBrief up

#### Scenario: Adapted files

- **WHEN** a file is already there
- **THEN** the script does not replace it by a downloaded one

### Requirement: Choosing an example

For a Loki that already runs, `install.sh` SHALL offer the queries of every example that comes with
LogBrief, and SHALL say where to read how the logs get into Loki.

#### Scenario: Pi-hole

- **WHEN** somebody chooses the example for Pi-hole
- **THEN** `config.yaml` has its queries, and the script names the page of the example

### Requirement: Length of the web password

The script SHALL ask again when a password for the web interface is typed that has fewer than 12
characters.

#### Scenario: A short password

- **WHEN** somebody types a password with five characters
- **THEN** the script names the minimum and asks again
