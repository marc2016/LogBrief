## Decisions

- **Only differences are kept, next to the reports.** `config.yaml` is mounted read-only and has
  comments worth keeping. A value that equals the one of the file is not stored, so later changes
  to the file still count for it.
- **A password is a precondition.** The pages can redirect reports and hold credentials. Letting
  the first visitor choose the password would hand that to anybody in the network, so the first
  password comes from `WEB_PASSWORD`. It can be changed in the web interface afterwards.
- **Credentials are never sent to the browser**, only whether they are set. An empty field keeps
  what is there.
- **Queries, field names and known devices are edited as YAML.** They are nested and of any
  number, which plain forms without scripts cannot do well. Everything else has its own field.
- **One check for everything.** The result of file and web interface goes through the same schema
  as before. A stored setting that no longer fits stops LogBrief at the start, like a mistake in
  the file; falling back to the file could silently send more to Claude than wanted.
- **Applied in the process**, not by a restart, which would rely on the restart policy. The web
  server stays and gets a new handler; the loop ends after a run that is being made and starts
  again with the new settings. It does not make up for a "missed" run then, or a new time of
  day could cause a report at once.
- **The port, the data directory and delivery to files stay in `config.yaml`**: they depend on
  how the container is set up.

## Risks / Trade-offs

- [Without HTTPS, credentials cross the home network readable] → the page and the README say so.
- [`settings.json` has the secrets as text] → readable only by the user of the container, like
  `.env`. That also allows to look up a forgotten password.
- [Changes to the files seem to have no effect] → `logbrief check` and the start list what the web
  interface sets.
