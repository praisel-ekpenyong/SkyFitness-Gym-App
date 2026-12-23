# admit is the single way a Profile comes in

Status: Accepted, 2026-11-18. Implemented 2026-11-18 in PR #40 (`.scratch/architecture-review-2026-11/issues/05`).
Amended 2026-11-18 with a schema version and nested defaults (below), and 2026-12-06 for clashing custom
exercise ids, 2026-12-07 for the 1 → 2 step, 2026-12-07 for in-memory key names, 2026-12-07 for the 2 → 3 step and
2026-12-08 for Restore's prepare/commit seam (below). Extends the 2026-11-15 reshape decision that
picked `admit` as the base.

## Context

A Profile enters Sky four ways: boot, another tab's write, backup restore and CSV import. The rules for what a valid
Profile is are spread out. `DEF` and `normalizeState` live in `store/useStore.ts`, so using them starts the store and
touches `document`. `RESTORE_TOP_KEYS` in `lib/storage.js` is a hand copy of `DEF`'s keys. Workouts are sorted by two
different rules (finish and CSV import) and not at all on restore, while progression reads them in array order.
Old data shapes (a `warmup: true` flag, a missing `phase`) are handled by readers across many files.

## Decision

1. `lib/profile/` holds `DEF`, `normalizeState`, `admit`, the restore keys (derived from `DEF`) and the one Workout
   order: date, then `start`, then original position. It needs no DOM and no store.
2. Every way in calls `admit`: boot, cross-tab sync, restore and CSV import. Finishing a Workout uses the same order.
   (CSV import is superseded by the 2026-11-25 amendment below.)
3. `admit` upgrades old **shapes** only, for example `warmup: true` to `phase: 'warmup'`. It never rewrites
   **values**: units stay converted at read time (ADR 0031), and `topW` and `asked` stay as stored (ADR 0020).
   _(The unit half of this line is superseded by the 2026-11-25 amendment below.)_
   _(Exercise ids that clash with a built-in are the other exception: the 2026-12-06 amendment below.)_
   Reader branches made dead by an upgrade are removed.

## Consequences

- A new `DEF` key survives restore without a second list to update.
- Progression, History and Records can rely on Workout order.
- An old backup is upgraded on restore by the same code that upgrades it on boot.
- Profiles on disk change shape the first time they are saved after this ships; their values do not.

## Amendment 2026-11-18: schema version and nested defaults

`.scratch/docs-review-2026-11/issues/09`. Upgrades used to sniff shapes on every load, nothing told an older Sky that
a Profile came from a newer one, and the `DEF` overlay was shallow, so a new field inside `reminder` would not reach
existing Profiles.

1. **The Profile carries `schemaVersion`.** `SCHEMA_VERSION` (`lib/profile/upgrades.ts`) is the length of
   `UPGRADES`, the ordered steps: step `n` takes a version-`n` Profile to `n + 1`. Every Profile saved before this
   has no version and reads as **version 0**; the shape upgrades above (`showRir` → `effort`, `warmup: true` →
   `phase: 'warmup'`) are the 0 → 1 step, so `SCHEMA_VERSION` is 1. `admit` runs the steps from the stored version
   and stamps the current one. A step still changes shapes only, never values. `DEF` holds the current version, so
   a fresh Profile needs no upgrade.
2. **Nothing is overlaid on `DEF` before `admit`.** `normalizeState` and Restore hand `admit` the payload as stored,
   so a missing version is never hidden by `DEF`'s. Restore carries `showRir` as a legacy key (as it did `exWeights`, until the 2026-12-07 amendment),
   so a pre-effort backup reaches the 0 → 1 step and restores with `effort: 'rir'`, as it would at boot.
3. **`admit` fills absent fields from `DEF` at any depth.** A field the stored Profile lacks, at the top or inside a
   nested default such as `reminder`, takes `DEF`'s value. A stored value, null or falsy included, is never
   replaced; arrays are values, not defaults to merge into. Filling is not a step: it runs at every version, so a new
   nested default needs no version.
4. **A Profile from a newer Sky is never admitted.** A version above `SCHEMA_VERSION`, or one that is not a whole
   number of at least 0, makes `admit` throw `NewerProfileError`. Each way in decides what happens next:
   - **Restore:** `validateBackup` refuses the file before anything is cleaned or replaced, and Settings shows
     "Import failed: this backup is from a newer version of Sky. Update Sky, then import it again".
     _(Superseded by the 2026-12-08 amendment below: `prepareBackup` refuses the file.)_
   - **Boot:** if localStorage holds a newer Profile, or the IndexedDB mirror or native file that boot picks does,
     the store is not loaded from it, sets `newerProfile`, and writes nothing (no seeding, no reminder sync, no
     mirror seed).
   - **Another tab:** a newer Profile written by another tab sets `newerProfile`, whatever its `_ts`. This tab keeps
     its state in memory but writes nothing more, so it cannot overwrite the newer Profile with an older shape.
   - While `newerProfile` is set, the app shows only a notice and a Reload button. The newer Profile stays on disk
     as it was.
   - CSV import builds new Workouts and passes them to `admit` without a version, so they are upgraded from 0 and
     never refused. _Superseded by the 2026-11-25 amendment below._

