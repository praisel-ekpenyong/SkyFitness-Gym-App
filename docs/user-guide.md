# Sky user guide

How to use each part of Sky. The formulas behind the numbers are in
the code under `frontend/src/lib/`, and the words Sky uses are defined in the
[glossary](../GLOSSARY.md).

## Getting around

- **Home:** today's routine, your week and your body weight.
- **Plan:** your week schedule and routines.
- **Start** (middle button): starts today's routine, or resumes the workout in progress.
- **Stats:** muscle maps, charts and history.
- **Exercises:** the exercise catalogue.
- **Settings:** the gear on Home, or the sidebar on desktop.

## Home

- Tap a day in the week strip to train a different routine that day, or to rest. This does not
  change your week schedule. **Edit schedule** does the same for today.
- The large card starts today's routine. On a rest day it shows what is still recovering.
- Tap one of today's exercises to see its details.
- The weekly progress card shows workouts this week and your streak. Tap it for the calendar.
- The body weight card has **Log** and **Goal** buttons and a chart.

## Plan

Tap a day to give it a routine or make it a rest day. Tap **New** to make a routine. With no
routines yet, you can load a starter plan:

- **Push / Pull / Legs:** three days a week.
- **5-day hypertrophy:** Upper, Lower, Push, Pull and Legs.

Both are also in Settings, and you can edit them afterwards.

### Edit a routine

- Rename it, pick an icon, and see which muscles it hits.
- Choose the progression rule. It applies to every exercise without its own rule.
- Tap an exercise to set sets, reps or time, weight, rest, notes and its own rule. You can also
  mark it as bodyweight or as reps per side.
- Move exercises with the arrows. **Superset with above** pairs two to do back to back.
- Add, replace or remove exercises, or delete the routine.

### Share a plan

Tap **Share** on Plan.

- **Export plan file** holds your routines only: no workouts, weigh-ins or settings.
- **Import a plan file** adds its routines as new ones. You choose whether its week schedule
  replaces yours.
- **Print / Save as PDF** makes a clean printout. No exercise is split across two pages. The
  native apps do not have this.

## Workout

### Start

Before the first workout of the day, Sky asks for your body weight. You can skip it. Then start
today's routine, another routine, or a **freestyle workout** where you add exercises as you go.

### Log sets

- Change weight and reps with the step keys, or type them. Tap **Log set** when the set is done.
  A set you leave unticked counts as a miss.
- Each exercise shows what you did last time, your target and the reason for it.
- Barbell lifts show the plates per side.
- **Add warm-up set** adds sets that never count towards progression or fatigue.
- **Add set** and **Remove set** change the number of sets.
- Timed holds have a **Start set** timer. Cardio logs minutes and speed.
- A small badge appears when a set meets its target or moves you forward.

### Rest

Logging a set starts the rest timer. Add or take off 15 seconds, or skip it. The default length
is set in Settings (60 to 180 seconds), and each exercise can have its own.

### Change the workout

- **Exercise 2 of 6** at the top lists every exercise. Tap one to go to it.
- **Set 2 of 4** shows every set, so you can open or correct another one.
- **Note** saves cues or machine settings. **Details**, on the photo, shows the animation and steps.
- **Replace** swaps the exercise. **Add exercise** adds one.
- **Edit workout** reorders, replaces, removes, and pairs or unpairs supersets.
- The chevron at the top minimises the workout. Come back with **Resume**.
- **Discard workout** throws it away.

### Finish

Tap **Finish**. Sky asks first if sets are still open or only warm-ups are ticked. The summary
shows duration, volume, sets, records, what changes next time and the muscles you trained. If you
changed the routine during the workout, you can choose to update the saved routine.

## Progression rules

| Rule | How it moves |
| --- | --- |
| **Linear** | Hit every rep in every set and the weight goes up. Three misses in a row bring a deload. |
| **Greyskull LP** | Two straight sets, then a last set to failure. Beat the target on that set and the weight goes up, twice as much if you double the reps. One failure resets the weight by 10 %. |
| **Double progression** | Work up a rep range at one weight. Reach the top in every set and the weight goes up. A first set below the range, or a long stall, brings it down. |
| **Add time** | Hold every set for the full time and the target gets longer. |
| **Bodyweight** | Add reps after each clean workout. At the top of the range, add a set and start again. |
| **No automatic progression** | Targets stay where you set them. |

