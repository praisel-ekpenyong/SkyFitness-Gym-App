# Schedule overrides and Target rules

Status: Accepted, 2026-12-08.

## Context

A Day override changes one date's Routine, and a Target sets what a lifter does on each exercise. Both are written from several screens and from file import, so their validity rules must be shared.

## Decision

- **Day override reading** (`lib/schedule.js`): one date's effective Routine comes from a valid Day override, else the weekday entry. A stale declaration is kept with `applied: false`, so the Day override sheet can still clear it.
- `'rest'` is the Week schedule's sentinel, so a Routine that happens to hold that id is never scheduled.
- **Target rules** (`lib/target-config.js`): the exercise-config sheet and Plan-file import share one rule set. Per-side reps round up to even. `repsMin` is clamped to `[1, reps]` under double progression only. `repsMax` stays only for unloaded bodyweight and is raised to at least `reps`. Weight and speed are not negative. The note is clean.
- A zero the lifter can see is saved as shown where it is a real value (speed). Where it is not (reps), it becomes the nearest valid value, 1. It never becomes a default they did not see.
- **Seeding**: "Best" spans every slot, so it seeds nothing for a slot with no history of its own.
- **Plan custom exercises** (`lib/plans/hypertrophy-5day.js`): the plan lists only the exercises the catalogue has no honest equivalent for.

## Consequences

- `exercise-config.test.jsx` covers the visible-zero rule, so a saved zero matches what the lifter saw.
