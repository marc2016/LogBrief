# Change the settings in the web interface

Issue: #36

## Why

Every change to a setting means editing `config.yaml` or `.env` on the machine and restarting
the container. That is out of reach from a phone, and the two files are easy to get wrong.

## What Changes

- The web interface has pages for the settings, sorted by topic, including the credentials.
- A change is checked like the files, and applies at once, without a restart.
- What is set there is kept in `/data/settings.json` and goes before the files, which stay as
  they are. Each topic can be put back to the files.
- The credentials from `.env` can be taken over with one button, after which that file is no
  longer needed.
- If only credentials are missing, LogBrief starts nevertheless as long as the web interface has
  a password, so that they can be entered there.
- All of this needs a password for the web interface.

## Capabilities

### Modified Capabilities

- `web-interface`: pages to change settings, only with a password.
- `configuration`: settings and secrets from the web interface, over those of the files.
- `schedule`: new settings apply to the running service.

## Impact

- New `src/settings.ts` and `src/settings-page.ts`; `src/config.ts`, `src/cli.ts`, `src/serve.ts`,
  `src/web.ts`, `src/ui.ts`, `src/texts.ts`, `src/web.css` and the README.
- Existing installations behave as before until somebody saves a setting.