If the load is already as low as it goes, Sky holds the target.

## Exercises

- Search by name, filter by muscle or equipment, and star favourites.
- Tap an exercise for its animation, muscles, how-to steps, your best, and an estimated 1RM
  calculator.
- **Add** in the list and **Add to a routine** in the details both put it in a routine.
- **Create your own exercise** with a name and a primary muscle. Secondary muscles and a
  description are optional. You can edit or delete it later. It has no animation.

## Stats

- **Tiles:** total workouts (opens history), active days this month (opens the monthly recap),
  weeks trained, current and best streak (open the calendar), and your 30-day weight change. A
  streak is the number of weeks in a row with a workout.
- **Muscle maps:**
  - **Balance:** sets per muscle over a week, 30 days, 90 days or all time.
  - **Fatigue:** how recently each muscle was trained.
  - **Strength:** how much strength Sky estimates you have kept. Tap a muscle for its exercises.
  - **Volume:** this week's sets against a range per muscle. **Edit ranges** picks a training
    style (low, standard or high) or sets your own range for a muscle.
- **Exercise progress:** one point per workout for the top set, estimated 1RM or effort.
- **Activity:** the last 12 months, shaded by time trained.
- **Strength levels:** an approximate level, from Beginner to Elite, for the main lifts. It needs
  your sex in Settings and a weigh-in. Birth year is optional and adjusts levels from age 40.
- **Effort:** how close to failure your sets were. It appears once you rate sets.
- **Body weight** and **recent workouts**.

An estimated 1RM is a calculation from one set, not a tested max. Sky does not estimate from sets
above 12 reps.

## History, calendar and recap

- **History** lists every workout. Open one to see its sets, notes, records and muscles, or to
  delete it. **Correct sets** fixes a mistyped number, or a set ticked or left unticked by mistake.
  Records, stats and the next target follow. Each exercise keeps at least one ticked set.
- **Calendar** marks trained, planned and rescheduled days. Tap a trained day for details, or any
  other day to plan a session.
- **Monthly recap** shows workouts, time, volume, sets and records, compared with the month
  before once the month is over.

## Body weight

Log a weigh-in from Home or Stats. A second entry on the same day replaces the first. The log
sheet lists recent weigh-ins, where you can delete one. A goal weight is drawn on the chart, and
changes are coloured by whether they move towards it.

## Settings

- **Profile:** display name for the greeting, sex and birth year. Sex and birth year are used only
  for strength levels, and stay on your device.
- **Weight unit:** kg or lb. Routines and the goal weight are converted. Logged workouts and
  weigh-ins keep the numbers you entered and are shown in the new unit. Finish the workout in
  progress first.
- **During a workout:** rest length, keep the screen awake, sounds, and effort per set. Effort can
  be RIR (reps left in reserve) or RPE (a 10-point scale). Progression ignores it.
- **Notifications** (native apps only): a reminder on days with a routine planned.
- **Appearance:** dark or light theme, male or female body diagram, and accent colour.

## Your data

- **Export backup** saves your whole profile to one file. Settings reminds you if you have not
  exported in the last 14 days.
- **Import backup** replaces everything with the file's contents. It first shows how many workouts
  are on this device and in the file, and the date of the last one in each.
- **If Sky can't read your log** when it opens, it says so and changes nothing. Reload to try again,
  or start with an empty log and import a backup.
- **Import from another app** reads FitNotes, Strong and Hevy CSV files, or body weight from
  Apple Health's `export.xml`, with a progress bar while a large file is read. Export from the other
  app in English. When the file does not say whether its weights are in kg or lb, or which way round
  its dates are, Sky asks. Rest timers in a Strong file are left out. Imports add to
  your profile and never overwrite a workout. Separate sessions on the same day stay separate
  when the file marks them, and a workout you already have is skipped. A weigh-in you already
  have for a day is kept.
- **Reset everything** deletes your plan, workouts and body weight on this device. It cannot be
  undone, so export a backup first.

Clearing your browser's site data also deletes your log.
