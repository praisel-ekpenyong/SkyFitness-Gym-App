# Profile admission, restore and normalisation rules

Status: Accepted, 2026-12-08. Extends [ADR 0027](./0027-admit-is-the-single-way-a-profile-comes-in.md).

## Context

Every stored or restored payload becomes a Profile through `admit`. The row rules that run after it decide what survives, and restore must not carry an in-flight workout across.

## Decision

- `lib/profile/normalize.ts` runs `admit` first, then one row predicate per collection. A malformed row is dropped silently. A Week schedule or Day override value survives only when it names a Routine that survived the same pass, so no reader has to know what a dropped row looked like. Rows are copied, never mutated.
- `lib/profile/backup.ts` projects the top-level keys a Restore copies. `active` is deliberately absent, so a Restore never installs an in-flight workout.
- `store/restore.ts` is the commit half of the Profile-in seam. It lives at the store edge because `lib/` may not import the store. It returns how many rows the backup lost to the row predicates.
- `lib/profile/upgrades.ts`: old set rows carried `reps` and `seconds`, and the Profile now stores `r` and `sec`. A current key that holds a value wins over its old one. A null or missing current key takes the old value, as the old `??` read did.
- Renaming a body part or a muscle slug needs an alias and a Profile upgrade step, never a bare rename (`lib/body-parts.ts`).
- Custom exercise records are built in one place, `lib/custom-ex-record.ts`. Create, Plan export, Plan import and CSV import all go through it. Empty optional text is kept, except where a Plan file asks for `dropEmpty`.

## Consequences

- `lib/profile/restore-keys.test.js` checks the restored key list against an independent literal list. Deriving the expectation from the defaults would let a field that should not be restored change both sides together.

## Amendment 2026-12-22: a Plan file import uses the same row rules

Issue #589. A Plan file was only partly checked, so a junk Week schedule or a nameless custom exercise reached the Profile.

- `admitRows` (`lib/profile/normalize.ts`) is `admit` plus the row predicates. `normalizeState` and `parsePlan` both call it, so a Restore and a Plan import cannot disagree. `parsePlan` passes only the file's `routines`, `customEx` and `week`; the Profile defaults it gets back are not read.
- The rules now also remove a field of the wrong type from a row that is kept (names, numbers, flags and the like; `null` stays), and keep only the Week schedule days `0` to `6`. This applies at boot and Restore too. Sky writes none of the removed shapes, and a removed field is not counted as a skipped row.
- A Plan import counts the rows it lost, plus the exercise rows naming an exercise the importer does not have, and the preview shows that number.

## Amendment 2026-12-23: admission repairs impossible values and repeated ids

Issues #535 and #527. Property tests feed generated JSON to `normalizeState` and require a Profile that passes the invariant check (`lib/profile/invariants.ts`), or a refusal. `normalizeState` now repairs what used to get through, in finished Workouts and the Active workout (`lib/profile/repair.ts`):

- An effort rating follows the import's rule (GLOSSARY, Effort rating), read by the same `readEffort`: RPE at or below 0, RIR below 0 and anything that is not a number leave the effort blank; above 10 caps at 10. A valid rating is not rounded or changed.
- A set's weight or rep count that is negative, or not a number, is removed. The set and its other fields stay. A number stored as text, with a decimal point or comma, becomes that number.
- When two Workouts share an id, or two sets of an Entry, or two Entries' Target row ids within a Workout, or two rows of a Routine, the first keeps it and each later one gets a new id. No row is dropped for it.
- A set that is not a record is dropped, and a Restore counts it as skipped (`unreadableSets` in `rowCounts`). An Entry of the Active workout with no id or no list of sets is dropped, and the current exercise stays selected. A changed value is not counted, like a removed field above.

"Repeated id" here means the ids the invariant check covers, plus Routine rows, which the Active workout copies. Two Routines or two custom exercises that share an id are left alone.

