# Sky

A single-user, no-login gym and body-weight tracker: plan routines, log workouts against them, and derive progression, strength and recovery from what was actually logged. Everything lives on the device.

## Language

One thing has one name, here and on screen. Where the term is too technical for a lifter, its entry has an _On screen_ line with the label the app shows instead.

### Screens

**Today**:
The first tab: this week's days and today's workout.
_Avoid_: Home

**Plan tab**:
The tab holding the week, the Routines, History and Settings. "Plan" alone means the Plan itself, not this tab.

**Progress**:
The tab that reads the Training log back as Lifts, Muscles and Body weight.
_Avoid_: Stats

**Exercises**:
The tab for browsing the Catalogue.
_Avoid_: library

### Data & identity

**Profile**:
One person's data — settings, routines, week schedule, history, weigh-ins, custom exercises.
_Avoid_: user, account

**Guest mode**:
Using Sky without signing in anywhere; the profile exists only on this device.
_Avoid_: offline mode, anonymous mode

**Backup**:
A complete copy of the Profile as one file, for safekeeping or moving devices. Making one is to **back up**.
_Avoid_: export (only a Plan file is exported)

**Backup reminder**:
The prompt in Settings to back up, shown once the Profile holds a Routine, a Workout or a Weigh-in and no Backup was made in the last 14 days.
_Avoid_: backup nag

**Restore**:
Loading a Backup. Replaces the current Profile wholesale on confirmation. A Backup saved by a newer version of Sky is refused and changes nothing.
_Avoid_: import (an Import only adds), sync

**Reset**:
Replacing the profile with factory defaults wholesale — Restore with no Backup loaded. Never touches Backups or the device's storage wiring; there is nothing to undo.
_Avoid_: wipe cache, clear data, factory reset (Android OS action)

**Import**:
Bringing partial or outside data into a Profile (shared plan files, CSV histories from FitNotes/Strong/Hevy, Apple Health weigh-ins). Imports merge rather than replace: imported Routines get new IDs, a Workout is skipped only when that same Workout is already present, and an existing Weigh-in for a date wins.
_Avoid_: sync; import for loading a Backup (that is Restore, which replaces)

**Delete / Remove / Discard**:
**Delete** destroys something saved, **Remove** takes a Set or an Entry off, and **Discard** drops an Active workout or an unsaved Past workout.

**Static build**:
Sky ships as a static frontend only; there is no backend to fall back on. Every feature must work from local data alone.

**Read-time unit normalization**:
Reading logged numbers (Workouts, Weigh-ins, Session body weight) in the Profile's unit, from the unit stamped on each one, without rewriting them. Plans and settings (Routine weights and steps, the Goal weight) carry no stamp, so switching units converts them in place. A switch also stamps any Workout or Weigh-in that has no unit yet, and is refused during a workout. See ADR 0031.
_Avoid_: data migration, unit conversion migration, history rewriting

### Planning

**Routine**:
A named, ordered list of exercises with targets — the reusable thing you train ("Push Day").
_Avoid_: plan, template, program, split

**Plan**:
Your Routines together with the Week schedule — what you intend to train and when. The starter plan and the hypertrophy plan are built-in Plans you can load.
_Avoid_: program, split; "plan" for a single Routine or a single exercise's Target

**Week schedule**:
Which routine belongs to each weekday, repeating every week.
_Avoid_: weekly plan, weekly schedule, every week

**Rest day**:
A day with no Routine: a weekday left empty in the Week schedule, or a Rescheduled day set to rest.
_Avoid_: off day; plain "rest" (that is the interval between sets)

**Rescheduled day**:
A date given a different Routine, or a rest, in place of what the Week schedule says. Within a week the Routine moves rather than repeats. Put Wednesday's missed Routine on Friday and Wednesday is no longer a Missed day. Put Friday's Routine on Wednesday and, once it is trained there, Friday is a Freed day. A Routine taken off one day and put on another has moved, so training it before its new day counts and frees that day. To train it on both days, reschedule Friday to it as well. A Routine taken off its day leaves the week's planned total, unless it is trained on any day that week: then it counts as planned and done.
_Avoid_: day override, re-planning

