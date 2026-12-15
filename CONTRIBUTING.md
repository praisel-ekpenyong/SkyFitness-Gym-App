# Contributing to Sky

Sky is a personal, backend-free gym and body-weight tracker. It is intentionally small, local-only, and dependency-light. This file is the short version: how to set up, how to work, and how to check a change. The rules with teeth live in [CODING_STANDARDS.md](CODING_STANDARDS.md) and the `docs/*_STANDARDS.md` files it points to; why things are the way they are lives in [docs/adr/](docs/adr/); what the words mean lives in [GLOSSARY.md](GLOSSARY.md).

## Project layout

```
frontend/          React 19 + Vite PWA; the entire app lives here
  src/lib/         pure training logic with Vitest tests beside it (progression, 1RM, recovery, imports)
  src/platform/    browser and device edges (storage dual-write, sound, wakelock, back button, nav, Capacitor file backup, print dialog)
  src/store/       the two Zustand stores: the profile store and the ephemeral UI store
  src/views/       one file per screen;  src/sheets/ one module per sheet;  src/components/ shared controls
  src/styles/      the design tokens and component CSS (see DESIGN.md)
  android/, ios/   stock Capacitor shells around the same interface (docs/MOBILE.md)
docs/              architecture, ADRs, standards, hosting and mobile guides, agent guides in docs/agents/
scripts/           exercise dataset and media tools
landing/           the landing page (one static HTML file)
assets/            app screenshots and banner art
```

Two layout facts that bite newcomers:

- **Stored keys are short, in-memory keys are long.** On disk a profile says `n`, `bp`, `d`, `w`, `sg`; after `admit` the code reads `name`, `bodyPart`, `date`, `weight`, `group`. Search for both spellings before you decide a field does not exist. See [docs/architecture.md](docs/architecture.md).
- **Two files are generated — do not edit them:** `lib/exercises-data.js` (the 1,324-exercise dataset) and `lib/body-paths.js` (muscle-map geometry). Exercise images and animations are licensed media and are never committed; they stream from a pinned CDN unless you fetch them locally with `npm run media:fetch` in `frontend/` (about 140 MB, into the gitignored `frontend/public/media/`).

## Set up

You need Node.js 20.19 or newer, or 22.12 or newer (CI uses Node 22). No Docker, no backend, no environment files required.

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

One-time per clone, point git at the hooks in this repo:

```bash
git config core.hooksPath .githooks
```

The pre-commit hook refuses commits from the root checkout (see Worktrees below), runs the lint ratchets, the doc-counts check and typecheck, then runs the tests related to your staged files.

## Worktrees — one per ticket, never the root checkout

Every session that changes files works in its own worktree on its own branch. Only the merger (or coordinator) touches the integration branch, one at a time, and merges happen by pull request only — the full rule is in [AGENTS.md](AGENTS.md).

```bash
git worktree add .worktrees/<name> -b ticket/<name> main
cd .worktrees/<name>
git rev-parse --show-toplevel   # must print the worktree path; abort if it prints the root checkout
ln -s "$(realpath <main-checkout>/frontend/node_modules)" frontend/node_modules
```

Link `node_modules` to the real folder in the main checkout, never through another worktree's link — a link chained through a worktree breaks silently when that worktree is removed or its checkout moves. Replace `<main-checkout>` with the absolute path of the root `SkyFitness-Iron` checkout.

## Check a change

Run these from `frontend/` before opening a pull request. CI runs the same commands, plus one timezone-pinned test file and the React Doctor floor; `.github/workflows/test.yml` is the source of truth.

```bash
npm run lint             # ESLint-selector, oxlint-ratchet, test-only-exports and session-names checks, then ESLint (the hook runs these ratchets plus doc-counts, not the final ESLint)
npm run typecheck        # ts-comment guard, then strict tsc over the JavaScript, ratcheted against frontend/tsc-baseline.json
npm test                 # doc-count check, then the full Vitest suite (a few minutes; run one file with: npx vitest run src/lib/progression.test.js)
npm run build            # production static build into frontend/dist/
npm run test:fatigue-probe   # property check: fatigue never rises across a rest day (too slow for the unit suite; CI runs it)
```

Where today's code is over the bar, the check is a ratchet: a baseline file records the current hit counts and may only shrink. A new hit fails; a stale entry fails too, so fixing a hit means lowering its file as well. Never raise a baseline to make a change pass — fix the hit, or split the work. Refresh commands (`npm run lint:baseline`, `npm run typecheck:baseline`, and siblings in `frontend/package.json`) rewrite the baseline files; what each may change is specified per tool in the ratchet table in [CODING_STANDARDS.md](CODING_STANDARDS.md).

## Guidelines

- **Keep it dependency-light.** Runtime stack is React, React Router, Zustand and Immer (Vite is only the build tool). New runtime dependencies need a reason recorded in an ADR; Capacitor is used only for the mobile shells.
- **Read the standards for the area you touch.** [CODING_STANDARDS.md](CODING_STANDARDS.md) is the index; state, effects, display formatting, interface shape and testing each have their own `docs/*_STANDARDS.md`. Each rule there names its check, or says it is a judgement call — follow the pointer, not a summary of it here.
- **Comments are banned in source** ([ADR 0056](docs/adr/0056-comments-are-banned-except-types-and-directives.md)), apart from JSDoc type tags and tool directives. Decisions go in ADRs, not comments.
- **`lib/` stays pure, and training logic gets a test beside it.** Anything that decides what you lift next, calculates progression, estimates 1RM, computes recovery, or parses an import belongs in a pure helper in `frontend/src/lib/` with a Vitest test next to it. Mocking boundaries — including the `platform/` exception — are specified in [docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md).
- **Persistence and profile entry are specified in [docs/architecture.md](docs/architecture.md).** Storage dual-writes through `frontend/src/platform/storage.js`; every profile enters through `admit` (`frontend/src/lib/profile/admit.js`), with the one documented CSV-import exception.
- **Use the glossary's words.** Domain terms are defined in [GLOSSARY.md](GLOSSARY.md) with the synonyms to avoid — a **Workout** is the finished record, a **Set** is spelled `done` when performed, and "session" in code is restricted by a ratchet to glossary terms that contain it.
- **Test the flow you touched in a real browser**, not only in Vitest. For screenshots and measured checks (overflow, tap size, contrast) against a seeded demo profile, use the review harness; the `.claude/skills/run-sky/SKILL.md` skill documents the commands. Seed before the first load or the app saves an empty profile over your demo data.
- **Issues and pull requests** live on GitHub (`praisel-ekpenyong/SkyFitness-Gym-App`) via the `gh` CLI; conventions are in [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md). Merge by PR only, after the Tests check passes, and open the branch's Cloudflare preview before merging. Never push to `main` directly, and undo a bad deploy with a Cloudflare rollback, not a push.

## License

- All code in Sky is original work by the project owner, licensed under the **[MIT License](LICENSE)**.
- Third-party exercise dataset and media licenses are documented in [NOTICE.md](NOTICE.md).
