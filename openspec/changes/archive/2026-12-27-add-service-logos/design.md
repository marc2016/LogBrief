## Decisions

- **The domain decides, nothing is asked.** Connecting to services would need access to them, and
  asking a logo service would tell it what runs at home.
- **Only labels before the registered part count**, so `docker.com` is not taken for an own Docker.
  Short names such as `ha` count only as a whole label. Guesses such as `cloud` for Nextcloud are
  left out: a wrong logo is worse than none.
- **Simple Icons**, which are CC0. Logos that it lists under another licence are left out; these
  services have their name and its first letter. The trademarks stay with their owners, so the
  README and `src/third-party.txt` say that the logos only name the service.
- **Only the logos of the catalog** are in the repository, instead of all 3,400 in the image.
- **Pictures of their own at `/logos/`** rather than SVG in the page, so that a table with 200 lines
  does not have the same logo 200 times. In a picture, scripts could not run either.
- **A tile in the colour of the brand** with a white or dark shape is visible in both themes.
- **Set as pairs of value and name** (`services`). The page lists the domains of the last five
  reports, so that nobody has to type them on a phone.
- **Only shown, never sent**: messages and what Claude gets stay as they are.

## Risks / Trade-offs

- [A domain has a misleading name] → it can be corrected or hidden.
- [Logos change] → `npm run logos` renews them.
