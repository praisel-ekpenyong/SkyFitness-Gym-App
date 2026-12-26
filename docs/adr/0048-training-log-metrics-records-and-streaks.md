# Training log metrics, Records and streaks

Status: Accepted, 2026-12-08. Extends [ADR 0031](./0031-the-training-log-is-the-only-reading.md); absorbs the reading rules of [ADR 0021](./0021-best-and-records-are-read-from-the-training-log.md) and [ADR 0022](./0022-chart-metric-and-e1rm-series-from-the-training-log.md).

## Context

Charts, Records, the Estimated 1RM series, the Session step state and the Week streak are all read from the Training log. Each has a rule about which sets count, and those rules must not drift between surfaces.

## Decision

- **Chart metric** (`lib/training-log.ts`): one Entry's result in its own Mode. A reps Entry is its heaviest performed reps Work set, in the Profile's unit, rounded to 0.1. A legacy top weight raises that score only when the Entry is plain reps (no warm-up, no non-reps Work set) and the top weight is heavier. A hold is the longest performed Work-set duration in seconds.
- **Chart rule, separate from Best**: a remembered top weight counts only on a plain reps Entry.
- **Records**: a Record is a Workout's heaviest Set (load) or its best Estimated 1RM Set beating every earlier performed Work set. An exercise's first performed session is a baseline. An exercise is judged once per Workout, and load wins when both would count. The Workout may be a copy of a stored one.
- **Estimated 1RM series**: one point per Workout with an estimable performed Work set of the exercise, in Profile Workout order. The point's `y` is the estimate Records use for that Workout, across every Entry. A hold or a cardio Entry with no reps adds no point.
- **Step done** (`lib/session-view.ts`): a Step is done when it has Work sets and every one is performed. Warm-ups never decide it.
- **Counting sets** (`lib/session-progress.ts`): counting every completed set, warm-ups included, answers only "was anything performed". It is not a lifter-facing metric. Lifter-facing set counts read Work sets through `workout-summary.ts`.
- **Week streak** (`lib/schedule.ts`): recomputed from the Training log on every read. A week counts when it holds a Workout with a performed Work set. The current week stays open until it ends.

## Consequences

- The last 12 calendar weeks hold 11 counted weeks, because the current week is open. A test pins this, so a 12-mark window cannot reach a 13th week.

## Amendment 2026-12-25 (two decimals).

The chart metric of a reps Entry is rounded to 0.01, not 0.1. See the same amendment in [ADR 0031](./0031-the-training-log-is-the-only-reading.md).
