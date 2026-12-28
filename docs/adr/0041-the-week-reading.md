# The Week reading is one module behind four readings

Status: Accepted, 2026-12-07. Amended 2026-12-27: the week is settled before anyone reads it (below).

## Context

The Week's behaviour was spread across the old history module (Week schedule resolution and a week count), the old streak module (the Week streak), `lib/schedule.ts` (Day override commands and a day reading), and private counts in `views/Home.tsx` and `lib/stats-selectors.ts`. "Trained" had two rules, so two Stats tiles built from one Training log could disagree about the same week.

## Decision

`lib/schedule.ts` exposes four readings beside its schedule writes:

- `routineReading(S, iso)` — one date's resolution: the effective Routine, the Week schedule's own answer, and the Day override with whether it applied.
- `rangeReading(S, from, to)` — a clock-free span: one day reading per date, and the planned and trained counts.
- `streakReading(S, now)` — the Week streak: current, best, whether this week counts, and one Week mark per week from the first counted week to the current one.
- `weekReading(S, now)` — one composition of the three, for the surfaces that need the current week, its counts, today and the streak together.

The day reading is internal to the module. One private predicate decides "trained" for a day and for a week: a Workout holding at least one performed Work set. A range takes no clock; only the streak is anchored to now.

## Considered options

- **One entry point over an arbitrary span** (`weekReading(S, now, from, to)`). Rejected: a one-day or past-month lookup pays for the streak walk, and the name lies about the span it returns.
- **Four fully composable readings with no composition** (`scheduleReading`, `dayReading`, `rangeReading`, `streakReading`). Rejected: the pairing rule returns to every caller, and two readings made from separate clocks can straddle midnight.
- **A week reading that derives its own Week marks from a clipped span.** Rejected: a mark must come from the streak axis, not from a range.

## Consequences

- The streak and history modules are deleted; `deleteWorkout` moves to `lib/profile/workouts.ts`.
- The Home card, the Stats tiles, the Calendar dot and the Week streak share one Trained-day rule, so they cannot disagree.
- `weekReading` is a composition, not a fifth rule: a change to any reading reaches every surface through it.
- Callers keep their own spans, presentation and copy; `lib/streak-explain.ts` stays the copy for a Week mark.

## Amendment 2026-12-08 (streak rule).

The Week streak counts a week that holds a Workout with a performed Work set, and the current week stays open until it ends. See [ADR 0048](./0048-training-log-metrics-records-and-streaks.md).

## Amendment 2026-12-27 (screens only get settled days)

`weekReading` returned days as the schedule had them. A caller then had to pass them on to a second step, which matched Workouts to planned days ([ADR 0060](./0060-moved-and-missed-days-in-the-week.md)). Today, Plan and Progress did. The Calendar and the day's menu did not, so with Wednesday's Routine trained on Monday, Today showed a rest day while the Calendar and the menu still showed it as planned.

The day readings now live in `lib/week-reading.ts`, which matches before it answers:

- `weekReading(S, today)`: this week's days, Plan's lines, and the done, planned and extra counts.
- `rangeReading(S, from, to, today)`: the days between two dates. Each week is matched whole, from Monday to Sunday, also when the range cuts it.
- `dayReading(S, iso, today)`: one day.

A day says whether it is Missed, and for a Freed day which Routine left it, where to and whether it is done. `workouts` holds the Counted workouts, `logged` every Workout, for the Calendar. All three take `today` as a day key.

`lib/schedule.ts` keeps the writes, `streakReading`, `isTrainedWorkout`, the day key checks and `routineReading`. That last one is the unmatched schedule, for editing it and for warming exercise art.

- The clock-free range is gone: whether a day was moved or missed depends on today.
- The day reading used to be internal. The day's menu needs one day, so it is exported.
- `weekReading` no longer carries the streak, which no caller read.
- Rejected: matching only the current week in the Calendar. A Freed day would turn back into a planned one the next Monday.

Known gap: workout reminders repeat by weekday from the Week schedule. They know nothing of Rescheduled or Freed days.
