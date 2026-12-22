# Catalogue curations and hamstring hinges

Status: Accepted, 2026-10-28. Amended by [0025](0025-movement-pattern-corrections.md): curations can also remove secondary muscles, and every curation, these rows included, is a pattern id list. Amended 2026-12-14 below (the mojibake carve-out).

## Decision

- The pinned upstream catalogue (`lib/exercises-data.js`) is never edited. Sky corrects it with an overlay of reviewed curations keyed by catalogue id, which can override the primary target (`tg`) and add secondary muscles (`smAdd`).
- The overlay is applied when the catalogue index (`EXIDX` in `lib/exercises.js`) is built and in `smOf`, so every reader of an exercise's muscles sees the curated ones.
- Catalogue exercises are read live through the index, so past Workouts re-read through a curation with no migration.
- The first curation: the Romanian deadlift, stiff-leg deadlift and stiff-leg good morning family is hamstrings-primary, with glutes and lower back as secondaries. Four sets credit hamstrings 4, glutes 1.6 and lower back 1.6. A full set to all three was rejected, because the lower back only stabilises a hinge.
- One primary per exercise (`GLOSSARY.md`).

Why each id is on its list, and which near-misses were left out, is written beside the lists in `lib/catalogue-corrections.ts`.

## Amendment 2026-12-14: mechanical mojibake repair in the pinned data

- One narrow exception to "never edited" above: a mechanical encoding repair of a catalogue name in the pinned data is allowed. Upstream wrote "45°" as "45в°" (UTF-8 read as Windows-1251) in the four sled names (0738, 0739, 0740, 1464). Those names are corrected once in the data by a checked mechanical replacement of "в°" with "°", verified to touch only the name field of those four entries, and the load-time name repair in `lib/exercises.js` is removed. The catalogue index is built straight from the corrected data and shows the same names as before.
- A dataset-integrity test in `lib/exercises.test.js` reads the raw data and fails if "в°", or any character in the Cyrillic block, reappears in a catalogue name.
- This does not reopen general editing. Mojibake repair restores the characters upstream intended and leaves no judgement to exercise: the intended sign is unambiguous, and nothing about which exercise it is, or what muscles it trains, changes. Every other correction still goes through the curation overlay, and the pinned data is otherwise untouched.
