# Routine domain behind `actRoutine` and `routineView`

Status: Accepted, 2026-11-18.

## Context

`S.routines` mutations were previously open-coded directly across presentation views and sheets (`views/RoutineEdit.tsx`, `views/Plan.tsx`, `sheets/catalogue.jsx`, and `sheets/session.tsx`). Because routine management was scattered across UI components, callers had to manually coordinate structural invariants:

1. **Schedule cascade leaks**: Deleting a routine required views to remember to call `detachRoutine(S, routineId)`. Omitting this left dangling routine IDs in `S.week` and `S.dayPlan`, corrupting the schedule.
2. **Superset invariant leaks**: Moving, deleting, or pairing exercises required callers to manually import and run `cleanupSg(routine.ex)`. Omitting this broke positional superset groupings.
3. **Obsolete cue leaks on replacement**: Substituting an exercise required manual note clearance to prevent old equipment cues and seat settings from carrying over to the replacement movement (ADR 0015).
4. **Ad-hoc session synchronization**: Adopting in-gym workout changes back into the originating routine bypassed routine planning semantics, relying on a bespoke store mutation (`syncRoutineFromWorkout`).

Ticket 12 had previously marked routine domain encapsulation as wontfix under the assumption that routines were simple array operations not warranting a dedicated domain module. Real gym usage proved this assumption invalid: routine mutations encompass schedule cascades, superset adjacency, target configuration defaulting, note clearance, and post-session synchronization.

## Decision

Introduce `frontend/src/lib/routines.ts` as the deep domain module encapsulating all Routine lifecycle mutations and derived presentation properties behind two primary seams:

1. **`actRoutine(S, command)`**: The single pure command interface for mutating routine state on profile drafts. Supported commands:
   - `create`: Allocates a unique ID (`uid()`), localized default name (`t('New routine')`), default glyph (`DEFAULT_GLYPH`), and empty exercise collection. Appends to `S.routines` and returns `{ ok: true, result: routine }`.
   - `import` (2026-11-25): Adds a whole Routine (name, glyph, optional progression style, rows) under a fresh `uid()`, building every row the way `addExercise` does (Mode defaults, clean note, fresh `rowId`) and normalizing supersets via `cleanupSg`. Shared-plan merge and the starter plan call it; they remap exercise ids and convert units first. Returns `{ ok: true, result: routine }`.
   - `delete`: Removes the routine from `S.routines` and atomically detaches it from `S.week` and `S.dayPlan` via `detachRoutine(S, routineId)`. Returns `{ ok: true }`. Returns `{ ok: false }` for unrecognized routine IDs.
   - `rename`: Updates routine name.
   - `setGlyph`: Updates the routine's `icon` (an icon key; a legacy emoji still resolves through `glyphOf`).
   - `setProgression`: Updates routine-level progression scheme.
   - `addExercise`: Appends an exercise entry, seeding default target values via `defaultConfig(exId)` if not provided, and sanitizing notes via `cleanNote`.
   - `removeExercise`: Removes an entry at the specified index and normalizes supersets via `cleanupSg`.
   - `moveExercise`: Swaps entries at the specified index and direction, validating bounds, and normalizes supersets via `cleanupSg`.
   - `replaceExercise`: Substitutes or updates the exercise at the specified index (defaulting `exId` to the existing entry's ID if omitted), seeds `defaultConfig`, clears obsolete notes when not provided (ADR 0015), preserves superset membership, sanitizes replacement notes via `cleanNote`, and normalizes supersets via `cleanupSg` (folded `updateExercise` into `replaceExercise`, 2026-11-21).
   - `toggleSuperset`: Inspects adjacency between `index` and `index + 1`, toggles pairing, and normalizes supersets via `cleanupSg`.
   - `syncFromWorkout`: Deep-clones the synchronized exercise array onto `routine.ex`, absorbing the previous `syncRoutineFromWorkout` action.
   - Precondition checks: Gracefully returns `{ ok: false }` for missing routines or invalid indices. Throws an error on unrecognized command types.

2. **`routineView(routine)`**: The companion read model projecting layout properties for presentation:
   - `entries`: Enriched exercise entries providing `isLinkedPrev`, `inSuperset`, `isFirstInSuperset`, and `hasNote` flags (2026-11-20: `steps`, `isLinkedNext` and `index` were dropped; nothing in the app read them).

3. **Store Integration**:
   - `useStore.ts` exposes `actRoutine(command)` running `actRoutine(s, command)` inside `update(...)`.
   - The bespoke `syncRoutineFromWorkout` action is removed from `useStore.ts`.

4. **Purity**:
   - `lib/routines.ts` remains pure domain logic with zero imports of React, Zustand, Capacitor, or browser globals, verified by `purity.test.js`.

## Consequences

- **Atomic schedule cascades**: Routine deletion automatically cleans week and date overrides, eliminating dangling routine references.
- **Automatic superset integrity**: All entry additions, removals, reorderings, replacements, and pairings preserve valid superset groupings automatically without views coordinating `cleanupSg`.
- **Pure Node domain testability**: All routine invariants are verified test-first in fast Node unit tests (`lib/routines.test.js`) without DOM mounting.
- **Component simplification**: `RoutineEdit.tsx`, `Plan.tsx`, `add-to-routine.tsx`, and `session.tsx` dispatch high-level intent through `actRoutine` and `RoutineEdit.tsx` renders from `routineView`, eliminating scattered domain rules.
- **Supersedes ticket 12**: Formally reverses ticket 12's wontfix evaluation.

## Amendment 2026-12-23 (no `update`).

`actRoutine(command)` no longer runs inside `update(...)`, which has left the store's interface. It runs through the store's own commit step, shared with `act` and `actProfile`. See [ADR 0057](./0057-screens-change-the-profile-through-commands.md).
