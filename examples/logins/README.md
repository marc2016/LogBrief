# Failed logins to Nextcloud and by SSH

Who tried to log in with a wrong password, from which address and with which user name, and a
message at once when the attempts pile up.

```
machine with Nextcloud or SSH                 machine with Loki
nextcloud.log, system log ──▶ Alloy ──▶ Loki ──▶ LogBrief
```

You need Loki and LogBrief, for example from [the IPFire example](../ipfire/). On each machine with
Nextcloud or an SSH server, a small collector of its own reads the logs.

## Setting it up

1. **Give the log of Nextcloud a folder of its own.** It is usually next to the files of all users,
   which are none of the collector's business. With the official Docker image, where `<container>`
   is that of Nextcloud:

   ```bash
   docker exec -u www-data <container> mkdir -p /var/www/html/data/logs
   docker exec -u www-data <container> php occ config:system:set logfile \
     --value=/var/www/html/data/logs/nextcloud.log
   docker inspect -f '{{range .Mounts}}{{.Destination}} {{.Source}}{{"\n"}}{{end}}' <container>
   ```

   The last command shows where the folders of the container are on the machine. With Nextcloud
   behind a proxy, check that `trusted_proxies` is set there. Otherwise every attempt seems to come
   from the proxy, and Nextcloud's own protection locks out everybody at once.

2. **See where the system keeps its log**: `ls -d /var/log/journal /run/log/journal`. If both exist,
   take the first one.
3. **On the machine with Nextcloud or SSH**, put [`compose.yaml`](compose.yaml),
   [`config.alloy`](config.alloy) and [`.env.example`](.env.example) as `.env` into a folder of
   their own and adapt `.env`. Without Nextcloud, take the marked lines out of `compose.yaml`. Start
   it with `docker compose up -d`.
4. **In LogBrief** there is nothing to do: within an hour it finds the logs and uses the queries of
   [`config.example.yaml`](config.example.yaml) by itself. The page "Queries" of the settings has a
   button to look at once.
5. Log in once with a wrong password and look at the logs in the web interface, or run
   `docker compose run --rm logbrief run --dry-run`.

### Machines that must not reach Loki

Loki hands out all logs without a password. A machine in a DMZ should therefore only be able to
deliver: add [`receiver.alloy`](receiver.alloy) to the `config.alloy` next to Loki, open its port
3503 there for the service `alloy`, allow only that port in the firewall, and enter it as
`RECEIVER`. It works like in [the example for Nginx Proxy Manager](../nginx-proxy-manager/), and
both can run side by side.

## Good to know

- **When a message comes**: five failed logins to Nextcloud from one address within ten minutes, ten
  for one user within an hour, or ten failed SSH connections from one address within ten minutes.
  Change that under `burst`. Nextcloud refuses an address after ten attempts within half an hour, so
  a much higher number is not reached there.
- **The same address comes once a day at most**, even if it goes on.
- An SSH server that can be reached from the internet sees such attempts all day. Raise the number
  there, or leave out `burst`.
- **Your own phone or computer** may be behind it after a password change.
- **User names do not go to Claude** (`private`), since some people type their password into the
  wrong field. They are in the report, though, and in what is sent. If you do not want that, take
  `user` out of `by`.
- For SSH, connections count that ended without a login; each one allows up to six attempts. A login
  that worked at the second attempt does not count.
- Only failed logins of Nextcloud leave the machine, the other lines of its log do not.
- Tested with OpenSSH 9.6 and with lines in the format of Nextcloud 17 and later. OpenSSH 9.8 and
  later logs under another name, which is taken into account.
