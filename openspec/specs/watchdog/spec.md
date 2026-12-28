# watchdog Specification

## Purpose

How a watchdog on another machine notices that LogBrief is down, and tells the user.

## Requirements

### Requirement: Signs of life

If `WATCHDOG_URL` is set, `logbrief serve` SHALL open this address about every five minutes. It
SHALL NOT do so while a report that was due has not arrived on any way of delivery, nor while
missing credentials keep reports from being made.

#### Scenario: All is well

- **WHEN** LogBrief runs and the last due report arrived
- **THEN** the address is opened about every five minutes

#### Scenario: The report cannot be sent

- **WHEN** the report due at 07:00 arrives on no way, also after all repetitions
- **THEN** no sign of life is given until a report arrives or LogBrief starts again

#### Scenario: The watchdog cannot be reached

- **WHEN** opening the address fails
- **THEN** reports go on as usual, and the log says so once, without the address

### Requirement: A message when the signs stop

`logbrief watchdog` SHALL send one message when no sign of life came for `WATCHDOG_AFTER`, and one
when signs come again, also across its own restart. It SHALL repeat only a message that did not
arrive.

#### Scenario: The machine of LogBrief is off

- **WHEN** the last sign came at 03:00 and `WATCHDOG_AFTER` is one hour
- **THEN** a message at about 04:00 says that LogBrief is not heard from and since when

#### Scenario: The watchdog was off

- **WHEN** the watchdog starts, or its clock is set
- **THEN** the silence counts from its start, not from an earlier sign

#### Scenario: The first sign

- **WHEN** a sign of life comes for the first time
- **THEN** one message says that the watchdog is on guard

#### Scenario: It was never set up in LogBrief

- **WHEN** no sign has come since the watchdog was started for the first time
- **THEN** the message asks whether its address is set in LogBrief

### Requirement: The watchdog reveals and accepts nothing else

The watchdog SHALL never connect to LogBrief, SHALL accept a sign of life only at the address with
its token, and SHALL refuse to start without a token or without a way of delivery.

#### Scenario: Another machine tries

- **WHEN** a request has no token or a wrong one
- **THEN** it is answered with 404 and does not count as a sign
