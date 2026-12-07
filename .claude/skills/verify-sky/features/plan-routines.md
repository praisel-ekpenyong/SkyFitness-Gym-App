# Plan and routines

A lifter builds a week. They load a starter plan or make routines, add exercises with sets, reps, weight and a progression rule, and give each weekday a routine or a rest day.

## Sub-features

- `plan-starter` loads Push / Pull / Legs or the 5-day hypertrophy plan from the empty Plan screen or from Settings.
- `plan-new` creates a routine ("New") and renames it.
- `plan-add-ex` adds an exercise through the "Add exercise" picker and its config sheet.
- `plan-schedule` gives a weekday a routine or a rest day.
- `plan-edit` reorders, supersets, removes or replaces exercises, picks an icon, sets the progression rule, or deletes the routine.
- `plan-today` trains a different routine today from Home's week strip, without changing the schedule.

## How to get to it (user POV)

- Nav "Plan". When empty: "Load starter plan", "Load 5-day hypertrophy plan", "Build my own plan". Otherwise: "New", the routine rows "Push Day, 6 exercises", and day rows "Monday: Push Day".
- Settings, Data: "Load starter plan", "Load 5-day hypertrophy plan".
- Home: "Edit schedule", and the week strip's day buttons ("Tuesday 10 November").
- The Exercise library's "Add to a routine".

## Driving it with drive.mjs

Preconditions:

- Seed `empty`, a first run with no routines.

- **Starter plan.** On `#/plan` choose "Load starter plan". "Monday: Push Day" appears. `state()` routines are Push Day, Pull Day, Leg Day.
- **New routine.** Choose `getByRole('button', { name: 'New', exact: true })`. Heading "New routine" appears. Fill textbox "Routine name" with `Goblet Day` and blur.
- **Add exercise.** Choose "Add exercise". In the dialog "Add exercise", fill "Search exercises" with `goblet squat` and choose "dumbbell goblet squat". The dialog "dumbbell goblet squat" opens. Fill "Weight (kg)" with `24` and choose "Add to routine". Press Escape to close the picker. The routine lists "dumbbell goblet squat 3 × 10 · 24 kg".
- **Schedule.** Choose the "Plan" back button, then "Tuesday: Rest". In the dialog "Tuesday", choose "Goblet Day". The row reads "Tuesday: Goblet Day". `state()` has `week[2]` equal to the new routine's id, and its `ex` is `[{sets: 3, reps: 10, weight: 24}]`.
- **Proof.** On Home choose "Tuesday 10 November". The dialog "Tue 10 Nov" says "Weekly plan: Goblet Day".

Run: `node .claude/skills/verify-sky/scripts/drive.mjs .claude/skills/verify-sky/journeys/plan-routines.mjs`. Not covered yet: the 5-day plan, starter plans from Settings, editing (reorder, superset, rule, icon, delete), "Edit schedule", and plan sharing.

## Gotchas

- "New" saves a routine at once, named "New routine". A journey that backs out still leaves it in the plan.
- The "Add exercise" picker stays open after each add, for multi-add. Its "Chosen (N)" count covers every routine.
- Weekday keys in `week` are 0 = Sunday … 6 = Saturday.
