# Import parsing, catalogue reads and presentation

Status: Accepted, 2026-12-08.

## Context

Lifters import history from other apps and from Apple Health, read the built-in catalogue, and see each Prescription described in words and icons. Each of those reads has a rule that is easy to break in a small change.

## Decision

- **CSV** (`lib/import-csv.ts`): a real CSV reader handles quoted fields, embedded commas and newlines, doubled quotes, BOM and CRLF. Splitting on commas breaks on an exercise named "Bench Press, Close Grip", and a whole history would then import one column out of place without any error. The column order it reads is the Hevy export.
- **Import matching** (`lib/import-csv.ts`): a name that ties between exercises becomes a custom exercise, never a guess. To match more names, extend `ALIAS_EX`; do not loosen the matching.
- **Apple Health** (`lib/import-csv.ts`): the export is an XML dump, often hundreds of MB, and only its body-weight records are read. `parseBodyweight()` scans for those without building a DOM.
- **Catalogue reads**: app code reads the catalogue through one function, `lib/catalogue.ts`, for a Profile. Callers never name where it comes from.
- **Muscle names** (`lib/muscles.ts`): one reading of a muscle's display name. Views and training logic never index the table. The shoulder-head filter chip matches any head. It is not a muscle, so nothing is credited to it.
- **Presentation** (`components/prescription-presentation.ts`): the progression engine in `lib/progression.ts` judges, and this module presents: icon names, style keys and interface text.
- **Interpolation** (`lib/i18n.ts`): `{0}`, `{1}` are filled in one pass, so an argument that holds lifter text (a Routine's name) lands as typed, not substituted again. The English source string is the output ([ADR 0003](./0003-english-only.md)).

## Consequences

- Import parsing is the only place a column shift can happen silently, so its reader is kept whole rather than split by commas.
