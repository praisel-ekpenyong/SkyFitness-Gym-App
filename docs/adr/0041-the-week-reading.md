# The Week reading is one module behind four readings

Status: Accepted, 2026-12-07.

## Context

The Week's behaviour was spread across the old history module (Week schedule resolution and a week count), the old streak module (the Week streak), `lib/schedule.js` (Day override commands and a day reading), and private counts in `views/Home.jsx` and `lib/stats-selectors.js`. "Trained" had two rules, so two Stats tiles built from one Training log could disagree about the same week.

## Decision

`lib/schedule.js` exposes four readings beside its schedule writes:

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

- The streak and history modules are deleted; `deleteWorkout` moves to `lib/profile/workouts.js`.
- The Home card, the Stats tiles, the Calendar dot and the Week streak share one Trained-day rule, so they cannot disagree.
- `weekReading` is a composition, not a fifth rule: a change to any reading reaches every surface through it.
- Callers keep their own spans, presentation and copy; `lib/streak-explain.js` stays the copy for a Week mark.

## Amendment 2026-12-08 (streak rule).

The Week streak counts a week that holds a Workout with a performed Work set, and the current week stays open until it ends. See [ADR 0048](./0048-training-log-metrics-records-and-streaks.md).
