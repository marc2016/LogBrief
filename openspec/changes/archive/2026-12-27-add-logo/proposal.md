# Show the LogBrief logo

Issue: #59

## Why

LogBrief has no logo of its own. The header and the map show a generic shield, and neither the
browser tab nor the home screen of a phone has an icon.

## What Changes

- The chosen logo, a log file whose corner is the spark of the AI, replaces the shield in the
  header and on the map.
- The browser tab and the home screen of a phone get it as their icon. These two pictures are
  sent without the password, because browsers may ask for them without it.
- The README starts with it.

## Capabilities

### Modified Capabilities

- `web-interface`: the logo and the icons.

## Impact

- `src/ui.ts`, `src/web.ts`, `src/map/scene.js`, the pictures in `src/logo/` and `.github/`.
