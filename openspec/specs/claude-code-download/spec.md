# claude-code-download Specification

## Purpose

How LogBrief gets Claude Code, which its image may not contain.

## Requirements

### Requirement: Claude Code from Anthropic

Unless Claude Code is installed, LogBrief SHALL download a fixed version from Anthropic's npm
package into the data directory, once, and SHALL use it only if its checksum is the expected
one.

#### Scenario: The first start

- **WHEN** the container starts with an empty data directory
- **THEN** Claude Code is downloaded ahead of the first report

#### Scenario: Another file

- **WHEN** the download does not have the expected checksum
- **THEN** it is deleted and not started

#### Scenario: No download possible

- **WHEN** Claude Code cannot be downloaded
- **THEN** the report comes without a rating and names the reason
