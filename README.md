<div align="center">

# Sky

**A gym and body-weight tracker for one person. No account, no server.**

Plan your training week, log workouts one set at a time, and see what your log says about
progress, fatigue and strength. Everything stays on your device.

**[Open Sky at skyfitness.pages.dev](https://skyfitness.pages.dev)**

<br>

[![License: MIT](https://img.shields.io/badge/license-MIT-8a90a0?style=flat-square)](LICENSE)
![Backend](https://img.shields.io/badge/backend-none-success?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-installable-a78bfa?style=flat-square)
![React](https://img.shields.io/badge/React-19-38bdf8?style=flat-square&logo=react&logoColor=white)
![No tracking](https://img.shields.io/badge/telemetry-none-f472b6?style=flat-square)

</div>

<br>

<div align="center">
<table>
<tr>
<td align="center"><img src="assets/screenshots/home.png" alt="Today screen: a lifter pressing dumbbells above the words Push Day and a yellow Start workout button" width="145"><br><sub><b>Today</b><br>Today's workout</sub></td>
<td align="center"><img src="assets/screenshots/plan.png" alt="Plan screen: this week's workouts and rest days" width="145"><br><sub><b>Plan</b><br>This week</sub></td>
<td align="center"><img src="assets/screenshots/workout.png" alt="Workout screen: one set of bench press at 97.5 kg for 8 reps, with the plates drawn on the bar" width="145"><br><sub><b>Workout</b><br>One set at a time</sub></td>
<td align="center"><img src="assets/screenshots/stats.png" alt="Progress screen: muscle chart of the sets done in 30 days" width="145"><br><sub><b>Progress</b><br>Muscle chart</sub></td>
<td align="center"><img src="assets/screenshots/library.png" alt="Exercises screen: number of exercises per body part, with search" width="145"><br><sub><b>Exercises</b><br>1,324 with animations</sub></td>
</tr>
</table>
<sub>Screenshots use a seeded demo profile, not a real training log.</sub>
</div>

## What Sky is

Sky is a static web app. There is no sign-up, no login, no backend and no cloud sync. Your
routines, workouts and weigh-ins are stored in the browser on the device you use.

The default build sends no analytics. Apart from loading the app itself, the only network
requests are for exercise images and animations from a public CDN, and each one is cached once
you have seen it.

Targets come from your log, and each one says why: "Add 2.5 kg. You got every rep last time."

## Features

- **Plan:** a week schedule, rescheduled days, routines with supersets, two starter plans
  (three-day Push / Pull / Legs and five-day hypertrophy), 1,324 exercises with animations, and
  your own exercises.
- **Train:** one set at a time, targets filled in, plates drawn for barbell lifts, a rest timer,
  warm-up sets, timed holds and cardio, freestyle workouts, and optional effort ratings.
- **Targets:** linear, Greyskull LP, double progression, add-time and bodyweight rules.
- **Progress:** muscle maps for balance, fatigue, strength kept and weekly volume ranges, exercise curves,
  estimated 1RM, records, strength levels, a weekly streak, history and a monthly recap.
- **Body weight:** weigh-ins, a chart and a goal weight.
- **Make it yours:** kg or lb, a male or female body diagram, WCAG AA contrast, and a desktop
  layout.

The [user guide](docs/user-guide.md) explains how to use each one.

## Your data

Your log is stored on the device you use. Nothing is sent to a server, because there is no
server.

- **Back up:** Back up now saves your whole profile to one file, and Restore a backup replaces everything with that file.
  Settings reminds you after 14 days without one. Clearing your browser's site data deletes your
  log.
- **Move in:** import FitNotes, Strong or Hevy CSV files, or body weight from Apple Health.
- **Share a plan:** send a file with your routines only, or print your plan.
- **Start over:** Reset everything deletes your plan, workouts and body weight. It cannot be
  undone.

Sex and birth year are optional, used only for strength levels, and stay on your device.

## Offline

Once Sky has loaded, it works without a connection. The service worker caches the app, and every
screen is fetched in the background after the first one appears, so you can start a workout at a
gym with no signal.

## Install

### On your phone

**iPhone (Safari):** open [skyfitness.pages.dev](https://skyfitness.pages.dev), tap **Share**, then
**Add to Home Screen**.

**Android (Chrome):** open [skyfitness.pages.dev](https://skyfitness.pages.dev), tap **⋮**, then
**Install app** or **Add to Home screen**.

### As a native app

`frontend/ios` and `frontend/android` are Capacitor shells around the same interface. Build them
with:

```bash
cd frontend
npm run build:mobile
```

Then open the project with `npx cap open ios` or `npx cap open android`. See
[docs/MOBILE.md](docs/MOBILE.md) for prerequisites, signing and running on a device.

## Run it locally

You need [Node.js](https://nodejs.org/) 20.19 or newer, or 22.12 or newer. CI uses Node 22.

```bash
cd frontend
npm install
npm run dev
```

Open the URL it prints (by default `http://localhost:5173`).

## Build for hosting

```bash
cd frontend
npm run build
```

The static files go to `frontend/dist/`. Upload them to any static host. The live app is on
Cloudflare Pages: `frontend/public/_headers` sets its security and cache headers.
[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) has guides
for other hosts.

## Exercise media

Exercise images and animations come from a pinned commit of the exercise dataset on jsDelivr.
They are not in this repository.

To host them yourself, download the ~140 MB media package into `frontend/public/media/`:

```bash
cd frontend
npm run media:fetch
```

## Tests

```bash
cd frontend
npm test                     # Vitest suite
npm run test:fatigue-probe   # property check: fatigue never rises across a rest day
npm run test:preview         # Playwright smoke test of the built app (run npm run build first)
```

CI runs the Vitest suite, the build and the fatigue probe on every pull request and on pushes
to `main`.

## Project layout

```
frontend/              React 19 + Vite app; builds to static files
  src/views/           one file per screen
  src/lib/             training logic (progression, 1RM, recovery, imports) with tests beside it
  src/store/           the Zustand store that holds all app state
  ios/, android/       Capacitor shells for the native apps
docs/                  ADRs, user guide, hosting and mobile guides
landing/               the landing page
scripts/               dataset and media tools
```

## Documentation

- [docs/user-guide.md](docs/user-guide.md): how to use every part of the app
- [GLOSSARY.md](GLOSSARY.md): what words like workout, entry, set and target mean in Sky
- [docs/adr/](docs/adr/): decisions and why they were made
- [DESIGN.md](DESIGN.md): the visual system
- [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md)

## License and third-party notices

- **Source code:** Sky's own code is under the [MIT License](LICENSE).
- **Exercise dataset:** MIT License, from `hasaneyldrm/exercises-dataset`, derived from ExerciseDB.
- **Body diagram geometry:** MIT License, from Melih Colpan's MuscleMap.
- **Exercise media:** images and animations are third-party content (© Gym visual).

Full notices are in [NOTICE.md](NOTICE.md).
