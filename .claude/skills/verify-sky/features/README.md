# Sky verification map

This folder is the maintained source for verifying Sky's user-facing behaviour. Read this index before you drive the app, then use the matching feature file as the recipe. Each feature has a runnable journey in `frontend/scripts/verify/journeys/`. A proof that drives one entry point is incomplete when the feature file lists others: drive them or report them as not covered.

## Baseline preconditions

- `frontend/scripts/verify/sky-verify launch` printed `DOCTOR OK` in this checkout, and `sky-verify doctor` still does.
- The journey runs in a fresh browser context with the clock frozen to Monday 2026-11-09, 10:12 UTC.
- Seed `demo`: lifter Sam, kg, Push Day Mon, Pull Day Wed, Leg Day Fri, 39 workouts, latest weigh-in 82.8 kg on Sat 7 Nov, goal 80 kg, favourites barbell bench press and barbell full squat.
- Seed `empty`: nothing in storage, a true first run.
- Never drive an instance this run did not start.

## Driving conventions

- Start every journey from its seed. Each journey gets a fresh context, so mutations never leak between journeys.
- Prefer ARIA roles and accessible names (`getByRole('button', { name: 'Log' })`) over CSS classes or position.
- Reach screens by the nav (`navigation "Main"`: Home, Plan, Start/Resume, Stats, Exercises) or by `go('/route')`. Every URL is `#/route`.
- Wrap each user action in `step`, and read storage with `state` before and after each mutation.
- Use `check` only for an expectation whose failure should not hide later evidence. It still fails the run.

## Proof and skip reporting

- UI proof is the step's screenshot plus its `.aria.yml` with Sky's heading visible.
- Mutation proof is a `state-*.json` with `storesAgree: true`, plus a second, read-only screen that shows the stored value.
- File proof is the downloaded file kept in the journey's evidence dir.
- Report the run dir, the journey and `run.json`'s `result` and `failure`.
- Report an entry point you did not drive as not covered. Never count it as verified through another path.

## Features

- [Workout](./workout.md): start today's routine, weigh in, log sets, rest, finish, history, Previous session across Routines. Journeys `workout.mjs`, `workout-skip-weigh-in.mjs` and `previous-session-run-a.mjs` / `previous-session-run-b.mjs`.
- [Body weight](./body-weight.md): log, replace same-day, delete, goal, chart. Journey `body-weight.mjs`.
- [Plan and routines](./plan-routines.md): starter plans, new routine, add exercise, week schedule. Journey `plan-routines.mjs`.
- [Exercise library](./exercise-library.md): search, filters, favourites, custom exercises. Journey `exercise-library.mjs`.
- [Backup and reset](./backup.md): export, reset everything, import a backup. Journey `backup.mjs`.

Not yet mapped: Stats muscle maps and charts, the calendar and monthly recap, plan sharing (export, import, print), import from other apps (FitNotes, Strong, Hevy, Apple Health), Settings preferences (unit switch, theme, effort), and in-workout editing (replace, reorder, supersets, notes).
