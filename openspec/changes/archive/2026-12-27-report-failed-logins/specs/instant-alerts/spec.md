## ADDED Requirements

### Requirement: Bursts are reported at once

Between the daily runs, LogBrief SHALL send a message when a value of a count with `burst` has at
least the configured number of lines within the configured time, whether the value is new or not.
Known entries SHALL be left out, and Claude SHALL NOT be asked. The same value SHALL be sent at most
once a day, also across restarts.

#### Scenario: Somebody tries passwords

- **WHEN** an address has five failed logins within ten minutes and `burst` is set to that
- **THEN** a message with the address and the number arrives within one interval

#### Scenario: It goes on

- **WHEN** the attempts continue for hours
- **THEN** no second message comes before a day has passed

#### Scenario: Between two checks

- **WHEN** a burst falls into the time of two checks, or a check failed during it
- **THEN** the next check that succeeds finds it

#### Scenario: Before the first daily run

- **WHEN** there has been no daily run
- **THEN** bursts are reported nevertheless

#### Scenario: Nobody could be told

- **WHEN** the message cannot be sent on any way
- **THEN** the next check sends it

#### Scenario: Switched off

- **WHEN** alerts are switched off
- **THEN** bursts are not reported either
