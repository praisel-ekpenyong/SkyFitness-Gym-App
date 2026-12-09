# Profile admission, restore and normalisation rules

Status: Accepted, 2026-12-08. Extends [ADR 0027](./0027-admit-is-the-single-way-a-profile-comes-in.md).

## Context

Every stored or restored payload becomes a Profile through `admit`. The row rules that run after it decide what survives, and restore must not carry an in-flight workout across.

## Decision

- `lib/profile/normalize.js` runs `admit` first, then one row predicate per collection. A malformed row is dropped silently. A Week schedule or Day override value survives only when it names a Routine that survived the same pass, so no reader has to know what a dropped row looked like. Rows are copied, never mutated.
- `lib/profile/backup.js` projects the top-level keys a Restore copies. `active` is deliberately absent, so a Restore never installs an in-flight workout.
- `store/restore.js` is the commit half of the Profile-in seam. It lives at the store edge because `lib/` may not import the store. It returns how many rows the backup lost to the row predicates.
- `lib/profile/upgrades.js`: old set rows carried `reps` and `seconds`, and the Profile now stores `r` and `sec`. A current key that holds a value wins over its old one. A null or missing current key takes the old value, as the old `??` read did.
- Renaming a body part or a muscle slug needs an alias and a Profile upgrade step, never a bare rename (`lib/body-parts.js`).
- Custom exercise records are built in one place, `lib/custom-ex-record.js`. Create, Plan export, Plan import and CSV import all go through it. Empty optional text is kept, except where a Plan file asks for `dropEmpty`.

## Consequences

- `lib/profile/restore-keys.test.js` checks the restored key list against an independent literal list. Deriving the expectation from the defaults would let a field that should not be restored change both sides together.
