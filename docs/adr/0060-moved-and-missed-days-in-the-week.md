# How moved and missed days count in the week

Status: Accepted, 2026-12-25. Recorded 2026-12-26, after the change was merged. Builds on [ADR 0041](./0041-the-week-reading.md) and [ADR 0050](./0050-schedule-overrides-and-target-rules.md).

## Context

Lifters move sessions around. Comparing each day only with its own plan showed a missed day and an unplanned Workout for one session done a day late.

## Decision

`lib/week-reading.ts` matches the week's Workouts to its planned days. Each Workout fills at most one planned day, in this order:

1. A Workout of the planned Routine on that day.
2. A Workout of the planned Routine on any other day of the week. For a Rescheduled day (`dayPlan` in the code, called a Day override in earlier ADRs), only a later one counts.
3. Any other Workout on that day, which stands in for the planned one.

From that:

- **Done** is the number of planned days filled, out of the filled and open ones together.
- An **Extra workout** is every Workout that filled no planned day.
- A **Missed day** is an open day before today. Days up to and including the first Workout ever logged from a current Routine are never missed, so a new plan does not open with misses.
- **Moved**: when a Rescheduled day plans a Routine that an earlier, empty day this week also had, the earlier day is no longer planned. It is neither open nor missed.

Every screen reads the same matching, the Calendar and the day's menu included ([ADR 0041](./0041-the-week-reading.md), amended 2026-12-27). Nothing is stored: a day's state is read from the log and the schedule each time.

## Considered options

- **Judge each day alone.** Rejected: a session done a day late would count as one miss and one extra.
- **Ask the lifter to move the plan before training on another day.** Rejected: the log already says what happened.

## Consequences

- Logging or deleting a Workout can change whether another day this week reads as missed.
- The matching stops at the week's edge: Friday's session done the next Monday is missed in its own week.

## Amendment 2026-12-26 (the planned total, and moving a Routine earlier)

- **The planned total does not shrink.** With Push on Monday and Pull on Tuesday, doing only Pull on Monday fills Tuesday and leaves Push undone. Monday has a Workout, so it is neither open nor missed, but Push still counts: the target is every planned day that was not moved. Before, Push left the total and the week could read as complete.
- **Moved works in both directions.** When a Rescheduled day takes a Routine from a later day this week, that later day is freed once the Routine is trained. Until then both stay planned. A later day the lifter rescheduled by hand is never freed, which is how to train a Routine twice.
- One Rescheduled day moves one day: first an earlier empty day, then an earlier day whose Routine was left undone, then a later one.

Rejected: marking Monday as missed in the first case, because the lifter did train that day.

## Amendment 2026-12-27 (a Routine taken off its day still counts once trained)

- **Trained anyway, counted anyway.** A Rescheduled day takes its own Routine out of the planned total. When that Routine is trained on any day that week, it counts again, as planned and done. Before, it read as an Extra workout: Push done on Monday and Wednesday changed from Push to Legs gave 1 of 1 plus 1 extra, not 2 of 2. Swapping two days did the same.
- **Never trained, not counted.** A skipped Routine stays out of the total, as before.
- **A moved Routine counts once.** When another Rescheduled day took it over, that day holds it, and a second Workout of it is extra.
- These Workouts are matched last, from the ones that filled no planned day. The Workout that freed a day picked again is matched before them and before any stand-in. A Workout that stands in for its own day's plan is never counted again for a Routine taken off another day, so one planned date cannot count twice.
- **Picked again, planned twice.** Choosing a Freed day's own Routine for that day adds a second one. The Workout that freed it stays planned and done, so Push done on Monday and picked again for Wednesday is 1 of 2. Before, Monday's Push became an Extra workout.
- **Done is not moved.** A day whose Routine was already trained that week, before the Rescheduled day it is added to, stays done. Adding the Routine is a second one too, whether the Rescheduled day comes before or after the planned one.

Rejected: counting it only when it was trained before the change. Sky does not store when a day was rescheduled, and the lifter did the planned Workout either way.

## Amendment 2026-12-28 (a moved Routine trained before its new day)

- **A move accepts any day.** When one Rescheduled day takes a Routine off its Week schedule day and another adds it, the Routine has moved. The new day takes a Workout from any day that week, earlier ones included, and reads as a Freed day. Before, only the same day or a later one counted, so swapping two days and training in the original order read 1 of 2 plus 1 extra.
- Days pair one to one. A Routine added to more days than it was taken off, or taken off none, is a second go: that day or later only.
- **The order of training and rescheduling is not known.** Push done on its planned Monday, then Monday changed to rest and Friday to Push, reads as a move: Friday is freed. "Done is not moved" above still holds for a Routine added without being taken off its day.
- A freed day that was changed by hand already names the Routine, so picking it again does not plan a second one. Training it on that day fills the day.