**Freed day**:
A planned day with nothing left to do, because its Routine was trained on, or moved to, another day that week. Every screen shows it as a Rest day, or as trained when another Workout was done on it, and its menu says why. Workout reminders do not know about it. Choosing the Routine for that day again plans it a second time. A day already changed to that Routine by hand is the exception: choosing it changes nothing, and training it there fills the day.
_Avoid_: free day (sounds like a Rest day), moved day (a Routine done early was never moved)

**Missed day**:
A past day this week whose Routine was not trained on any day, with no other Counted workout on the day itself. Monday's Routine done on Tuesday, or another Routine done on Monday, leaves Monday not missed. Each Workout fills one planned day only. When Tuesday's Routine is done on Monday, it fills Tuesday; Monday's Routine still counts in the week's planned total, without a Missed mark. Days up to and including the first Workout ever logged from a current Routine are never missed.
_On screen_: "Missed"
_Avoid_: Miss (that is a session judged against its Target)

**Extra workout**:
A Counted workout this week that fills no planned day and is not a Routine taken off its day. It adds to the week's count as "plus 1 extra", never to the planned total.

**Routine sync**:
Updating an originating Routine from the final state of an Active workout on the workout complete sheet. Syncs structural changes (additions, removals, replacements, reorderings, supersets), performed work set counts, and updated exercise notes, leaving unperformed exercises intact with planned set counts and leaving progression-managed weights to the progression engine.
_Avoid_: save workout as routine, auto-update plan

**Plan file**:
A Plan exported as one shareable file: routines, the week schedule, and the custom exercises those routines use, plus the unit their weights are in. Never carries workouts, weigh-ins or settings; importing it adds fresh routines, never overwrites yours, and converts weights to your unit.
_Avoid_: calling the file itself "the Plan"

### Exercises

**Catalogue**:
Every exercise Sky knows for one profile: the built-in exercises plus the profile's custom exercises (a custom one shadows a built-in of the same id). Each has a name, body part, equipment, Primary muscle and Secondary muscles.
_Avoid_: library, exercise DB

**Custom exercise**:
An exercise you created yourself with a Primary muscle and optional Secondary muscles, kept in the profile and treated as part of the catalogue everywhere.

**Saved exercise**:
An exercise the lifter starred for quick access in Exercises and the exercise pickers.
_Avoid_: favorite, bookmark, starred lift

**Used exercise**:
An exercise in at least one Routine or logged Workout, derived from the Profile and never starred by hand.
_On screen_: "Used"
_Avoid_: chosen, favorite

**Primary muscle**:
The main muscle an exercise is designed to train, receiving full (100%) training stimulus and driving the default muscle categorization.
_Avoid_: target muscle, main muscle

**Secondary muscle**:
A supporting or assisting muscle recruited during a movement, receiving partial (40%) training load against the muscle map.
_Avoid_: auxiliary muscle, helper muscle

**Muscle filter**:
The 21 canonical anatomical muscle groups (matching the muscle map) plus cardio, used to filter exercises in Exercises and the exercise pickers, plus a Shoulders chip that matches any of the three shoulder heads. The custom-exercise muscle picker offers the 21 and cardio, without the Shoulders chip.

**Body part**:
The coarse grouping of catalogue exercises (chest, back, waist…); also the fallback muscle mapping for customs that name no muscles — the part's main muscle becomes the exercise's Primary muscle and the part's others its Secondary muscles, weighted like any exercise, not spread fractionally across them.
_Avoid_: reading a body part as a partial credit split between several muscles

**Unknown exercise**:
The placeholder for an id that resolves to nothing — a deleted custom, a foreign dataset. Rendered, removable, never fatal.
_Avoid_: missing exercise

**Exercise replacement**:
Swapping an Entry in a Routine or Active workout for another catalogue exercise. The replacement inherits the original position and superset pairing, seeds targets from its own history (scoped to that slot when the Routine or Active workout holds the exercise more than once), and in an Active workout is session-local during training (leaving the underlying Routine unchanged unless the lifter opts into Routine sync on the workout complete sheet, and prompting confirmation before discarding any performed sets).
_Avoid_: exercise substitution, exercise swap

**Exercise reordering**:
Changing the sequence of entries in a routine or an active workout. In an active workout, reordering is session-local during training, non-destructive, and adheres to positional superset rules (with an optional Routine sync on the workout complete sheet).
_Avoid_: rearranging exercises, exercise rearranging, shuffling