### Consequences of the amendment

- A Profile on disk gains `schemaVersion: 1` the first time it is saved after this ships; its values do not change.
- An older build reached through a Cloudflare rollback, or an old tab left open after an update, stops instead of
  writing an older shape over the Profile. The lifter reloads, and the newer Sky reads it again.
- A version is raised only for a shape change that needs a step. A new field, top-level or nested, needs only a
  default in `DEF`.

### Amendment 2026-11-25: CSV import orders Workouts with `sortWorkouts`

Issue #139 found `mergeImport` calling `admit({ workouts })` only to sort new Workouts. No Profile enters there:
the store's Profile is already admitted, and the parsed rows are freshly built Workouts already in the current
`phase` shape, so `admit` had no defaults, upgrade step or version check to do. It manufactured a throwaway
Profile to get canonical log order.

1. `mergeImport` (`lib/import-csv.ts`) calls `sortWorkouts` directly on the fresh Workouts. This supersedes the
   CSV-import half of Decision 2 and the matching line in the 2026-11-18 amendment. Boot, cross-tab sync and
   restore still call `admit`, unchanged.
2. `admit` throws on a non-record payload instead of passing it through, so a bad blob fails at the boundary
   instead of masquerading as a Profile. `normalizeState` keeps its own `isRecord` guard, so a missing or corrupt
   `gym_state_v1` still yields a fresh Profile at every ingestion edge.

### Amendment 2026-11-25: `admit` sanitizes the stored unit

A bad stored unit must not survive the boundary: `admit({ unit: 'lbs' })` has to yield a valid unit, not rely on
every reader to repair it. `admit` now runs the stored `unit` through `sanitizeUnit` from `lib/units.ts` just
after defaults, so `lbs`, ` LB ` and unknown values become `lb` or `kg` at the entrance. This supersedes the
"never rewrites values: units stay converted at read time" half of Decision 3 for the unit field only. Shape
upgrades, `topW`, `asked` and read-time conversion of logged workout weights are unchanged.

### Amendment 2026-12-06: `admit` gives a clashing custom exercise a new id

Issue #291. A custom exercise whose id is a built-in exercise's id replaced the built-in in the shared index, and
the next registration deleted it. Sky never creates such an id; it takes an edited or foreign file.

1. `admit` gives that custom exercise a new id and rewrites every reference to the old id in the same Profile:
   favourites, the legacy `exWeights` keys (dropped by the 2026-12-07 amendment), Routine exercises, the Entries (with their `target` and legacy
   embedded `exercise`) of the Active workout and of finished Workouts, and a finished Workout's legacy `prs`
   (`lib/profile/custom-ids.ts`). A numeric id and its string form are the same id. Every such
   reference showed the custom exercise, so the lifter sees what they saw and the built-in comes back.
2. This is the one case where `admit` rewrites ids, finished Workouts included, on every admission path: only the
   exercise id changes, and only for a clash. It is an exception to "values are never rewritten" and to "completed
   workouts are immutable" (`CODING_STANDARDS.md`).
3. It is not an upgrade step: a clash can arrive in a Profile at any schema version, so it runs on every admission
   and `SCHEMA_VERSION` stays. A Profile with no clash is left as it was, and a second admission finds none.

### Amendment 2026-12-07: the 1 → 2 step renames old set keys and drops `exWeights`

Issue #372. Old set rows carried `reps` and `seconds`, which progression's Milestone read through a fallback, and old
Profiles kept an `exWeights` cache nothing reads (ADR 0031).

1. **Step 1 → 2** (`SCHEMA_VERSION` is 2) renames `reps` to `r` and `seconds` to `sec` on every set row of the
   finished Workouts and the Active workout. When a row has both keys, the current one wins and the old one is
   dropped. Values are untouched. A Profile with no old keys keeps its Workout, Entry and set objects.
2. **The step removes `exWeights`.** Restore no longer carries it, and the custom-exercise id rewrite no longer
   touches it. A shape change that loses a dead cache, not a value anyone read.
3. **Dead readers are gone:** progression's `legacySetField` fallback and its plumbing into the rep count and the
   time Milestone.
4. **Not in this step:** `topW` stays a legacy reading (ADR 0031), and the Routine `emoji` field is renamed in the 2 → 3 step (the amendment below).

### Amendment 2026-12-07: `admit` gives five short stored keys their in-memory names

Issue #400. Readers met `n`, `bp`, `d`, `w` and `sg` in memory as well as on disk, so a reader had to know the stored
spelling. The disk keys stay; the names code reads change.

1. **The map.** `n` is `name`, `bp` is `bodyPart`, `d` is `date`, `w` is `weight` and `sg` is `group` (the glossary's
   superset term). It applies where the keys occur: exercises (custom, catalogue, the `muscleSnapshot` and the legacy
   embedded `exercise`), Targets, Entries (`n`, `sg`), Workouts and the Active workout (`d`), set rows (`w`) and
   Weigh-ins (`d`, `w`). `bw`, `topW` and a Target's own `weight` are not touched.
