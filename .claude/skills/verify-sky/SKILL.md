---
name: verify-sky
description: Prove a Sky (gym tracker PWA) feature works by driving the built app in headless Chromium the way a lifter would, through its buttons, dialogs and nav, and capturing screenshots, ARIA snapshots and the saved profile from both stores. Use to verify a fix or feature end to end before a PR, or to check a user journey (workout, body weight, plan, exercise library, backup). For screenshots, visual audits or before/after sheets, use run-sky instead.
---

# Verify Sky

Sky is a static React PWA with no backend. All state is one profile in `localStorage` (`gym_state_v1`) and an IndexedDB mirror (`sky-state`). So a proof is a user action in the real built app, the screen that results, and the stored profile read back from both stores.

Everything lives in this folder. `scripts/` holds the tooling, `journeys/` holds one runnable journey per feature, and `features/` maps every feature's entry points. Read `features/README.md` before driving.

Paths below are relative to the repo root (the checkout or worktree you are in). Set `V=.claude/skills/verify-sky/scripts`.

## Launch

```bash
$V/sky-verify launch          # npm run build, then serve frontend/dist with the deploy CSP
```

It builds `frontend/dist`, starts `frontend/scripts/review/serve.mjs` in the background on this checkout's verify port, writes an `instance.json` record in `frontend/.tmp/verify/` (pid, port, base URL, source stamp), and then runs Doctor. The instance is ready only when the launch prints `DOCTOR OK`. That means the server answers and the app booted to Home in a real browser.

- Port: run-sky's per-checkout review port plus 700 (5900-6599), so it never collides with a `review:serve` in the same checkout. `$V/sky-verify port` prints it. Override with `SKY_VERIFY_PORT` only on a collision.
- `--no-build` reuses `dist/` only if `sky-verify` built it. Otherwise Doctor reports the build's source as unknown and fails.
- Data needs no setup. Every journey gets a fresh browser context, so its storage is empty, seeded before the app's first script runs. There is no shared data dir to reset.
- Parallel checkouts are safe: each has its own port, `dist/` and `.tmp/verify/`. Two agents in the same checkout share one instance. Launch refuses to start a second one, so drive the existing one only if you started it.

## Doctor

```bash
$V/sky-verify doctor
```

It is read-only. It fails unless all of these hold: the recorded pid is alive and holds the port; the served `index.html` is byte-identical to this checkout's `dist/index.html` and carries a CSP header; the build stamp (HEAD plus a hash of uncommitted `frontend/` changes) matches the source now; and the app boots to Home in headless Chromium. Run it first whenever something looks off. On a stale build, run `$V/sky-verify stop && $V/sky-verify launch`.

## Drive

```bash
node $V/drive.mjs .claude/skills/verify-sky/journeys/workout.mjs --run=<run-id>    # one journey
$V/sky-verify journeys <run-id>                                                    # every journey, PASS/FAIL per line
```

