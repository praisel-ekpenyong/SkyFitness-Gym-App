# Double progression drops on a first set below the range

Status: Accepted, 2026-11-19. Amends [0011](0011-progression-streams-and-runs.md): the Drop is a second way the load comes down and a Run starts, outside the Stall Deload. A deliberate exception to [0016](0016-session-boundary-progression-and-live-milestones.md)'s "a session is judged as a whole": the first Work set alone triggers the Drop.

## Context

Double progression only ever lowered the load through a Deload: about 10 % after four sessions without Rep progress. A session well below the rep range (6 reps on 8–12) read as one more Stall at the same weight, so a lifter who started too heavy, or took too big a jump, ground through four sessions before anything changed. The load advance had no mirror.

## Decision

- **Trigger.** At the Session boundary, double progression reads the **first** planned Work set. If it was performed and its reps are below the rep-range bottom, the next Prescription is a **Drop** (kind `down`). Later sets falling off is normal fatigue and never triggers one; an unperformed first set never does either.
- **Size.** One Increment off the working load as logged, not snapped. Reps return to the range bottom. The why reads: "First set 6 reps, below the 8–12 range. 2.5 kg less, back to 8 reps."
- **Timing.** One session is enough, a Run baseline included, so a jump that turns out too big is undone at once.
- **Precedence.** A Drop wins over a Stall-count Deload on the same session. A Drop starts a new Run, which clears the Stall count; the 10 % Deload stays for Stalls inside the range.
- **Floor.** Like the Deload, the Drop never goes below one Increment. A load under two Increments drops to one Increment, and the why and the Progression summary state what comes off (4 kg on a 2.5 kg Increment: "1.5 kg less", "Drop 1.5 kg"). Only a load at one Increment or less holds, stating the sub-range first set or stall count and that it is already at the lightest load. (Amended 2026-11-20, #80; 2026-11-21, #85.)
- **Bounce guard.** The guard follows a Drop only: the heavier Run's last session had its first Work set performed and below the rep-range bottom. When the current Run's load equals the load of the Run before the heavier one, and that earlier Run ended in a Hit, a Hit no longer advances on its own: the current Run needs two Hits (not necessarily consecutive). The first Hit holds with "Top again: one more time at this weight before adding 2.5 kg, since the last jump was too big." A Stall Deload or a lighter session by choice that lands on the earlier load is no bounce. The guard looks back one Run, reads only loads, Hits and first-set reps from the log (no stored state), and applies the same way on every later bounce. On the held Hit the live cue is the plain hit ("12/12 reps"); Rep progress is only measured against a session at the same load. (Amended 2026-11-20, #81.)
- **Scope.** Double progression with load only. Linear and Greyskull already lower the load on Misses, add-time has no range, and loadless bodyweight work has nothing to drop.
- **UI.** No live Milestone cue; the Drop shows in the Progression summary only ("Drop 2.5 kg, back to 8 reps", down arrow).

## Consequences

- A sick or bad day whose first set falls below the range now drops the load the next session, where it used to count as one Stall (scenario 2 of the hypertrophy plan).
- Policies stay pure readings of the log: an existing history whose latest session already sits below the range prescribes a Drop as soon as this ships. Frozen Prescription records are untouched.

## Amendment 2026-12-08 (floor).

The two-rep floor under the top of a range when none is set is recorded with the other progression rules in [ADR 0049](./0049-domain-formulas-dates-and-progression-rules.md).
