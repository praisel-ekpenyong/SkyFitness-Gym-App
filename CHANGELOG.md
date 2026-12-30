# Changelog

## Unreleased

- **A saved log with no timestamp** opens with its workouts. When it was in Sky's second copy only, Sky used to open
  an empty log and then save over it.
- **A newer log in Sky's second copy** is no longer written over when Sky can't read it at startup. Sky reads it
  again before saving there, and switches to it.
- **On a weak signal** Sky opens within about 2 seconds, from the version on your device. It used to stay blank
  while the network connected but didn't answer. An update shows on a later open, and **Reload Sky** on the
  "Sky has been updated" screen waits for the newest version.
- **An update that stops partway** on a weak signal leaves the version you had, which still opens offline. After a
  full update every screen opens offline, and Sky removes older versions instead of keeping every file.
- **A log Sky can't open** is left as it is. Sky tries again, then says it can't read your log. One failed open used
  to save an empty log over it.
- **Sky's second copy of your log** keeps saving when the browser closes it while Sky is open. It used to stop until
  you reloaded.
- **The last change wins** after the device clock is set back. With Sky open in two tabs, one of them could ignore
  the other's change and then save over it.
- **A self-hosted Sky with bundled exercise pictures** keeps opening offline however many you look at. Past about 400
  pictures, it used to delete its own files.
- **On an iPhone,** Sky asks you to add it to the Home Screen before you load or build your first plan. Safari and
  the Home Screen keep separate logs. On Android it offers this after a workout.
- **After your third workout,** Sky offers to back up your log, and again after a workout once your last backup is
  more than 14 days old. The reminder used to show only in Settings.
- **Back up now** and **Export plan file** open the share menu on phones whose browser can share the file, so you
  can save it to a cloud drive. Other browsers still download it.
- **Linear** drops the weight after three misses in a row every time. After an increase it used to wait for a
  fourth.
- **Updating a routine** from a workout saves every change it lists, also for exercises you did not log. A
  replacement you skipped used to remove the old exercise and add nothing.
- **Notes** you type while adding an exercise are kept, and an old note no longer comes back in a workout you
  log later.
- **Restoring a backup** waits until you finish or discard the running workout, which it used to delete.
- **Finishing** without lifting any weight says Total reps or Total sets, and a month with no recorded time shows a
  dash in the calendar.
- **On an iPhone,** opening Sky from the Home Screen no longer leaves an empty strip below the tabs.
- **One word for each thing.** Back up and Restore replace Export and Import for backups, and Import now only adds.
  The kilograms you moved are Weight lifted, not Volume. The repeating week is the Week schedule, Chosen is Used, and
  a finished workout is fixed with Edit workout.
- **The week on Plan** keeps counting a routine you replaced with another day's workout. Moving a later day's
  routine to an earlier day frees the later day once you do it. So does moving a routine to a later day and doing
  it before then.
- **The week's count** stays right when you change a day. If you still do the routine that was planned there, on any
  day that week, it counts as planned. It used to show as an extra, for example after swapping two days.
- **A day whose routine is already done** is a rest day in the calendar and in its own menu too, not only on Today. The
  menu says when you trained it, or which day it moved to. Pick the routine again to plan it a second time.
- **Strength levels** has a new look: a picture and a bar for each lift, with your level now, the next level and
  the weight and reps that would reach it. The next set is always harder than the one you did, also after you
  lose weight.
- **When your phone can't save,** Sky says so on every page and during a workout, with a Back up now button.
  Most pages used to hide the warning. A change that was not kept no longer says it was saved.
- **When a rest ends,** Rest over and the time since then stay above Log set until you log the set. Other pages
  say it beside Resume. It used to be a message at the top that left after two seconds.
- **Messages** show in a small dark pill above the tabs and the main button, not over the top of the page. A failed import
  or restore stays until you close it. A tick marks what worked and a red sign what did not, and you can swipe a
  message away. Sky no longer tells you what the page already shows, such as a saved
  weight, and the Offline label is gone because logging works offline.
- **Lists fade out** just above the tabs instead of being cut off mid-line.
- **A mistake in a form** is explained in red beside the box to fix, and Sky takes you to that box.
- **Hold plus or minus** to keep changing a weight, reps or your body weight. It speeds up as you hold.
- **A sheet you pull down** stays open if you push it back up before letting go, and the page behind gets lighter
  as it goes down.
- **Exercises** opens where you left it, with the same search, filters and place in the list.
- **Tapping the tab you are on** goes to the top of the page.

## 2.0.0 (2026-12-25)

Sky has a new look: real training photos, big wide lettering, and black with one yellow. Your data, the
training logic, progression, records and backups read exactly as they did.

- **Four tabs:** Today, Plan, Progress and Exercises. Settings is the gear on Plan.
- **Today** is one photo, today's workout and one button.
- **Logging** shows one set at a time with its weight, reps and plates. The rest timer takes the place of
  Log set, a logged set has an Undo, and Next leads to the next exercise.
- **Body weight, goal, streak and recovery** moved from the home screen to Progress, and the calendar to
  Plan, History.
- **Progress, Lifts** is about one lift. Other lifts, strength levels, effort and your training each open
  from one row below it.
- **Workout details** fill the screen: time, volume, sets and records, a muscle split, then a table of sets
  for each exercise. Notes open with a tap, and Correct sets is now Edit workout.
