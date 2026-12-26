# Publish a ready Docker image

Issue: #28

## Why

Installing LogBrief needs a clone of the repository and a build on the own machine. Whoever
just wants to run it should not need either.

## What Changes

- CI publishes `ghcr.io/marc2016/logbrief` for amd64 and arm64 after every push to `main`.
- The Compose files use this image instead of building one.
- `install.sh` works alone: it downloads the few files it needs, and updates the image.
- Claude Code is no longer part of the image. LogBrief downloads it at the first start.

## Capabilities

### New Capabilities

- `claude-code-download`: getting Claude Code from Anthropic and checking it.

### Modified Capabilities

- `container`: the image is published.
- `installation`: works without the repository.

## Impact

- `Dockerfile`, `compose.yaml`, `install.sh`, the CI and the READMEs; new `src/claude-code.ts`.
- The container needs to reach `registry.npmjs.org` once per version of Claude Code.
