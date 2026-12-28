## Decisions

- **On by default.** Only messages between the reports are affected, and nothing gets lost.
- **Urgent is a choice of queries by name**, not a mark on each count. So it also works for the
  queries that LogBrief brings along, which nobody can edit, and copies of them stay recognised.
- **Urgent by default are `forwards`, `firewall-access` and `ips-inside`**: a new way in from the
  internet, and an own device that behaves like an infected one. New devices and failed logins that
  were refused can wait.
- **Missing logs are always reported at once.** Without logs, LogBrief would not notice anything
  urgent either.
- **What waits is kept in `alerts.json`** with what was sent, so it survives a restart and shows on the
  start page at once.
- **Only the bursts are added to the daily report.** New values are in it anyway.
- **A report due within an hour after the quiet hours is waited for**, and for one more hour, since
  it may be sent several times. After that, a message has what waited.

## Risks / Trade-offs

- [Somebody guesses passwords at night] → the services refuse them, and it is in the morning report;
  whoever wants to be woken ticks that query.
- [The time zone is UTC unless set] → the hours follow `schedule.timezone`, like the report.
