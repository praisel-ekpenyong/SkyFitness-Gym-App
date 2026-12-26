# A lifter can correct a finished Workout

Status: Accepted, 2026-12-24. Amends the immutability rule in [ADR 0031](./0031-the-training-log-is-the-only-reading.md).

## Context

A finished Workout could only be viewed or deleted, so a mistyped set stayed in the log and steered Best, Records and the next Prescription. GLOSSARY.md already said that fixing one changes the next Prescription.

## Decision

- `actProfile({ type: 'correctWorkout', id, corrections })` is the only way to change a finished Workout's sets. A correction names an Entry, a set, and one value or the performed mark. Nothing is added, removed or reordered.
- It is all or nothing, and refuses a value that loading would repair. An Entry keeps at least one performed set; a Workout logged by mistake is deleted instead.
- Numbers are edited in the unit they were logged in.
- The Prescription record (`plan`) of a corrected Entry is judged again only when no later Workout holds the exercise. Otherwise it stays, because the lifter trained against it. No other Workout is touched, and an Active workout keeps its frozen Targets.
- A corrected weight or performed mark removes the Entry's legacy `topW`, which would keep the mistyped load as the Best.
- In development and tests, every Profile command except a unit switch fails if it changes a finished Workout it does not name.

## Consequences

- Importing the same file again adds the original beside a corrected Workout, because the two no longer match. The import preview already warns about a Workout with the same start.

## Amendment 2026-12-26 (deleting a custom exercise keeps its name).

`deleteCustomEx` in `lib/catalogue-writes.ts` writes the exercise's name into every finished Entry of it that has no name of its own and none in its `muscleSnapshot`. This is an allowed exception to "a finished Workout does not change": without it, the exercise would lose its name in History. It fills in a missing name only. Sets, weights, reps and Targets stay as logged. The development check in the decision above has to allow this one change; on 2026-12-26 it still rejects it.

Rejected: keeping the names of deleted exercises in a separate list. The lifter would see the same result, for one more field in every Profile and backup.
