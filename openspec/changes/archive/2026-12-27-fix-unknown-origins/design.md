## Decisions

- **The lists are part of the image.** Whoever can get the image has them, without another server
  that may be out of reach. Both are in the public domain (PDDL), so they may be passed on. This
  replaces the earlier decision to only download them. The newer list wins, the one of the image
  or the downloaded one.
- **Not the database of IPFire.** It would be a second source, but it has a format of its own
  without a reader for Node.js, and there is hardly a gap to fill: of 150,327 addresses in a public
  list of attackers (ipsum, 27 December 2026), 6 have no country in the present list, and 764
  (0.5 %) have no provider.
- **Hours are asked for in parts.** The limit of Loki counts all addresses of an answer. With a
  low limit each hour is asked for by itself, with a high one several hours at once, so that each
  hour can have at least 2,000 addresses or as many as the limit allows.
- **Too many is not unknown.** What Loki does not name has no address to look up. It counts among
  "others" and the table says why.

## Risks / Trade-offs

- [The lists of the image get old where GitHub's downloads are out of reach] → every newer image
  has new ones, and countries of networks change slowly.
- [More requests to Loki] → at most four at a time per query, and several looks within a minute
  ask only once.
