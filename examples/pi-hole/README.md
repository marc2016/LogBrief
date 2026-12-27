# Pi-hole

Which devices ask, what is blocked, and what Pi-hole itself complains about: from the logs of
[Pi-hole](https://pi-hole.net) to the report. It needs Pi-hole 6.

```
machine with Pi-hole               machine with Loki
logs ──▶ Alloy ─────port 3501─────▶ Alloy ──▶ Loki ──▶ LogBrief
```

The Alloy next to Loki only takes lines, and files all of them under `job="pihole"`. So the port
of Loki, which hands out all logs without a password, stays closed. Both can also run on the same
machine.

## Setting it up

You need Loki, Alloy and LogBrief on one machine, for example from
[the IPFire example](../ipfire/).

1. **In Pi-hole**, switch on the setting that writes the address of the device into each line:
   `pihole-FTL --config misc.extraLogging true`. With Docker, set
   `FTLCONF_misc_extraLogging: 'true'` under `environment` instead. The logging of queries must be on
   as well, as it is by default.
2. **With Docker**, the logs of Pi-hole have to be in a folder of the machine. Add this to its
   `volumes` and start it again with `docker compose up -d`:

   ```yaml
   - ./log:/var/log/pihole
   ```

3. **On the machine with Loki**, add [`receiver.alloy`](receiver.alloy) to the end of
   `config.alloy`. The address of Loki in it must be the one that is already used there. Open
   the port in `compose.yaml` for the service `alloy`, bound to the address of the machine:

   ```yaml
   ports:
     - '192.168.1.10:3501:3501'
   ```

   Then `docker compose up -d alloy && docker compose restart alloy`.

4. **On the machine with Pi-hole**, put [`compose.yaml`](compose.yaml),
   [`config.alloy`](config.alloy) and [`.env.example`](.env.example) as `.env` into a folder of
   their own, adapt `.env`, and start it with `docker compose up -d`. Alloy needs a 64-bit system;
   `dpkg --print-architecture` has to say `arm64` or `amd64`.
5. **In LogBrief** there is nothing to do: within an hour it finds the logs and uses the queries of
   [`config.example.yaml`](config.example.yaml) by itself. The page "Queries" of the settings has a
   button to look at once.
6. See whether it works, without sending anything:

   ```bash
   docker compose run --rm logbrief run --dry-run
   ```

## Good to know

- **The logs show who opened what.** Every question with its domain and device is in Loki, and can be
  read there and in LogBrief by everybody who has access. The report has the domains only of what
  was blocked, and these go to Claude, without the device. To avoid that, take out the count by
  `domain`.
- If Pi-hole shows only the router for everybody, the router asks on behalf of the devices. Have it
  hand out Pi-hole as the DNS server by DHCP.
- The time of a line is that at which it was read. If the collector was off, what it catches up on
  counts from then.
- With many devices, more than 500 different domains are blocked in a day. Then raise
  `max_query_series` in Loki and `max_series` in LogBrief.