**Exercise note**:
A free-form text note on an Entry in a Routine or Workout, holding setup cues or session observations.
_Avoid_: comment, exercise comment, cue (unless describing the text itself)

### Logging a session

**Target**:
What was prescribed for an exercise before training: sets × reps/seconds/minutes, weight, and how it's logged. Finished workouts keep the target they were trained against, so history can be read back honestly. In-memory helper functions receive this configuration shape as `cfg`.
_Avoid_: plan (for a single exercise)

**Active workout**:
The one session currently in progress. At most one exists; it survives closing the app.

**Workout**:
A finished, dated training session in the Training log: entries and a Session body weight.
_Avoid_: session (never on screen, and never as the noun for the record). In code, "session" appears only inside GLOSSARY terms that contain it (Session progress, Session body weight, Session boundary, Session muscle distribution); elsewhere code says Workout or Active workout. A ratchet counts the rest (`frontend/scripts/check-session-names.mjs`).

**Past workout**:
A Workout the lifter enters after training, on that day or an earlier one, without an Active workout. It is filled in from the Training log before that day, has an unknown duration, and counts like any other Workout once saved.
_Avoid_: backdated workout, manual entry

**Correction**:
A change the lifter saves to the set values or performed marks of one finished Workout, to put right what was logged wrong. It adds, removes and reorders nothing.
_On screen_: "Edit workout"

**Training log**:
Every finished Workout in the Profile, in date order, and the only source of Best, Records, last session, Tonnage, an Entry's result in its Mode, and the Estimated 1RM series. Loads are read in the Profile's unit, and nothing about these readings is remembered outside the log.
_Avoid_: history cache, remembered weights

**Week streak**:
Weeks trained in a row. A week counts when it holds a Counted workout. The current week stays open until it ends; any earlier week without one breaks the streak. Nothing covers a missed week and there is no setting. Recomputed from the Training log on every read.
_Avoid_: weekly streak, streak alone (a Run is not a streak), freeze

**Counted workout**:
A Workout with at least one performed Work set. Only these fill a planned day, keep a Week streak and make a Trained day. A warm-up-only Workout is still saved, listed in History and included in its month's number of workouts.

**Trained day**:
A day holding a Counted workout. The Calendar dot, Today and the count on Progress all read it, so a warm-up-only day is not a Trained day.
_Avoid_: active day ("active" is the workout in progress), training day, workout day (that is a day the reminder has something scheduled)

**Entry**:
One exercise within a routine or a workout; holds its sets.

**Set**:
One performance of an exercise — weight × reps, held seconds, or minutes × speed — plus whether it was performed (checked off). An unchecked set counts as not having happened, everywhere. In UI presentation components and row manipulation helpers (`insertWarmupRow`, `removeRowAt`), a set on screen is referred to as a **Row**.

**Performed**:
A set that was checked off; an unchecked set counts as not having happened, everywhere. The flag is spelled `done` in code.
_On screen_: "logged"
_Avoid_: ticked, done, finished (for a Set); completed (that word belongs to Hit/Miss judgement)

**Work set**:
Any set that is not a warm-up. All metrics, judgements and rules read work sets only.
_Avoid_: working set

**Warm-up set**:
Prep sets explicitly marked as such; excluded from every metric, judgement and progression decision.
_Avoid_: treating an unticked warm-up as a miss

**Session progress**:
How far the Active workout has come, counted in work sets only — warm-ups never move it. One reading of progress serves every surface that shows or asks about it.
_Avoid_: counting warm-ups toward done; a separate progress reading per surface.

**Workout summary**:
The work-set count, duration and Tonnage of one Workout or a span of Workouts. One reading serves every surface; a Workout with no valid end has an unknown duration, never zero.
_Avoid_: counting warm-ups as sets; a separate count per screen.

**Freestyle workout**:
A workout started without a Routine; exercises are added as it goes. Each is seeded from the last time it was trained (its Previous session), not generic defaults. When the workout already holds the exercise, the new slot's rows come from its own past sets, else from the Target entered (see Progression stream). The Target suggested on adding still reads the whole last session.

**Superset**:
Adjacent entries paired to be trained back-to-back. Pairing is positional: reorder or unlink and the group dissolves. Code calls the grouping `group`, never `unit` (unit means kg/lb).
_On screen_: "Superset with next exercise", "Superset with previous exercise", "Split superset"
_Avoid_: circuit, giant set; unlink

