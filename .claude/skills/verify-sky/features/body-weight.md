# Body weight

A lifter logs a weigh-in, at most one per day (a second entry on the same day replaces the first), deletes old ones, and sets a goal. Home and Stats chart the log against the goal.

## Sub-features

- `bw-log` logs today's weight from the "Log body weight" sheet.
- `bw-replace` replaces a same-day entry with a second save.
- `bw-delete` deletes a recent weigh-in after confirming.
- `bw-goal` sets the goal weight ("Goal weight: 80 kg" button).
- `bw-chart` charts readings on Home and Stats.

## How to get to it (user POV)

- Home's Body weight card: "Log", and the goal button "Goal weight: N kg".
- Stats: the "Weight 30d" tile and the Body weight section.
- Workout start: the "Quick check-in" sheet (see [Workout](./workout.md)).

## Driving it with drive.mjs

Preconditions:

- Seed `demo`. The latest weigh-in is 82.8 kg on Sat 7 Nov, and there is none today.

- **Open.** On Home choose `getByRole('button', { name: 'Log', exact: true })`. The dialog "Log body weight" appears with "Recent weigh-ins".
- **Save.** Fill textbox "Body weight (kg)" with `81.4` and choose "Save". The toast "Weight saved" appears, the sheet closes, and the chart is named `... latest 81.4 kg`.
- **Replace same day.** Open Log again, choose "Increase by 0.1 kg" (the value becomes 81.5), and Save. `state()` shows exactly one entry for 2026-11-09 with `w: 81.5`, and the log grew by one.
- **Delete.** Open Log, choose "Delete entry for Sat 7 Nov", then "Delete" in the alertdialog "Delete entry for Sat 7 Nov?". The row goes away, and `state()` has no `2026-11-07` entry.
- **Proof.** On `#/stats`, the img "Chart of N readings, latest 81.5 kg" is visible.

Run: `node .claude/skills/verify-sky/scripts/drive.mjs .claude/skills/verify-sky/journeys/body-weight.mjs`. Not covered yet: goal weight, and the lb unit.

## Gotchas

- Deleting asks for confirmation in a second dialog (alertdialog) on top of the sheet.
- Values are clamped and rounded to 0.1 on save. Assert the stored `w`, not the draft textbox.
