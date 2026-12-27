## Decisions

- **Scripts on one page only.** Marc chose this on 2026-12-27 after trying a draft. The page
  allows scripts only as files from LogBrief (`script-src 'self'`) and connections only to
  LogBrief. Trusted Types forbid, in browsers that know them, to make HTML from text at all. The
  scripts put texts from logs only into `textContent` or onto the canvas.
- **Connections come as JSON**, not inside the page, so that no text from logs is near a script.
- **d3 is a file in `src/map/`** that `npm run map` copies from the package, like the style
  sheet. The image so gets no further packages, and nothing is loaded from other servers.
- **Drawn on a canvas.** Hundreds of moving dots are too much for SVG on a phone.
- **One range query with a point for each hour**, with `topk` in each hour so that it stays below the
  limit of Loki for series. A second query counts all lines; the difference is shown as "other
  addresses", so that the totals are right.
- **Known entries are left out**, as in the report.
- **The own country comes from the time zone**, else from the language. The lists for the origin
  know nothing more exact than the country, so a more exact place would only pretend.
- **The usual queries are recognised by name.** Existing configurations have them already and
  need no change. `connections: false` switches that off.
- **Width follows the square root of the number**, or small numbers would vanish next to big
  ones. The page says so, and the exact numbers stand next to it.

## Risks / Trade-offs

- [A mistake in the scripts could be abused by whoever writes into the logs] → no way to make
  HTML from text, no connections to other servers, and the page only reads.
- [Without JavaScript the page stays empty] → it says so; the reports have the same information.
