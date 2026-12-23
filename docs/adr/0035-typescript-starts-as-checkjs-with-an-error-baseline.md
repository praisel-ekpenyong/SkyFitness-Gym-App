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

- `tsconfig.json`: app code, strict, unchanged.
- `tsconfig.scripts.json`: scripts, Stryker configs, lint rules and root config files, strict.
- `tsconfig.tests.json`: tests and `src/test/`, with `noImplicitAny` and `strictNullChecks` off. A test runs, so a null fails by itself; a wrong field name may not. This leaves 3028 recorded errors instead of 8908.

Checking alone does not flag a wrong key in an untyped fixture. Give a fixture builder a `@returns` or `@type` from `lib/types.ts`, as the probe's `set` does. `check-ts-comments.mjs` now covers tests and `.mjs` files, so they cannot opt out. `@types/node` becomes a declared dev dependency.

## Amendment 2026-12-17: how `lib/` is renamed to `.ts`

The typedefs are in and `lib/` has 3 recorded errors, so the rename starts. `lib/` is converted first; the other app folders are planned after it, tests come last, and `scripts/` stays as type-checked `.mjs`.

- **A conversion changes types only.** TypeScript ignores JSDoc types in a `.ts` file, so they are rewritten in the same change as the rename. `npm run compare:stripped` prints each changed file without its types and comments, and fails when the code differs from `origin/main`. A bug the types reveal gets its own issue.
- **Shapes.** An object shape becomes an `interface`, and a union or alias a `type`. A shape that code reads as a `Record<string, unknown>` stays a `type`, because an interface has no index signature: `Profile`, `Workout`, `ActiveWorkout`, `Entry` and `Target`. (Added 2026-12-22, #564.)
- **Imports name the real file** (`./units.ts`). Vite accepts `./units.js` for a `.ts` file, but Node does not, and the fatigue probe imports `lib/` through Node. `allowImportingTsExtensions`, `erasableSyntaxOnly` and `verbatimModuleSyntax` hold this: only syntax Node can strip is allowed, and a type-only import says `import type`.
- **A rename carries its baseline entries.** `npm run baseline:move -- <old> <new>` moves them unchanged, and refuses when the new path already has an entry.
- **Casts carry over as `as`.** `lib/` has 64 JSDoc casts, and a type guard in their place would change behaviour. `typescript/no-unsafe-type-assertion` runs on `lib/` with its 44 existing hits in `frontend/lint-baseline.json`, so they can only shrink.
- **Two TypeScript versions.** typescript-eslint needs the compiler API, which TypeScript 7 does not ship yet (it accepts `<6.1.0`). The package name `typescript` is therefore an alias for `@typescript/typescript6`, Microsoft's side-by-side package, and TypeScript 7 is installed as `typescript-7`. `tsc`, `npm run typecheck` and oxlint's type-aware rules stay on 7. `npm overrides` cannot give a direct dependency its own TypeScript, and `@babel/eslint-parser` 7 does not list ESLint 10 while version 8 needs Babel 8 ([0052](0052-dependency-ci-and-hook-policy.md)). Once typescript-eslint supports TypeScript 7, `typescript` becomes 7 again and `typescript-7` goes.
- **Deferred:** `no-unnecessary-condition` (261 hits in `lib/`; some of those checks may protect against damaged saved data), `strict-boolean-expressions` (410), and branded `Kg` and `Lb` types. `no-unsafe-argument`, `-assignment`, `-call`, `-member-access` and `-return` joined for `lib/`, leaving out tests, once it was converted; their remaining hits are in `frontend/lint-baseline.json`.

Every check that matched only `.js` and `.jsx` now covers `.ts` and `.tsx`. The fixtures are in `frontend/scripts/typescript-files.test.mjs` and beside each check, and the guard tests share `frontend/src/test/source-files.js`.

## Amendment 2026-12-22: `platform/` is converted the same way

`platform/` is `.ts`, converted as `lib/` was (#590). `no-unsafe-type-assertion` and the five other `no-unsafe-*` rules run on it too, leaving out tests, with their existing hits in `frontend/lint-baseline.json`. `store/` follows once #560 is built.

## Amendment 2026-12-23: `SetRow` stays one type

`SetRow` is not split into a union of reps, timed and cardio shapes (#539).

- **No key to split on.** Stored sets carry no `mode`: a new row is `{ weight, r }`, `{ sec, weight }` or `{ min, speed }` plus `done`. The mode is worked out on read (`lib/set-row.ts`): the set's own `mode` or `unit` if present, then the Target, then the set's fields. Writing `mode` onto every set would rewrite logged history to gain type checking, and a typed view built on read would be a second set of types beside the stored one.
- **The shapes overlap.** A timed set carries a weight (a weighted hold).
- **No known bug would have been caught.** #526 was a correct figure under the wrong name, #522 read the next Prescription as the asked one, and in #452 the CSV import chose the wrong mode and then built a valid cardio row.

Look again if a real bug reads a field that the set's mode does not have.

## Amendment 2026-12-23: `store/` and the UI are converted

`store/` is `.ts` (#646), `components/` (#647, #648) and `sheets/` (#649, #650) are `.ts` and `.tsx`, and `views/` (#651, #652), `App` and `main` (#652) are `.tsx`, all part of #645. `components/` onwards had 715 recorded errors on `5a44f4e5`, where `lib/` had 3 when its rename began, so the rules above gain these:

- **Code changes come first, on their own.** When a type error needs a code change, it lands while the file is still `.js` or `.jsx`. The rename after it changes types only, and carries the `compare:stripped` output and the comparison of the two built apps. A change to what someone sees or saves has a test.
- **A converted file has no entry in `tsc-baseline.json`.**
- **A value that may be missing** is handled by what it is. A screen element that is not there: do nothing. Something the app cannot work without, such as the root element: stop with a clear error. Anything the lifter logged or saved: never skip it silently; if it can really happen, it is a bug with its own issue.
- **Shared components are strict.** `Icon`, `Button` and the rest accept only icon names, variants and sizes that exist. A Routine's saved icon stays plain text and goes through `glyphOf`, so old and unknown icons still fall back.
- **Props are an `interface` beside the component**, such as `ButtonProps`. A shared component that passes the rest of its props to an element also accepts that element's attributes.
- **Casts.** An existing JSDoc cast carries over as `as` and is recorded, or goes when the types no longer need it. A new one is narrowed instead.
- **The `no-unsafe-*` rules** join a folder with its last ticket, in a pull request of their own, leaving out tests. They run on `store/`, whose one recorded hit is the starting value in `commit`, on `components/`, whose two are the casts in `prescriptionIcon`, on `sheets/`, whose one is the finished Workout cast in `doFinishWorkout`, and on `views/`, `App` and `main`, which have none.
- **File endings.** A file with JSX becomes `.tsx`, any other file `.ts`.

Tests, `src/test/`, `docs-paths.js`, `exercises-data.js`, `body-paths.js` and `scripts/` stay type-checked JavaScript. Any other JavaScript file under `src/` fails `npm run typecheck` (#653): `check-app-javascript.mjs` reads the three single files from `frontend/app-javascript-allowlist.json`, and fails an entry that no file needs.

## Amendment 2026-12-23: one TypeScript version again

ESLint is gone ([0034](0034-oxlint-and-eslint-with-per-tool-ratchets.md)), and only its parser needed the compiler API of TypeScript 6. The package name `typescript` is TypeScript 7 again and `typescript-7` is gone. This supersedes "Two TypeScript versions" above.