2. **`admit` renames, after the upgrade steps.** The steps and the clash rewrite still see the stored shape.
   This is not an upgrade step: stored Profiles keep the short keys at every version, so `SCHEMA_VERSION` stays and an
   older build reads what this one writes. A record with none of the keys is returned as it was, and a second
   admission changes nothing. A stored `n` replaces a stored `name` on the same record.
3. **Every way out reverses it.** The store writes the Profile through `toStoredProfile` (localStorage, the IndexedDB
   mirror and the native file), so the disk form is exactly what an older build wrote. So do the Backup export and the
   Plan file; a Plan file import and a Restore come back in through the same map. Nothing else reads the disk form.
4. **Still shape only.** No value changes. This extends the seam from shape upgrades to key names, and the
   same rule holds: nothing outside `admit` and the write edges knows the stored spelling.

### Amendment 2026-12-07: the 2 → 3 step renames Routine `emoji` to `icon`

Issue #392. The Routine field named `emoji` held an icon key, not an emoji, since the icon set replaced emoji.

1. **Step 2 → 3** (`SCHEMA_VERSION` is 3) renames each Routine's `emoji` to `icon`. When a Routine has both keys,
   `icon` wins and `emoji` is dropped. The value is untouched, so a legacy emoji stays an emoji in `icon`, and
   `glyphOf` (`lib/glyphs.ts`) still resolves it at read time. A Profile with no `emoji` key keeps its Routine objects.
2. **Shape only.** No value changes, and the step does not touch other collections.
3. **Older builds** read a Profile written by this one as a newer Sky and refuse it (`NewerProfileError`), as for any version raise.

### Amendment 2026-12-08: a Restore prepares before it replaces

Issue #412. Restore cleaned a backup in `sanitizeRestorePayload`, then handed the copy to `replaceState`, which admitted
it again: two passes over the same payload, and a second list of collection shapes to keep in step with `admit`.

1. **`prepareBackup(raw, now)` is Restore's half of the seam.** It lives in `lib/profile/backup.ts`, refuses a newer or
   shapeless file with the messages Restore already showed ("this backup is from a newer version of Sky. Update Sky, then
   import it again" and "not a Sky backup"), projects the file onto the keys a Restore copies (`RESTORE_TOP_KEYS`,
   derived from `DEF`, never the in-flight `active`), admits that projection through `normalizeState`, and returns
   `{ profile, skipped, droppedByCollection }`. `skipped` and `droppedByCollection` are row-count differences before and
   after admission, not a second sanitiser: the row predicates below are the only place a drop is decided.
2. **One row predicate per collection lives in `normalizeState`.** It keeps a Weigh-in only with a `date` string and a
   finite, positive `weight`; a custom exercise only with a non-empty `id` — a string, or a finite number for legacy
   customs, which `custom-ids.ts` keys the same way — and a `name`; a Favorite only when it is a string; a Week
   schedule value only when it names a Routine that survived the same pass; a Day override only when it is `'rest'` or
   names a survived Routine; and a Workout, Entry, Routine or Routine exercise under the predicates the deleted Restore
   sanitiser used, which now live in `normalizeState` only. A malformed row is dropped silently. Boot and another
   tab's write apply the same predicates, because both already enter through `normalizeState`.
3. **`commitBackup(prepared)` is the replace half.** `store/restore.ts` hands `prepared.profile` to `replaceState` and
   toasts "Backup imported" or "Backup imported ({0} skipped)". It stays at the store edge: `lib/` may not import the
   store (`purity.test.js`). `restoreFromBackup(raw)` is `commitBackup(prepareBackup(raw, Date.now()))` and remains the
   one-shot action.
4. **Settings prepares before the confirm sheet.** A parsed file is prepared at once; a refusal toasts "Import failed:
   ..." and changes nothing. The sheet names how many damaged rows will be skipped, and confirming commits the prepared
   Profile. There is no second validation pass.
5. **Removed:** `validateBackup`, `sanitizeRestorePayload`, and the raw copy loop the old restore module held, which
   `backup.ts` replaces.

### Consequences of the amendment

- A row a reader cannot read never reaches a screen: a Restore of `{ customEx: [null] }` or `{ bodyweight: [null] }`
  reports the rows as skipped, and `catalogueOfProfile` no longer throws for a null custom exercise.
- The count a lifter sees is the row predicates' own count, so it cannot drift from what actually happened.
- Boot, another tab and Restore share one admission rule; a new collection predicate is added in `normalizeState`,
  plus that collection's row in `rowCounts` (`lib/profile/row-counts.ts`; `lib/profile/backup.ts` until 2026-12-22) so a Restore can report what it dropped.

## Amendment 2026-12-08 (row predicates and restore).

After `admit`, one row predicate per collection decides what survives, and a Restore never installs an in-flight workout. See [ADR 0046](./0046-profile-admission-restore-and-normalisation.md).

## Amendment 2026-12-22 (Plan import).

A Plan file import also enters through `admit`, so it gets the same key renames, clashing-id rewrite and row predicates as a Restore. See [ADR 0046](./0046-profile-admission-restore-and-normalisation.md).
