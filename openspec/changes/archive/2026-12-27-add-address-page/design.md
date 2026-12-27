## Decisions

- **7 days, with 24 hours and 30 days to choose.** A week shows whether an address comes back and is
  still quick. The IPFire example keeps 31 days, and Loki allows about 30 days in one query.
- **Own devices as well.** What a device tried to reach is as useful as what a stranger did, and
  it needs nothing extra.
- **Known entries are not left out.** Otherwise the page of a known device would be empty although
  somebody asked for exactly this one. Its totals can therefore be higher than in a report.
- **An address counts where it is the value of a field**, not anywhere in a line. A text in a line,
  such as a browser name, could otherwise put an address where it has not been. Loki first looks for
  the text and only then reads the fields, which is much faster; queries with fields from labels go
  without that, since a label need not be in the line.
- **The counts are those of the report**, without columns that only repeat the address. So the page
  works with every configuration. The service is added if a query knows it but does not count it.
- **Only valid addresses are accepted**, so that nothing else gets from the address of the page into
  a query.
- **No scripts.** On the map a tap on an address already picks it, so the link is next to the name
  of what is picked.

## Risks / Trade-offs

- [30 days can be slow with many logs] → a week is the default, and `source.timeout_seconds` applies.
- [Fields read with `logfmt` can get lost in Loki] → not caused by this page, tracked in #69.
- [First and last line mean the period, not all time] → the page says that Loki forgets.
