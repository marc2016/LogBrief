# Show the name and logo of services

Issue: #45

## Why

A domain such as `cloud.example.org` in the report does not say at a glance which service was
reached. Name and logo do.

## What Changes

- Well-known services are recognised by their domain; the web interface shows name and logo.
- Others can be named, corrected or hidden in the settings, where the domains seen are listed.
- The logos are part of LogBrief and are not loaded from elsewhere.

## Capabilities

### New Capabilities

- `service-names`: how the service behind a value is found and where it is shown.

### Modified Capabilities

None.

## Impact

- New `src/services.ts` and `src/logos.json`, made by `npm run logos`; `src/config.ts`,
  `src/settings.ts`, `src/settings-page.ts`, `src/ui.ts`, `src/web.ts`, `src/texts.ts`, README.
- New development dependency `simple-icons` (CC0), not part of the image.
- The pages may load pictures from LogBrief itself (`img-src 'self'`).
