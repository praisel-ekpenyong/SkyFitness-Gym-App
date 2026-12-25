# Units, body weight and identity-keyed reads

Status: Accepted, 2026-12-08. Extends [ADR 0031](./0031-the-training-log-is-the-only-reading.md) and supersedes the unit rule of [ADR 0028](./0028-one-rule-for-kg-and-lb.md) in its details.

## Context

A Profile is read in one unit, and the lifter can switch it. Plate steps, Routine targets, logged weigh-ins and memoised reads all depend on that unit, and a unit switch must not rewrite history.

## Decision

- An Increment is a plate step, not a measured load. `lib/units.ts` converts it, then rounds to the nearest multiple of the target unit's smallest plate step (1.25 kg, 2.5 lb), never below one step. It is the only place `inc` is converted. A time-mode `inc` (seconds) never reaches that code.
- The Settings unit switch (`lib/units.ts`) runs on a Profile draft. It converts each Routine's `weight` and `inc`, and the Goal weight, in place. Logs are never rewritten. A Workout or Weigh-in without a unit stamp is stamped with the outgoing unit, so it keeps reading as it did. The switch is refused while a workout is active.
- Every write to body weight replaces `S.bodyweight` with a new sorted log array. The converting read is memoised by identity, so this keeps the memo from going stale (`lib/bodyweight.ts`).
- The latest weigh-in with a usable weight, in kg, skips a broken entry. It is not read as no body weight.
- The weigh-in sheet holds a typed figure to the range when the field is left. The sheet clamps again on save, so pressing Save without leaving the field is held too.

## Amendment 2026-12-25: a planned load snaps to a weight that can be loaded

An exact conversion told a pound lifter to squat 253.5 lb, and each step up kept the odd half pound. A load Sky plans now converts, then rounds with `nearestLoad` in `lib/units.ts`: to one plate step below the empty bar (20 kg, 45 lb), and to two at or above it, because plates go on in pairs.

- It applies to a Routine's `weight`, a frozen Target, a frozen Prescription, and the earlier Sets that seed the next Workout. A weight logged in the Profile's own unit is never rounded.
- The unit switch keeps the weight it replaced in the row's `switchedFrom`. Switching back restores it while the converted weight is unchanged.
- Logs, Best, Records, Tonnage, weigh-ins and the Goal weight still convert exactly.

## Consequences

- Unit tests use literal expectations, so a wrong factor in the module cannot pass its own test.
