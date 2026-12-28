# Sky user guide

How to use each part of Sky. The formulas behind the numbers are in
the code under `frontend/src/lib/`, and the words Sky uses are defined in the
[glossary](../GLOSSARY.md).

## Getting around

- **Today:** your week and today's workout.
- **Plan:** your week, your routines and your history. The gear for **Settings** is here too.
- **Progress:** your lifts, your body weight and the muscles you train.
- **Exercises:** the exercise catalogue.

### Add Sky to your Home Screen

Sky then opens full screen, like your other apps.

- **iPhone:** do this before you log anything. Safari and the Home Screen keep separate logs, so what you
  log in Safari does not move over. Tap Share, then **Add to Home Screen**. If you see no Share button,
  tap the three dots first. Sky shows these steps before your first plan.
- **Android:** your log comes with it. Sky offers this once, after a workout.

## Today

- Tap a day in the week strip to train a different routine that day, or to rest. This does not
  change your week schedule.
- **Start workout** starts today's routine, or resumes the workout in progress. On a rest day,
  **Train anyway** lets you pick one.
- Tap the line under the workout name to see its exercises.

## Plan

Plan shows this week: what you did, what is still to come and how many planned workouts are done.

- Tap a workout you did to open its details.
- Tap any other day to change that date only: train a different routine, or rest.
- Tap **Edit week schedule** to set the routine for each weekday.
- A day marked **Missed** lets you log the workout, log something else you did, do it today or skip
  it. A workout done on another day this week still counts, so its day is not marked missed.
- If you change an earlier day to a routine planned for later this week, the later day is freed once you
  do it. To train it twice, set the later day to that routine too.
- If you move a routine off its day to a later one and do it before then, the later day is freed.

Tap **New routine** under **Routines** to make
one. With no routines yet, you can load a starter plan:

- **Push / Pull / Legs:** three days a week.
- **5-day hypertrophy:** Upper, Lower, Push, Pull and Legs.

Both are also in Settings, and you can edit them afterwards. If you already have routines, Sky asks
first. Your routines are kept, only the plan's routines you don't have yet are added, and the plan
takes over its days of the week.

### Edit a routine

- Tap its name to rename it. Below the exercises you see which muscles it trains.
- Choose the progression rule. It applies to every exercise without its own rule.
- Tap an exercise to set sets, reps or time, weight, rest, notes and its own rule. You can also
  mark it as bodyweight or as reps per side.
- The three dots hold **Reorder and superset**, **Choose its days**, **Pick an icon** and
  **Delete routine**.
- Add, replace or remove exercises.

### Share a plan

Tap **Share or import** under Plan, Routines.

- **Export plan file** holds your routines only: no workouts, weigh-ins or settings.
- **Import a plan file** adds its routines as new ones. You choose whether its week schedule
  replaces yours.
- **Print / Save as PDF** makes a clean printout. No exercise is split across two pages. The
  native apps do not have this.

## Workout

### Start

Before the first workout of the day, Sky asks for your body weight. You can skip it, or turn the question off in Settings. Then start
today's routine, another routine, or a **freestyle workout** where you add exercises as you go.

### Log sets

- Change weight and reps with the step keys, or type them. Tap **Log set** when the set is done.
  A work set you don't log counts as a miss.
- Tap **Set 1 of 4** to see every set, what you did last time, your best and the reason for the
  target. You can change, add or remove any set there. Sky asks before it removes a logged set.
- Hold plus or minus to keep changing the number.
- Barbell lifts show the plates per side.
- **Undo** takes back the set you just logged.
- Warm-up sets, added from the same list, never count towards progression or fatigue.
- Timed holds have a **Start set** timer. Cardio logs minutes and speed.
- A small badge appears when a set meets its target or moves you forward.

### Rest

Logging a set starts the rest timer. Add or take off 15 seconds, or skip it. The default length
is set in Settings (60 to 180 seconds), and each exercise can have its own. The rest keeps counting
when you go to the next exercise, and when Sky reloads.

When the time is up, Sky says **Rest over** and counts how long ago that was until you log the next
set. Log set ignores taps for the first second, in case you were reaching for Skip rest.

### Change the workout

- The three dots hold a note for the exercise, **Replace exercise**, **Start a rest**, supersets and
  **Remove exercise**.
- The play button on the photo shows the animation and steps.
- Tap **Exercise 1 of 6** to see the whole workout, jump to another exercise, add or reorder
  exercises, finish early, or **Discard workout**.
- The chevron at the top minimises the workout. Come back with **Resume workout**.

### Finish

Tap **Finish workout** after the last exercise. Sky asks first if sets are still open or only warm-ups are logged. With nothing
logged there is nothing to save, so it offers to discard the workout. The summary
shows duration, weight lifted, sets, records, what changes next time and the muscles you trained. If you
changed the routine during the workout, you can choose to update the saved routine.

## Progression rules

| Rule | How it moves |
| --- | --- |
| **Linear** | Hit every rep in every set and the weight goes up. Three misses in a row and it drops. |
| **Greyskull LP** | Two straight sets, then a last set to failure. Beat the target on that set and the weight goes up, twice as much if you double the reps. Miss once and it drops 10%. |
| **Double progression** | Work up a rep range at one weight. Reach the top in every set and the weight goes up. A first set below the range, or a long stall, brings it down. |
| **Add time** | Hold every set for the full time and the target gets longer. |
| **Bodyweight** | Add reps after each clean workout. At the top of the range, add a set and start again. |
| **No automatic progression** | Targets stay where you set them. |

