## Context

Watching what Claude Code 2.1.358 sends to the API showed two things: with `--tools ""` only
the tool for the structured answer is left, and a mention such as `@/etc/passwd` in the
prompt puts the content of that file into the request even without any tools.

## Decisions

- **`@` and `<` are written as JSON escapes** in the summary. Claude still reads them, but
  Claude Code does not see a file mention, and a value cannot end the block of data.
- **The answer has to fit a schema** (`--json-schema`), and LogBrief checks it once more.
- **The script decides what is new.** Alerts are taken from the comparison and put on top,
  and with one the status is at least "please have a look". A log line that talks Claude into
  "all fine" changes nothing about that.
- **Only listed environment variables are passed on**, so the access data for Loki and the
  delivery stay out of reach.
- **Links in the answer are made unusable** (`hxxps://`). A report that asks to click
  something is what an attacker would want.
- **`--bare` is not used**: it does not accept the token from `claude setup-token`.
  `--restricted` and `--safe-mode` keep settings and extensions out instead.

## Risks / Trade-offs

- [Claude Code itself runs in the same container and can reach the network] → without tools
  Claude cannot make it connect anywhere. A firewall rule for the container can add to that.
- [Claude can still judge wrongly] → the numbers are in the report as well.
