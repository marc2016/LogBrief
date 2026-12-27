## Decisions

- **[IPsum](https://github.com/stamparm/ipsum), addresses on at least three lists.** It joins
  more than 30 public lists every day and is in the public domain (Unlicense), so the image may
  contain it. Of the 150,000 addresses on 2026-12-27, 21,420 were on three lists or more. That is
  the level its author suggests against false alarms; one Deutsche Telekom address was among them.
  Single lists such as Spamhaus DROP or blocklist.de have terms of their own and miss more.
- **Renewed daily, and ignored after 14 days.** Addresses change hands, so an old list accuses the
  wrong people. This differs from country and provider, where an old list is better than none.
- **The image contains the list**, dated by when it was built. The download is from
  `raw.githubusercontent.com`, another host than that of the lists for the origin, but it may be
  blocked just as well.
- **Claude learns of a match.** It is needed to weigh an access, and one yes or no about a
  placeholder tells nobody who it is.
- **No message at once, and no worse status.** Scanners on the list reach every public service
  many times a day; a message for each would soon be ignored. New values that are sent at once
  anyway, such as a new port forwarding, carry the mark.
- **"Got through" is what `connections` calls `reached`.** The map already knows that for the
  examples. The count that also names the service is used if there is one.

## Risks / Trade-offs

- [Scanners of research projects are on the list as well] → the texts speak of a list, not of an
  attack, and the README says so.
- [The list has only IPv4] → the README says so.
- [Pages show the list of today, also for older reports] → which accesses got through is kept in
  the report as it was.
