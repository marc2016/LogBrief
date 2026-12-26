## Context

The first change of an empty repository. The settings of all later steps are known from the
specification, so their format is settled here once.

## Goals / Non-Goals

**Goals:** a format that covers any logs, not just those of IPFire; errors that name the line.

**Non-Goals:** using the settings; that comes with the following changes.

## Decisions

- **TypeScript without a build.** Node.js strips the types itself. The image needs no
  compiler, and stack traces point at the source.
- **Loki counts, so a query is described in parts** (lines, fields, counts) and not as one
  metric query. LogBrief can then put the known entries and the period into it.
- **`new: alert` per count** instead of a rule for firewalls: what belongs at the top of the
  report is a matter of configuration.
- **Unknown settings are errors.** A misspelt `known` would otherwise stay unnoticed.
- **Secrets in `config.yaml` are refused** with a pointer to `.env`. The ntfy topic counts as
  one, because on ntfy.sh it is all it takes to read along.

## Risks / Trade-offs

- [The format may miss a case] → `logql` takes any log query, and `labels` names fields that
  it reads itself.
