## Decisions

- **Known entries are filtered in Loki**, not afterwards. Otherwise a top 10 of ports would
  still contain the packets of the known device.
- **Lines without the field stay.** A real Loki drops them when a network is compared, so the
  filter starts with `src = "" or`.
- **The state is kept per query.** If one query fails, only that one reaches back further in
  the next run.
- **New means not in the last run**, as asked for. `compare.remember_days` widens that for
  things that do not show every day, such as a rarely used port forwarding.
- **Placeholders tell internal from external** (`INT-1`, `EXT-2`). Without that Claude could
  not judge a port forwarding. The same address always gets the same one within a run.
- **Rather too much than too little is replaced.** A version number that looks like an
  address is put back later just the same.

## Risks / Trade-offs

- [Only IP addresses are replaced, not host or user names] → known entries and the choice of
  fields decide what is in the summary at all.
