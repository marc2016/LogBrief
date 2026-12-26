# Other logs

A start for logs that are already in Loki, here those of a Linux server.

`./install.sh` in the main folder offers it under _Only LogBrief_, _Others_. By hand:

```bash
cp examples/generic/config.example.yaml config.yaml
cp .env.example .env
```

Then go on with [Getting started](../../README.md#getting-started). To write your own query:

1. Find the lines in Grafana under _Explore_, for example `{job="web"} |= "error"`. That is
   `logql`.
2. Decide what to count by and read these fields with one regular expression each. Test it by
   adding `` | regexp `client=(?P<client>\S+)` `` to the query.
3. Choose under `new` how important new values are: `alert` sends them at once and puts
   them at the top of the report, `mark` marks them, `ignore` is right for values that change every day anyway.
4. Look at the result: `docker compose run --rm logbrief run --dry-run`
