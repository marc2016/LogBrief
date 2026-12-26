# delivery-pipeline Specification

## Purpose

The checks that every change passes.

## Requirements

### Requirement: Checked changes

Every push and pull request SHALL be checked for formatting, types and tests, and every
OpenSpec change SHALL name its issue.

#### Scenario: A change without an issue

- **WHEN** a proposal names no issue in its first ten lines
- **THEN** the check fails

#### Scenario: A failing test

- **WHEN** a test fails
- **THEN** the check of the pull request fails
