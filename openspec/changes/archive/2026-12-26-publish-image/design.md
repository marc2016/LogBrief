## Decisions

- **Claude Code is downloaded, not included.** Its license reserves all rights, so a public
  image must not contain it. The version and the SHA-512 of each platform are fixed in the
  code, so nothing else than the tested program is ever started.
- **It is kept in `/data`**, the only lasting place that can be written. `serve` gets it ahead
  of the first report; if that fails, the next run tries again and the report says so.
- **Only after all checks on `main`** is an image published, with `latest` and the ID of the
  commit as tags.
- **The Compose files only name the image.** Whoever changes the code builds under this name.
- **The script gets only missing files**, so that adapted ones stay.

## Risks / Trade-offs

- [No internet at the first start] → the report comes without a rating and names the reason.
- [About 320 MB in the volume] → older versions are removed.
- [Compose files of an installation without the repository are not updated] → they rarely
  change, and overwriting them could destroy own changes.
