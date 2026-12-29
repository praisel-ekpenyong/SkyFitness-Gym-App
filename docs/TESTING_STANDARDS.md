# Testing standards

For the code reviewer, not the implementer.

The worked examples behind the testing rules in
[`CODING_STANDARDS.md`](../CODING_STANDARDS.md). Read those two rules first —
behaviour through public interfaces, and mocking at system boundaries only.
Everything here is how they look in Sky.

Run the suite from `frontend/` with `npm test` (`vitest run`).

## What earns a test its place

A test must be able to fail for a plausible bug in behaviour a lifter or a
caller observes.

Worth a test:

- A training rule: progression, a prescription, what counts as a hard set,
  what a unit switch converts.
- A parser or serialiser: CSV import, a shared plan, `admit` filling a
  missing field and refusing a newer Profile.
- Data integrity: warm-ups staying out of tonnage and estimated 1RM, a
  finished Workout keeping the unit it was logged in, a copy that does not
  share the Routine's object.
- A regression for a real bug. A test that arrived with a fix stays.
- A guard: `purity.test.js`, `import-cycles.test.js`.

Not worth a test:

- **Tautologies.** A mock returning what it was told. A restated constant,
  default, or lookup table. A snapshot of static markup.
- **Implementation details.** Call counts, call order, private helpers or
  internal state shape. Anything that breaks on a harmless refactor.
- **Near-duplicates.** The same rule at the same seam with another literal,
  unless the literal is a boundary (0, the rep cap, an empty Profile).
- **Glue.** A pass-through, a one-line mapping. Test what it delegates to.
- **Someone else's code.** That React renders, that immer freezes, that
  Vitest mocks.

Prefer one test at the right seam over the same rule re-checked through the
view, the store, and the lib function.

## The seam

| Behaviour | Test it through |
|---|---|
| Training rules, prescriptions, history | The pure function in `lib/`, Profile in, value out |
| Changing the Active workout | `act(S, command)` and `activeWorkoutView` |
| Changing a Routine | `actRoutine(S, command)` and `routineView` in `lib/routines.ts` |
| What a command asks the UI to do | The `effects` array on `act`'s result |
| A Profile entering the app | `admit` |
| Stats, catalogue search | `selectStatsOverview` / `queryCatalogue` |
| Wiring a click or a key to a command | A view test, one per behaviour |
| Storage, sound, the wake lock | `platform/`, with the browser API faked at that edge |

`lib/active-*` is inside `act`. A test that imports a helper from those files
to check a rule `act` already exposes is testing the implementation. Drive
`act`, then read the Profile and the effects.

The store's `act` is the place that runs effects. Test that runner when the
question is "did the timer start" or "did a hold finish through `send`".
Don't re-test the prescription there.

## Component tests

Most UI changes need no component test. The rule belongs in `lib/`; the test
belongs beside it. Write a component test only for:

- **The wiring** between what the lifter does and the command or callback
  that fires: which control logs a set, which one discards.
- **Browser-only behaviour** that a function cannot reproduce: focus, a dialog's
  dismiss, a timer ticking on screen.

Act like a lifter. Find elements by role, label, or text. Assert what they
see, or the command that was sent. No snapshots, no class names, no reaching
into hooks for state the screen does not show.