If the load is already as low as it goes, Sky holds the target.

## Exercises

- Search by name, open a body part, filter by muscle or equipment, and save exercises with the star.
- Sky keeps your place when you open another tab. Tap **Exercises** again to go back to the first page.
- Tap an exercise for its animation, muscles, how-to steps, your best, and an estimated 1RM
  calculator.
- **Add to a routine** works from the list and from the details.
- **Create your own exercise** with a name and a primary muscle. Secondary muscles and a
  description are optional. You can edit or delete it later. It has no animation.

## Progress

- **Lifts:** pick a lift to see its curve: one point per workout for the top set, estimated 1RM or
  effort.
- **All training**, under the lift: one row each for **Other lifts**, **Strength levels**, **Effort** and
  **Your training**. Tap a row to open its page, and the cross or Back to return.
  - **Other lifts:** every other lift you have logged, with its latest weight and its change. Tap one to
    see its curve.
  - **Strength levels:** an approximate level, from Beginner to Elite, for the main lifts. Each
    bar runs from your level now to the next one, with your best recent set and a set that would reach the
    next level. It needs
    your sex in Settings and a weigh-in. Birth year is optional and adjusts levels from age 40.
  - **Effort:** how close to failure your sets were. It appears once you rate sets.
  - **Your training:** the last 12 months, every day shaded by time trained (tap on or near a trained
    day to open it), then total workouts, active
    days this month (opens the monthly recap), weeks trained, current and best streak (open the
    calendar). A streak is the number of weeks in a row with a workout.
- **Muscles:** a front and back body. **Show** switches what it shows:
  - **Sets:** sets per muscle over a week, 1 month, 3 months or all time.
  - **Fatigue:** how recently each muscle was trained.
  - **Strength kept:** how much strength Sky estimates each muscle has kept. Tap a muscle for its exercises.
  - **Volume:** this week's sets against a range per muscle. **Edit ranges** picks a training
    style (low, standard or high) or sets your own range for a muscle.
- **Body weight:** your weigh-ins and goal.

An estimated 1RM is a calculation from one set, not a tested max. Sky does not estimate from sets
above 12 reps.

## A workout you forgot to log

Tap a day you missed and choose **I did it, log it**. The workout opens as a list, filled in with what
Sky would have suggested that day. Untick what you skipped, tap an exercise to change its sets, then
save. It counts like any other workout, but has no length because nobody timed it. For an older day,
open History, then Calendar, and tap the day. For today, tap today on the week.

## History, calendar and recap

- **History** lists every workout. Open one to see its time, weight lifted, muscle split, sets and
  records, or to delete it. **Note** beside an exercise opens what you wrote. **Edit workout** fixes a mistyped number, or a set logged or left open by mistake.
  Records, stats and the next target follow. Each exercise keeps at least one logged set.
- **Calendar** marks trained, planned and rescheduled days. Tap a trained day for details, or any
  other day to plan a session. A day whose routine you already did, or moved, reads as a rest day,
  and its menu says why.
- **Monthly recap** shows workouts, time, weight lifted, sets and records, compared with the month
  before once the month is over.

## Body weight

Log a weigh-in from Progress, Body weight. To log one for an earlier day, tap the date and pick the
day. A second weigh-in on the same day replaces the first. Every weigh-in is listed by month under the
chart: tap one to correct its weight or delete it. Workouts keep the body weight they were logged
with. A goal weight is drawn on the chart, and a change towards it turns yellow.

## Settings

- **Profile:** sex and birth year. Sex and birth year are used only
  for strength levels, and stay on your device.
- **Weight unit:** kg or lb. Routines and the goal weight are converted, and
  routine weights are rounded to ones you can load. Switching back restores any you have not changed. Logged workouts and
  weigh-ins keep the numbers you entered and are shown in the new unit. Finish the workout in
  progress first.
- **During a workout:** rest length, keep the screen awake, sounds, whether to ask for your body weight,
  and effort per set. Effort can be RIR (reps left in reserve) or RPE (a 10-point scale).
  Progression ignores it.
- **Notifications** (native apps only): a reminder on days with a routine in your week schedule, also when you moved
  that day or already did its routine.
- **Appearance:** male or female body diagram.

## Your data

- **Back up now** saves your whole profile to one file. When you have not backed up in the last 14
  days, Settings reminds you and shows a large button for it as well. Sky also offers a backup after
  your third workout, and after a workout once the last backup is more than 14 days old. If you choose
  **Not now**, it waits two weeks. Where your phone's browser can share the file, Sky opens the share
  menu so you can save it to a cloud drive. Otherwise it downloads the file.
- **Restore a backup** replaces everything with the file's contents. It first shows how many workouts
  are on this device and in the file, and the date of the last one in each. Finish or discard a
  running workout first.
- **If Sky can't read your log** when it opens, it says so and changes nothing. Reload to try again,
  or start with an empty log and restore a backup.
- **Import from another app** reads FitNotes, Strong and Hevy CSV files, or body weight from
  Apple Health's `export.xml`, with a progress bar while a large file is read. Export from the other
  app in English. When the file does not say whether its weights are in kg or lb, or which way round
  its dates are, Sky asks. Rest timers in a Strong file are left out. Imports add to
  your profile and never overwrite a workout. Separate workouts on the same day stay separate
  when the file marks them, and a workout you already have is skipped. A weigh-in you already
  have for a day is kept.
- **Reset everything** deletes your plan, workouts and body weight on this device. It cannot be
  undone, so it shows when you last backed up and offers a backup first.

Clearing your browser's site data also deletes your log.
