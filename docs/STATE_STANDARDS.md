# Front-end state standards

Part of the coding standards: the opening of [`CODING_STANDARDS.md`](../CODING_STANDARDS.md) says how to read a rule (**Runs**, **To add**, **Judgement call, no tooth**) and lists the tools.


Sky uses two dedicated stores:
1. **Persistent state (`frontend/src/store/useStore.ts`)**: Single source of
   truth for persistent profile `S`. Every change is a command: `act(command)`
   for the Active workout, `actRoutine(command)` for Routines and
   `actProfile(command)` for everything else. The store runs it on an Immer draft
   (`produce`), and unless the command is refused stamps `_ts` and persists the
   result ([ADR 0026](./adr/0026-update-copies-only-what-changed.md),
   [ADR 0057](./adr/0057-screens-change-the-profile-through-commands.md)).
   Only `lib/` and `store/` assign `.active` or `.routines`; a view or sheet
   sends a command instead. **Runs:** oxlint
   `sky/patterns` fails such an assignment anywhere in `src/` outside
   `lib/`, `store/` and tests, including computed access; fixture in
   `frontend/scripts/lint-patterns.test.mjs`. **Why:**
   `discard` in `frontend/src/components/ErrorBoundary.tsx` drops a crashed workout
   through `act`, not a direct write.
   Tests set up a Profile with `seedProfile` from `frontend/src/test/`.
   **Runs:** `sky/patterns` fails app code that imports from
   `src/test/`; same fixture file.
2. **Ephemeral UI state (`frontend/src/store/useUI.ts`)**: Ephemeral sheets stack,
   toast queue, and countdown timers. `useUI` never imports `useStore`.

**Judgement call, no tooth:** the split of what lives in which store. The
subscription rules for both are under "The state caps".

### Render stays pure: the React Compiler rules

Write components the React Compiler can compile: read no ref and call no impure
function (`Date.now()`, `Math.random()`) in render, define no component inside a
component, set no state during render or synchronously in an effect, and derive
no state from props in an effect. Keep a dynamic `import()` out of a component
or hook (`App.tsx` and `components/BodyMap.tsx` hold theirs in a module-level
function): the compiler refuses a function that holds one. `react/todo`
stays off for that reason.

