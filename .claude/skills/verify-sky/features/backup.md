# Backup and reset

A lifter saves the whole profile to a JSON file, can wipe everything on the device, and can restore a backup, which replaces all current data. Sky has no account or cloud, so this is the only way to move or keep data.

## Sub-features

- `bk-export` uses "Export backup (JSON)" to download the profile and show the toast "Backup exported".
- `bk-reset` uses "Reset everything", confirmed with "Delete everything", to clear the plan, workouts and body weight.
- `bk-import` uses "Import backup" to pick a file, confirm "Import backup?", and replace everything.
- `bk-import-app` uses "Import from another app" for FitNotes, Strong or Hevy CSV, or Apple Health XML. It adds and never overwrites.
- `bk-reminder` reminds about an export older than 14 days.

## How to get to it (user POV)

- Settings (the gear on Home, `button "Settings"`), section Data.

## Driving it with drive.mjs

Preconditions:

- Seed `demo`, with 39 workouts and routines Push, Pull and Leg Day.

- **Export.** On `#/settings`, choose "Export backup (JSON)" while waiting on Playwright's `download` event, and save it as `exported-backup.json` in the evidence dir. The toast "Backup exported" appears. The file's `workouts` and `bodyweight` counts equal the stored ones.
- **Reset.** Choose "Reset everything", then "Delete everything" in the alertdialog "Reset everything?". The toast "All data reset" appears. `state()` shows empty `workouts` and `bodyweight`. The URL becomes `#/home` (`check('reset-lands-on-home')`).
- **Import.** On `#/settings`, choose "Import backup" while waiting on the `filechooser` event, set the exported file, and choose "Import" in the alertdialog "Import backup?". `state()` matches the original counts and routine names.
- **Proof.** `#/history` shows "39 workouts".
- **Import from another app.** On `#/settings`, choose "Import from another app", pick a Strong CSV through the `filechooser` event, and choose "Import" in the "Import preview" sheet ("Import from Strong"). The toast reads "1 workouts imported", one Workout is added, and the URL stays `#/settings` (`check('import-app-ends-on-settings')`). The journey runs it twice: Settings reached through the Home gear, then Settings loaded straight at `#/settings` as the app's first entry (`check('import-app-direct-ends-on-settings')`, which fails by leaving the app to `about:blank` if confirming rewinds one entry too many).

Run: `node .claude/skills/verify-sky/scripts/drive.mjs .claude/skills/verify-sky/journeys/backup.mjs`. Not covered yet: the export reminder and a malformed backup file ("Import failed: …").

## Gotchas

- The file inputs are hidden. Never `setInputFiles` on them directly; go through the button and the `filechooser` event, as a user would.
- Reset closes its confirm sheet and then navigates to Home. That stayed on Settings until #362 fixed #356. Keep the check as a regression guard.
- Import replaces everything, while Import from another app merges. Do not confuse the two in assertions.
