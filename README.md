<p align="center">
  <img src="docs/images/logo.svg" width="96" height="96" alt="Guardwheel logo: a ring buoy whose bands sweep like a turning wheel">
</p>

<h1 align="center">Guardwheel</h1>

<p align="center"><strong>Lifeguard rotations that rebuild when staffing changes.</strong></p>

<p align="center">
  <a href="https://github.com/lobojoel2003/Guardwheel/actions/workflows/ci.yml"><img src="https://github.com/lobojoel2003/Guardwheel/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI/CD status"></a>
  <a href="https://github.com/lobojoel2003/Guardwheel/releases/latest"><img src="https://img.shields.io/github/v/release/lobojoel2003/Guardwheel?label=release&color=0e6e8c" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-0b2a3c" alt="License: AGPL-3.0"></a>
  <a href="https://lobojoel2003.github.io/Guardwheel/"><img src="https://img.shields.io/badge/app-live-e5383b" alt="Open the live app"></a>
  <img src="https://img.shields.io/badge/PWA-works%20offline-1fa6c9" alt="Progressive web app that works offline">
</p>

<p align="center">
  <a href="https://lobojoel2003.github.io/Guardwheel/"><strong>Open the app</strong></a> ·
  <a href="https://github.com/lobojoel2003/Guardwheel/releases/latest">Download a release</a> ·
  <a href="docs/solver.md">How the solver works</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="docs/images/deck.png" alt="Deck mode on a tablet: a two-minute countdown to the next rotation, the list of guards moving at 2:15 PM, and the rotation wheel showing who is on each stand" width="100%">
</p>

Draw the pool and its stands, mark which need deep-water or slide certification, and Guardwheel proposes a rotation wheel that respects the 60-minute limit, breaks and work-hour rules for minors. A deck tablet shows who moves next with a countdown. When a guard goes home early it shows the new wheel or which zone to close, and at season's end it prints the written plan and the in-service training log.

## Why

Pools must rotate lifeguards so no one watches the water too long, and many health codes require a written rotation plan. One sick call or early departure can leave a zone uncovered in the middle of a busy afternoon.

