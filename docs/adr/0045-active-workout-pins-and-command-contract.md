# Active workout pins and the command contract

Status: Accepted, 2026-12-08. Extends [ADR 0032](./0032-the-active-workout.md).

## Context

The Active workout is edited by commands, some sent after a sheet waits on the lifter. Rows shift while a sheet is open or a hold runs, so a bare index can name the wrong set by the time the command lands.

## Decision

- `act` checks once that there is an Active workout and that the Entry and Set a command names exist. The internals behind it trust that check. The check is listed per command in `lib/active-act.ts`.
- A command sent after a sheet waits on the lifter carries a pin. `lib/active-act.ts` pins an Entry position to the layout the lifter saw.
- A hold's reference survives rows shifting under it, so its finish lands on the set it started from (`lib/active-sets.ts`). Shifting Entries cancels a running hold, because its reference names a position, not an Entry.
- A command's `result` is a fresh copy, never a node of the Immer draft. Tests would freeze it and the app would not, so a caller mutating it would pass tests and corrupt app state.
- The store runs commands with auto-freeze on in tests only. There a mutation of frozen state throws. In the app it stays off, because freezing walks every produced state on every write, and the state is re-hydrated constantly.
- Finishing freezes an ActiveWorkout into a finished Workout record (`lib/active-finish.ts`). Its Prescription records come from one Prospective Prescription reading of the active workout against the Profile.
- The Prospective Prescription reading copies each Entry with a top-level spread, because the boundary calls it inside a store action where entries may be proxy drafts that `structuredClone` cannot copy.
- `lib/active-toggle.ts` expects `act` to have checked the Entry and Set index.
- Progression's cue reads the exercise position, not only the exercise id, because the id can repeat in one workout.
- In dev and test builds `act` checks the whole Profile after every command, refused ones included, and throws with the broken rule's name (`lib/profile/invariants.ts`, #537). The store then keeps the state from before the command. The production build drops the check.
- The check reads the whole Profile, not only what the command changed. A fault that came in with stored data therefore throws on the next command: look at the stored Profile as well as the command.
- An Entry's `id` is its exercise, which can repeat in one workout, so the check wants a unique `target.rowId` instead.
- The check holds effort between 0 and the top of its scale. The RPE stepper starts at 6, but an import can hold a lower rating, and typing "10" writes 1 first.

## Consequences

- `Workout.pin.test.jsx` holds the rule that a command sent after a sheet waits on the lifter carries a pin.
