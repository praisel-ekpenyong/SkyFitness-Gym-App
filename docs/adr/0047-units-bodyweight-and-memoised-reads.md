# Units, body weight and identity-keyed reads

Status: Accepted, 2026-12-08. Extends [ADR 0031](./0031-the-training-log-is-the-only-reading.md) and supersedes the unit rule of [ADR 0028](./0028-one-rule-for-kg-and-lb.md) in its details.

## Context

A Profile is read in one unit, and the lifter can switch it. Plate steps, Routine targets, logged weigh-ins and memoised reads all depend on that unit, and a unit switch must not rewrite history.

## Decision

- An Increment is a plate step, not a measured load. `lib/units.js` converts it, then rounds to the nearest multiple of the target unit's smallest plate step (1.25 kg, 2.5 lb), never below one step. It is the only place `inc` is converted. A time-mode `inc` (seconds) never reaches that code.
- The Settings unit switch (`lib/units.js`) runs on a Profile draft. It converts each Routine's `weight` and `inc`, and the Goal weight, in place. Logs are never rewritten. A Workout or Weigh-in without a unit stamp is stamped with the outgoing unit, so it keeps reading as it did. The switch is refused while a workout is active.
- Every write to body weight replaces `S.bodyweight` with a new sorted log array. The converting read is memoised by identity, so this keeps the memo from going stale (`lib/bodyweight.js`).
- The latest weigh-in with a usable weight, in kg, skips a broken entry. It is not read as no body weight.
- The weigh-in sheet holds a typed figure to the range when the field is left. The sheet clamps again on save, so pressing Save without leaving the field is held too.

## Consequences

- Unit tests use literal expectations, so a wrong factor in the module cannot pass its own test.
