## Decisions

- **Counts by the hour, no log lines.** Decided by the owner. The summary alone cannot answer a
  question about a time, and log lines would send names and paths to Claude and break the promise
  that it gets none.
- **Everything at once instead of tools.** Claude keeps running without tools. LogBrief does not
  know which time a question is about, so it sends all sections of the period, with the most
  frequent values of each. At most 2,000 rows in total keep a question small.
- **Read when somebody asks**, not with each report. That works for older reports as well, and most
  reports are never asked about. If Loki no longer has the logs, the summary has to do.
- **Sections begin on the full hour**, as people ask for "three o'clock". They may reach a little
  beyond the period, and Claude is told so.
- **The five answers before go along**, so that "And at four?" works.
- **Without scripts, like starting a report**: the page reloads itself until the answer is there.
  Meanwhile it has no form, because reloading would lose what somebody types.
- **One question at a time, 20 within 24 hours.** Failed ones count too, as they may have used
  credit. The answers themselves are the counter, so it survives a restart.

## Risks / Trade-offs

- [Without a password, everybody who reaches the page can ask] → the limit, and the README says so.
- [A restart while Claude answers] → the question is lost and has to be asked again.
- [Text in the logs tries to instruct Claude] → no tools, and the answer is shown as text only.
