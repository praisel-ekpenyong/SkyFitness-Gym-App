# A forgotten Workout is logged from its day

Status: Accepted, 2026-12-25. Recorded 2026-12-26, after the change was merged (#716).

## Context

A day with no Workout offered only planning. Training done without the phone could never enter the Training log, so Records, streaks, fatigue and the next Prescription read as if it had not happened.

## Decision

- A past day, or today, can be logged as done from its day sheet. `lib/past-workout.ts` holds the rules, and `actProfile({ type: 'logPastWorkout', workout })` saves it.
- The draft is separate from the Active workout. It lives only while its sheet is open (`store/past-draft.ts`), so a Workout in progress is not touched. Closing the sheet after a change asks first.
- The draft is filled in from what was known then: the Routine as it is now, with Prescriptions and history read only from Workouts before that date, and the latest Weigh-in on or before it. Reps start at the target, and every set starts performed. The lifter unticks what they skipped.
- The Workout has no end time, so its duration is unknown and is never guessed.
- A date in the future, a set that loading would repair, an exercise that is not in the catalogue, or a draft with no performed set is refused.
- Once saved it is an ordinary Workout in the Training log. Later Workouts keep the Prescription they were trained against.

## Considered options

- **Start an Active workout with an old date.** Rejected: it would block or replace the Workout in progress, and the timers and duration would be meaningless.
- **Ask for a start time and a length.** Rejected: the lifter would have to guess, and a guess would enter the time totals.

## Consequences

- Saving a forgotten Workout can change Records and the next Prescription, because both are read from the log.
- Total time leaves these Workouts out.
