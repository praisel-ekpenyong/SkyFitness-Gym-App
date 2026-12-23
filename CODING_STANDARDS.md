# Coding standards

For the code reviewer, not the implementer. The implementer works from the code and
the failure messages of `npm run check`; the reviewer checks the diff against the
rules here. Each rule's essence is here; the longer reasoning lives in the doc it
links.

Sky is a single-user, no-login, backend-free gym and body-weight tracker built
with React 19, Zustand, Immer, and Vite PWA.

A rule the code already breaks stays. The code is not the bar. Under each
rule, **Runs** names the check that fails today. **To add** names a check that
does not exist yet, with the tool and the exact rule id (or the script and its
allowlist file). An agent must not pretend a **To add** check is already in CI.
A rule with no tool behind it says **Judgement call, no tooth** and is decided
in review. Each rule is an imperative that names its one legal exception, and a
**Why** line cites the commit or `file:line` that earned it.

## The tools

- **oxlint** is the main linter (well under 1 s, fast enough for the
  pre-commit hook): `frontend/.oxlintrc.json`, with its version in
  `frontend/package.json`. The pre-commit hook
  (`.githooks/pre-commit`) runs its ratchet
  (`node scripts/check-lint-baseline.mjs`). CI (`.github/workflows/test.yml`)
  runs the same ratchet as the first half of `npm run lint`. A rule oxlint
  supports goes in oxlint. Today it runs its `correctness` category (in place of
  `@eslint/js` recommended, with `no-unused-vars` and `no-empty` keeping
  ESLint's old options — see the 2026-11-25 carve-out below), `react/rules-of-hooks`,
  `react/exhaustive-deps` and the type-aware `typescript/*` rows (see "What runs"), all at error, tests
  excluded. The ratchet runs oxlint with `--type-aware` against
  `frontend/tsconfig.json` through `oxlint-tsgolint` (pinned in
  `frontend/package.json` to the version oxlint asks for). The `typescript` plugin brings its own
  `correctness` rules; those not named in this document are listed as `off` in
  `.oxlintrc.json` (oxlint's categories are global, so they are switched off one
  by one), so only the rows below are rules. Its own `react/*` copies of the
  compiler rules are off too.
  A second config, `frontend/.oxlintrc.tests.json`, runs in the same ratchet and lints
  test files with the `jest` plugin: `expect-expect`, `no-conditional-expect`,
  `no-focused-tests`, `no-disabled-tests` and `no-identical-title`, at error with 0
  hits and no baseline entries. It has no type-aware rows.
- **ESLint 10** runs after the oxlint ratchet in `npm run lint`, and only in CI:
  `frontend/eslint.config.js`. The pre-commit hook does not call ESLint. It
  keeps only what oxlint cannot do: the official `eslint-plugin-react-hooks`
  compiler rules, and `no-restricted-syntax` selectors (oxlint has no AST
  selectors). Ten compiler rules are on at error (see "Render stays pure" in `docs/STATE_STANDARDS.md`): six
  with 0 hits (`refs` and `memo-dependencies` included), and `static-components` and
  `purity` baselined in `frontend/eslint-suppressions.json`.
  `react-hooks/todo` stays off. The `no-restricted-syntax` selectors run from
  one table in `frontend/eslint.config.js`, with their hits baselined in the same
  suppressions file. ESLint's own ratchet counts hits per rule, not per selector,
  so `frontend/scripts/check-eslint-selectors.mjs` re-lints only the suppressed
  files with an empty suppressions file and ratchets each `no-restricted-syntax`
  hit by its selector message in `frontend/eslint-selector-suppressions.json`.
  Compiler-rule hits stay on ESLint's own per-rule ratchet, since their messages
  contain source snippets and line numbers. Fixture:
  `check-eslint-selectors.test.mjs`. A rule runs in one tool, never two.

- **tsc** (`allowJs`, `checkJs`) runs over app code (`frontend/tsconfig.json`, strict),
  scripts (`tsconfig.scripts.json`, strict) and tests (`tsconfig.tests.json`, without
  `noImplicitAny` and `strictNullChecks`) in the
  pre-commit hook and in CI (`npm run typecheck`, ratcheted by
  `frontend/tsc-baseline.json` via `frontend/scripts/check-tsc-baseline.mjs`).
  `frontend/scripts/check-ts-comments.mjs`, also in `npm run typecheck`, fails
  `@ts-ignore` and `@ts-nocheck` in every source file, tests included: oxlint's
  `ban-ts-comment` does not flag them in JavaScript or tests. Fixture:
  `check-ts-comments.test.mjs`.
  `tsc` is TypeScript 7, installed as `typescript-7`. The package name `typescript`
  is TypeScript 6, for the ESLint parser (ADR 0035).
  oxlint's type-aware rows run against the same `tsconfig.json`.
- **Knip** (`npm run lint:unused`, in `npm run lint` and the pre-commit hook) fails on a
  JavaScript or TypeScript file nothing loads and on a dependency nothing uses. One that
  is used in a way Knip cannot see (the service worker, a script a shell script runs, a
  binary found with `require.resolve`) is named in `frontend/knip.json`, never in the
  baseline, and an entry or ignored dependency that matches nothing fails too.
  Unused exports stay with `frontend/scripts/check-test-only-exports.mjs`. Fixture: `knip.test.mjs`.
- **Vitest guard tests** (`npm test`) and `frontend/scripts/check-*.mjs`
  scripts cover what no linter can express.
- **Doc count claims** in this file and the `docs/*_STANDARDS.md` it points to sit inside an
  HTML comment whose body names the source and key (`ratchet: source#key`) and
  whose content is a claim such as `N hits in M files`.
  `frontend/scripts/check-doc-counts.mjs`, run by `npm test`, reads the number
  and file count from the named ratchet JSON, so a stale claim fails the suite.
  `npm run doc-counts:baseline` refreshes marked claims; fixture:
  `check-doc-counts.test.mjs`. Historical probe numbers and zero-hit claims are
  left as prose: neither has a live JSON entry to check against.
- **Doc paths** in this file and the `docs/*_STANDARDS.md` files: markdown
  link targets and backticked paths starting `frontend/`, `docs/`,
  `.github/` or `.githooks/` must exist.
  `frontend/scripts/check-doc-paths.mjs`, run by `npm test`, fails on a missing
  target; fixture: `check-doc-paths.test.mjs`.

Where today's code is over the bar, the check is a ratchet, and each tool has
one format. Every ratchet fails on a new hit, and fails on a stale entry (a
recorded count above the real count), so a fix has to lower the file too.

| Tool | Ratchet file | Rewritten by |
|---|---|---|
| ESLint | `frontend/eslint-suppressions.json` (ESLint's own, count per file per rule) | `eslint --suppress-rule <id>`, `eslint --prune-suppressions` |
| ESLint selectors | `frontend/eslint-selector-suppressions.json` (count per file, rule and selector message) | `npm run lint:selectors:baseline` (`frontend/scripts/check-eslint-selectors.mjs --write`), which lowers counts and never raises one |
| oxlint | `frontend/lint-baseline.json` (count per file per rule, rule as oxlint reports it, e.g. `react-hooks/exhaustive-deps`; for `eslint/complexity`, the complexity of each function by name) | `npm run lint:baseline` (`frontend/scripts/check-lint-baseline.mjs --write`), which lowers entries and never raises or adds one |
| Custom checks | `*-allowlist.json`, `{ "path": { "count": N, "reason": "..." } }` | by hand, with a reason |
| JavaScript in the app code | `frontend/app-javascript-allowlist.json`, `{ "path": { "reason": "..." } }` | by hand, with a reason |
| Test-only `lib/` and `platform/` exports | `frontend/test-only-exports-baseline.json` (exported symbol names per file) | `npm run lint:exports:baseline` (`frontend/scripts/check-test-only-exports.mjs --write`), which lowers entries and never adds one (a baseline with no `unimported` section is seeded once) |
| Disallowed "session" names | `frontend/session-names-baseline.json` (identifier count per file) | `npm run lint:session-names:baseline` (`frontend/scripts/check-session-names.mjs --write`), which lowers counts and never raises one |
| Knip | `frontend/.knip-suppressions.json` (Knip's own, unused files and dependencies by name; empty today) | `npm run lint:unused:baseline` (`knip --prune-suppressions`), which drops entries and never adds one |
| tsc | `frontend/tsc-baseline.json` (error count per file) | `npm run typecheck:baseline` |

A renamed file keeps its entries: `npm run baseline:move -- <old> <new>` moves
them in every ratchet file except Knip's, unchanged, and refuses when the new path
already has an entry (fixture: `move-baseline.test.mjs`). Delete an unused file
instead of renaming it.

Every check script has a fixture that must fail, so the check cannot rot into
always-green. A file that is not in a baseline must be clean. A disable comment
is illegal, for any rule: ESLint sets `linterOptions.noInlineConfig`, so the
comment hides nothing and `npm run lint` (`--max-warnings 0`) fails on the
warning it leaves (fixture: `frontend/scripts/eslint-inline-config.test.mjs`);
`check-lint-baseline.mjs` fails any `oxlint-disable` or `eslint-disable` comment
in a file oxlint lints (fixture: `check-lint-baseline.test.mjs`). The decisions are in
[ADR 0034](./docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md) and
[ADR 0035](./docs/adr/0035-typescript-starts-as-checkjs-with-an-error-baseline.md).

## Configuration

Read every environment variable in `validateEnv`
([`frontend/src/lib/env.ts`](./frontend/src/lib/env.ts)). Callers use its
named exports (`IMG_BASE`, `GIF_BASE`, `BASE_URL`, `MOBILE`, `SEED_PLAN`),
never `import.meta.env` inside a feature branch. An optional
variable has its default in `validateEnv`: a missing `VITE_IMG_BASE` is
`media/images/`. A variable with no safe default throws from `validateEnv` at
load, and the message names the variable. Profile preferences (`restSec`,
`sound`, `unit`) are fields on `S`, read when used. Exception: the two Vite
build flags that are not configuration, `import.meta.env.MODE` in `useStore.ts`
(Immer's test freeze) and `import.meta.env.DEV` in `components/Modals.tsx`.
A third, `DEV` in `lib/env.ts`, is read outside `validateEnv` so that the build
can drop the code behind it. `lib/` uses that export
(`frontend/scripts/invariants-build.test.mjs` checks the drop).

**Runs:** `frontend/src/lib/env.test.js` pins the defaults. ESLint
`no-restricted-syntax` selectors on
`MemberExpression[object.type='MetaProperty'][property.name='env']` and on
`process.env` fail outside `lib/env.ts`, `vite.config.js`, scripts and tests.
The two build flags read outside `lib/env.ts` are the allowlist, each with its reason in the
config: `useStore.ts` may read only `import.meta.env.MODE` and `Modals.tsx` only
`import.meta.env.DEV`; any other `import.meta.env` read there fails.
`frontend/scripts/env-lint.test.mjs` pins the allowlist. No ratchet.

## Active-workout effects

Sky does not use the functional Effect library. An effect here is a plain
serializable object `{ type, ... }` describing work the UI must perform after a
command (timers, sound, notices, finish sheet). Detail, runner semantics, and
the boundary: [`docs/EFFECT_STANDARDS.md`](./docs/EFFECT_STANDARDS.md).

### Effects are run, never dropped

An effect that is neither performed nor returned to a caller who performs it is
silently skipped. `act` returns the full list. The store runs it through
`runEffects` before returning. The view performs `open-finish` only. A Manual
rest is the view calling `startRest` itself. Tests assert the list on `act`'s
result.

### Failures stay on the result

A refused command returns `{ ok: false, effects: [] }`. Callers branch on `ok`.
An unknown `command.type` throws from `act`. A `hold:start` or `open-finish`
with no `send` throws from `runEffects`.

### A command sent after a sheet waits on the user carries a pin

A sheet that names an Entry by position and then waits on the lifter (a confirm,
a picker, a config form, a typed note) sends its command with `pin: pinOf(active,
entry)`, taken when the flow starts. `act` refuses a pinned command whose workout
id or layout counter no longer matches and changes nothing. The sheet closes and
toasts "The workout changed. Try again." The Edit workout sheet takes its pin when
it opens, for the remove, replace and pair it launches. Commands sent at once
(the Unpair button), or reading live state (reorder moves, Discard), stay
unpinned.

**Runs:** `frontend/src/views/Workout.pin.test.jsx` refuses each sheet-launched
command (`replaceExercise`, `note`, `removeExercise`, `pair`) after the layout
moves; `act`'s side is covered in `frontend/src/lib/active-workout.test.js`.

### A command's result is a fresh object

`act`, `actRoutine` and `actProfile` run inside an Immer producer. A `result` that is a node of
the draft is the state's own object: a caller who edits it edits the state. Return a
copy (`structuredClone`, or `cloneProfile` when it may hold draft nodes, which
`structuredClone` cannot copy) of anything the command built and also stored. Exception: none
for the rule; its check covers only the commands named below.

**Why:** auto-freeze is on in tests and off in the app (`store/useStore.ts`), so a
mutated node throws in tests only if it is frozen, and `addExercise`, `create` and
`finish` used to return their stored node.
**Runs:** `frontend/src/lib/active-workout.test.js` (addExercise, finish) and
`frontend/src/lib/routines.test.js` ("results are fresh") assert `result` is equal to,
and not the same object as, the stored node. Other commands' results are not checked.

### Effects stay inside their boundary

`lib/` returns effects and never performs them. `runEffects` is the only store
code that touches `useUI`. A view sends commands and renders `activeWorkoutView`.

**Runs:** `frontend/src/lib/purity.test.js`, and the closed-set guard test
`frontend/src/effect-types.test.js`.
Detail: [`docs/EFFECT_STANDARDS.md`](./docs/EFFECT_STANDARDS.md).

## Control flow

### A switch over a union names every member

A `switch` on a union type lists every member as its own `case`, even those that
share a branch. A `default` that quietly absorbs leftover members will also absorb
new members added in the future without an explicit decision. Without a `default`,
adding a member to a union forces every switch site to handle it. Exception: none.

**Runs:** oxlint `typescript/switch-exhaustiveness-check` at error (type-aware,
0 hits, no baseline entry). It checks only `switch` statements. The effect runner is
an `if` chain and the commands are an object, so the closed-set guard test above
covers those two sets.

### Functions stay simple

No function has a cyclomatic complexity over 15 (`complexity`, `modified`
variant, so a whole `switch` counts once). Over the limit, split it: extract named
pure helpers or move decision trees into domain reducers. Exception: a function
already over 15 sits in `frontend/lint-baseline.json`, may not grow, and leaves
the file when it is split. A disable comment is never the way out.

**Why:** a function that size has branches no test reaches. Today
that is <!-- ratchet: lint-baseline.json#eslint/complexity -->22 functions in 17 files<!-- /ratchet -->, each listed there with its complexity.
**Runs:** oxlint `eslint/complexity` at error (`max: 15`, `variant: 'modified'`),
tests excluded. `check-lint-baseline.mjs` fails a listed function that grows, an
over-limit function that is not listed, and a listed one that is now smaller,
until `npm run lint:baseline` lowers it (fixture: `check-lint-baseline.test.mjs`).
Renaming a listed function means renaming its entry by hand, at the same value or
lower. A function with no name is `(unnamed)`. When functions in one file share a
name, the largest keeps it and the next is `<name> 2`.

## Errors

### Throw Errors, not values

Outside command results, throw an `Error` or a subclass of `Error`. A thrown
string or plain object has no stack trace and fails downstream `instanceof Error`
checks. Exception: inside command handlers (`act`), a domain refusal is
`{ ok: false }`, not a throw. An empty `catch {}` is allowed where the failure is
harmless and best effort (`.oxlintrc.json` sets `allowEmptyCatch` for that).
Never use one where the swallowed failure would lose or hide lifter data.

**Why:** the rule already holds (0 thrown literals today), so the tooth is free.
**Runs:** oxlint `typescript/only-throw-error` at error (type-aware, 0 hits, no
baseline entry). It replaced `eslint/no-throw-literal`, which is removed: it
also catches a thrown value that is not typed as an `Error`. It does not cover
`Promise.reject(nonError)`, which `eslint/prefer-promise-reject-errors` used to
catch; `typescript/prefer-promise-reject-errors` is a possible later row.

### A catch hides nothing from the lifter

`lib/` does not catch a refusal and turn it into an empty success; the caller
sees the refusal ([`docs/EFFECT_STANDARDS.md`](./docs/EFFECT_STANDARDS.md)). An
error a lifter reads says what happened and what to do, through `t()`.
Exception: none.

**Judgement call, no tooth.** Two rules: a `catch` that hides a refusal in
`lib/`, and the wording of a lifter-facing error.

### Every promise is awaited, handled or marked void

A promise nobody awaits loses its rejection: the failure turns into an
unhandled rejection rather than an error the caller sees, and the work it
started may still be running after the caller has moved on. Await it, or
`.catch` it where it is made. When fire-and-forget is the intent (a
signal handler, a best-effort log line), write `void promise`. Do not hand an
async function to a slot that expects a `void` callback either (an event
listener, `forEach`), because nothing there awaits or catches what it returns.
Exception: none.

**Why:** a floating promise drops its rejection, so a failed write is lost
with no caller left to see it; `writeToSink` in `platform/storage.ts` catches
the drain's write promise instead of letting it float. `nativeSave` in
`platform/mobile.ts` is not a hit: it rejects on a failed write and
`nativeSink` awaits it.
**Runs:** oxlint `typescript/no-floating-promises` (<!-- ratchet: lint-baseline.json#typescript/no-floating-promises -->8 hits in 6 files<!-- /ratchet -->) and
`typescript/no-misused-promises` (<!-- ratchet: lint-baseline.json#typescript/no-misused-promises -->10 hits in 9 files<!-- /ratchet -->), type-aware, at error
(`frontend/tsconfig.json`, app code and `scripts/`). The old hits are in
`frontend/lint-baseline.json`, and a new one fails
`npm run lint`.

## Function signatures

Optional parameters passed to functions should be scrutinized extremely
carefully. They are a frequent source of bugs by omission. Prioritize correctness
and explicit configuration over backward compatibility. A reviewer asks: does a
caller omit this today, and what does the function assume when it does?

**Judgement call, no tooth.** The clock default is the one case with a tooth: see
"The clock is an argument in `lib/`".

## Types and TypeScript migration

The target is strict TypeScript. The app code under `frontend/src/` is converted.
Tests, `src/test/` and `scripts/` are still JavaScript, and `tsc` checks both kinds.

### New app code is TypeScript

A new file under `frontend/src/` is `.tsx` if it has JSX, otherwise `.ts`.
Exception: tests, `src/test/`, and the files named in
`frontend/app-javascript-allowlist.json`, each with its reason: the data in
`lib/exercises-data.js` and `lib/body-paths.js`, and `docs-paths.js`, which only a
test uses.

**Why:** `tsc` checks a JavaScript file too, but `typescript/no-explicit-any`
does not see an `any` written in JSDoc.
**Runs:** `frontend/scripts/check-app-javascript.mjs`, in `npm run typecheck`, so in
the pre-commit hook and CI. It fails a `.js`, `.jsx`, `.mjs` or `.cjs` file that is
not allowed, an allowlist entry with no reason, and one that no file needs (fixture:
`check-app-javascript.test.mjs`).

### The checker comes first

`frontend/tsconfig.json` runs with `strict: true`, `allowJs` and `checkJs` over
all app code, and `npm run typecheck` runs in the pre-commit hook and in CI. A probe measured 6247 errors at `strict`: 2950 in app code (`lib/`
1652, `sheets/` 452, `views/` 388, `components/` 291, `platform/` 77, `store/` 65,
the `src` root 25) and 3297 in tests. About three quarters are implicit `any`.
The errors are a ratchet, not a blocker: `frontend/tsc-baseline.json` holds the
error count per file, may only shrink, and fails on a stale entry. One command,
`npm run typecheck:baseline`, rewrites it. A file that is not in the baseline is
new and must be clean. Exception: none.

**Why:** a type that nothing checks is an unenforced rule.
**Runs:** `frontend/tsconfig.json`, `npm run typecheck`
(`frontend/scripts/check-tsc-baseline.mjs`, with its failing fixture in
`npm test`) in `.github/workflows/test.yml` and `.githooks/pre-commit`, and
`frontend/tsc-baseline.json`.

### Name the entities in JSDoc first

The first work after the checker is JSDoc `@typedef`s for `Profile`, `Workout`,
`Entry`, `SetRow` and the Routine exercise (`Target`). They are in
`frontend/src/lib/types.ts`, now as TypeScript, and app code imports them by name
(253 `@typedef` lines in 60 non-test files, counted 2026-11-25). No `@param {Object}` is left in
non-test code: a parameter names its type. The app code was then renamed to `.ts`
and `.tsx`, starting with `lib/`. Tests join last.

**Judgement call, no tooth.** The baseline shows the work shrinking.

### A conversion changes types only

Renaming a file to `.ts` rewrites its JSDoc types as TypeScript in the same
change, and leaves the code alone. An object shape becomes an `interface`, a
union or alias becomes a `type`, and a JSDoc cast becomes `as`. A shape that
code reads as a `Record<string, unknown>` stays a `type`, because an interface
has no index signature. An import names the real file (`./units.ts`), and a
type-only import says `import type`. A bug the types reveal gets its own issue.

**Runs:** `npm run compare:stripped` compares each changed file with
`origin/main` once types and comments are gone, and is run by hand for a
conversion (fixture: `compare-stripped.test.mjs`). `erasableSyntaxOnly`,
`verbatimModuleSyntax` and `allowImportingTsExtensions` in
`frontend/tsconfig.json` (fixture: `typescript-files.test.mjs`).

### Every `any` is a leak

An `any` switches off the type checker for every value that flows through it.
Write the type you mean:
- A known shape gets a named `interface` or `type`.
- An unknown shape gets `unknown` and is narrowed before use.
- A value that varies by caller gets a generic constrained to the real type.

An assertion (`as`, `!`) is a hidden `any`: narrow with type guards instead.
`as const` and `satisfies` pass. Narrow a third-party `any` once, at the edge
(the platform adapter, CSV parser, or external event listener). Never let untyped
external data flow unchecked into `frontend/src/lib/`. A helper that must cast is
a generic whose type parameter is constrained, never a bare `<T>(v: unknown): T`.
Exception: the edge itself.

A test or script in JavaScript still follows the rule. JSDoc at the
boundary is the stand-in, not a cast.

**Runs:** oxlint `typescript/no-explicit-any`, `typescript/no-non-null-assertion`
and `typescript/ban-ts-comment` at error, 0 hits each today, so no baseline
entry. A new hit is fixed, never baselined.
`typescript/no-unsafe-type-assertion` runs on `lib/`, `platform/`, `store/`, `components/`, `sheets/`, `views/`, `App.tsx` and `main.tsx` at error
(<!-- ratchet: lint-baseline.json#typescript/no-unsafe-type-assertion -->46 hits in 21 files<!-- /ratchet -->): the recorded casts predate the rule or came
with a conversion that could change types only, and a new one is narrowed with a
type guard instead.

`typescript/no-unsafe-argument`
(<!-- ratchet: lint-baseline.json#typescript/no-unsafe-argument -->6 hits in 3 files<!-- /ratchet -->),
`no-unsafe-assignment`
(<!-- ratchet: lint-baseline.json#typescript/no-unsafe-assignment -->7 hits in 6 files<!-- /ratchet -->),
`no-unsafe-call`
(no recorded hits),
`no-unsafe-member-access`
(<!-- ratchet: lint-baseline.json#typescript/no-unsafe-member-access -->1 hits in 1 files<!-- /ratchet -->) and
`no-unsafe-return`
(<!-- ratchet: lint-baseline.json#typescript/no-unsafe-return -->7 hits in 5 files<!-- /ratchet -->) run on
`lib/`, `platform/`, `store/`, `components/`, `sheets/`, `views/`, `App.tsx` and `main.tsx` at error too, leaving out tests. The recorded hits can only shrink; a new
`any` is typed or narrowed where it enters.

**Deferred, not rules now:** `typescript/no-unsafe-*` in tests and in
`scripts/`, which stay type-checked JavaScript, and
`typescript/no-unnecessary-condition` (117 hits in the probe on `ea9b171`).
Each becomes a rule, with a baseline, once the typedefs above are in. Branded
`Kg` and `Lb` types are deferred too: once real types exist they turn the unit
mix-up into a compile error.

### Absent is not 0

`undefined` and `0` are different values. Code says which it means and does not
lean on truthiness where both can occur. **Judgement call, no tooth** until
`tsconfig` and strict null checks exist.

## Data integrity and persistence

Detail, target freezing, and the admission boundary:
[`docs/DRAFT_GUARD.md`](./docs/DRAFT_GUARD.md).

### Completed workouts are immutable

Completed workouts in `S.workouts` are an append-only historical log
([ADR 0031](./docs/adr/0031-the-training-log-is-the-only-reading.md)). Finished
sessions are never rewritten, recalculated, or mutated in place. Best records,
e1RM, and progression history are derived by reading the log, not by updating past
records ([ADR 0020](./docs/adr/0020-working-weight-is-read-from-the-log.md)).
When switching units (`kg` <-> `lb`), past workouts retain their logged unit and
are never converted in place (ADR 0031 replaced ADR 0028's rule; the log reads
in the Profile's unit). Exception: deleting a workout, a Restore, and `admit`
giving a custom exercise that clashes with a built-in id a new one. There only
the exercise id changes, and only for a clash
([ADR 0027 amendment 2026-12-06](./docs/adr/0027-admit-is-the-single-way-a-profile-comes-in.md)).
A second exception: admission repairs impossible set values and repeated ids,
turns numeric exercise ids into text, recovers a missing
Entry id, gives a Workout stored without an id a new one, and removes an Entry
name that is not text
([ADR 0046 amendments 2026-12-23](./docs/adr/0046-profile-admission-restore-and-normalisation.md)).

### Active workout targets are frozen at inception

When a workout begins, `act(S, { type: 'begin', routineId, bw })` freezes a
deep copy of each Routine exercise into `active.entries[].target`
([ADR 0032](./docs/adr/0032-the-active-workout.md)). Subsequent edits or
deletions of a Routine or custom exercise in the plan sheet cannot alter an
in-progress workout or produce stranded writes. Exception: none.

### State ingestion goes through `admit`

Every Profile entering the application — at boot, via multi-tab storage sync,
JSON backup restore or Plan file import — must pass through `admit` in
`frontend/src/lib/profile/admit.ts`
([ADR 0027](./docs/adr/0027-admit-is-the-single-way-a-profile-comes-in.md)).
`admit`:
- Fills missing fields from `DEF` across all depths.
- Runs ordered schema upgrade migrations (`UPGRADES`).
- Refuses newer schema versions by throwing `NewerProfileError`.
- Sorts workouts into canonical training-log order.
- Gives a custom exercise that clashes with a built-in id a new id, and moves every reference with it.
- Turns numeric exercise ids into text, and takes a missing Entry id from its `exercise` or Target.
- Sanitizes the stored `unit` to `kg` or `lb` at the boundary, so no reader sees an invalid unit.
- Throws on a non-record payload instead of returning it as a Profile.

Never inject raw objects directly into the store or storage. Exception: a CSV
import does not admit a Profile — `mergeImport` adds parsed Workouts to the
Profile the store already admitted and orders them with `sortWorkouts`
(issue #139, ADR 0027 amendment 2026-11-25). No raw Profile crosses the
boundary there, so there is nothing to default, upgrade or refuse.

**Runs:** `admit-defaults.test.js`, `upgrades.test.js`, `workouts.test.js`,
`restore-keys.test.js`, `profile-keys.test.js`, `custom-ids.test.js`,
`repair.test.js`, `admit-ids.test.js` and `admit-properties.test.js` under `frontend/src/lib/profile/`. `profile-keys.test.js` walks `Object.keys(DEF)` and
fails a Profile field that is in neither `PROFILE_CLEAN` nor a structural list,
so a new field forces a decision about cleaning. Of the 26 `DEF` keys,
`PROFILE_CLEAN` cleans 16 and 10 are structural (`normalizeState` resets them to
their type). A hostile payload comes in through `normalizeState` as a clean
Profile.

### Dual-write persistence

Every state persist writes synchronously to `localStorage` (`gym_state_v1`) and
mirrors to IndexedDB (`sky-state` database) via `platform/storage.ts` on an
800ms debounce ([ADR 0004](./docs/adr/0004-dual-write-storage.md)). The mobile
Capacitor build additionally mirrors state to a native JSON file
(`platform/mobile.ts`).
All debounced writes are immediately flushed on `visibilitychange -> hidden`.
Exception: none.

### Vocabulary renames keep an alias and an upgrade step

Renaming a muscle slug or a body part (`BODY_PARTS` in `lib/body-parts.ts`)
means adding an alias for the old name and a Profile upgrade step that moves
stored data over, never a bare rename. A bare rename silently drops a lifter's
edited volume ranges, which are keyed by the old name.
Exception: none.

### Default decides

A control that offers a "Default" choice stores any other pick, even one equal to
the current default. Only "Default" stores nothing, so the exercise keeps
following Settings. A control with no Default choice (the bodyweight switch)
stores only a difference from what it follows (the catalogue's bodyweight flag).
Exception: that second kind is the only control that may drop a pick equal to
what it follows.

**Why:** `6972de7`: the config sheet dropped a picked rest equal to the Profile's,
so the exercise later followed Settings when the lifter changed it. `fb53d9b`: a
save that merged into the old entry let cleared settings survive.
**Runs:** one round-trip test per saving control: pick, save, change the Setting,
assert the entry. `frontend/src/sheets/exercise-config.test.jsx` covers the config
sheet: Rest and the progression Rule (Default stores nothing; a pick equal to
what it follows is kept), Step in the weight unit and in seconds (a value
stepped back to the default is kept), the bodyweight switch (only a difference
from the catalogue is stored), and the controls that follow no Setting.
`frontend/src/views/RoutineEdit.test.jsx` covers the routine editor's
Progression, Icon and superset link.

## Front-end state and store discipline

Read [`docs/STATE_STANDARDS.md`](./docs/STATE_STANDARDS.md) when a change touches `store/`, React state, effects, lists or render purity: the two stores, the React Compiler rules, the React Doctor floor, the state caps, derived state, effect cleanup, stable keys and sorting a copy.

## Entities, actions, and interaction design

### Filters stay in sync with the entity

Filters must stay in sync with the shape of the data they filter. When a new
field is added to an entity that affects what something is (status, category,
bodypart, equipment, shoulder heads), every filter in `lib/catalogue-query.ts`,
badge in `sheets/exercise-detail.tsx`, `sheets/exercise-picker.tsx` and
`sheets/exercise-config.tsx`, and aggregate in `lib/stats-selectors.ts` must be
updated to take the new field into account. Drift between filters and entity
definitions produces silently wrong results.

**Judgement call, no tooth.** The finite facets (bodypart, equipment) could
get a test that every catalogue value is a filter option, but none exists.

### Action consistency

1. **Labels are verb-first sentence case without articles**: "Add exercise",
   "Start workout", "Discard workout", "Replace". Sentence case is
   [`DESIGN.md`](./DESIGN.md)'s rule.
2. **An action on the entity's own card or sheet drops its noun**: "Rename",
   not "Rename routine"; "Delete", not "Delete exercise".
3. **A toggle names what it will do**: "Mark as done", not "Done / Not done".
4. **On a sheet, the frequent action is first and the destructive one is last.**
   Sky has no right-click menu, so there is no `open` → `edit` → `create` →
   `move` → `copy` → `danger` menu to build.
5. **A confirm is a sheet, not an ellipsis in the label.** "Delete",
   "Discard workout", and "Remove exercise" name the action. The confirm sheet
   is what asks. Do not append "…" to those labels. _Amended 2026-11-25: the
   example was "Delete workout", which broke rule 2 on the Workout's own
   sheet. The Workout, Routine and custom-exercise sheets now say "Delete", and
   clearing the body-weight goal says "Delete goal"._
6. **Destructive is `danger` and confirms.** Undoable actions act at once.
7. **Hide what never applies; disable what cannot run yet.** Omit an action
   that never applies in this state; disable one that is temporarily blocked.
8. **Same action, same words, same icon everywhere.** "Delete" destroys a saved
   thing (a workout, a routine, a custom exercise). "Remove" takes a set or an
   exercise off the workout or the routine in front of the lifter. "Copy" is
   the clipboard.

Judgement calls, no tooth: 1, 2, 3, 4, 7 and 8 (wording and order).
**Runs** for 5 and 6: `frontend/src/i18n-lint.test.js` reads the label of every
text button, menu row, icon button (`aria-label`) and `confirmSheet` confirm
and cancel. It fails a label that ends in "…" or "..." (a placeholder such as
`Search…` is not an action), the cancel label included. Rule 6's **danger half**
keeps #130's label check: a destructive label (Delete, Discard, Reset, Erase,
Wipe, Clear all, Clear everything, or Remove except "Remove set" and "Remove
from favorites") that is not `<Button variant="danger">`, a `danger` class,
`Row`'s `danger` prop, or `danger: true` on `confirmSheet` fails; a cancel label
is not checked for this. Its **confirm half** is layered on top and is signalled
by `variant="danger"` or a trash icon (`icon="trash"` or a nested
`<Icon name="trash" />`), not by the label verb: such an action fails when the
click changes anything before a `danger: true` confirm, even if its label is
harmless. Both signals can fail the same button. A click passes when it is that
confirm, a same-file function that ends in one (an early return or `close()` may
come first), a sheet chooser whose own clicks confirm, a prop callback every
passer of which confirms (in the same file, or where another file imports the
component and passes the prop), or `undo()` alone. A
conditional that can reach another path fails, and so does a name declared
twice. Actions the check cannot prove are in a fixed exemption list keyed by
file and source text, each with a reason naming the file that confirms; an
entry that no longer matches an action fails too. ErrorBoundary's discard is
the one inline exception: its local two-step confirm (first tap relabels,
second discards) runs because the shared sheet host may be part of the crashed
tree. The red text keys Delete (on the Routine screen) and Discard workout (see `DESIGN.md`)
work this way. "Remove set" takes a set off the running workout and acts at
once; "Remove from favorites" is the favorites toggle; a bare "Clear" empties
a field.
Hits at the start: 0 for rule 5, 0 for rule 6.

## Sheets and dialogs

Sky uses a touch-first interface. Desktop right-click menus are not used.

1. **Direct imports**: Domain sheets in `frontend/src/sheets/` are imported
   directly by the views that trigger them. There is no central late-binding hub
   or registry.
2. **Accessible dialogs**: Every sheet or modal must contain an `h2` or `h3`
   heading or pass an explicit `label` to `openSheet` to guarantee an
   `aria-labelledby` reference. Focus trapping and restoration of previous focus
   are mandatory (`components/Modals.tsx`).
3. **Mobile interaction**: Sheets must support drag-to-dismiss gestures, backdrop
   dismissal, and Escape key handling. Three sheets are `locked` on purpose: the
   check-in before a workout, the import progress and the finish summary.

**Runs:** `frontend/src/sheets/dialog-names.test.jsx` (rule 2, the name only),
`frontend/src/components/Modals.interaction.test.jsx` (rules 2 and 3: focus trap,
hidden controls never focused nor counted as the first or last control, Escape
closes only the top unlocked sheet, focus restoration, drag-to-dismiss) and
the ESLint `LOCKED_SHEET` selectors (rule 3: no `locked` sheet outside the files
in `LOCKED_SHEETS`). Rule 1 and the heading-name half of rule 2 are judgement
calls, no tooth.

## Visual and design tokens

The rules live in [`DESIGN.md`](./DESIGN.md). This file does not restate them.
Restating them here is how the two documents drift.

**Runs:** `frontend/src/design-tokens.test.js` (contrast, accents) and
`frontend/src/design-lint.test.js` (at most 12 `--fs-*` tokens, every
`font-size` outside `tokens.css` is `var(--fs-*)`, inline colour only on that
test's allowlist). A new colour or size that the test rejects is a change to
`DESIGN.md` and the test together.

## Display formatting and text

Read [`docs/DISPLAY_STANDARDS.md`](./docs/DISPLAY_STANDARDS.md) when a change computes, formats or shows a value or a date: one owner per derived value, local dates, the `lib/` clock, single-owner formatting and localization readiness.

## Interface design

Read [`docs/INTERFACE_STANDARDS.md`](./docs/INTERFACE_STANDARDS.md) when a change adds or reshapes a module, an export or an import: deep modules, the `lib/` boundaries, platform adapters, the Catalogue and display-name readers, global API owners, ESM, session performance and testability.

## Comments

Comments are banned in source. The exemptions are a JSDoc block that holds only type tags (tsc reads them under checkJs) and tool directives such as `eslint-disable` or `@ts-expect-error`. A decision goes into an ADR under `docs/adr/`, and a workaround an excuse covers gets its own issue. A comment names no ticket or issue number. The rule is `sky/no-comments`; [ADR 0056](./docs/adr/0056-comments-are-banned-except-types-and-directives.md) records why.

**Why:** most comments restated the code, excused a workaround, or described code that had since changed. The ones that were true of the design moved into ADRs 0042 to 0055, so the reasons are kept where the next editor looks for them.
**Runs:** `frontend/eslint-rules/no-comments.mjs`, enabled in `frontend/eslint.config.js` for every source file, with its own test at `frontend/src/eslint-no-comments.test.js`. Its ratchet is `frontend/eslint-suppressions.json`: an entry may only fall. `frontend/src/comments.test.js` still runs the ticket-number guard over non-test source.

## Testing

Tests verify behaviour through the public interface. Code can change entirely;
a test should not break unless the behaviour changed. Mock at system boundaries
only (`localStorage`, audio, the clock, the wake lock, Capacitor). Never mock
our own modules. Exception: a module in `platform/`, which is the boundary. A
test must be able to fail for a bug a lifter or a caller would see. If you can't
name the bug, don't write the test (a judgement call, no tooth).

**Runs:** ESLint `no-restricted-syntax` selectors on test files (own-module mocks,
snapshots, `lib/active-*` imports, class and id queries in UI tests), ratcheted by `check-eslint-selectors.mjs` in
`npm run lint`. Each selector, its hit count and its failing fixture are kept in one
place, "Teeth" in [`docs/TESTING_STANDARDS.md`](./docs/TESTING_STANDARDS.md).

Worked examples, the seam table, and the red flags:
[`docs/TESTING_STANDARDS.md`](./docs/TESTING_STANDARDS.md).

## Judgement calls with no tooth

These rules stay in review. Each is named in its section above, and this list
names every one:

- optional parameters (Function signatures);
- the JSDoc-first order of the migration (Name the entities in JSDoc first);
- running `compare:stripped` on a conversion (A conversion changes types only);
- absent versus 0, until `tsconfig` (Absent is not 0);
- a `switch` that names every member, until `tsconfig`;
- a `catch` that hides a refusal in `lib/`, and the wording of an error a lifter
  reads (A catch hides nothing from the lifter);
- which of the two stores holds a piece of state (`docs/STATE_STANDARDS.md`);
- the `key` advice for resetting state (Derive state during render, `docs/STATE_STANDARDS.md`);
- filters staying in sync with the entity, beyond the facet coverage test;
- action consistency rules 1, 2, 3, 4, 7 and 8 (wording and order of actions);
- direct imports of domain sheets (Sheets and dialogs, rule 1);
- the timestamp copies, and the rest of Single-owner formatting
  (One owner per derived value, `docs/DISPLAY_STANDARDS.md`);
- deep modules (beyond test-only `lib/` exports), and design for testability (`docs/INTERFACE_STANDARDS.md`);
- the first bullet of Session performance (`docs/INTERFACE_STANDARDS.md`);
- a change that departs from an ADR adds a dated amendment (Comments), and the
  rest of the Comments rule beyond ticket ids;
- "name the bug" for a test (Testing).

## What runs, and what is still to build

| Tool | Runs today | To add |
|---|---|---|
| Vitest guard tests, in `npm test` | `purity.test.js`, `import-cycles.test.js`, `design-tokens.test.js`, `design-lint.test.js`, `env.test.js`, `eslint-store-selectors.test.mjs`, `eslint-test-rules.test.mjs`, `i18n-lint.test.js`, `sheets/dialog-names.test.jsx`, `components/Modals.interaction.test.jsx` (focus trap, hidden controls, Escape, drag), `docs.test.js`, `platform-no-store.test.js`, `catalogue-reads.test.js` (the Catalogue is read through `useCatalogue()` or `catalogueOfProfile()`, never `catalogueOf` in app code), `catalogue-facets.test.js` (every built-in exercise's muscles are filter options), `platform/storage.test.js` (the 800ms debounce), `comments.test.js`, `effect-types.test.js`, the `warmArt` test (`App.warm-art.test.jsx`), the `flush()` test (`store/useStore.flush.test.jsx`), the save round-trip tests (`sheets/exercise-config.test.jsx`, `views/RoutineEdit.test.jsx`), `lib/profile/profile-keys.test.js` | |
| ESLint 10, `npm run lint` after the oxlint ratchet (CI only) | `react-hooks/set-state-in-effect`, `react-hooks/no-deriving-state-in-effects`, `react-hooks/set-state-in-render`, `react-hooks/immutability`, `react-hooks/preserve-manual-memoization`, `react-hooks/globals`, all at error, 0 hits. `static-components` (<!-- ratchet: eslint-suppressions.json#react-hooks/static-components -->9 hits in 2 files<!-- /ratchet -->) and `purity` (<!-- ratchet: eslint-suppressions.json#react-hooks/purity -->4 hits in 3 files<!-- /ratchet -->), at error with `frontend/eslint-suppressions.json`. `react-hooks/todo` stays off. `no-restricted-syntax` selectors, one table in `frontend/eslint.config.js`: One-owner (`LB_TO_KG` and the `2.2046` and `0.4535` literals at 0 suppressions, inline `Math.round(x * 10) / 10`, `(getDay() + 6) % 7`, `\|\| 'kg'`), `% 60`, local dates (including hand-padded day keys), store selectors, assignments to `.active` and `.routines` outside `lib/`, `store/` and tests (including computed access), writes to `.workouts` in `lib/` and `store/` outside `LOG_WRITERS`, imports of `src/test/` from app code (`NO_TEST_HELPERS`), `locked` sheets outside `LOCKED_SHEETS`, the `lib/` clock, `import.meta.env` and `process.env`, the CommonJS shim, and `vi.mock`/`vi.doMock` scope, snapshots, and `lib/active-*` internal imports in tests. `noInlineConfig`, with `--max-warnings 0`, so no disable comment hides a hit. Ratchets: `frontend/eslint-suppressions.json` for counts, and `frontend/eslint-selector-suppressions.json` for the selector message of each suppressed `no-restricted-syntax` hit — `check-eslint-selectors.mjs` runs in `npm run lint` with its fixture | nothing |
| oxlint, ratchet in the pre-commit hook and in `npm run lint` (CI) | `correctness` category (with the `no-unused-vars` carve-out: ESLint's old options, 0 hits, no baseline entry), `react/rules-of-hooks`, `react/exhaustive-deps`, `complexity`, restricted globals and properties (including `Date.now` in `lib/`), `unicorn/no-array-sort`, `unicorn/no-array-reverse`, `react/no-array-index-key`, `jsx-a11y/click-events-have-key-events`, `jsx-a11y/no-static-element-interactions`, `jsx-a11y/prefer-tag-over-role`, `jsx-a11y/no-autofocus`, all at error. `frontend/.oxlintrc.tests.json` adds the `jest` rules `expect-expect`, `no-conditional-expect`, `no-focused-tests`, `no-disabled-tests` and `no-identical-title` on test files, 0 hits. Ratchet: `frontend/lint-baseline.json`, checked by `scripts/check-lint-baseline.mjs` with its failing fixture in `npm test` | nothing |
| tsc | `frontend/tsconfig.json` (`strict`, `allowJs`, `checkJs` over app code), `npm run typecheck` in the hook and CI. Ratchet: `frontend/tsc-baseline.json`, checked by `frontend/scripts/check-tsc-baseline.mjs` with its failing fixture in `npm test`. `check-ts-comments.mjs` (fixture: `check-ts-comments.test.mjs`) fails `@ts-ignore` and `@ts-nocheck` in every source file. `tsconfig.scripts.json` (strict) and `tsconfig.tests.json` (shapes only) feed the same ratchet | `noImplicitAny` and `strictNullChecks` in tests (last) |
| oxlint type-aware (`oxlint-tsgolint`, `--type-aware` in the same ratchet) | `typescript/no-floating-promises` (<!-- ratchet: lint-baseline.json#typescript/no-floating-promises -->8 hits in 6 files<!-- /ratchet -->) and `no-misused-promises` (<!-- ratchet: lint-baseline.json#typescript/no-misused-promises -->10 hits in 9 files<!-- /ratchet -->) at error with `frontend/lint-baseline.json`; `only-throw-error`, `switch-exhaustiveness-check`, `no-explicit-any`, `no-non-null-assertion`, `ban-ts-comment` at error, 0 hits; `no-unsafe-type-assertion` on `lib/`, `platform/`, `store/`, `components/`, `sheets/`, `views/`, `App.tsx` and `main.tsx` (<!-- ratchet: lint-baseline.json#typescript/no-unsafe-type-assertion -->46 hits in 21 files<!-- /ratchet -->) and the five other `no-unsafe-*` rules (`argument`, `assignment`, `call`, `member-access`, `return`) on `lib/`, `platform/`, `store/`, `components/`, `sheets/`, `views/`, `App.tsx` and `main.tsx` without tests, with their recorded hits. Failing fixtures: `check-lint-baseline.test.mjs` with a floating promise, `typescript-files.test.mjs` with a cast and a new `any` | `no-unsafe-*` in tests and `scripts/`, `no-unnecessary-condition` and branded `Kg` / `Lb` types (deferred until typedefs exist) |
| `frontend/scripts/check-app-javascript.mjs`, in `npm run typecheck` | New JavaScript in the app code, with its failing fixture `check-app-javascript.test.mjs`. Allowlist: `frontend/app-javascript-allowlist.json` | nothing |
| `frontend/scripts/check-frontend-state.mjs`, in `npm test` | The `use-state` cap, with its failing fixture. Ratchet: `frontend/frontend-state-allowlist.json` | nothing |
| `frontend/scripts/check-test-only-exports.mjs`, in `npm run lint` | Test-only `lib/` and `platform/` module exports (<!-- ratchet: test-only-exports-baseline.json#* -->9 hits in 8 files<!-- /ratchet -->), with its failing fixture `check-test-only-exports.test.mjs`. Ratchet: `frontend/test-only-exports-baseline.json` | public object/type properties and sibling-module-only exports |
| `frontend/scripts/check-session-names.mjs`, in `npm run lint` | Identifiers using "session" outside a GLOSSARY term that contains it, with its failing fixture `check-session-names.test.mjs`. Ratchet: `frontend/session-names-baseline.json` | renaming the existing hits (a later ticket); string literals and comments |
| Knip, `npm run lint:unused` in `npm run lint` and the hook | Unused JavaScript and TypeScript files and unused dependencies in `frontend/`, configured in `frontend/knip.json`, with its failing fixture `knip.test.mjs`. Ratchet: `frontend/.knip-suppressions.json` | unused CSS, JSON and Python files; a component, view, sheet or store file only its own test imports; imports of packages missing from `package.json` |
| Babel and CI | `babel-plugin-react-compiler` (done, #122), `@babel/core` pinned to 7.x with `scripts/compiler-coverage.test.mjs` guarding against silent compiler skips, `npm run test:fatigue-probe`, `npm run build`, and the `React Doctor` floor (`frontend/react-doctor-floor.json`, checked by `frontend/scripts/check-react-doctor-floor.mjs` with its failing fixture in `npm test`) | |
| Doc count claims | `CODING_STANDARDS.md` and the `docs/*_STANDARDS.md` it points to: `<!-- ratchet: source#key -->` claims checked against the named ratchet JSON by `frontend/scripts/check-doc-counts.mjs` in `npm test`, refreshed by `npm run doc-counts:baseline`, with failing fixture `check-doc-counts.test.mjs` | nothing |
| Doc paths | Markdown links and backticked `frontend/`, `docs/`, `.github/` and `.githooks/` paths in this file and the `docs/*_STANDARDS.md` files, checked by `frontend/scripts/check-doc-paths.mjs` in `npm test`, with failing fixture `check-doc-paths.test.mjs` | nothing |

`npm run test:fatigue-probe` stays out of `npm test` on purpose: the workflow
says it is too slow for the unit suite.

**Build order**, cheapest and highest value first:

1. The six zero-hit `react-hooks` compiler rules are on at error, and
   `static-components` and `purity` are on at
   error with `frontend/eslint-suppressions.json`. Fix the small real hits
   first: 4 bare store reads, 1 selector `[]`, 1 UTC day key, the `LB_TO_KG` copies.
2. The ESLint `no-restricted-syntax` selector table with its allowlists runs.
3. oxlint, `frontend/lint-baseline.json` and its failing fixture already run
   `complexity`, restricted globals and properties, `exhaustive-deps`,
   `unicorn/no-array-sort`, `unicorn/no-array-reverse`, `react/no-array-index-key`
   and the `jsx-a11y` rules named under "Lists keep stable keys". What this step
   adds, the `Date.now` override for `lib/`, is on too. ESLint has left the
   pre-commit hook: the hook runs the oxlint ratchet, and ESLint (about 19 s
   with the compiler rules) runs in CI. The `use-state` cap stays in its own row.
4. `tsconfig.json`, `npm run typecheck` and `frontend/tsc-baseline.json` run in
   the hook and CI; the JSDoc `@typedef`s are in and oxlint's type-aware rows are on.
5. The guard tests still to add.
6. The app code is `.ts` and `.tsx`, and new JavaScript in it fails. Tests are next.
7. `babel-plugin-react-compiler` (done, #122).
8. React Doctor is on as its own CI step named `React Doctor`, with
   `frontend/react-doctor-floor.json` (see its rule above).
