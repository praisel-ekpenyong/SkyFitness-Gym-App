# Screens change the Profile only through commands

Status: Accepted and implemented, 2026-12-23 (#560). Extends [ADR 0026](./0026-update-copies-only-what-changed.md), [ADR 0027](./0027-admit-is-the-single-way-a-profile-comes-in.md), [ADR 0030](./0030-routine-domain-behind-act-routine.md) and [ADR 0045](./0045-active-workout-pins-and-command-contract.md).

## Context

The Active workout changes through `act` and Routines through `actRoutine`. Everything else goes through the store's `update(mut)`: 35 call sites in 13 screen files hand it a function that edits the Profile draft. Nothing in the store checks what they write, so a bad value stays in the Profile until the next load cleans it. Seven fields (`effort`, `gifSize`, `targetW`, `body`, `sound`, `keepAwake`, `lastExport`) have no rule even at load.

## Decision

1. **One more command function.** `actProfile(command)` takes every Profile change that is neither an Active workout nor a Routine command. It is pure over the Profile draft and calls the existing domain functions in `lib/`. `update` leaves the store's interface, for tests too; tests set up data through a helper.
2. **Simple fields share one command.** `setField` accepts a closed, typed list: rest duration, keep awake, sound, effort, theme, body diagram, accent, GIF size, display name, sex, birth year, goal weight and last export. A change that touches more than its own field, such as `switchUnit`, has its own command.
3. **A command checks what it writes, with the rules loading uses.** The field rules and row predicates have one home, shared by both. A command does not run `normalizeState` over the whole Profile.
4. **Loading repairs, a command refuses.** At load a bad field becomes its default and a bad row is dropped. A command given a bad value, or naming something that no longer exists, returns `ok: false`. The Profile keeps its identity and its `_ts`, and nothing is saved. This holds for `act`, `actRoutine` and `actProfile`.
5. **An import drops bad rows, not the file.** The check runs when the file is read, so the preview and the result agree.
6. **The development check covers all three command functions.** `assertProfileInvariants` runs after each in dev and test builds, and is left out of the production build.

## Considered options

- **Run `normalizeState` on every write.** Rejected: it gives `workouts` a new array each time, which throws away the identity-keyed Best, Records and Estimated 1RM caches that ADR 0026 protects. It took about 13 ms per write for 1,000 Workouts on a desktop, and a phone is slower.
- **Repair a bad value in a command, as loading does.** Rejected: an old file has to load, but a live tap would record something the lifter did not choose.
- **One store method per change.** Rejected for the reason ADR 0023 gave: the interface stays as wide as the list of changes.
- **One command function per area.** Rejected: it adds several store entry points for commands that are mostly one line.
- **Keep `update` for tests.** Rejected: app code would keep a way around the commands.

## Consequences

- The seven new field rules also apply at boot, on another tab's write and on Restore. Valid stored values do not change.
- A test that seeds a Profile breaking an invariant fails on its next command, whichever command function runs it.
- The TypeScript conversion of `store/` waits until `update` is gone.

## Amendment 2026-12-23: a refusal is said on screen

Issue #642. Several screens ignored `ok: false`, so a sheet closed or a button did nothing.

- A screen that sends a command shows a short message when it is refused, and claims no success. `components/refusal.ts` holds the general one; a screen with a better reason says that instead.
- A sheet stays open where there is something left to correct.
- Nothing continues as if the write had happened: the weigh-in check-in does not start the workout on a weight that was not saved.
- A tap that is meant to do nothing, such as Move up on the first exercise of a Routine, sends no command.

## Amendment 2026-12-26 (`askWeighIn`).

`setField` also accepts `askWeighIn`, the setting that turns off the body weight question before a workout. `SETTABLE` in `lib/profile-commands.ts` is the full list.
