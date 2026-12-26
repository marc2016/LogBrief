## Decisions

- **Own schedule instead of cron.** It knows the time zone, makes up for missed runs and
  repeats failed ones, and the container needs no second process.
- **The state is written only after a report has arrived somewhere.** Otherwise a new opening
  would be forgotten if the internet is down at seven in the morning.
- **`source.heartbeat`** names lines that must always exist. A quiet firewall with no
  blocked packets is then not mistaken for missing logs.
- **Claude Code is copied into the image as a single program** with a fixed version. An
  update is a deliberate step, `--build-arg CLAUDE_CODE_VERSION=…`.
- **No build step** also in the image: Node.js runs the sources.

## Risks / Trade-offs

- [If all ways of delivery fail, nobody hears about it] → four attempts within 45 minutes,
  the log of the container, and the next run reports it all.
- [Every start after a missed run triggers one] → only if there has been a run before.