**Step**:
One stop on an Active workout's ladder: a lone Entry, or a whole Superset. The progress ladder moves by Steps, and Session progress is also read per Step.
_Avoid_: unit, block, station; "Step" on screen for the Increment

**Rest**:
The recovery interval between sets, between rounds of a superset, or between exercises.
_Avoid_: break, rest period, pause

**Rest duration**:
The length of a rest. The lifter sets one in Settings, and an exercise in a Routine may set its own for the rest after its sets; "Default" on the exercise means the one in Settings; any duration picked on the exercise is its own, even one equal to Settings, and stays put when Settings changes. After a Superset round the longest Rest duration among its Entries applies. A Manual rest uses the one in Settings.
_Avoid_: rest time, rest setting

**Rest timer**:
The countdown showing a rest in progress; the same one whether the rest followed a set or was started by hand.
_Avoid_: break timer, recovery clock

**Manual rest**:
A rest the lifter starts by hand, not one that follows a performed set.
_Avoid_: quick timer, custom timer, on-demand rest

**Weigh-in**:
One dated body-weight entry in the Body-weight log; at most one per day.
_Avoid_: entry, check-in
_Distinct from_: Session body weight, and from "bodyweight" meaning a no-load exercise.

**Body-weight log**:
The ongoing series of Weigh-ins under Progress, Body weight, read against a Goal weight.
_Avoid_: bw (on a workout that spelling means the Session body weight)

**Session body weight**:
The body weight stamped on one Workout, giving bodyweight-exercise loads their context. Code calls it `bw` (the stored key); the bodyweight-exercise flag is `bodyweight` in code, never `bw`.
_Avoid_: weigh-in (that is a Body-weight log entry)

**Goal weight**:
The body weight the lifter is aiming for, drawn as a line on weight charts; changes are coloured by whether they move toward it.
_Avoid_: goal for anything else (a muscle has a Volume range); target weight (Target means an exercise's prescription)

### How an exercise is measured

**Mode**:
How an exercise is logged: **reps** (weight × reps), **time** (a held duration, optionally weighted), **cardio** (minutes × speed). A mode rides on the exercise, not the body part.
_Avoid_: type

**Hold timer**:
The countdown that times a **time**-mode set while it is held, distinct from the rest timer.
_Avoid_: work timer, set timer

**Bodyweight exercise**:
An exercise that carries no load of its own, so any entered weight means *added* weight (a belted dip reads "+10 × 12"). A default from the catalogue's equipment, overridable per exercise.
_Never confuse with_: Session body weight.

**Per-side (unilateral)**:
Reps are logged as the total across both sides; the split is derived for display, never entered. Targets therefore step by two.
_Avoid_: logging each side separately

**Effort rating**:
An optional per-set rating of closeness to failure. A set is rated on one scale and never rewritten onto the other; switching the setting changes only what future sets ask for. RPE 6–10 limits what can be entered in Sky, not what imported history may hold: an import keeps a lower RPE as logged, as long as it is above 0. An imported RPE of 0 or below, an imported RIR below 0 and anything that is not a number count as not logged, while RIR 0 is a rating. Each rating is judged on its own: a row with both columns keeps a valid RIR, otherwise a valid RPE, and its effort is blank only when neither is valid. Values above 10 cap at 10.

**RIR / RPE**:
The two effort scales. RIR counts reps left in the tank (0 = failure); RPE reads the same thing from the top (RPE 8 ≈ RIR 2). Aggregation happens in RIR because it has a true zero.

**Hard set**:
A rated set at RIR 3 or below — close enough to failure to drive adaptation.
_Avoid_: using "hard" informally for heavy

### Judging & progression

**Hit / Miss**:
How a session is judged against its target. A performed set that reached its target is a hit; fewer reps, an unticked set, or sets that were never added are misses. A session that fell apart cannot advance the load.

**Progression rule**:
The named rule that derives the next target from history: off, linear, Greyskull LP, double progression, add-time. Rules are pure readings of the log — fixing a mistyped set immediately changes the next prescription.

**Progression stream**:
The slice of history one rule reads for one Target shape: exercise, Mode, planned set count, and top reps or seconds. Weight, the rep-range bottom, per-side logging, and the rule itself are outside the shape — changing them does not start a new stream, while changing the Target shape does. One shape carve-out: a bodyweight session (reps mode, a Bodyweight exercise with no load on the plan) matches on Mode and planned set count alone and reads its ceiling from `repsMax`, since that ceiling lives outside the Target. The carve-out keys on the Bodyweight exercise flag, never on a saved weight of 0 alone: a barbell exercise saved at 0 keeps the full shape, and so does a Bodyweight exercise trained with a belt. A new stream's first session is its baseline, and its rows seed from the last working weight in the same Routine (else the Routine's plan weight). When a session or Routine holds several slots of one stream, each reads its own Entry from a Workout: first the one whose Target weight equals the slot's, else by order among the Entries no slot's weight claims. A Workout with no Entry for a slot is skipped for that slot. Row pre-filling picks each slot's Entry the same way. A duplicate slot (one of several slots of an exercise) pre-fills from its stream's Entries however old; only when none has a performed Work set (in the same Routine, if there is one) does it take an Entry in no other slot's stream, and with none of those it starts from its own Target. A lone slot follows the latest Workout, reading every Entry of the exercise when its stream's Entry there has no performed Work set. The stream's latest Workout is the slot's Previous session.
_Avoid_: exercise history (which implies every Target shape shares one); routine history (a stream can span Routines)

