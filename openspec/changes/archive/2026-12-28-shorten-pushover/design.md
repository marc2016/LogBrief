## Decisions

- **Only fixed texts and numbers.** Removing addresses from the full text would miss names, and
  whatever Claude or an error message puts into a sentence. The short version is therefore built from
  counts, and leaves out the headline as soon as it could be by Claude or name a query.
- **Short is the default**, also for existing configurations. Who wants the old behaviour has to say so.
- **The link has to be set.** Inside the container, LogBrief does not know under which address the
  phone finds it, and the `Host` of a request could be faked.
- **Reports are linked directly, messages between them to the start page**, which lists what was new
  since the last report. They are not kept, so they have no page.
- **The settings belong to Pushover** and not to `web`, so that setting the link cannot switch the web
  interface on.

## Risks / Trade-offs

- [The link itself has an address, usually a private one] → it is optional, and a name works as well.
- [An alert no longer says what is new] → one tap on the link shows it.
