## Decisions

- **Switched on in `config.yaml`**, like every other way, not by the presence of the secrets.
  A forgotten secret is then an error and not silence.
- **A saved report counts as delivered if nothing is configured.** Otherwise every run would be
  repeated and new values would stay new forever.
- **High priority, but never emergency**: from "please have a look" on, the message also sounds in
  the quiet hours. Emergency would repeat until somebody confirms it.
- **An answer 4xx is final.** Pushover asks not to repeat such requests and blocks addresses that
  do.

## Risks / Trade-offs

- [1,024 characters are little for a report] → what matters is at the top, the rest is cut at a line
  and can be read in the web interface.
- [An installation without `delivery` stops sending] → the log says at the start that nothing is
  sent.