**Previous session**:
The one Workout a slot in an Active workout is shown against: its "Last time" line, the reason its Prescription gives and its row weights all name it. It is the latest Workout in the slot's Progression stream, read through the slot's own Entry, whichever Routine it came from. With no Workout in the stream yet (a baseline), it is the Workout the rows seed from, else the latest Workout of the exercise anywhere. The "Last time" line names the Workout's Routine (or Freestyle) whenever that is not the current Routine. A Freestyle slot and a replacement exercise follow the same rule. Workouts are ordered by date, then start time.
_On screen_: "Last time"
_Avoid_: last workout (any Workout of the exercise, in any stream); last time in this Routine (a stream can span Routines)

**Run**:
A consecutive stretch of sessions in a Progression stream at the same working value: the logged working load for reps work, the prescribed hold for add-time. A change of working value starts a new Run. Its first session is a baseline and never a Stall, except for linear, where a Miss there counts. Greyskull is the deliberate exception: every Miss resets, including a Miss at a Deload's new load.
_Avoid_: streak, block

**Prescription**:
The concrete next target a rule produces — weight/reps/seconds/sets — together with the reason it chose them. Always auditable; a suggestion you can't explain is one you stop trusting.
_On screen_: "Next time"
_Avoid_: suggestion

**Prescription record**:
The decision fields of a Prescription (`kind`, `weight`, `reps`, `sec`, `sets`) frozen onto a finished Entry. An Entry keeps two: `plan` is the Prescription for the next session, and `prescribed` is the one this session was given (null when it was given none, as in Freestyle). `prescribed`, never the Entry's own `plan`, says which hold, unloaded bodyweight reps and set count the session was asked for, and the load of a session nobody performed; a loaded lift's reps are judged by its Target. An Entry with a `plan` but no `prescribed` was finished before `prescribed` existed: what it was given is worked out from the stream's Workout before it, or is only its Target in Freestyle and in the stream's first Workout. An Entry with neither is judged by its Target and sets.
_Avoid_: storing a stall counter

**Prospective Prescription**:
The Prescription a session would record at the Session boundary if it finished now, read from the Active workout and the Training log while the session is still in progress. Milestone cues, the Progression summary and the boundary read the same Prescription, so what is shown mid-session cannot diverge from what is recorded.
_Avoid_: projected prescription, preview prescription, predicted target

**Increment**:
The exact step a fully hit session adds — bigger for lower-body lifts, overridable per exercise. It is added to the working value as logged, not snapped from zero; only a Deload is snapped to the equipment or timer grid. For add-time the step is seconds.
_On screen_: "Increase by"

**Rep progress**:
A session's weakest planned Work set reaching its aim — the previous weakest plus one rep step, clamped to the Target's rep range. Rep progress is not a Hit (the Target top is the Hit); it is the evidence that a double-progression climb is still moving, and it clears the Stall count. The Milestone cue shows how far the session moved the aim, as the double-progression rule recorded it; a bounce-guard hold and Bodyweight progression record none.

