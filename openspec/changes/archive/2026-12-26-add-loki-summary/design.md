## Context

Counting by addresses gives thousands of values. Loki limits the values per query with
`max_query_series`, 500 unless set otherwise.

## Goals / Non-Goals

**Goals:** exact numbers for the whole period; a clear message when Loki's limits are too low.

**Non-Goals:** showing single lines.

## Decisions

- **`keep` before counting.** With several fields read, Loki would hold one series per
  combination of all of them. `| keep src` leaves only the field counted by.
- **Up to `max_series` values are fetched, not just the ten shown.** The comparison with the
  last run needs them: a value that moves from place 11 to 10 is not new.
- **Several regular expressions per query**, one per field. `logfmt` lost values in tests
  with firewall logs, and one long expression fails for lines without a port.
- **Only GET.** The client has no function that writes.

## Risks / Trade-offs

- [`max_query_series` also applies to the values inside `topk`; a real Loki refused such a
  query] → the error names the setting, and the IPFire example raises it.
- [More values than `max_series`] → the count is marked as incomplete.
