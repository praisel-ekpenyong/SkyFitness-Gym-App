# oxlint is the main linter, ESLint keeps what oxlint cannot do, and each tool has one ratchet

Status: Accepted, 2026-11-24. ESLint was removed on 2026-12-23: see the last amendment.

## Context

Sky lints with ESLint 10 only (`frontend/eslint.config.js`, `npm run lint`, in CI and the pre-commit hook), on `@eslint/js` recommended plus `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` (a warning, so 12 findings pass CI). [`CODING_STANDARDS.md`](../../CODING_STANDARDS.md) names a tooth for each rule, and most of those teeth are lint rules the code breaks today: 54 functions over complexity 15, 18 index keys, 57 accessibility findings, 27 in-place sorts (counts re-measured 2026-11-24). A tooth the code already fails needs a ratchet: a recorded count that may only shrink.

_(Superseded by the 2026-11-25 amendment below: ESLint runs in CI only; the pre-commit hook runs the oxlint ratchet and tsc.)_

_(Superseded for `eslint/no-unused-vars` by the 2026-11-25 amendment below: that rule keeps ESLint's options and reports 0 hits, so this line does not apply to it.)_

A probe on `ea9b171` measured the options. oxlint 1.95.0 with the react, jsx-a11y, unicorn and oxc plugins runs in about 1 s. ESLint with every `react-hooks` rule runs in about 19 s. oxlint has `complexity`, `no-restricted-globals`, `no-restricted-properties`, `no-restricted-imports`, `no-throw-literal` (which `only-throw-error` replaces; `Promise.reject(nonError)` is then uncovered, and `typescript/prefer-promise-reject-errors` is a possible later row) and the type-aware rows through `oxlint-tsgolint`, but no AST selectors (`no-restricted-syntax`). The official `eslint-plugin-react-hooks` 7.1.1 already ships the React Compiler rules.

## Decision

- **oxlint is the main linter.** It runs in the pre-commit hook and in CI. It owns every rule it supports: `complexity`, the restricted globals and properties (including `Date.now` in `lib/`, by a path-scoped override), `typescript/only-throw-error`, `react/rules-of-hooks`, `react/exhaustive-deps`, its `correctness` category (in place of `@eslint/js` recommended, with the `no-unused-vars` carve-out in the 2026-11-25 amendment below), `unicorn/no-array-sort`, `unicorn/no-array-reverse`, `react/no-array-index-key` and the `jsx-a11y` rules.
- **ESLint stays, narrowed.** It runs in CI. It owns only the official `react-hooks` compiler rules and the `no-restricted-syntax` selectors oxlint cannot express. Until oxlint lands ESLint keeps `rules-of-hooks`, `exhaustive-deps` and `@eslint/js` recommended, and the change that adds oxlint moves them. A rule runs in exactly one tool: oxlint's own `react/*` copies of the compiler rules stay off.
- **oxlint-tsgolint joined once `tsconfig` existed** ([0035](0035-typescript-starts-as-checkjs-with-an-error-baseline.md)), for the type-aware rows: `no-floating-promises`, `no-misused-promises`, `only-throw-error`, `switch-exhaustiveness-check`, `no-explicit-any`, `no-non-null-assertion`, `ban-ts-comment`. The ratchet runs oxlint with `--type-aware` against `frontend/tsconfig.json`. The `typescript` plugin's other `correctness` rules stay off. `no-unsafe-*` and `no-unnecessary-condition` are deferred until the typedefs are in (`no-unsafe-*` have since joined for `lib/`, [0035](0035-typescript-starts-as-checkjs-with-an-error-baseline.md)).
- **One ratchet format per tool.** ESLint uses its own `frontend/eslint-suppressions.json`. oxlint uses `frontend/lint-baseline.json`, a count per file per rule, checked by a small script. A custom check uses a `*-allowlist.json` of `{ path: { count, reason } }`. tsc uses a per-file error baseline.
- **Every ratchet fails on a new hit and on a stale entry** (a recorded count above the real count), so a fix must also lower the file. A file that is not in a baseline must be clean. A disable comment for a ratcheted rule is illegal.
- **Every check script has a fixture that must fail**, so the check cannot rot into always-green.

ESLint's native suppressions were checked against ESLint 10.15.0: `--suppress-rule` writes the file, a count above the record fails, and a count below it fails with "suppressions left that do not occur anymore" until `--prune-suppressions` runs.

## Consequences

- The pre-commit hook gets faster once ESLint leaves it, and the cheap checks (oxlint, tsc) run on every commit.
- Two linters exist, so the split has to stay clean: a new rule goes in oxlint unless it needs an AST selector or a `react-hooks` rule.
- [`CODING_STANDARDS.md`](../../CODING_STANDARDS.md) lists each rule as **To add** until its tool exists (and its ratchet file, where today's code is over the bar), then as **Runs**.

## Amendment 2026-11-25: `no-unused-vars` keeps ESLint's options

Issue #102 asked for the plain-`correctness` `no-unused-vars` count — 24 hits from the earlier tooling probe — to be recounted and baselined in `frontend/lint-baseline.json`. That historical ask is superseded and must not be followed.

1. `frontend/.oxlintrc.json` enables `eslint/no-unused-vars` under `correctness` with ESLint's old options: `args: none`, `caughtErrors: none`, `ignoreRestSiblings: true`. The configured rule reports 0 hits across the app, so the file has no `no-unused-vars` baseline entry. `no-empty` keeps its old options on the same basis.
2. Seeding 24 entries by hand would record hits the configured rule does not report. Because every ratchet fails on a stale entry (a recorded count above the real count), the first run would fail and the shrink-only ratchet would never settle. The ratchet is unchanged for every other rule.

This supersedes the "a tooth the code already fails needs a ratchet" line in Context for this one rule, and the matching recount-and-baseline line in issue #102.

## Amendment 2026-11-25: the disable-comment ban covers every rule, and has a check

The Decision said a disable comment for a ratcheted rule is illegal, but nothing checked it. The ban now covers every disable comment, for any rule, in both tools:

1. `frontend/eslint.config.js` sets `linterOptions.noInlineConfig`, so an `eslint-disable` or inline rule comment hides nothing, and `npm run lint` runs ESLint with `--max-warnings 0`, so the warning ESLint leaves for the comment fails the lint. Fixture: `frontend/scripts/eslint-inline-config.test.mjs`.
2. `frontend/scripts/check-lint-baseline.mjs` fails any `oxlint-disable` or `eslint-disable` comment (oxlint honours both) in a file oxlint lints. Fixture: `frontend/scripts/check-lint-baseline.test.mjs`.

## Amendment 2026-11-25: ESLint left the pre-commit hook

The Context line saying ESLint runs "in CI and the pre-commit hook" is superseded. `.githooks/pre-commit` now runs the oxlint ratchet (`node scripts/check-lint-baseline.mjs`) and `npm run typecheck` (the tsc ratchet); ESLint runs only in CI as the second half of `npm run lint`. `CODING_STANDARDS.md` states the same split. No rule moved between the two tools, and neither ratchet file changed.

## Amendment 2026-11-26: ESLint suppressions are ratcheted per selector

`frontend/eslint-suppressions.json` counts hits per file per rule, so a file with a `no-restricted-syntax` entry could swap one selector for a different one without changing the count and stay green. `frontend/scripts/check-eslint-selectors.mjs` re-lints only the suppressed files with `--suppressions-location` pointing at an empty file, and ratchets every `no-restricted-syntax` hit by selector message in `frontend/eslint-selector-suppressions.json`. Compiler-rule hits stay on ESLint's per-rule ratchet: their messages carry line numbers and snippets, so keying on them fails on harmless edits. It fails on a new selector and on a stale entry; `npm run lint:selectors:baseline` lowers it. Fixture: `frontend/scripts/check-eslint-selectors.test.mjs`. `noOwnModuleMock` also matches `vi.doMock` now, pinned alongside `vi.mock` in `frontend/scripts/env-lint.test.mjs`.

## Amendment 2026-12-06: test-only `lib/` exports are ratcheted per symbol

`frontend/scripts/check-test-only-exports.mjs` (in `npm run lint`, fixture `frontend/scripts/check-test-only-exports.test.mjs`) departs from the `{ path: { count, reason } }` custom-check allowlist format above and ratchets `frontend/test-only-exports-baseline.json` as `{ testOnly, unimported }`, each a `{ path: string[] }` of exported symbol names per `src/lib/` file (`unimported`: exports no file imports, added 2026-12-07). Like the selector amendment above, a per-file count would let a file fix one test-only export and add a new one without failing; keying on symbol names catches any new test-only export and fails when a recorded symbol gains a non-test caller or disappears. `npm run lint:exports:baseline` lowers it and never adds an entry.

## Amendment 2026-12-07: platform exports join the symbol ratchet

The checker now scans exports from both `src/lib/` and `src/platform/`. The initial platform baseline records 13 existing test-only exports in five files and six unimported exports in one file; the entries are pre-existing debt, not permission to add more. `npm run lint:exports:baseline` only lowers these entries, and the platform baseline is expected to shrink.

## Amendment 2026-12-08 (global bans and guards).

Each allowed global has one owner file, and the ratchet scripts, the i18n guard and the mutation config are described in [ADR 0051](./0051-lint-ratchets-and-static-guards.md).

## Amendment 2026-12-23: complexity is ratcheted per function

`frontend/lint-baseline.json` counted `eslint/complexity` hits per file, like every other rule. A function over the limit is one hit whatever its size, so it could grow without failing: `parseWorkoutCSV` went from 66 to 75 in eight days, although the standard says such a function may not grow. A count also let a file fix one over-limit function and add another.

`eslint/complexity` now records each function's complexity by name, `{ "path": { "eslint/complexity": { "parseWorkoutCSV": 68 } } }`. `frontend/scripts/check-lint-baseline.mjs` fails a function that grows, one that is not recorded, and a recorded value above the real one. `npm run lint:baseline` lowers values and drops entries, and never raises or adds one. Every other rule keeps its count per file.

- oxlint reports the name and the complexity only in the message text. The check throws when it cannot read them, so a reworded message fails instead of hiding hits.
- Line numbers are not part of the key, because they change on harmless edits. A function with no name is recorded as `(unnamed)`, and functions that share a name in one file are numbered from the largest down. If one of those is fixed while another grows to no more than the fixed one's size, the check reports a stale entry and not the growth.
- A rename changes the key by hand.

## Amendment 2026-12-23: the JavaScript allowlist has no count

`frontend/app-javascript-allowlist.json` names the app files that stay JavaScript (#653, [0035](0035-typescript-starts-as-checkjs-with-an-error-baseline.md)). It departs from the custom-check format above: each entry is `{ path: { reason } }`. A file is either JavaScript or it is not, so there is nothing to count. `frontend/scripts/check-app-javascript.mjs` fails a file that is not listed, an entry with no reason, and an entry that no file needs. Entries are added and removed by hand. Fixture: `frontend/scripts/check-app-javascript.test.mjs`.

## Amendment 2026-12-23: ESLint is removed, and oxlint runs its rules

ESLint stayed for two things oxlint could not do: AST selectors and the React Compiler rules. oxlint now has both. It runs ESLint-style plugins written in JavaScript, whose visitors accept selectors, and it has the compiler rules built in. This supersedes "ESLint stays, narrowed", and every amendment above about ESLint's suppressions, its selector check and `noInlineConfig` (#691).

- **A third config.** `frontend/.oxlintrc.patterns.json` lints every source file, tests included, with ten `react/*` compiler rules and the `sky` plugin from `frontend/lint-rules/`. `check-lint-baseline.mjs` runs the three configs side by side, so these rules now run in the pre-commit hook too. The whole ratchet takes about 2 s; ESLint alone took about 16 s.
- **One rule for the selectors.** `sky/patterns` reads the same table ESLint used, with the files and exemptions of each group, and picks the selectors for the file it is linting. ESLint and oxlint both let a later config block replace a rule's options, so using `no-restricted-syntax` meant generating a block for every combination of globs. A rule of our own needs none, and no extra package.
- **Recorded by message.** A `sky/patterns` hit is recorded in `lint-baseline.json` under its message, so a file still cannot swap one pattern for another. The 202 selector hits and 13 compiler hits moved over with their counts unchanged, and both suppressions files are gone.
- **No disable comments.** `check-lint-baseline.mjs` now reads every source file, tests included, and also fails an inline `eslint` rule setting. The `eslint` exemption in `sky/no-comments` is gone.
- **How it was checked.** On `a862667b`, with no suppressions, both linters reported the same 215 hits, by file, line, rule and selector message, and every one of the 502 files got the same selectors.
- **Risk.** oxlint calls its JS plugin support alpha. Its version stays pinned, and `lint-patterns.test.mjs` has a failing case for every pattern message and every compiler rule, so an upgrade that silently drops one fails the tests.