**Stall**:
For linear, consecutive Misses in the current Run, its first session included; a Deload starts a new Run. For Greyskull, every Miss — a reset at the reduced load is part of the program. For double progression and add-time, consecutive sessions in the current Run, after its baseline, that neither reach the Target top nor show progress — Rep progress for double, for add-time the weakest hold reaching the aim `min(working, previous weakest + Increment)`. A progress session clears the count. A Drop starts a new Run, so it clears the count too.
_Avoid_: counting every below-top double-progression session as a Miss

**Deload**:
Cutting the working value roughly 10% after enough Stalls — load for reps work, hold duration for add-time — snapped to a loadable step or timer step, and never below one Increment (5 s for a hold). Rep work returns to the bottom of the rep range. The first session at the new value is a new Run baseline. When the value cannot be reduced, the Prescription holds at the same value and says so.
_Avoid_: cascading Deloads; a same-weight "deload"

**Drop**:
Double progression's mirror of the load advance: when the first planned Work set of a session is performed below the rep-range bottom, the next Prescription (kind `down`) takes one Increment off the working load and returns to the range bottom, at once and on any session, a Run baseline included. Unperformed sets never trigger it, and it takes precedence over a Stall-count Deload. Like a Deload, it never goes below one Increment: a load under two Increments lands on one Increment, and at one Increment or less the Prescription holds and says so. A Drop starts a new Run. When it returns to the load of the Run before the heavier one, and that Run ended in a Hit, the next advance needs two Hits in the current Run (ADR 0033).
_Avoid_: calling it a Deload (that is the 10% cut after Stalls); dropping on a weak later set

**AMRAP**:
Greyskull's final set, taken to failure. Doubling its target reps earns a double increment.

**Bodyweight progression**:
Reps-mode progression when every performed work set was logged at zero weight, on any exercise: reps up to a rep-range ceiling, then added sets up to a set ceiling, and past that a human choice to add load or a harder variation. The target weight stands in only when no work set was performed.
_Avoid_: the Bodyweight exercise flag as the trigger. One heavier performed work set uses load progression instead. A timed session with no added weight stays on add-time.

**Session boundary**:
The transition when an Active workout finishes into a Workout; the sole point where progression rules evaluate performance and prescribe targets for future sessions.
_Avoid_: intra-workout progression, dynamic set adjustment, mid-session load jumping

**Milestone cue**:
An inline indicator on a checked-off Work set that reached its target, or, on the last planned Work set, the Rep progress, hold-aim progress, unlocked advance, or Greyskull AMRAP bonus the Prescription will record at the Session boundary. Warm-up sets are excluded; a sub-target set stays neutral, and a Hit on that last set still shows when the session earned no advance.
_Avoid_: set alert, failure banner, progress popup

**Progression summary**:
The section on the workout complete sheet presenting the next Prescription (load advance, rep aim, hold, drop, or deload) for each trained exercise.
_On screen_: "Next time"
_Avoid_: session verdict, workout recap

**Session muscle distribution**:
The section on the workout complete sheet presenting the training load per muscle in effective sets, distinguishing direct primary work from compound assistance.
_On screen_: "Muscles trained"
_Avoid_: muscle recap, workout split

**Muscle split**:
The section on the workout detail page giving each body region (Chest, Back, Shoulders, Arms, Core, Legs) its share of the workout's effective sets, as whole percentages that add up to 100. Traps count as Back.
_Avoid_: muscle distribution

### Strength & recovery

**Lift**:
Any exercise in the Training log, as Progress shows it. Holds and cardio count, so a plank or a run is a Lift there.

**Main lift**:
One of the nine barbell lifts that have a Strength standard, such as the squat or the bench press.

**Estimated 1RM**:
A one-rep-max estimated from a submaximal set (Epley by default). Refused above 12 reps, where the formulas disagree wildly; a real single is a measurement, not an estimate.
_Avoid_: e1RM in user-facing prose

**Record**:
The moment a performed Work set beats every earlier performed Work set of the exercise, on load (the Best at that point) or on Estimated 1RM. An exercise's first performed session sets its Best and is not a Record; a Record has to beat something. Read from the Training log, never stamped: deleting or importing a Workout changes which Sets read as Records. The Set that made it is yellow; the standing Best figure is not.
_Avoid_: PR, personal record (in lifter-facing copy)

