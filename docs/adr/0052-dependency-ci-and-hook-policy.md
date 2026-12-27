# Dependency, CI, hook and React Compiler policy

Status: Accepted, 2026-12-08.

## Context

Some dependency bumps are not safe to take automatically, CI must run on every pull request for branch protection, and the pre-commit hook must stay fast enough for parallel worktrees. The React Compiler also cannot compile some patterns, so those stay out of the compiled code.

## Decision

- **Dependabot** (`.github/dependabot.yml`):
  - The Capacitor native shells (`frontend/android`, `frontend/ios`) pin their versions to the `@capacitor/*` npm packages. Dependabot does not bump them independently, because that desyncs the two and breaks the mobile build. They follow the npm update.
  - Major npm upgrades are not taken automatically. A major can change behaviour the app depends on, and it needs a planned migration. For example, `@babel/core` 8 silently stops the React Compiler from memoising components with destructured default props (PR #271, closed).
  - A major Capacitor upgrade means migrating both native projects, so it is a deliberate piece of work.
- **CI** (`.github/workflows/test.yml`) runs on every pull request with no path filter. Branch protection on `main` requires the check, so a docs-only PR must run it too or it would wait forever. A new push cancels the older run on a pull request only: every merge to `main` deploys, so each one keeps its own result.
- **Browser journeys** (added 2026-12-27, #758): a second job, `journeys`, builds the app and runs every journey in `frontend/scripts/verify/journeys/` beside `test`, on the same events. Two journeys once stayed broken on `main` after a button was renamed, because nothing ran them. The job is meant to block a merge, not only to report, because a merge to `main` deploys and a report can be missed. Branch protection matches the name `journeys`, so the job keeps it. The journeys stay out of `npm run check` and the pre-commit hook, which must stay fast.
- **Pre-commit hook** (`.githooks/pre-commit`): the full suite runs in CI. On commit the hook runs the lint and type ratchets, the file-only checks from `npm run lint` and `npm test`, the tests the staged files reach by import, and every test that reads files from disk, which no import graph reaches. Parallel worktrees each running the full suite starve the slow App tests into timeouts. Commits happen in a worktree, so the hook never checks another session's uncommitted edits. A test can read disk through a shared helper in `src/test/`. The lint and type checks run side by side and report together, and a refused commit ends with a `COMMIT REFUSED` line, which survives a pipe that hides the exit code.
- **React Compiler**: a dynamic `import()` cannot be compiled, so it stays out of the compiled hook and shell. `App.tsx` keeps its lazy load out of `Shell`, and `components/BodyMap.tsx` keeps its out of the hook. `scripts/compiler-coverage.test.mjs` uses the same Babel preset as the Vite build, so a preset change cannot keep it green.

## Consequences

- A major dependency bump is a reviewed change, not an automatic merge.