The other choice was to refuse such a Profile. At launch that would lock a lifter out of a whole log over one bad set. This is an exception to "completed workouts are immutable" (`CODING_STANDARDS.md`), and it is not free: a CSV import before 2026-12-17 (#523) could store a negative weight, which the log then showed as `-20×8`. That weight is now removed, for good once the Profile is saved. Best and Tonnage already ignored it. A Profile with none of these values keeps its Workout objects.

## Amendment 2026-12-23: one exercise id rule, recovered ids and text values

Issues #608 to #611.

- An exercise id is a non-empty string. Admission turns a finite numeric id into the same text wherever it is referred to: custom exercises, Entries, Targets, Routine rows, favorites and a Workout's records.
- An Entry with no usable id takes it from its `exercise`, otherwise from its Target. With neither, it is dropped as before. Exercise names are never matched to recover one.
- An Active workout with the id of a finished Workout gets a new one. Repeated Routine and custom exercise ids are still left alone.
- A weight or rep count stored as text reads a comma followed by three digits, after a non-zero integer part, as a thousands separator, and otherwise as a decimal point. A set weight with one such comma is read as a decimal when the thousands reading would pass 2000, in either unit. Dot groups followed by a decimal comma, as in "1.000,5", are thousands too; a lone dot is always the decimal point. CSV import reads the same way, through `lib/read-number.ts`. Text with a unit is removed rather than guessed. A rating stored as text is read by `readEffort`, so "8/10" is 8.
- Custom exercises whose ids differ only in type, such as `5` and `"5"`, end up with one repeated id. Like any repeated custom id, it is left alone.

## Amendment 2026-12-23: a number is read whole or not at all

Issue #641. CSV import and admission shared only the separator step. CSV then took whatever number a value started with, so `1 000` imported as 1 and `8-10` as 8.

- `lib/read-number.ts` returns a number only when the entire value is one, and nothing otherwise. CSV import, Apple Health weigh-ins, set values and Target amounts all read through it. Effort ratings keep `readEffort`.
- Space, apostrophe and repeated-dot grouping are not read. Adding one format at a time is what left the earlier gaps.
- CSV import accepts a unit after a number when it matches the unit the column or file states, or when neither states one. A time may be written as a clock, or with `h`, `m` and `s`.
- CSV import keeps a set that has anything usable left, leaves the unreadable value blank and shows how many there were.
- A negative time stays negative, so a row pairing it with a distance is skipped.
- Admission turns a text Target amount into a number, so a Plan file import does too. A negative or unreadable one is removed, in Routines and in finished Workouts and the Active workout.

## Amendment 2026-12-23: a set's times and speed are read like its reps

Issue #679. A set's `sec`, `min` and `speed` follow the rule for its rep count: text that is a number becomes that number, and a negative or unreadable value is removed, without being counted as skipped. The set stays, even when only `done` is left.

## Amendment 2026-12-23: a custom exercise always has equipment and a body part

Issue #664. A restored custom exercise with no `eq` or `bodyPart` crashed the screens that list it.

- Admission fills a missing or `null` `eq` with `custom`, and a missing or `null` `bodyPart` with an empty string. This is the one place a kept `null` is replaced.
- The body part is left empty, not guessed, so no muscle is credited that the lifter never chose.

## Amendment 2026-12-23: every Workout has an id, and an Entry's name is text

Issue #686. Deleting a Workout stored without an id deleted every Workout without one, and a name that was not text crashed Stats.

- A finished or Active Workout with a missing or `null` id gets a new one. So #664's rule is no longer the one place a kept `null` is replaced. Missing ids on sets and Target rows are still left alone.
- A name that is not text is removed from an Entry and from its `muscleSnapshot`, `exercise` and `target`. `null` stays.

## Amendment 2026-12-26: no Restore while a workout is running

A Restore leaves out `active`, so it deleted the running workout and the question before it did not say so. `sheets/restore-backup.tsx` now refuses to start a Restore until the lifter finishes or discards that workout, as switching units does.
