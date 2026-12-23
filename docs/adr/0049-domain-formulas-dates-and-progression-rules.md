# Domain formulas, dates and progression rules

Status: Accepted, 2026-12-08. Extends [ADR 0011](./0011-progression-streams-and-runs.md) and [ADR 0033](./0033-double-progression-drops-below-the-range.md).

## Context

The training maths is built from published formulas, fixed scales, and a few deliberate rules: a clamp that is intentional, a floor that is a convention, a comparison that only holds at one load. Each of them looks like a bug to someone reading the code later.

## Decision

- **Birth year** (`lib/birth-year.ts`): McCulloch's masters coefficients, `[age, coefficient]`, interpolated between rows and capped at 80.
- **Epley** (`lib/onerm.ts`): clamps reps at `REP_CAP` instead of refusing them, so recovery keeps high-rep sets intensity-weighted. The cap is intentional. The result is unrounded, and a single rep returns the load itself.
- **Fatigue** (`lib/recovery.ts`): each session is measured only against earlier ones, so deleting a Workout can never raise fatigue. `npm run test:fatigue-probe` holds this.
- **Recovery** (`lib/recovery.ts`): scores a Set with both `sec` and `r` as reps. This is not the set row's logged mode, which reads it as timed, because recovery has always scored it that way.
- **Strength Level** (`lib/strength-level.ts`): the body-weight multiples are approximate, from Strength Level (strengthlevel.com), credited in the card footer. The data is data only. A lift's levels are null when the Profile cannot grade (no sex, no body weight). `everTrained` is true when any workout trained the lift, even one with no body weight to grade it.
- **Smallest step**: the smallest loadable total step is one plate pair, 1.25 kg or 2.5 lb per side (`lib/strength-level.ts`).
- **Effort scales** (`lib/effort-scales.ts`): `zeroIsRating` says whether a 0 reads as a rating (RIR 0 is failure) or as not logged (RPE has no 0).
- **Volume ranges** (`lib/volume-ranges.ts`): a muscle's low end can be pinned at 0 so it never reads "below". Pressing covers the front delts, so they are pinned.
- **Double progression** (`lib/progression.ts`): the bottom of a rep range, when none is set, is two reps under the top. Each site keeps its own rounding and clamping. A first set below the range drops the load ([ADR 0033](./0033-double-progression-drops-below-the-range.md)).
- **Rep progress** is measured against the previous session only when it was at the same load.
- **Progression cue**: the cue reads the policy the judgement used, so it cannot cue a session that the Prescription reads differently.
- **Dates** (`lib/dates.ts`): a day key parses to a local Date at midday, so a DST boundary cannot shift it. The clock is an argument in `lib/`. `lib/dates.ts` fails loudly when a clock argument is not a millisecond timestamp, so a forgotten `now` never reads as NaN dates.

## Consequences

- Progression and stats tests check outputs against literal fixtures, so a formula change shows up as a visible diff.
