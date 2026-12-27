# Take the address of a file on GitHub as a logo

Issue: #57

## Why

Many logos are on GitHub. The address that the browser shows there is that of a page around the
file, so LogBrief refused it as no picture.

## What Changes

- Addresses such as `github.com/…/blob/…` and `…/raw/…` lead to the file itself.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `service-names`: own logos can be files on GitHub.

## Impact

- `src/logos.ts`, the README.
