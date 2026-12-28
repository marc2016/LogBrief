#!/usr/bin/env bash
# Checks the image from the outside: scripts/smoke-test.sh <image>
set -euo pipefail
image="$1"
work="$(mktemp -d)"
name="logbrief-smoke-$$"
trap 'docker rm -f "$name" "$name-watchdog" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
chmod 755 "$work"
cat > "$work/config.yaml" <<'YAML'
source: { url: 'http://127.0.0.1:59999' }
queries:
  - { name: all, logql: '{job="x"}' }
web: {}
YAML
chmod 644 "$work/config.yaml"
options=(--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges
  -v "$work/config.yaml:/config/config.yaml:ro" -e ANTHROPIC_API_KEY=x)

echo "- does not run as root"
[ "$(docker run --rm --entrypoint id "$image" -u)" = 1000 ]
echo "- accepts the configuration"
docker run --rm "${options[@]}" "$image" check
echo "- names missing secrets"
if output="$(docker run --rm -v "$work/config.yaml:/config/config.yaml:ro" "$image" check 2>&1)"; then
  echo "error: no complaint"; exit 1
fi
grep -q 'ANTHROPIC_API_KEY is missing' <<<"$output"
echo "- says that Loki cannot be reached"
output="$(docker run --rm "${options[@]}" "$image" run --dry-run || true)"
grep -q 'Loki cannot be reached' <<<"$output"
echo "- knows country and provider without a network"
docker run --rm --network none --read-only --entrypoint node "$image" -e "
  import('/app/src/origins.ts').then(({ originsIn }) => {
    const { country, provider } = originsIn('/data')('8.8.8.8') ?? {};
    console.log(country, provider);
    process.exit(country === 'US' && /Google/.test(provider) ? 0 : 1);
  })"
echo "- knows attackers without a network"
docker run --rm --network none --read-only --entrypoint node "$image" -e "
  const [first] = require('node:fs').readFileSync('/app/lists/ipsum.txt', 'utf8').split('\\n');
  import('/app/src/blocklist.ts').then(({ blocklistIn }) => {
    const isBad = blocklistIn('/data');
    process.exit(isBad(first) && !isBad('8.8.8.8') ? 0 : 1);
  })"
echo "- brings the templates along"
docker run --rm --entrypoint node "$image" -e "
  import('/app/src/examples.ts').then(({ examples }) => process.exit(examples().length > 0 ? 0 : 1))"
echo "- serves, is healthy and stops at once"
docker run -d --name "$name" "${options[@]}" "$image" >/dev/null
sleep 3
docker exec "$name" logbrief health
docker logs "$name" | grep 'Next run'
docker exec "$name" node -e "fetch('http://127.0.0.1:8080/').then(async (r) => process.exit(r.ok && (await r.text()).includes('LogBrief') ? 0 : 1))"
echo "- keeps watch"
watchdog=(--read-only --tmpfs /tmp --cap-drop ALL -e WATCHDOG_TOKEN=0123456789abcdef
  -e WEBHOOK_URL=http://127.0.0.1:59999)
docker run -d --name "$name-watchdog" "${watchdog[@]}" "$image" watchdog >/dev/null
sleep 3
docker exec "$name-watchdog" logbrief health
docker exec "$name-watchdog" node -e "Promise.all(['0123456789abcdef', 'x'].map((path) =>
  fetch('http://127.0.0.1:8080/' + path).then(({ status }) => status))).then(([right, wrong]) =>
  process.exit(right === 204 && wrong === 404 ? 0 : 1))"
echo "- gets Claude Code"
timeout 300 sh -c "until docker logs '$name' | grep 'Claude Code .* is ready'; do sleep 2; done"
docker exec -e HOME=/tmp "$name" sh -c '/data/claude-code/*/claude --version'
timeout 5 docker stop "$name" >/dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' "$name")" = 0 ]
echo "The image works."
