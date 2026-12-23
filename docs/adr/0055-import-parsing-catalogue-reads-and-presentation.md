# Import parsing, catalogue reads and presentation

Status: Accepted, 2026-12-08.

## Context

Lifters import history from other apps and from Apple Health, read the built-in catalogue, and see each Prescription described in words and icons. Each of those reads has a rule that is easy to break in a small change.

## Decision

- **CSV** (`lib/import-table.ts`): a real CSV reader handles quoted fields, embedded commas and newlines, doubled quotes, BOM and CRLF. Splitting on commas breaks on an exercise named "Bench Press, Close Grip", and a whole history would then import one column out of place without any error. The heading row decides between commas and semicolons; in a semicolon file a comma inside a number is a decimal comma.
- **One reader per app** (`lib/import-readers.ts`, amended 2026-12-23): Hevy, Strong and FitNotes each name their own columns and say what each row is. A row is a set, a warm-up, a note, something the app writes that is not a set (Strong's rest timer), or unknown. Unknown rows are skipped and counted, never turned into sets. Strong's `Duration` is the length of the Workout and is never read as a set's time. Any other file goes through one general reader that names no app. Dates are read in `lib/import-dates.ts`.
- **A file that names no unit** is read in the Profile's unit until the lifter picks another in the preview.
- **Import matching** (`lib/import-csv.ts`): a name that ties between exercises becomes a custom exercise, never a guess. To match more names, extend `ALIAS_EX`; do not loosen the matching.
- **Apple Health** (`lib/import-csv.ts`): the export is an XML dump, often hundreds of MB, and only its body-weight records are read. `parseBodyweight()` scans for those without building a DOM.
- **Catalogue reads**: app code reads the catalogue through one function, `lib/catalogue.ts`, for a Profile. Callers never name where it comes from.
- **Muscle names** (`lib/muscles.ts`): one reading of a muscle's display name. Views and training logic never index the table. The shoulder-head filter chip matches any head. It is not a muscle, so nothing is credited to it.
- **Presentation** (`components/prescription-presentation.ts`): the progression engine in `lib/progression.ts` judges, and this module presents: icon names, style keys and interface text.
- **Interpolation** (`lib/i18n.ts`): `{0}`, `{1}` are filled in one pass, so an argument that holds lifter text (a Routine's name) lands as typed, not substituted again. The English source string is the output ([ADR 0003](./0003-english-only.md)).

## Consequences

- Import parsing is the only place a column shift can happen silently, so its reader is kept whole rather than split by commas.

## Amendment 2026-12-23: one date order per file

Issue #686. Each numeric date was read by itself, so `06/15/2026` and `06/05/2026` in one file became 15 June and 6 May.

- A date that exists in only one order settles the order for the whole CSV file, across its date, start and end columns. The rows that can be imported decide first. If they leave the order open, the other rows and the end dates settle it.
- When no date settles it and the two readings give an imported row different days, or when imported rows contradict each other, `parseImport` returns a `dateOrder` question in place of rows, and the import sheet asks. Sky does not guess, because a wrong date looks as valid as a right one.
- After the answer, a row whose day does not fit the order is left out, counted as skipped. A start date with a clock time gives the Workout its day. One that does not fit the order is ignored, and the date column stands.