**Why:** NumberField in `components/ui.tsx` wrote a ref in render, and a render
React discarded dropped the lifter's half-typed draft (#135, fixed).
`sheets/session.tsx` read a ref in render (fixed). `RecapSheet` in `sheets/history.tsx` defines
`MetricRow` in render, so it remounts every render and would lose any state.
`BackupNotes` in `views/Settings.tsx` calls `Date.now()` in render.
**Runs:** oxlint, its own React Compiler rules in `frontend/.oxlintrc.patterns.json`, at error with no hits:
`react/set-state-in-effect`, `react/no-deriving-state-in-effects`,
`react/set-state-in-render`, `react/immutability`,
`react/preserve-manual-memoization`, `react/globals`. At error with
`frontend/lint-baseline.json`: `static-components` (<!-- ratchet: lint-baseline.json#react/static-components -->4 hits in 1 files<!-- /ratchet -->) and
`purity` (<!-- ratchet: lint-baseline.json#react/purity -->4 hits in 3 files<!-- /ratchet -->); `refs` and `memo-dependencies` have no hits left (#122).
**Runs:** `babel-plugin-react-compiler` through `@rolldown/plugin-babel` and
`reactCompilerPreset` in `frontend/vite.config.js`, so `vite build` and Vitest
both compile components (`src/lib/` and test files are excluded). It does not
wait for the state ratchets below; the two are independent. `@babel/core` stays
on 7.x: 8.1.3 silently drops memoization for every function with destructured
default props (18 functions, most of them in `components/ui.tsx`), while
7.29.13 compiles them. `scripts/compiler-coverage.test.mjs` transforms such a
component with the same plugin and fails if the compiler output loses its
`react/compiler-runtime` memoization. oxlint's own
`react/*` copies of these rules stay off. The compiler hoists a property read
out of a closure, so guard one that can run on a null (`g?.front` in
`components/BodyMap.tsx`).

### React Doctor: a score floor that only rises

The `React Doctor` CI step fails when the score falls below the number in
`frontend/react-doctor-floor.json`. The floor may only rise: a change that raises
the score also raises the file. A finding counts only after a reviewer confirms
it is real. A confirmed finding becomes a rule in this file with a named check.
Exception: none.

**Why:** in the first probe the score was 54, and three of its "errors"
(in `App.tsx`, `components/Modals.tsx` and `sheets/volume.tsx`) were false
positives; only the ref in `components/ui.tsx` was real.
**Runs:** the `React Doctor` step in `.github/workflows/test.yml` calls
`frontend/scripts/check-react-doctor-floor.mjs` against
`frontend/react-doctor-floor.json` (`{ "score": <!-- ratchet: react-doctor-floor.json#score -->63<!-- /ratchet --> }`), with
`frontend/doctor.config.mjs` excluding `scripts/` and tests, disabling
`.oxlintrc.json` adoption (already covered by `npm run lint`), and ignoring
`react-doctor/no-json-parse-stringify-clone` and
`react-doctor/only-export-components`. The `react-hooks-js/static-components` and
`react-hooks-js/purity` hits are baselined in `frontend/lint-baseline.json`
and ratcheted by `npm run lint`; React Doctor cannot see that baseline, so it
ignores them too once the Babel plugin is on. `check-react-doctor-floor.test.mjs` in
`npm test` holds the failing fixture for a score below the floor. Confirming each
finding is a judgement call, no tooth.

### The state caps

1. **`use-state <= 4` per file.** Past four independent toggles, the state belongs
   in a pure function or the store. Exception: the two files already over the bar
   (below), whose counts may only fall.
2. **Set no state in an effect.** Covered by `react/set-state-in-effect`
   above, not by a count.
3. **Subscribe to a slice, never the whole store.** `useStore(s => s.S.unit)`, and
   `useStore(s => s.actProfile)` for an action. Exception: none. A selector returns no
   fresh `[]` or `{}` (zustand 5 compares by reference, so a new array each call
   loops the render): hoist `const EMPTY = []` or use `useShallow`.

**Why:** `App.tsx`, `views/Settings.tsx`, `components/Modals.tsx` and
`components/RestTimer.tsx` called `useStore()` or `useUI()` bare (fixed in #114),
and `views/Workout.tsx` returned a new `[]` from a selector when no workout was
active, which looped the render (#136, fixed).
**Runs:** `use-state` is checked by `frontend/scripts/check-frontend-state.mjs`,
run from `npm test` (`check-frontend-state.test.mjs`, with a failing fixture),
with shrink-only counts in `frontend/frontend-state-allowlist.json`:

- `frontend/src/sheets/custom-exercise.tsx`: <!-- ratchet: frontend-state-allowlist.json#src/sheets/custom-exercise.tsx -->5<!-- /ratchet -->
- `frontend/src/views/Stats.tsx`: <!-- ratchet: frontend-state-allowlist.json#src/views/Stats.tsx -->5 hits<!-- /ratchet -->

A file at 4 passes. A new file over 4 fails, and so does an allowlist count above
the real count or an entry at or under 4 (drop it).
The two subscription rules are oxlint `sky/patterns` selectors in
`frontend/lint-rules/patterns.mjs`, with a failing fixture per selector in
`frontend/scripts/lint-patterns.test.mjs`, at error with 0 hits:
`CallExpression[callee.name=/^use(Store|UI)$/][arguments.length=0]` and
`CallExpression[callee.name=/^use(Store|UI)$/] > ArrowFunctionExpression > :matches(ObjectExpression, ArrayExpression, LogicalExpression[right.type=/^(Array|Object)Expression$/])`.

### Derive state during render; no prop-mirroring

Never copy store state or props into `useState` to sync them with `useEffect`.
If a value can be computed from `S` or props, compute it inline during render
(`useMemo` for expensive aggregations). When a component must reset its state on
an entity change, pass a `key` prop (`key={exercise.id}`) instead of writing
synchronization effects. Exception: an editable draft seeded once from the store
and committed on blur (`sheets/profile.tsx`).

**Runs:** `react/no-deriving-state-in-effects` and
`react/set-state-in-render`. The `key` advice is a judgement call, no tooth.

### Effects that start a timer, listener or observer return their cleanup

`exhaustive-deps` is an error with a baseline: an effect names every value it reads, and a dependency
list holds no expression such as `[!!on]` (name it first: `const active = !!on`).
Exception: none.

**Why:** `App.tsx` and `views/RoutineEdit.tsx` still hide a value behind
`[!!S.active]` and `[!!r]`. A stale value read in a timer has shipped twice:
muting during a rest did not silence it, and the week streak went stale.
**Runs:** oxlint `react/exhaustive-deps` at error. Its <!-- ratchet: lint-baseline.json#react-hooks/exhaustive-deps -->9 hits in 4 files<!-- /ratchet --> sit in `frontend/lint-baseline.json` and may only fall.

### Lists keep stable keys; interactive elements are real elements

Do not use an array index as the `key` of a row that holds state or can be
reordered or edited; give the row an id. Use a `<button>` or `<a>` for anything
clickable, or add `role`, `tabIndex` and a key handler. Exception: a static
display list (barbell plates, instruction steps) may key by index.

**Why:** The set rows in `SetsSheet` (`sheets/workout-sheets.tsx`) key on `s.id`,
and the Routine rows in `views/RoutineEdit.tsx` key on `rowId`, so a
row keeps what the lifter typed when the list shifts. Clickable `div` rows ship
without a keyboard path; the a11y hit list is the count.
**Runs:** oxlint `react/no-array-index-key` at error. Its <!-- ratchet: lint-baseline.json#react/no-array-index-key -->10 hits in 7 files<!-- /ratchet --> sit in `frontend/lint-baseline.json` and may only fall.
**Runs:** oxlint `jsx-a11y/click-events-have-key-events`,
`jsx-a11y/no-static-element-interactions`, `jsx-a11y/prefer-tag-over-role` and
`jsx-a11y/no-autofocus` (<!-- ratchet: lint-baseline.json#jsx-a11y/* -->19 hits in 13 files<!-- /ratchet -->), in
`frontend/lint-baseline.json`.

### Sort a copy, never the state

Use `toSorted()` and `toReversed()`, or copy first (`[...a].sort()`). Immer
freezes state, so an in-place `sort` or `reverse` on it throws or corrupts a
selector. Exception: an array built in the same function.

**Why:** an in-place sort is safe only on a fresh array, as in `sortWorkouts`
(`lib/profile/workouts.ts`), which sorts the result of its own `map`.
**Runs:** oxlint `unicorn/no-array-sort` and `unicorn/no-array-reverse` at error.
<!-- ratchet: lint-baseline.json#unicorn/no-array-sort -->14 hits in 9 files<!-- /ratchet --> and
<!-- ratchet: lint-baseline.json#unicorn/no-array-reverse -->4 hits in 3 files<!-- /ratchet --> sit in `frontend/lint-baseline.json` and may
only fall. None were autofixed.
