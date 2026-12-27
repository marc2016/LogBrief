# Nginx Proxy Manager

Who reached which of your services, and from which address: from the access logs of
[Nginx Proxy Manager](https://nginxproxymanager.com) to the report.

```
machine with the proxy             machine with Loki
access logs ──▶ Alloy ──port 3500──▶ Alloy ──▶ Loki ──▶ LogBrief
```

The proxy often runs in a DMZ, because it is reachable from the internet. That is why it does
not get access to Loki itself, which would hand out all logs without a password. The Alloy next
to Loki only takes lines, and files all of them under `job="npm"`.

## Setting it up

You need Loki, Alloy and LogBrief on one machine, for example from
[the IPFire example](../ipfire/).

1. **On the machine with Loki**, add [`receiver.alloy`](receiver.alloy) to the end of
   `config.alloy`. The address of Loki in it must be the one that is already used there. Open
   the port in `compose.yaml` for the service `alloy`, bound to the address of the machine:

   ```yaml
   ports:
     - '192.168.1.10:3500:3500'
   ```

   Then `docker compose up -d alloy && docker compose restart alloy`.

2. **In the firewall**, if the proxy is in a DMZ: allow TCP from the address of the proxy to
   port 3500 of the machine with Loki, and nothing else. In IPFire that is a rule under
   _Firewall → Firewall Rules_.
3. **On the machine with the proxy**, find the folder with the logs:

   ```bash
   docker inspect -f '{{range .Mounts}}{{.Destination}} {{.Source}}{{"\n"}}{{end}}' <container>
   ```

   It is `logs` in the folder shown after `/data`. Alloy needs a 64-bit system;
   `dpkg --print-architecture` has to say `arm64` or `amd64`.

4. Put [`compose.yaml`](compose.yaml), [`config.alloy`](config.alloy) and
   [`.env.example`](.env.example) as `.env` into a folder of their own there, adapt `.env`, and
   start it with `docker compose up -d`.
5. **In LogBrief** there is nothing to do: within an hour it finds the logs and uses the queries of
   [`config.example.yaml`](config.example.yaml) by itself. The page "Queries" of the settings has a
   button to look at once.
6. See whether it works, without sending anything:

   ```bash
   docker compose run --rm logbrief run --dry-run
   ```

## Good to know

- **How long somebody was there is not in the logs of websites.** A browser asks for each page
  separately, so there are only single requests with their time. For streams, each connection
  has its duration, which you see in the lines themselves.
- A successful request is not a login. Many services show their login page with status 200, so
  scanners also count as visitors of the service.
- The time of a line has no fractions of a second. Several requests for the same address by the
  same visitor within one second count as one if they are the same in everything else.
- If the proxy shows only one address for everybody, the router or a tunnel in front replaces
  the real one.
- With many visitors, raise `max_query_series` in Loki and `max_series` in LogBrief.
