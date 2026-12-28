# IPFire

From the syslog of an [IPFire](https://www.ipfire.org) firewall to the morning report: Alloy
takes the logs, Loki keeps them for 31 days, Grafana shows them, LogBrief reports.

```
IPFire ──syslog──▶ Alloy ──▶ Loki ──▶ LogBrief ──▶ web interface, Pushover, …
                               └────▶ Grafana
```

## Setting it up

The easy way is [the install script](../../README.md#getting-started): choose _Everything for IPFire_, then go on
with step 4. By hand:

1. On a machine in the home network with Docker:

   ```bash
   git clone https://github.com/marc2016/LogBrief.git
   cd LogBrief/examples/ipfire
   cp config.example.yaml config.yaml
   cp .env.example .env
   ```

2. Fill in `.env`: the token from `claude setup-token`, and `GRAFANA_PASSWORD`. If the
   report should also come to your phone, set `PUSHOVER_TOKEN` and `PUSHOVER_USER` and switch
   on `pushover` under `delivery` in `config.yaml`. To open the web
   interface and Grafana from other devices, set `WEB_BIND` to the address of the machine and
   `WEB_PASSWORD` to a password.
3. Start it: `docker compose up -d`
4. In IPFire under _Logs → Log Settings_, switch on remote logging, with the address of the
   machine and UDP.
5. In IPFire, switch on logging for every firewall rule that lets something in from the
   outside. **A rule without logging is invisible for LogBrief.**
6. Optional: switch on the intrusion prevention system under _Firewall → Intrusion Prevention_.
   Since Core Update 198, IPFire sends its alerts along with the other logs, so there is
   nothing else to set. LogBrief reports what was detected, and tells you at once when one of
   your own devices stands out.
7. After a few minutes, see whether it works, without sending anything:

   ```bash
   docker compose run --rm logbrief run --dry-run
   ```

The first report lists all openings that were used so far. From then on, every new one is at
the top.

## Outgoing connections

LogBrief can report a device that contacts a country that is new for it, or the same server at a
fixed interval. IPFire lets the home network out by default, but does not log it. To change that, add
a rule under _Firewall → Firewall Rules_:

1. Source: the standard network _GREEN_. Destination: the standard network _RED_. Protocol: all.
2. Choose _ACCEPT_, and switch on _Log rule_.
3. Put it **below all rules that block something**. The first rule that fits decides, so further up it
   would let out what they block.
4. Add the same rule for _BLUE_ and _ORANGE_ if you use them and they may reach the internet anyway,
   then apply the changes.

- That makes one line per new connection, easily tens of thousands a day, and Loki keeps them for
  31 days. They show which servers every person at home contacts, so tell them. Claude does not get
  them (`claude: false`).
- What goes through the web proxy of IPFire comes from the firewall itself and is not among them,
  and neither are DNS queries to the firewall.
- IPFire logs at most ten lines a second for each rule. If more connections start, some are missing.
- Time servers (NTP) are left out, because every device asks them at a fixed interval all over the
  world.

## Good to know

- **An opening shows only when somebody uses it.** LogBrief reads logs, not the rules of the
  firewall. A new port forwarding is reported after the first connection from the outside,
  which on the internet rarely takes long.
- IPFire logs a forwarded connection twice, as `DNAT` and as `FORWARDFW`. Only `FORWARDFW` is
  counted. Blocked is what has `DROP`, `REJECT` or `BLKLST`.
- **An alert of the intrusion prevention system is not yet an attack that worked.** With
  _Monitor traffic only_, everything passes; a line has the action `Drop` only if the packet
  was dropped. Own devices are recognised by their private addresses, so with IPv6 a device
  with a public address counts as one from the outside.
- **A new device is reported once it gets an address from the DHCP server of IPFire**, in the
  green or blue network, also if that address is set for it under _Network → DHCP Server_. A
  device whose address is set on the device itself never asks and stays invisible.
- Devices are told apart by their hardware address (MAC) and remembered for a year. Phones can
  use a random one: usually it stays the same within a network, but if it changes, the phone is
  reported as new again. That can be switched off in its Wi-Fi settings.
- After an update from an older version, the first daily report only learns which devices there
  are. One that was switched off then is reported when it comes back.
- The name comes from the device itself and can be anything. Claude gets neither names nor
  hardware addresses (`claude: false`).
- IPFire sends its lines without date and host name. That is why Alloy takes them with the
  `raw` format, which needs `--stability.level=experimental`.
- Loki allows 500 different values per query by default, far too few for addresses.
  `loki.yaml` raises `max_query_series`, and `max_series` in `config.yaml` has to stay below.
- The syslog port accepts lines from everybody who can reach it. Set `SYSLOG_BIND` to the
  address in the home network, and do not forward the port.

| Address                 | What                                            |
| ----------------------- | ----------------------------------------------- |
| `http://<machine>:8080` | LogBrief: the last report, older ones, the logs |
| `http://<machine>:3000` | Grafana: dashboard _IPFire_, user `admin`       |