- Health departments that adopt the CDC's Model Aquatic Health Code require a staffing plan with zones and rotation procedures so no lifeguard watches for more than 60 continuous minutes ([Pueblo County](https://www.pueblocounty.gov/sites/default/files/2024-02/Written%20Plans%20for%20Aquatic%20Facility_Lifeguards%20Required.pdf)).
- Utah's rule sets the same limit and counts 10 minutes off surveillance as relief ([Utah R392-302-29](https://www.law.cornell.edu/regulations/utah/Utah-Admin-Code-R392-302-29)).
- The American Lifeguard Association said more than half of the 309,000 U.S. public pools were cutting hours or closing in 2023 because of the guard shortage ([Athletic Business](https://www.athleticbusiness.com/facilities/aquatics/article/15540437/in-third-year-of-lifeguard-shortage-in-us-half-of-nations-pools-may-have-to-reduce-hours-close-this-summer)).

Facility software such as [DigiQuatics](https://blog.digiquatics.com/aquatics-faqs/how-to-manage-lifeguard-pool-rotations) assumes a fixed counterclockwise order, and the open-source options are small personal timers such as [Lifeguard-Rotation-Tracker](https://github.com/ZVKubajak/Lifeguard-Rotation-Tracker). Guardwheel solves the rotation against certifications and the time limit, rebuilds it live, and writes the plan the health code asks for.

## Features

|                                |                                                                                                                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Draw the facility**          | Pool outlines, deep and shallow areas, stands, each stand's zone of patron surveillance and the guard room, on a metre grid.                                                                                                       |
| **Certification-aware stands** | Mark the certifications each stand needs (lifeguard, deep water, slide, waterfront or your own). Expired certifications are excluded automatically.                                                                                |
| **Rotation solver**            | Covers the most important stands first, pushes guards one stand forward around the wheel, keeps everyone at or under 60 continuous minutes, and staggers relief so gaps never stack up.                                            |
| **Breaks and minors**          | Meal breaks are placed where the deck can best spare a guard. Under-16 and 16–17 rules (daily caps, school-day caps, earliest and latest hours, meal breaks) are configurable.                                                     |
| **Deck mode**                  | Big countdown, the next moves, the wheel and a pool map with arrows; chime and vibration at each rotation; screen wake lock; works offline.                                                                                        |
| **Live rebuild**               | Guard going home, guard arriving, close or reopen a zone: Guardwheel freezes what already happened, rebuilds the rest of the day in milliseconds, keeps people in place where it can, and shows the changes before you apply them. |
| **Closure advice**             | If the deck cannot be covered, it names the zone to close, for how long and why, following your closure order.                                                                                                                     |
| **Written plan PDF**           | Facility diagram, zones, station certifications, rotation and relief procedures, minimum staffing table, closure order, roster, rotation appendix, staffing change log and sign-off lines.                                         |
| **In-service log PDF**         | Sessions, topics, instructors, attendance and hours per lifeguard for the season.                                                                                                                                                  |
| **Private and portable**       | No server and no account: data stays in the browser. Back up to a JSON file and restore it on the deck tablet.                                                                                                                     |

## Screenshots

|                                                                                                                                                                               |                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/rebuild.png" alt="A guard goes home early: the new wheel is ready, every open zone stays covered, solved in 11 ms, with the changes for the next hour"> | <img src="docs/images/deck-map.png" alt="Deck mode pool map with guard names on each stand and arrows showing the next moves">    |
| **Rebuild in milliseconds.** A guard goes home; the dialog shows who moves and whether any zone must close.                                                                   | **Pool map.** Who is on each stand right now, with arrows for the next push.                                                      |
| <img src="docs/images/plan.png" alt="Rotation plan page with the wheel at 10:00, the deck view and the day timeline by guard">                                                | <img src="docs/images/facility.png" alt="Facility editor with the pool drawing, stands, zones, rotation order and closure order"> |
| **Plan the day.** Wheel, deck view and a timeline of every rotation.                                                                                                          | **Draw the pool.** Stands, zones, rotation order and closure order.                                                               |
| <img src="docs/images/today.png" alt="Today dashboard with coverage, longest watch, guards on roster and certification watch">                                                | <img src="docs/images/guards.png" alt="Guard roster with ages, minor badges and certification expiry status">                     |
| **Today.** Coverage, longest watch and anything that needs attention.                                                                                                         | **Roster.** Certifications with expiry warnings and minor flags.                                                                  |

<p align="center">
  <img src="docs/images/written-plan.png" alt="First two pages of the generated written staffing and rotation plan PDF" width="100%">
  <br><em>The written staffing &amp; rotation plan, generated on the device.</em>
</p>

## How the solver works

Time is cut into rotation slots (15 minutes by default). Every slot, each open stand needs one qualified, rested guard.

```mermaid
flowchart LR
  A[Shifts, call-ins,<br>early departures] --> B[Availability<br>+ minor hour rules]
  B --> C[Meal breaks placed<br>where guards can be spared]
  C --> D[Slot-by-slot optimal<br>assignment Hungarian]
  D --> E[Local search repair<br>swaps, relief chains]
  E --> F[Audit + closure advice]
  F --> G[Wheel, deck, PDFs]
```

1. **Hard rules**: certifications (with expiry), shifts, the continuous-surveillance limit (a break shorter than the relief minimum does not reset the clock), meal breaks and minor work-hour limits.
2. **Coverage first**: stands are weighted lexicographically from your closure order, so a gap always lands on the zone you would close first.
3. **Preferences**: push one stand forward around the wheel, short walks between stands (from the drawing), rest the most tired guards, keep rare certifications free for the stands that need them, and, when rebuilding, keep everyone already on a stand where they are.
4. **Staggered relief**: if several guards would hit the 60-minute wall together, some are relieved early so the deck never loses several stands at once.
5. **Audit**: an independent checker re-verifies every plan; the result is printed in the written plan.

Details and tuning notes are in [docs/solver.md](docs/solver.md).

## Getting started

Requirements: Node.js 22.17 or newer.

```bash
git clone https://github.com/lobojoel2003/Guardwheel.git
```

```bash
cd Guardwheel && npm ci
```

```bash
npm run dev
```

The app opens on a fictional sample pool (Riverside Aquatic Center) so you can try the deck immediately. Use **Start blank** to begin with your own facility.

### Scripts

| Command                              | What it does                                                |
| ------------------------------------ | ----------------------------------------------------------- |
| `npm run dev`                        | Development server with hot reload                          |
| `npm run build`                      | Production build into `build/` (static files)               |
| `npm run preview`                    | Serve the production build                                  |
| `npm run lint`                       | Prettier and ESLint                                         |
| `npm run check`                      | Type-check Svelte and TypeScript                            |
| `npm test` / `npm run test:coverage` | Unit tests (solver, rules, PDFs, persistence)               |
| `npm run test:e2e`                   | Playwright end-to-end tests against the production build    |
| `npm run ci`                         | Everything CI runs except the browser tests                 |
| `npm run screenshots`                | Regenerate the README screenshots (needs a running preview) |
| `npm run icons`                      | Regenerate the favicon and PWA icons from the logo geometry |

## Using it on the pool deck

1. Plan on a laptop: draw the pool, add guards, enter shifts and build the rotation.
2. **Written plan → Download backup**, then open Guardwheel on the tablet and **Restore from backup** (or plan directly on the tablet).
3. Open **Deck mode** and add it to the home screen ("Install app" / "Add to Home Screen"). After the first visit it runs fully offline.
4. When staffing changes, tap **Guard going home**, **Guard arriving**, **Close a zone** or **Reopen a zone**, review the new wheel and apply it.

The **practice clock** (clock icon on the deck, or `?at=14:20` in the URL) runs the deck at another time of day for drills, training and demos.

## Deployment

Guardwheel is a static site. Any web server that serves files over HTTPS works.

- **GitHub Pages**: every push to `main` that passes CI is built with `BASE_PATH=/<repo>` and deployed automatically.
- **Self-host**: download `guardwheel-vX.Y.Z-build.N.zip` from a [release](https://github.com/lobojoel2003/Guardwheel/releases), unzip it into a web root and serve it. To host under a sub-path, build with `BASE_PATH=/your-path npm run build`.

## Versioning, builds and releases

- Versions follow [Semantic Versioning](https://semver.org/) and live in `package.json`; every release is a `vMAJOR.MINOR.PATCH` git tag.
- Each CI run stamps the bundle with the version, the **build number** (GitHub Actions run number) and the commit, shown in the sidebar, the settings page and every PDF footer, e.g. `v1.0.0 (build 42 · 1a2b3c4)`.
- To release: update `CHANGELOG.md`, run `npm version minor` (or `patch` / `major`) and `git push --follow-tags`. The release workflow checks the tag matches `package.json`, runs the checks, and publishes a GitHub release with the static bundle, a sample written plan PDF and SHA-256 checksums.

## CI/CD

| Workflow                                 | Trigger                     | Jobs                                                                                                                                                 |
| ---------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CI/CD](.github/workflows/ci.yml)        | every push and pull request | lint, type-check and unit tests with coverage on Node 22 and 24 → production build → Playwright end-to-end tests → on `main`, deploy to GitHub Pages |
| [Release](.github/workflows/release.yml) | `v*.*.*` tags               | verify, build, package and publish the GitHub release                                                                                                |
| [Dependabot](.github/dependabot.yml)     | weekly / monthly            | grouped npm and GitHub Actions updates                                                                                                               |

## Project structure

```
src/
  lib/
    domain/      types, time and calendar helpers, rules, sample facility, training log
    solver/      context, breaks, greedy (Hungarian), local search, analysis and audit
    pdf/         PDF layout writer and the written plan, training log and rotation sheet
    state/       persisted app store, backup import/export, deck clock
    components/  pool map, rotation wheel, timeline, dialogs
  routes/        Today, Deck, Plan, Facility, Guards, Training, Reports, Settings
  service-worker/  offline cache
tests/e2e/       Playwright tests (desktop and deck tablet)
scripts/         icons, screenshots, sample PDF
```

## Data and privacy

Everything is stored in the browser's local storage on the device you use. Nothing is sent to a server. Birth dates are optional and used only to apply minor work-hour rules; the written plan prints only whether a guard is under 18.

## Disclaimer

Guardwheel helps you write and run a rotation plan; it does not replace your health department's rules, your state's labor laws or the judgment of the head guard on deck. Check the defaults on **Rules & settings** against the codes that apply to your facility.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[GNU Affero General Public License v3.0](LICENSE). If you run a modified version for others over a network, you must offer them its source.