- **Log a workout you forgot.** Tap a missed day, or an earlier day in the calendar, and save what you did.
- **Plan** changes one date at a time, marks missed days and counts a workout done on another day.
- **Every weigh-in** is listed by month. You can log one for an earlier day, and correct or delete any of them.
- **Exercise search** matches every word you type, shows the closest results when nothing does, and lists
  common lifts first.
- **Rest and hold timers** carry on when Sky reloads.
- **Built-in plans** add only the routines you don't have yet.
- **Removed:** the light theme, the accent colours and the greeting.
- **Two typefaces**, Special Gothic and Special Gothic Expanded One, are bundled, so they work offline.

### Before that

The whole interface is rebuilt from scratch as a high-end training app, around the number you read
from the bench. Nothing about your data, the training logic or the features changed: routines,
progression, records and backups all read exactly as they did.

### The new interface

- 🏋️ **The set in front of you is a console.** One huge figure over two big keys and one Log key, with every other set folded to a single line. The first set is on the first screen now, not below a full-height animation.
- 🟢 **Your bar, drawn.** Barbell lifts show the plates for the set you are on, in competition colours and in words: "20 kg bar + 25 + 15 per side". A load no plates can make is stated, never rounded.
- ⏱️ **A rest clock you can read from the bench.** The largest thing on the phone while it runs, docked above the Log key, which now stays in view as you work down the sets.
- 🎯 **Focus mode.** A running workout takes the whole phone; the tab bar steps aside and a chevron minimizes it.
- 🩻 **X-ray exercise art.** The white plates become anatomical figures on black, with the target muscle still red.
- 📅 **Home leads with today.** The routine set poster-size beside the muscles it hits; a rest day shows what is still recovering; a new profile opens on the welcome.
- 🖥️ **Desktop gets a real layout.** A labelled sidebar and two-column screens, from the same code.
- 🔤 **One typeface.** Archivo, bundled with the app so it works offline and phones nowhere. New profiles start in the dark theme; a saved theme is kept, and the light theme was rebuilt too.

### Offline

- 📴 **Offline actually works.** A race in the service worker meant scripts and styles were never cached, so an offline reload opened a blank page. They are cached now, with a regression test.
- 🏟️ **Every screen is ready before you lose signal.** Screens are fetched on idle after the first paint, so a workout can start at a gym with no reception. It also makes tab switches instant.

Sky learns your name — optionally, and going no further than the device in your hand. Home greets
you with "Hi, {name}" instead of the app title, a small profile pill sits beside the settings gear
to show or change it in one tap, and Settings gains a Profile section for the same thing. The name
is capped at 24 characters, lives inside the ordinary state snapshot (so JSON exports carry it and
older backups pick it up through the default merge), and stays null until you set it — nobody is
asked who they are.

### History reads

- 🏆 **Best has one reading.** The exercise detail's Best now counts logged workouts and the stored working weight together, the same rule the session screen already follows — it could previously show a lower Best than the weight you had confirmed.
- 💪 **Deleted custom exercises keep counting.** Fatigue and retained strength now read an entry's logged muscle snapshot when the custom exercise it came from is gone, so deleting a custom no longer erases the training it did from the body map.

### Profile display name

- 👋 **Home greets you by name.** The header swaps "Sky" for "Hi, {name}", falling back to
  "Hi there" while no name is set.
- 💊 **Profile pill.** A tappable avatar-and-name pill next to the gear opens the editor; before a
  name exists it offers "Set name" instead.
- ⚙️ **Settings → Profile → Display name.** The same sheet, reachable from Settings, with clear
  and save actions.

### MIT License & Brand

- 📄 **MIT License.** Re-licensed Sky's own source code under the permissive MIT License. Third-party dataset and geometry notices maintained in `NOTICE.md`.
- 🏷️ **Sky identity.** Finalized brand consolidation and documentation across all README, PRODUCT, and DESIGN specifications.

### UI & Accessibility Hardening

- ♿ **Focus traps & ARIA dialogs.** Bottom sheets and modal dialogues now trap keyboard focus with `focusTrap`, set `aria-modal="true"`, and provide explicit accessible names and labels across forms, steppers, and interactive SVGs (BodyMap / Heatmap).
- 🎨 **WCAG AA contrast.** Elevated `--label-2` alpha ramp to 0.68 (dark) and 0.72 (light) ensuring ≥ 5.2:1 contrast ratio against card backgrounds. Added `--on-orange` contrast token and refined printable plan export palette.
- ⚡ **Compositor-accelerated animations.** Replaced layout-thrashing width transitions on progress bars and switches with GPU-composited `transform: scaleX` and `translateX`.
- 📐 **Visual distillation.** Removed heavy side-tab accent borders in favor of Apple HIG compliant hairline inset outlines and refined card groupings.

### Declarative Home Voice

- 📊 **Factual training volume.** Replaced gamified streak counters and flame icons on the Home bottom card with honest weekly training volume and progress, aligning with the declarative tone in `PRODUCT.md`.

### Architecture Modularization

- 🧩 **Domain sheet modules.** Extracted catalogue browsing (`sheets/catalogue.jsx`) and active workout session sheets (`sheets/session.jsx`) from the monolithic `sheets.jsx` hub.
- 🧱 **Named set and entry readings.** "Work set", "performed", "trained entry" and the per-entry muscle weights each have one named reading (`isWorkSet` / `isPerformed` / `workSets` / `doneWorkSets` / `hasWorkSet` / `muscleWeightsOf` / `lastTrainedByMuscle` / `lastWorkSetAt`), and every surface — body map, fatigue, strength rows, superset flow, session counters — applies the same precedence instead of carrying its own copy.