`drive.mjs` flags: `--seed=demo|empty|<file.json>` (default: the journey's `export const seed`, else `demo`), `--vp=phone|desktop` (default phone, 390x844 touch), `--today=YYYY-MM-DD` (default 2026-11-09, a Monday), `--headed`, `--run=<id>` (default a timestamp). It exits 0 on PASS and 1 on FAIL. A run id plus journey name is never overwritten, so use a new `--run` for each attempt.

Fixed conditions: the clock is frozen to `today` 10:12 UTC with the timezone set to UTC, reduced motion is on, and service workers are blocked. The browser is `SKY_BROWSER`, then chromium or chrome on PATH, then Playwright's bundled Chromium.

- The `demo` seed is `buildSeed()` from `frontend/scripts/review/lib.mjs`: lifter "Sam", kg, Push/Pull/Legs on Mon/Wed/Fri, 39 workouts over 14 weeks, a weigh-in every other day, and 2 favourites.
- The `empty` seed is a true first run: nothing in storage.

A journey is an ES module whose default export receives one object:

| Field | What it does |
|---|---|
| `page`, `context`, `expect` | Playwright page and context, and `expect` from `@playwright/test` |
| `go('/plan')` | Loads `base#/plan` fresh and waits for the `Main` navigation |
| `step(label, fn)` | Runs one user action, then saves `NN-label.png` and `NN-label.aria.yml`. On a throw it saves `NN-label-FAILED.*` and fails the run |
| `check(label, fn)` | A soft assertion. On failure it saves `NN-check-label-FAILED.*`, records the failure and continues, so later evidence is still captured. The run still FAILs |
| `state(label)` | Waits until `localStorage` and the IndexedDB mirror agree (same `_ts`), saves `NN-state-label.json` as `{local, idb, storesAgree}`, and returns it |
| `note(msg)`, `out`, `seed`, `today`, `base` | Log line, evidence dir, seed object, date, URL |

Write new journeys in `journeys/<feature>.mjs`, copying the shape of the existing ones. Prefer ARIA handles: `getByRole('button', { name: 'Start workout' })`, `getByRole('dialog', { name: 'Quick check-in' })`, `getByRole('navigation', { name: 'Main' })`. To find a name, take a `step` and read its `.aria.yml`; names come from i18n strings in `frontend/src`. Sky uses a hash router, so every URL is `base#/route`. Routes: `/home /plan /plan/r/:id /workout /stats /history /library /settings`.

## Evidence

Evidence goes to `frontend/.tmp/verify/runs/<run-id>/<journey>/` (gitignored). `$V/sky-verify where` prints the root. Each journey dir holds numbered screenshots and ARIA snapshots for each action, `state-*.json` side-effect reads, any downloaded files (for example `exported-backup.json`), and `run.json` with the result, failed checks, page errors, seed, viewport, date and the build stamp.

Proof standards:

- Drive the user path: buttons, dialogs, the file chooser, downloads. Never write `localStorage` or call store functions to set up an action under test. Seeding happens before boot, the way a returning user's data already exists.
- Capture the action and the resulting state: a `step` per action, plus `state()` before and after every mutation.
- Check side effects in storage (both stores, `storesAgree: true`) and in a second, read-only view, such as History after a workout or Stats after a weigh-in.
- Any `pageerror` or console error fails the run. 404s for exercise images are filtered out.
- `serviceWorkers: 'block'` means journeys do not cover offline use. For the service worker, use run-sky's `review:offline`.
- Cite the run dir and the `run.json` result in your report. A FAIL with a failed `check` is a finding, not a broken harness. Report it.

## Cleanup

```bash
$V/sky-verify stop
```

It kills only the pid recorded in `instance.json`, and only while that pid still holds the port. It never kills by name, and never touches 5173, 5174 or run-sky's port. It removes `instance.json` and the server, build and boot logs. It keeps `frontend/.tmp/verify/runs/` and `dist/`. Browser contexts close at the end of each journey, so nothing else is left behind. Delete old run dirs yourself only when the user no longer needs the proof.

## Gotchas

- Closing a sheet rewinds browser history, which can undo a navigation started from that sheet's button (`nav()` right after `close()`). Seen on 2026-12-07 on `main` 82e56bc and on production: "Save and start workout" lands back on Home, and "Delete everything" leaves you on Settings. `workout.mjs` and `backup.mjs` record these as failed `check`s on purpose (#356). Do not delete those checks to get a PASS; they pass once the bug is fixed.
- Seed before boot only. The app saves an empty profile if it boots with nothing in storage. Use `--seed` or `export const seed`, never `page.evaluate` writes, to set up a journey.
- `toContainText` reads text with no spaces between elements, so "Volume" and "780 kg" become `Volume780 kg`. Use `/Volume\s*780\s*kg/`.
- Hash navigation does not fire `load`, so `page.waitForURL` times out. Use `expect(page).toHaveURL(/#\/workout$/)`.
- The workout timer reads real elapsed time, while dates are frozen to `today`.
- Sheets that allow many picks (Add exercise) stay open after a pick. Press `Escape` to see the screen under them.
