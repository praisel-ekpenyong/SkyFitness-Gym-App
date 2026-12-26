# Progression reads a stream, and stalls read a run

Status: Accepted, 2026-10-27. Amended by [0031](0031-the-training-log-is-the-only-reading.md) (the `exWeights` hint is now Best), on 2026-11-18 below (the bodyweight carve-out), and by [0033](0033-double-progression-drops-below-the-range.md) (double progression drops one Increment on a first set below the range).

Double progression judged every session below the top of the rep range as a Miss. A deload
prescribed the bottom of the range, which could never be a Hit against the frozen top Target,
so the next session was a Miss too and deloaded again: 40 → 35 → 32.5 → 30 → … until the
minimum load. The same shape of bug made wide rep ranges unusable (the third climb session
deloaded before reaching the top), let another Routine or a previous policy contribute a
spurious Hit (heavy 5s made a light 10–12 plan jump to 62.5), announced a +2.5 kg step while
moving an off-grid 41 kg bar by 1.5 kg, and left add-time stuck at 40 s after a deload because
it kept backing off the frozen 45 s Target rather than the duration actually prescribed.

Fix: the next Prescription is derived from a **Progression stream** and its current **Run**,
not from every historical Entry of the exercise.

- A Progression stream is the Target's shape: exercise, Mode, planned set count, and top reps
  or seconds. Working weight, `repsMin`, per-side logging, and the policy are outside the
  shape. A different Target shape starts a new stream; changing policy, the bottom of the
  range, or the load does not. One carve-out: a bodyweight session — reps mode with no load
  on the plan, either an explicit `weight: 0` or an absent weight on a bodyweight-flagged
  exercise — matches on Mode and planned set count alone and reads its ceiling from
  `repsMax`, because that ceiling lives outside the Target and older Entries never froze a
  change to it; filtering on Target reps would discard a live climb. A bodyweight-capable
  exercise trained with a belt has a load and keeps the top-reps shape. A new stream's first
  session is a baseline, and its rows seed from the last working weight in the same Routine
  (else the Routine's plan weight). Every routine-backed session prefers that same-Routine
  history over the all-time `exWeights` hint — the hint is read only when the session has no
  Routine behind it — so an unrelated Routine's heavier history never seeds.
- A Run is the trailing stretch of stream sessions at the same working value — the logged
  working load for reps work, the prescribed hold duration for add-time. Its first session is
  a baseline and is never a Stall. Greyskull is the deliberate exception: its rule is reset on
  any Miss, so a Miss at the reduced load resets again from that load.
- Double progression keeps `readWorkout.ok` as "reached the Target top". Separately, a session
  makes **Rep progress** when its weakest planned Work set reaches the aim
  `min(top, max(bottom, previous.low + repStep))`. A Stall is a session in the current Run
  after its baseline that is neither a top hit nor Rep progress. Four such sessions trigger a
  Deload (three for add-time); a progress session clears the count. This makes any rep range
  climbable: a 10–14 range advances 10 → 11 → 12 → 13 → 14 without a deload.
- A Deload backs off by roughly 10 % from the current working value, snapped to the equipment
  or timer grid, never below one Increment (5 s for a hold). Rep work returns to the bottom
  of the range. The first session at the new value is a new Run baseline, so following the
  Deload exactly builds up instead of cascading. When the value cannot go lower the
  Prescription holds at the same value and says so.
- Add-time climbs from the weakest performed hold, not the frozen Target (`min(working,
  weakest + 5 s)`), and advances by the Increment from the value actually achieved. A Deload
  backs off that achieved value, so a 30 s session can prescribe 25 s rather than repeatedly
  falling back to the original Target. The Routine Target stays the starting point; a
  Prescription may exceed it. A hand-edited zero-seconds Target is never a Hit even when the
  working floor was held — a zero goal is a bad plan to clamp, not a progression to reward.
- Every `up` adds the exact Increment to the logged working value (`round1(w + inc)`), so an
  off-grid 41 kg + 2.5 kg announces and delivers 43.5 kg. Snapping stays a Deload concern.
  This applies to linear and Greyskull too.
- Finished Entries persist the resolved Prescription as `plan` (`kind`, `weight`, `reps`,
  `sec`, `sets`). Later sessions need it for exact add-time boundaries, the reps a bodyweight
  climb was asked for, the working set count after volume growth, the load a skipped session
  was asked to use, and for identifying a Deload; older Entries fall back to deriving the same
  reading from Target and sets. No stall counter is stored — Runs are still a pure reading of
  the log.

Deferred, deliberately: the bodyweight + double configuration still ignores `repsMin`
because the bodyweight branch runs first, and a Routine-level double still resolves to `off`
on timed exercises. Both are configuration/UX clarifications, not part of this progression
decision.

Consequences: double progression cannot deload on a session that made rep progress; a deload
has a visible build-up; two Routines with different Target shapes no longer contaminate each
other; an add-time deload survives the next session; a bodyweight rep climb and its added
sets survive the next session instead of resetting to the Target. Legacy Entries without
`plan` keep their old Target-derived reading, so imported and pre-1.2.2 history does not
mass-deload on upgrade.

2026-11 amendment: the all-time `exWeights` hint is replaced by Best read from the Training log. See ADR 0021.

2026-11-18 amendment: the bodyweight carve-out keys on the Bodyweight exercise flag (`bodyweight` on the exercise config when set, else the catalogue's equipment), never on `weight: 0` alone. A bodyweight session is now a reps-mode session of a Bodyweight exercise with no load on the plan, either `weight: 0` or no weight. The exercise config sheet writes `weight: 0` when the weight field is left empty, so a barbell or cable exercise saved without a starting weight fell into the carve-out: its stream ignored the top reps, and two Routines with different rep ranges shared one Run. Such an exercise now keeps the full shape, as does a Bodyweight exercise trained with a belt. Bodyweight progression is unchanged: it still applies when every performed work set was logged at zero weight, on any exercise.

2026-12-06 amendment (#282): a Workout can hold an exercise twice, and the reading took the first Entry of the exercise from each Workout, so a later slot was judged on the first one's sets. Each slot now reads only Entries of its own stream. Where several slots of one session or Routine share a stream, each takes the Entry whose Target weight equals its own; the rest take, in order, the Entries whose weight no slot claims. A Workout with no Entry left for a slot is skipped for it, so a newly added slot of the same shape starts at its baseline. Target weight only tells slots apart; it stays outside the stream's shape. Nothing new is saved, since an Entry has no identity of its own (ADR 0032). Two limits follow: slots with the same stream and Target weight are told apart by order alone, so an unperformed first one (which Finish drops) hands its place to the second; and after a slot's Target weight is edited, its older Entries are matched by order.

2026-12-06 amendment (#283): row pre-filling read every Entry of the exercise as one list and seeded each slot by position, so a slot could open with another slot's weight and reps. Each slot now picks its own Entry of a Workout by the #282 matching, and seeds from the latest Workout (in its Routine, when it has one) that gives it a performed Work set. It differs from progression where a stream has nothing to give:

- A lone slot follows the latest Workout of the exercise, whatever its shape. Where its stream's Entry there has no performed Work set, or there is none, it reads every Entry of the exercise, as before, so a new stream still carries the working weight.
- A duplicate slot reads its stream's Entries however old, so a newer Entry of no slot's shape cannot displace them. A newly added slot of an already trained shape therefore starts from its own Target.
- Only when no Entry in the duplicate slot's stream has a performed Work set does it read an Entry in no other slot's stream, matched by Target weight and then order among the slots that also lack one. A slot so keeps its history when its shape is edited. With no such Entry either, it starts from its own Target, and Best does not seed it.

"Last time" and Last session still span every Entry (ADR 0031).

One limit is accepted: the config sheet's suggestion when an exercise is added in Freestyle still reads Last session, so after a Workout holding the exercise twice it suggests the first Entry's Target with the set count of both. Accepting it makes a shape no past Entry has, and a lone slot then opens with both Entries' sets merged. The suggestion when an exercise is replaced reads Last session's Target too.

2026-12-06 amendment (#319): replacing an exercise now seeds its Target from the replaced slot's own history instead of merging every Entry of the exercise:

- When the Routine or Active workout already holds the chosen exercise in the replaced slot, seeding picks that slot's Entry with the #283 pre-fill rules.
- When replacing a different exercise into a slot while another slot already holds the chosen exercise, seeding takes an unclaimed Entry outside the other slots' streams (or the default config when none exists, without borrowing another slot's history).
- In Freestyle (`routineId` null), replacement is likewise slot-aware against the Active workout's Entries, and `Best` overrides weight only for a lone slot so a duplicate slot keeps its own weight or starts from the default config.
- Adding an exercise in Freestyle still reads Last session's Target as noted above.

2026-12-14 amendment (#454): the "Last time" line in an Active workout is read from the slot's Previous session and shows only that slot's own Entry's sets, not every Entry of the exercise merged. This supersedes the "Last time" part of the #283 note above; Last session in the Training log ([0031](0031-the-training-log-is-the-only-reading.md)) still spans every Entry, and row pre-filling still follows the #283 rules.

2026-12-22 amendment (#522): a finished Entry's `plan` holds the Prescription for the next session, but the stream read it as what that session was asked to do, so a full timed or bodyweight session was judged against its own raised target and read as short. A finished Entry now also keeps `prescribed`, the Prescription record its session was given (null when it had none, as in Freestyle), and the reading judges a session against that.

- `plan` keeps its meaning, so Workouts already in the Training log need no rewrite. An Entry with a `plan` and no `prescribed` takes what it was asked from the `plan` of the Workout before it in the stream. The stream's first Workout and a Freestyle Workout were asked only for their Target.
- One case differs. The old start judged the Workout before against its own `plan`, so when a timed session had held every planned set for at least the hold in its `plan` (so after any Deload whose session held them all), the next one was asked for its weakest hold plus the step, not for the `plan`. The reading works that out the same way.
- Accepted limits, all for old Workouts only: the one before is the only trace of what a session was given, so deleting it, or changing the step or leaving the `off` policy between the two, can make the next Prescription read the session against the wrong hold, reps or set count. It lasts one session, since Workouts finished with `prescribed` are not affected.
- Writing what was asked into `plan` was rejected: old and new Entries would be told apart by nothing.
- The key is not `asked`: Entries logged while the confirm-weight sheet existed carry `asked: true`, and `admit` keeps it.
- Always deriving it from the Workout before was rejected: a step, a policy or an earlier Workout edited in between would change what a finished session was asked.
- The Progression summary of a timed hold counts its gain from the hold the session was asked for, not from the Target.

## Amendment 2026-12-08 (rep-range and load rules).

The double-progression floor, the same-load rule for rep progress and the progression cue's policy are recorded in [ADR 0049](./0049-domain-formulas-dates-and-progression-rules.md).

2026-12-25 amendment: under a progression policy, pre-filled rows open at the Target reps, or at the reps the Prescription names. They used to repeat the reps last performed, so a Workout after a Miss or a Deload opened at the reps that had failed, and one after an AMRAP set opened its last set at that high count. Weight still comes from the log and the Prescription. With no policy, or no Target reps, rows still repeat last time. So does a workout logged after the day: its rows arrive ticked, and opening them at the Target would record reps nobody reported.

2026-12-26 amendment: for linear, every Miss at the current load counts, the first session of the Run included, so three Misses in a row always Deload. The first session after an increase or a Deload used to be a baseline that never counted, so a new lift dropped after three Misses and a raised one after four, while the reason on screen said three. Double progression and add-time keep their baseline: they judge a session against the one before it at the same value, and the first has none.
