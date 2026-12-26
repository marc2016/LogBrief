## ADDED Requirements

### Requirement: A published image

After every push to `main` that passes all checks, CI SHALL publish the image for amd64 and
arm64 to the GitHub Container Registry, as `latest` and with the ID of the commit. The image
SHALL NOT contain Claude Code.

#### Scenario: A merge

- **WHEN** a pull request is merged and all checks pass
- **THEN** `ghcr.io/marc2016/logbrief:latest` is the new version

#### Scenario: A failing check

- **WHEN** a check on `main` fails
- **THEN** no image is published
