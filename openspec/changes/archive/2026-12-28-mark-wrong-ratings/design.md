## Decisions

- **Advice for Claude, not a rule for LogBrief.** A correction changes only how Claude rates. New
  values are still reported and nothing leaves the counts; marking as known is for that. So a wrong
  correction cannot hide something new.
- **A password is needed**, as for the settings, because a correction changes later reports.
- **One file for all corrections, with what Claude said.** They stay useful after their report is
  removed.
- **Only wrong ones are marked.** Confirming every rating would be a chore each morning. The page
  says that the share may be higher.
- **Counted by report**, over the reports that are still kept, so that both numbers are about the
  same time.
- **The newest 30 go along**, so that the prompt stays small. Others can be removed by hand.
- **Private values are kept from Claude here too.** Those of the report are remembered with the
  correction, as the report may be gone when they are needed.

## Risks / Trade-offs

- [Claude applies a correction too broadly] → it is told that a correction holds only for the same
  thing, and what is new is reported by LogBrief itself.
- [The earlier text repeats a log line that tries to instruct Claude] → no tools, a fixed format,
  and Claude is told that it is data.
