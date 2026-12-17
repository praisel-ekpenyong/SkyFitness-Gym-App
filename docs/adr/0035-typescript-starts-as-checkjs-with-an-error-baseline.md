# TypeScript starts as a strict checkJs pass with a per-file error baseline

Status: Accepted, 2026-11-24.

## Context

Sky is JavaScript: `frontend/` has no `.ts` file and no `tsconfig`. The target is strict TypeScript. A probe on `ea9b171` ran `tsc` (TypeScript 7, `allowJs`, `checkJs`, `strict`) in about 1.6 s and found 6247 errors: 2950 in app code (`lib/` 1652, `sheets/` 452, `views/` 388, `components/` 291, `platform/` 77, `store/` 65, the `src` root 25) and 3297 in tests. About three quarters are implicit `any`; the rest, around 600, are real shape and null findings. There is no `@typedef` in the tree, so every `@param {Object}` is a future `any`.

## Decision

- **Start with the checker, not a rename.** Add `frontend/tsconfig.json` with `strict`, `allowJs` and `checkJs` over all app code, and run `npm run typecheck` in the pre-commit hook and in CI.
- **Ratchet the errors per file.** `frontend/tsc-baseline.json` holds the error count per file. It may only shrink, it fails on a stale entry, and one npm script (`npm run typecheck:baseline`) rewrites it. A file not in the baseline is new and must be clean.
- **First work: JSDoc `@typedef`s** for `Profile`, `Workout`, `Entry`, `SetRow` and the Routine exercise.
- **Then rename to `.ts`, starting with `lib/`.** Pure domain logic has no browser dependency. Tests join last.
- **Type-aware oxlint rows join** once the checker is on ([0034](0034-oxlint-and-eslint-with-per-tool-ratchets.md)).

## Consequences

- The 1.6 s cost is paid on every commit from day one, and the baseline makes the migration visible as a number that falls.
- No `.ts` file lands before the checker does, so no TypeScript file is unchecked.
- `typescript/no-unsafe-*` stays off until the typedefs exist: it would fire thousands of times and mean nothing.
- Nothing is installed by this ADR; `typescript`, `@types/react` and the baseline arrive with the first ticket.

## Amendment 2026-11-26: `@ts-*` directives are banned in checked files

`typescript/ban-ts-comment` in `.oxlintrc.json` does not flag `@ts-ignore` or `@ts-nocheck` in `.js` files, so a clean file could silently opt out of `checkJs`. `frontend/scripts/check-ts-comments.mjs` (in `npm run typecheck`, so it runs in the pre-commit hook and CI) fails those two directives in a `.js`/`.jsx` file. `@ts-expect-error` stays legal: tsc itself rejects an unused one. The script skips `*.test.*` files and directories named `fixtures`, matching the files `tsconfig.json` leaves out. Fixture: `frontend/scripts/check-ts-comments.test.mjs`.

## Amendment 2026-12-17: scripts and tests are checked too

The CI fatigue probe logged each set's load as `w` while the app reads `weight`, so it tested zero loads and still passed. Nothing type-checked `scripts/` or tests. `check-tsc-baseline.mjs` now runs three configs side by side into the same `tsc-baseline.json`, and counts each file under one of them:

- `tsconfig.json`: app code, strict, unchanged. Stryker needs it free of `extends` and `references`.
- `tsconfig.scripts.json`: scripts, Stryker configs, ESLint rules and root config files, strict.
- `tsconfig.tests.json`: tests and `src/test/`, with `noImplicitAny` and `strictNullChecks` off. A test runs, so a null fails by itself; a wrong field name may not. This leaves 3028 recorded errors instead of 8908.

Checking alone does not flag a wrong key in an untyped fixture. Give a fixture builder a `@returns` or `@type` from `lib/types.js`, as the probe's `set` does. `check-ts-comments.mjs` now covers tests and `.mjs` files, so they cannot opt out. `@types/node` becomes a declared dev dependency.
