# Workout

A lifter starts a routine (today's, another, or freestyle), weighs in once a day, logs sets with weight and reps, rests between sets, and finishes. The finish shows a summary, saves the workout, and the workout then appears in History and on Home.

## Sub-features

- `wk-start` starts today's routine from Home, the nav, or the Start screen.
- `wk-weighin` asks for body weight before the first workout of the day ("Quick check-in"), which can be skipped.
- `wk-log` logs a set ("Complete set N" checkbox) with editable weight and reps.
- `wk-rest` starts a rest timer after a logged set, with +15s and Skip.
- `wk-resume` minimises and resumes a running workout.
- `wk-finish` finishes, asks to confirm when sets are open, shows the "Workout logged" summary, and saves.
- `wk-discard` throws the running workout away after confirming.
- `wk-previous` starts a Routine whose exercise was last trained in another stream or Routine, and shows the Previous session's "Last time" line, the Prescription reason and the prefilled first row naming that same session.

## How to get to it (user POV)

- Home: "Start workout" on today's card. With a workout running, it becomes "Resume workout".
- The nav's middle button: "Start", or "Resume" while a workout runs.
- The Start screen (`#/workout` with nothing running): "Start Push Day", other routines' "Start", "Freestyle workout".
- Home week strip: tap a day, then pick a routine to train today.

## Driving it with drive.mjs

Preconditions:

- Seed `demo`. Push Day is scheduled today, with 6 exercises and 19 sets. Set 1 is prefilled at 97.5 kg × 8.
- No weigh-in exists for today, so the check-in appears.

- **Start.** Choose "Start workout" on Home. Use `getByRole('button', { name: 'Start workout' })`. The dialog "Quick check-in" appears with textbox "Body weight (kg)".
- **Weigh in and start.** Fill `82.4` and choose "Save and start workout". The URL becomes `#/workout` (`check('lands-on-workout')`).
- **Minimise and resume.** Choose "Minimize workout" in the `banner`. Home shows "Resume workout". Then use `getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Resume' })`. The URL is `#/workout` again, with heading level 1 "Push Day" and text `0/19 sets`.
- **Log a set.** Use `getByRole('checkbox', { name: 'Complete set 1' })`. It becomes checked and a `timer` (rest) appears. `state()` shows `active.entries[0].sets[0]` = `{w: 97.5, r: 8, done: true}` and today's weigh-in 82.4.
- **Finish.** Use "Finish" in the `banner`. The alertdialog "Finish early?" appears. Choose "Finish workout". The dialog "Workout logged" shows Volume 780 kg and Sets 1. Choose "Done".
- **Proof.** `state('after')` shows `active: null` and one more workout `{d: '2026-11-09', name: 'Push Day'}`. `#/history` shows "40 workouts" and the button "Push Day, Mon 9 Nov, 1 sets".

Run: `node .claude/skills/verify-sky/scripts/drive.mjs .claude/skills/verify-sky/journeys/workout.mjs`.

`journeys/workout-skip-weigh-in.mjs` covers the other check-in exit and discarding. It chooses "Start without weighing in" in the dialog "Quick check-in" and lands on `#/workout` with no weigh-in stored for today. It then chooses "Discard workout" and "Discard" in the alertdialog "Discard workout?". That leaves `#/workout` (`check('discard-leaves-workout')`), `active` becomes `null`, the workout count is unchanged, and Home offers "Start workout" again.

- **Previous session, Runs A and B (#454).** `journeys/previous-session-run-a.mjs` and `journeys/previous-session-run-b.mjs` each export their own minimal seed (Push Day and Pull Day both holding barbell bench press, with a Push Day Workout on 2 Nov at 95 kg × 8 and a Pull Day Workout on 4 Nov). Starting Push Day from Home through the quick check-in lands on `#/workout`. Run A: the Pull Day entry is a different stream (3×5 at 60 kg), so the bench block shows "Last time 2 Nov" with no Routine label (`check('run-a-line-has-no-routine-label')`), "Every rep last time", and set 1 prefilled at 97.5 × 8 (`check('run-a-first-row-is-preseeded-from-the-push-session')`). Run B: the Pull Day entry is the same stream (4 sets at 60 kg, 5 reps logged), so the line reads "Last time in Pull Day 4 Nov · 60×5, …" (`check('run-b-line-names-the-pull-session')`), the reason reads "Missed reps last time", and set 1 is prefilled at 60 × 8 (`check('run-b-first-row-is-preseeded-from-the-pull-session')`). `state('started')` shows the same first row stored (`{w: 97.5, r: 8}` in Run A, `{w: 60, r: 8}` in Run B) with both stores agreeing.

Not covered yet: freestyle, other routines from the Start screen, warm-up and add or remove set, timed and cardio sets, and the summary's "Update routine" switch.

## Gotchas

- Every check-in exit closes the sheet and then navigates. Before #362 the close rewind undid the navigation and left you on Home (#356). The `lands-on-workout` checks guard against that coming back.
- The check-in is skipped once a weigh-in exists for today, and then Start goes straight to `#/workout`. A journey that logs body weight first never sees the check-in.
- Finishing with open sets always asks "Finish early?". Finishing with every set ticked does not.
- The banner shows elapsed real time, while dates are frozen. Do not assert the duration.
- The summary offers "Update routine" when the session differs from the routine, for example after finishing early. Do not tick it in journeys that check the routine afterwards.