**Strength level**:
One of Beginner, Novice, Intermediate, Advanced or Elite, graded for a Main lift from its Estimated 1RM divided by the body weight at the time, against a Strength standard for the Profile's sex. A birth year is optional and adjusts the level from age 40. The current level reads the last 12 weeks; the peak reads every workout. Approximate: a bench of levels, not a verdict.
_Avoid_: rank, tier

**Strength standard**:
The body-weight-multiple thresholds that set the Strength levels for one lift and one sex, taken from Strength Level (strengthlevel.com) and rounded. Data only, credited on the Strength levels card and labelled approximate.
_Avoid_: target, benchmark

**Best**:
The heaviest load of a performed Work set for one exercise; a standing measurement, where a Record is the moment a Set beat it (or beat the best estimate). Read from the Workouts in history alone, in the Profile's unit: deleting a Workout takes its Best with it, and every screen shows the same figure. Shown in neutral ink, never in the Record's yellow.
_Avoid_: a remembered Best that outlives the Workout it came from

**Effective sets**:
Training load per muscle counted in sets, weighted primary 1 / secondary 0.4 — deliberately not in kilograms, because tonnage across exercises compares nothing. "Volume" on screen always means these, read against the Volume range.

**Volume range**:
The band of Effective sets per ISO week (Monday first) a muscle is aimed at, as whole numbers low to high. A muscle's week reads **below**, **in** or **above** its range; below is phrased as room for more and above as more than the style aims for, never as a warning. Thirteen muscles are ranged; front delts start at 0, so they only ever read in or above. Traps, forearms, lower back, obliques, adductors, serratus, hip flexors and shins are count-only: shown with their sets and no verdict.
_Avoid_: weekly sets, volume target, MEV, MRV

**Training style**:
The lifter's choice of **Low volume**, **Standard** or **High volume**, which sets every Volume range at once (profile field `trainingStyle`; absent means Standard). Any single muscle's range can be edited on top (profile field `volumeRanges`, whole numbers 0 to 40, low end at most the high end; front delts' low end stays at 0); edited muscles are marked, and switching style asks first, then clears every edit. Style and edits travel in a Backup, are cleared by Reset and never go in a plan file.
_Avoid_: program, volume mode, preset

**Projected volume**:
The Effective sets a muscle will have by the end of the ISO week if the lifter follows the plan: sets done this week (the Active workout's performed Work sets included when it belongs to this week) plus the planned work sets of today's effective routine, only while nothing is trained today and no workout from today is active, plus those of every remaining day's effective routine, Rescheduled days included. A declared rest day, a day whose Routine was already trained this week and missed past days add nothing. Without a week schedule naming at least one existing routine there is no projection. The Volume range verdict reads the projection when there is one, else the sets done; on screen it shows as sets done and sets planned.
_Avoid_: forecast, expected sets

**Tonnage**:
Load × reps of performed Work sets; a Warm-up set is excluded, including when it was performed.
_On screen_: "Weight lifted"
_Avoid_: volume (that is sets per muscle)

**Fatigue**:
Per-muscle accumulated stimulus from performed Work sets, fading with a ~36-hour half-life: loaded sets count as load × reps weighted by intensity against the lifter's own capacity, while cardio and timed holds count by duration. Bucketed: **ready** below 0.25, **recovering** to 0.5, **fatigued** above.
_Avoid_: freshness (its inverse)

**Strength kept**:
How much of a muscle's trainedness remains: full for 14 days after the last work set, then halving every 4 weeks toward a floor of 0.5. The same model applied per-exercise drives the current 1RM in the same view.
_Avoid_: retained strength; "Strength" alone (that is a Strength level or an Estimated 1RM); detraining as a negative verdict — below-full-retention muscles are simply the ones worth training

**Muscle map**:
The twenty-one drawable muscles in head-to-toe order (also the order of any derived list). The shoulder is three heads: Front delts, Side delts and Rear delts; a plain Shoulders with no head is read as front 1, side 0.4, rear 0.4 when primary and front 0.4 when secondary (ADR 0024). Dataset spellings collapse onto them via aliases; anything undrawable is dropped, not guessed. Inert regions (head, hands, joints) are drawn but never shaded.
