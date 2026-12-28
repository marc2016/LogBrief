# Harden the web interface and the sent reports

Issue: #92

## Why

LogBrief shows what happens in a home network and keeps credentials. Its web interface, its settings
and what it sends should be careful by themselves, not only when everything around them is set up
well.

## What Changes

- The web interface limits how often passwords can be tried, and logs wrong ones. A new password
  needs at least 12 characters; one that is already set keeps working.
- Without a password, the pages open only by IP address or by a name of the home network.
- When the address of a service changes in the settings, its credentials have to be entered again.
- Links in values from logs are disabled in reports that are sent.
- IPv6 addresses are also replaced for Claude when a port or a word is attached to them.
- CI builds and publishes the image every week, for the updates of its base.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-interface`: limited attempts, names without a password, credentials after a new address.
- `privacy`: IPv6 addresses with something attached.
- `delivery`: no links from logs.
- `container`: a weekly image.
- `installation`: the length of the password.

## Impact

- New: `src/access.ts`.
- **BREAKING** for those without a password who open LogBrief by a public name, for example behind a
  proxy: they have to set `WEB_PASSWORD`.