Query with `@testing-library/react`: `within(container).getByRole('button',
{ name: 'Add note' })`, `getByText`, `fireEvent`. When a control has no
accessible name to find it by, give it a real `aria-label` or role in the
component first. A state shown only by a class (the Finish key's `done`) may be
asserted by that class, with the reason in the assertion message. Not the
tag, the nesting, or the icon.

One component test per behaviour, not one per component. If the behaviour can
move into a function, move it and delete the component test.

## Good tests

Integration-style tests that exercise real code through the public function.
They describe what the system does, not _how_.

```javascript
it('freezes a copy of each Routine exercise as the Entry target', () => {
  const S = blankProfile()
  S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }]
  act(S, { type: 'begin', routineId: 'r1', bw: 80 })
  expect(S.active.entries[0].target).toEqual({ id: '0025', sets: 3, reps: 8, weight: 50 })
  expect(S.active.entries[0].target).not.toBe(S.routines[0].ex[0])
})
```

- The caller cares: editing the Routine later must not rewrite the workout
  already in progress.
- Only `act` and the Profile are used.
- The internals of `createActiveWorkout` can change and this test stays green.
- One situation, one outcome.

A second one, for an effect. `own` is a Profile whose active Entry target has
`rest: 180`. `tick` logs that set through `act` and returns the `rest:start`
effect:

```javascript
const tick = (S, entry, set) =>
  act(S, { type: 'toggle', entry, set }).effects.find(e => e.type === 'rest:start')

it('rests for the exercise\'s own duration when the set is logged', () => {
  expect(tick(own, 0, 0)).toEqual({ type: 'rest:start', sec: 180 })
})
```

The bug it catches: the logged set rests for the Profile's `restSec` and
ignores the exercise's `rest`.

## Bad tests

```javascript
// BAD: mocks our own module and checks HOW, not WHAT
it('toggle calls playSetComplete', () => {
  const play = vi.spyOn(sound, 'playSetComplete')
  toggleActiveSet(S, 0, 0)
  expect(play).toHaveBeenCalled()
})

// BAD: the function is the spec — the test restates a one-line map
it('effect type rest:start is rest:start', () => {
  expect(effect('rest:start').type).toBe('rest:start')
})
```

Red flags:

- Mocking our own modules, classes, or helpers.
- Testing private methods
- Asserting on call counts or call order inside the boundary.
- Test breaks when refactoring without behavior change
- Test name describes HOW not WHAT
- Verifying by reaching past the interface: reading a private field, or a
  structure no caller sees.
- A **seam leak**: a function exported only so a test can import it. Test it
  through the interface (`act`, the `lib/` function a caller uses), or move the
  behaviour behind one.
- Testing a trivial function (one-liner, simple mapping, string concatenation) where the test just mirrors the code — these tests add no confidence and break on any refactor
- A view test that mocks `act` and checks the mock was called with a
  hand-built argument, when `act` itself is where the rule lives. Test `act`.
  Leave the view test for the wiring.
- A test that runs `git` without `cwd` set to the repo root. The pre-commit
  hook (`.githooks/pre-commit`) runs Vitest from `frontend/` with
  `GIT_DIR` set, so git takes the working directory as the top and
  `git ls-files` prints paths from the root. The test passes alone and fails
  on commit. **Runs:** oxlint `sky/patterns` (`GIT_CWD_SYNTAX` in `frontend/lint-rules/patterns.mjs`).

## Mocking at a boundary

Fake the thing we do not own:

- `localStorage`, IndexedDB, and the Capacitor filesystem, in `platform/`
  tests.
- `AudioContext`, `navigator.vibrate`, the wake lock.
- The clock, when the rule depends on "now". Pass `now` in. Don't
  `vi.setSystemTime` inside a pure function that should have taken the time
  as an argument.
- Network, if a test ever has to touch it. The app has no API.

A fake keeps the real API's failure modes and starting state: an `AudioContext`
starts suspended, and `localStorage` throws on quota (`platform/storage.test.js`).
A fake that always succeeds leaves the test unable to fail for the bug the browser
produces.

An injected test clock is a **local** timestamp (`new Date(2026, 6, 1, 12).getTime()`),
not `Date.UTC(...)`: day keys derived from it must not shift with the runner's
timezone. CI re-runs `stats-selectors.test.js` at UTC+14 for this reason.

Do not fake `act`, `admit`, progression, or the catalogue to test a caller
that is supposed to use them. A real Profile fixture is shorter than a mock
and fails when the rule changes.

Prefer a small function you can replace at the edge (`playSetComplete(enabled)`)
over a generic browser wrapper with conditional branches in the test setup.

## TDD workflow: vertical slices

Write one test, make it pass, then write the next. Writing every test first
produces tests that verify _imagined_ behavior and are insensitive to real
changes.

```
RED→GREEN: test1→impl1
RED→GREEN: test2→impl2
RED→GREEN: test3→impl3
```

Each test responds to what you learned from the previous cycle. Get to GREEN
before you refactor.

## Teeth

The judgement rules ("name the bug", "one seam") are how a review rejects a
test. Several of them are mechanical.

**Runs:** the seams this doc names are where the existing suite already
asserts. `lib/active-workout.test.js` imports `act` and `activeWorkoutView` from
`active-workout.ts`, not the files under `lib/active-*`. oxlint
`sky/patterns` (`noActiveInternalImports` in `frontend/lint-rules/patterns.mjs`,
fixture in `frontend/scripts/lint-patterns.test.mjs`) fails any test import
from `lib/active-*` (`active-act.ts`, `active-finish.ts`, `active-session.ts`,
`active-sets.ts`, `active-toggle.ts`) (0 hits).

**Runs:** oxlint `sky/patterns` (`noTestSnapshots` in
`frontend/lint-rules/patterns.mjs`, fixture in
`frontend/scripts/lint-patterns.test.mjs`) fails Vitest snapshot matchers
(`toMatchSnapshot`, `toMatchInlineSnapshot`, `toMatchFileSnapshot`,
`toThrowErrorMatchingSnapshot`, `toThrowErrorMatchingInlineSnapshot`) in tests
(0 hits).

**Runs:** oxlint `sky/patterns` in test files (`noOwnModuleMock` in
`frontend/lint-rules/patterns.mjs`, pinned with `vi.mock('./x.js')` and
`vi.doMock('./x.js')` in `frontend/scripts/lint-patterns.test.mjs`) fails `vi.mock`
and `vi.doMock` of a relative path unless the path is inside `platform/`:
`CallExpression[callee.object.name='vi'][callee.property.name=/^(mock|doMock)$/][arguments.0.value=/^\.(?!.*platform\x2F)/]`
(`\x2F` is a slash: an esquery regex cannot contain one). The lookahead lets
any path through `platform/` pass, so the exemption is in the selector, not in
prose. Mocking
`platform/sound.ts`, `localStorage`, and Capacitor stays legal: those are the
boundary. The rule is wider than `lib/` and `store/`: it covers every module of our own, components and sheets included. No test mocks one, so there is no baseline to hide behind: a new test that does fails.

**Runs:** oxlint `sky/patterns` on `src/**/*.test.jsx` (`noCssQueryInUiTests` in
`frontend/lint-rules/patterns.mjs`, fixture in `frontend/scripts/lint-patterns.test.mjs`)
fails `querySelector`, `querySelectorAll`, `closest` and `matches` with a class, id or
class-attribute anywhere in the selector, in a plain or template string (<!-- ratchet: lint-baseline.json#Find elements by role, label or text, not by CSS class or id. Give the control an aria-label or role in the component first. -->80 hits in 19 files<!-- /ratchet -->), and `toHaveClass`, `classList`, `className`
and `getAttribute('class')` (<!-- ratchet: lint-baseline.json#Do not assert on a CSS class. Assert what the lifter sees; a state shown only by a class gets the reason in the assertion message. -->11 hits in 5 files<!-- /ratchet -->). A tag or a role attribute selector passes, and so does a
selector built outside the call, which a reviewer has to catch. Those hits are baselined in
`frontend/lint-baseline.json` and only shrink; a new test that queries by
class fails. The fix is the one the section above gives: query by role, label or text,
adding an `aria-label` or role to the component first.

**Runs:** `sky/patterns` hits are recorded by message, not only by rule, so a file
cannot swap one recorded pattern for a bare `useStore()` and stay green: the swap
fails as a new hit and a stale entry. Fixture: `frontend/scripts/check-lint-baseline.test.mjs`.

**Runs, with the rule in `CODING_STANDARDS.md`:** a round-trip test per saving
control ("Default decides") in `sheets/exercise-config.test.jsx` and
`views/RoutineEdit.test.jsx`.

**Runs:** oxlint with `frontend/.oxlintrc.tests.json` fails a test
with no assertion (`expect-expect`; `expect` and the `close` and `drainNative`
helpers count), an assertion a branch can skip (`no-conditional-expect`), a
focused or disabled test, and two tests with one title. It also holds test files to
oxlint's `correctness` rules, such as an unused variable, a key set
twice, or an `expect` with no matcher. It runs in the same
ratchet as app code (`npm run lint`, the pre-commit hook), at 0 hits. Fixture:
`frontend/scripts/check-lint-baseline.test.mjs`, which copies the real config.

**Runs:** the closed effect and command sets
(`frontend/src/effect-types.test.js`).

**Runs, with the rule in `CODING_STANDARDS.md`:** a test that walks `DEF`
against `PROFILE_CLEAN` (`frontend/src/lib/profile/profile-keys.test.js`).

**Judgement call, no tooth:** "name the bug", the seam table, and whether a
test is a tautology.

## Browser journeys

The journeys in `frontend/scripts/verify/journeys/` drive the built app by the
names on its buttons and sheets, so a renamed label breaks the ones that use it.

**Check:** the CI job `journeys` runs all of them on every pull request and every
push to `main`. A new file in that folder joins the run by itself. When the job
fails, its log names the journey and the reason, and the run keeps the
screenshots, ARIA snapshots and `run.json` as the `journeys-evidence` artifact.

**The service worker is blocked** in a journey. One that tests the worker exports
`serviceWorkers = 'allow'`.

**Run them locally**, from `frontend/`: `npm run verify -- all` builds the app and
runs every journey. For one journey, use `npm run verify -- launch`, then
`node scripts/verify/drive.mjs scripts/verify/journeys/<name>.mjs`.

**Exercise photos are stand-ins.** `drive.mjs` answers every photo request with a
grey square, so a fault at the image server cannot fail a journey. No journey
proves that the real photos load. A request the service worker makes is not
answered this way.

**A journey that fails only sometimes** is fixed at its cause. Do not skip it or
retry it until it passes.

## Mutation testing

Stryker changes the source one small way at a time (a `<` becomes `<=`, a
condition becomes `true`) and reruns the tests. A mutant a test fails on is
killed; one that every test passes on survived, which means no test would
notice that bug. The mutation score is killed mutants over all mutants. It
measures what the tests check, not how many lines they run.

**Run a layer:** `npm run mutate:lib`, `mutate:views`, `mutate:sheets`,
`mutate:components` or `mutate:platform` (platform, store and the root files),
from `frontend/`. One layer takes one to five hours.

**Run one file:** `npm run mutate:lib -- --mutate src/lib/progression.ts`. This
is the proof a mutation-testing PR gives.

**When:** a PR that changes training logic (`lib/`) or how data is saved
(`store/`, `platform/storage.ts`) runs Stryker on the lines it changes:
`--mutate src/lib/progression.ts:<first>-<last>`. Other PRs do not need it.

Configs are in `frontend/stryker/`: `base.mjs` holds the shared settings and
the never-mutated list (each entry has its reason), and one `<layer>.config.mjs`
per layer. Reports and the incremental file go to the gitignored
`frontend/.stryker/<layer>/`, so a rerun only tests what changed. Each layer has
its own temp folder, so two layers can run at once.

**Rules:**

- Kill every survivor with a test, delete the code if it is dead, or explain it
  in the PR.
- No `// Stryker disable` comments.
- The lib layer runs against the lib tests only (`src/lib/**/*.test.js`), so lib
  logic is covered by its own tests, not by view tests that happen to reach it.
- The scanner tests that read source text are left out of every run, because
  Stryker instruments the text they check.

**Not in CI, on purpose:** a layer takes too long to gate a PR. It is a tool you
rerun, not a check.
