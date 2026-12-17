# Changelog

All notable changes to Guardwheel are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-17

First public release.

### Added

- Facility editor: draw pool outlines (pool, deep, shallow, feature), place stands, outline each stand's zone of patron surveillance, set the guard room, the rotation order and the closure order.
- Stand requirements: required certifications and optional stand hours (for example a slide that opens at 11:00).
- Guard roster with certifications, expiry dates, active status and optional birth dates for minor rules.
- Rotation solver: certification and expiry checks, the 60-minute continuous surveillance limit with a minimum relief period, meal break placement, configurable minor work-hour tiers (daily and school-day caps, earliest start, latest end, meal breaks), coverage weighted by closure order, wheel-order preferences, walking distance, fatigue, scarcity of certifications and staggered relief, followed by a local-search repair and an independent audit.
- Rotation plan page with the wheel, deck view and a timeline by guard or by stand.
- Deck mode: countdown, next moves, wheel and pool map with move arrows, rotation chime and vibration, screen wake lock, practice clock (`?at=HH:MM`).
- Live rebuild for early departures, call-ins and zone closures, keeping history frozen and guards in place where possible, with a review step and closure advice.
- PDFs: written staffing and rotation plan, in-service training log and a landscape rotation sheet.
- In-service training log with per-guard hours.
- Backup and restore as JSON; offline-first PWA with a service worker and installable icons.
- Build metadata (version, build number, commit) in the app and in every PDF.
- CI/CD: lint, type-check, unit tests with coverage (Node 22 and 24), production build, Playwright end-to-end tests, GitHub Pages deployment, tag-driven GitHub releases and Dependabot.

[Unreleased]: https://github.com/lobojoel2003/Guardwheel/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/lobojoel2003/Guardwheel/releases/tag/v1.0.0
