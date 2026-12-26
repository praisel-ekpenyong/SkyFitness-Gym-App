# Routine sync from completed active session

Status: Accepted. Amended by [0015](0015-exercise-notes-and-routine-sync.md) (notes), [0029](0029-rest-duration-per-exercise.md) (`rest`), [0030](0030-routine-domain-behind-act-routine.md) (the store action is now `actRoutine` `syncFromWorkout`) and [0031](0031-the-training-log-is-the-only-reading.md) (Best, not `exWeights`, seeds working weights).

## Context

In-session workout adjustments (exercise additions, removals, replacements, reorderings, superset links, and set count changes) have been strictly session-local. While this design protected routine templates from accidental mutation during training, it created substantial friction when lifters intentionally evolved their routines in the gym: adopting those changes permanently required remembering the modifications and manually re-entering them in the Routine editor.

## Decision

Introduce an opt-in **Routine sync** seam evaluated at session completion on the "Workout complete!" summary sheet (`FinishSummary`).

1. **Pure Projection Seam (`lib/routine-sync.ts`)**: A pure domain module compares the completed session against the originating Routine (`routineId`). When differences exist, it produces a human-readable diff descriptor and projects a synchronized exercise array:
   - Preserves structural changes: added exercises, removed exercises, in-place replacements, reordered entries, and superset groupings (`sg`).
   - Updates target set count to match performed work sets (`doneWorkSets(entry).length`).
   - Retains planned target set counts (`target.sets`) for unperformed or skipped exercises (zero performed sets), preventing single-session skips from deleting exercises from permanent routines.
   - Preserves exercise configuration (`mode`, `reps`, `sec`, `min`, `speed`, `prog`) while intentionally omitting session loads/weights, allowing the progression engine and the Training log (Best, per [0031](0031-the-training-log-is-the-only-reading.md)) to govern working weights.
2. **Review & Store Seam**: `FinishSummary` displays an opt-in toggle switch (default: OFF) with a compact change summary directly above the primary dismissal button ("Nice!"). Tapping "Nice!" commits the updated exercise array to `S.routines` through the `actRoutine` command `syncFromWorkout` (per [0030](0030-routine-domain-behind-act-routine.md)) and emits a confirmation toast. If dismissed with the toggle off, the routine remains untouched.
3. **Scope Bounds**: Freestyle sessions (`routineId == null`) and sessions with zero detected changes omit the toggle entirely.

## Consequences

- Routines can evolve organically through real gym usage without manual routine editor transcription.
- In-session safety is preserved during training: substitutions and reorderings remain local until explicit opt-in confirmation upon workout completion.
- Progression streams remain uncorrupted by raw session weights.
- All diff and projection logic is pure and verified test-first in Node unit tests, with view tests covering toggle interaction and store commitment.

2026-12-26 amendment: `syncFromWorkout` carries the final Entries of the Active workout, which `finish` returns on `routineSync.entries`. It used to read them from the finished Workout, which leaves out an exercise with no performed set. So a replacement the lifter never logged removed the old exercise and added nothing, and an addition or a note on a skipped exercise was listed and then lost. The Workout itself is unchanged.
