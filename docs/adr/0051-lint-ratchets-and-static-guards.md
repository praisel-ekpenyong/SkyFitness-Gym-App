# Lint ratchets and static guards

Status: Accepted, 2026-12-08. Extends [ADR 0034](./0034-oxlint-and-eslint-with-per-tool-ratchets.md).

## Context

The repository enforces several rules with lint configuration and with small scripts that read the source. Each rule has a reason, and each ratchet only moves one way, so the reasons have to be written down where the next editor will look.

## Decision

**Global bans** (`frontend/.oxlintrc.json`). Each allowed global has one owner file, and every other global stays banned:

- `storage.ts` owns `localStorage` and `indexedDB`.
- `sound.ts` owns `AudioContext` and `webkitAudioContext` (including the `window.` forms) and `navigator.vibrate`.
- `wakelock.ts` owns `navigator.wakeLock`.
- `media-warm.ts` owns `fetch`, and it already reads `navigator.serviceWorker`.
- `lib/format.ts` `uid()` is the only `Math.random` call site.
- `ErrorBoundary.tsx` and `Modals.tsx` own `console`.
- `useUI.ts` calls `Notification` and `navigator.serviceWorker`, and `main.tsx` registers the worker. This is allowlisted until that code moves into `platform/`.
- The rest of `platform/` owns `Notification` and `navigator.serviceWorker`. The four files above are excluded because their overrides also drop the API that file owns.
- `lib/` takes the clock as an argument. `uid()` and `todayISO()` own the reads.
- Tests clear `localStorage` in setup. Tests are skipped by `ignorePatterns`, and the test override stays so a linted test may still clear storage and still bans every other global.
- The TypeScript plugin's correctness rules are switched off one by one, because oxlint's `categories` are global. The list was generated against oxlint 1.95.0, so regenerate it when oxlint is upgraded. Only the rows named in `CODING_STANDARDS.md` are rules.
- Override blocks repeat restricted properties, because an override replaces the rule's options.
- The offline harness drives Chromium from Node. It clears `localStorage` to test the IndexedDB restore, so it is allowed to.

**Ratchets** (`frontend/scripts/check-*.mjs`):

- `check-lint-baseline.mjs` runs three passes side by side: `.oxlintrc.json` lints app code and ignores tests, `.oxlintrc.tests.json` lints only the test rules and has no type-aware rows, and `.oxlintrc.patterns.json` lints every source file with the compiler rules and the `sky` plugin. A disable comment is checked for either tool, because oxlint honours `eslint-disable` too.
- `check-doc-counts.mjs`: when the ratchet reaches 0 the entry is recorded and then removed. A marker inside prose is the one thing `--write` cannot remove, so `--write` drops the manifest entry and names the marker.
- `check-test-only-exports.mjs`: a baseline without an `unimported` section has never recorded one. `--write` seeds it once from the tree, and every later `--write` only lowers it.
- `check-session-names.mjs`: the GLOSSARY term "session" is allowed in code only inside the GLOSSARY terms that contain it (Session progress, Session body weight, Session boundary, Session muscle distribution). Plurals count. Counts may only fall.
- Knip (`npm run lint:unused`, added 2026-12-22 for #540) finds unused files and dependencies. It uses its own suppressions file, because `--check-suppressions` already fails on a new finding and on a stale entry. Every finding of the first run was in use in a way Knip cannot see, so the baseline starts empty and `knip.json` covers each one but `@playwright/test`. `scripts/verify/drive.mjs` loads that with `createRequire`, and `test-deploy-preview.mjs` now imports it directly, which Knip sees. The rest:
  - `public/sw.js` is registered by URL, `lint-rules/index.mjs` is loaded by oxlint, and `doctor.config.mjs` is read by React Doctor.
  - `check-frontend-state.mjs` and `check-name-fit.mjs` are started by their tests, and `scripts/verify/` by the `sky-verify` shell script.
  - `scripts/fixtures/` is input for the check tests.
  - `oxlint` and `typescript-7` are found with `require.resolve`, `oxlint-tsgolint` is loaded by oxlint, and `@capacitor/assets` is run by hand (`docs/MOBILE.md`).
- Unused exports stay with `check-test-only-exports.mjs`: it tells an export only tests import from one nothing imports, and Knip counts a test as a use. `knip.json` includes only files and dependencies, so the two never report the same thing.
- `docs-paths.js`: an `exists` check knows only the given repo-relative files and their folders, so a doc that points at an ignored or untracked local file fails here as it fails in CI.
- `check-name-fit.mjs` derives every width in the `name-fit` table from the shipped Special Gothic Expanded One font with a built-in WOFF2 parser and fails on any exact divergence at 3 decimal places, so a font bump cannot silently invalidate name fitting. `--write` regenerates the values; a pair test under `npm test` proves the check catches an altered value.

**Lifter-facing text** (`src/i18n-lint.test.js`): lifter text goes through `t()` whole. A string built with a template literal or `+` that reads as prose fails, and the fix is one `t()` string with `{0}` placeholders. Attribute text (`aria-label`, `title`, `placeholder`, `alt`) fails too. The guard skips non-text JSX attributes, `t()` arguments, inline style writes and class-list variables. Machine strings with no space (routes, keys, ISO dates, file names) pass.

**Mutation testing** (`frontend/stryker/base.mjs`): scanner tests read source text, and Stryker instruments the text they check, so they fail under mutation. `testFiles` does not support `!` patterns, so the list is filtered in the config. Generated catalogue data, SVG path data, test helpers and startup code are excluded, and `docs.test.js` is excluded because it cannot run under Stryker.

## Consequences

- A new violation fails its check. A fixed one is recorded by lowering the count, so each count only moves down.

## Amendment 2026-12-27: test files get the standard rules

`.oxlintrc.tests.json` no longer lints only the test rules. It covers `*.test.*`, `*.spec.*` and `src/test/`, and the test files in the repository's own `scripts/`, and runs oxlint's `correctness` category there too, because unused code and a key set twice went unnoticed in tests. Every other file stays with `.oxlintrc.json`, so no hit is counted twice. It still has no type-aware rows. The pass takes `--no-error-on-unmatched-pattern`, because oxlint prints a line before its JSON when a project has no test files. The fixtures in `check-lint-baseline.test.mjs` fail if the config stops reaching test files or `src/test/`.
