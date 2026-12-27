# Design

- **The messages already reach Loki.** The remote logging of IPFire forwards everything (`*.*` in
  its `syslog.conf`), and users see `dhcpd` lines on their syslog servers. Not checked on a real
  IPFire with this example.
- **The format** is the one of ISC dhcpd: `dhcpd: DHCPACK on <ip> to <mac> (<name>) via <interface>`.
  The name is missing if the device sends none. Only `DHCPACK` counts, since that is when a device
  has its address.
- **The name is chosen by the device.** So the program has to stand before the first bracket, and
  the interface is what follows the last `via`.
- **`new_by`.** Counting by hardware address alone would give a message without name and address,
  and counting by all fields would report a device whenever its address changes. If a new device
  has several entries, only the most frequent one is marked.
- **Known devices need no list of their own.** They are remembered for a year with
  `remember_days` on the count, and `known` works for hardware addresses as well.
- **`claude: false`.** Placeholders only cover IP addresses. Names of devices often contain names
  of people, and Claude could say little about them.
