# Contributing to Guardwheel

Thanks for helping pools run safer rotations.

## Development setup

Guardwheel needs Node.js 22.17 or newer.

```bash
npm ci
```

```bash
npm run dev
```

Before opening a pull request, run the same checks as CI:

```bash
npm run ci
```

```bash
npx playwright install chromium && npm run build && npm run test:e2e
```

## Guidelines

- Keep the solver pure and deterministic: it lives in `src/lib/solver`, takes
  plain data and never reads the clock or storage. Add a unit test for every
  rule or behaviour change, and keep `auditSchedule` independent of the solver.
- Safety rules (continuous surveillance, certifications, minor hours) are hard
  constraints. A change must never trade them for coverage.
- UI changes should work on a 1180×820 tablet in landscape and stay readable in
  sunlight: high contrast, large touch targets, colour never the only cue.
- Data stays on the device. Do not add network calls or analytics.
- Format with `npm run format`; the code style is Prettier with tabs.

## Commit messages and releases

Use short imperative subjects (for example `Add waterfront zone type`). Add
user-visible changes to the `Unreleased` section of `CHANGELOG.md`.

Maintainers release by moving the `Unreleased` notes under a new version
heading, then:

```bash
npm version minor
```

```bash
git push --follow-tags
```

The release workflow publishes the GitHub release for the new tag.

## License

By contributing you agree that your contributions are licensed under the
GNU AGPL-3.0, the license of this project.
