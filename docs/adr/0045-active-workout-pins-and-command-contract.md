# Active workout pins and the command contract

Status: Accepted, 2026-12-08. Extends [ADR 0032](./0032-the-active-workout.md).

## Context

The Active workout is edited by commands, some sent after a sheet waits on the lifter. Rows shift while a sheet is open or a hold runs, so a bare index can name the wrong set by the time the command lands.

## Decision

- `act` checks once that there is an Active workout and that the Entry and Set a command names exist. The internals behind it trust that check. The check is listed per command in `lib/active-act.js`.
- A command sent after a sheet waits on the lifter carries a pin. `lib/active-act.js` pins an Entry position to the layout the lifter saw.
- A hold's reference survives rows shifting under it, so its finish lands on the set it started from (`lib/active-sets.js`). Shifting Entries cancels a running hold, because its reference names a position, not an Entry.
- A command's `result` is a fresh copy, never a node of the Immer draft. Tests would freeze it and the app would not, so a caller mutating it would pass tests and corrupt app state.
- The store runs commands with auto-freeze on in tests only. There a mutation of frozen state throws. In the app it stays off, because freezing walks every produced state on every write, and the state is re-hydrated constantly.
- Finishing freezes an ActiveWorkout into a finished Workout record (`lib/active-finish.js`). Its Prescription records come from one Prospective Prescription reading of the active workout against the Profile.
- The Prospective Prescription reading copies each Entry with a top-level spread, because the boundary calls it inside a store action where entries may be proxy drafts that `structuredClone` cannot copy.
- `lib/active-toggle.js` expects `act` to have checked the Entry and Set index.
- Progression's cue reads the exercise position, not only the exercise id, because the id can repeat in one workout.

## Consequences

- `Workout.pin.test.jsx` holds the rule that a command sent after a sheet waits on the lifter carries a pin.
