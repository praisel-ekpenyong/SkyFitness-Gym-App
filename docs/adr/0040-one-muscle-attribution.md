# One muscle attribution for every reading

Status: Accepted, 2026-12-07. Lands with the attribution branch.

## Context

The same exercise could carry two muscle readings. `musclesOf` spread a Body part across several muscles with fractional weights — a "back" custom read lats 0.5, upper-back 0.35, lower-back 0.15 — while `primaryMuscleOf` and `secondaryMusclesOf` named one Primary muscle and its Secondaries. The body map shaded from the first reading and the Session muscle distribution rows counted the second, so two Work sets of an imported bodypart-only custom appeared as lats 1.0 on the map and as 2 direct sets in the list beside it.

## Decision

Every reading uses one attribution: a Primary muscle at weight 1 and each Secondary at 0.4, the weights Effective sets already defines. A custom exercise that names no muscles falls back to its Body part, and that fallback names the part's main muscle as the Primary and the part's other muscles as Secondaries. No reading derives a spread of its own.

The Session muscle distribution's body map and its row list both render one `sessionMuscleDistribution` result, so the shading and the numbers cannot disagree.

## Considered options

- **Keep the fractional spread and count the rows by it.** Rejected: it contradicts Effective sets' 1 / 0.4 definition and would halve the credit a bodypart-only exercise earns.
- **Give imported customs muscle targets at import.** Rejected: a CSV carries no muscle data, so any mapping would be invented training load. A bodypart-only custom is the honest shape.
- **Change only the rows and leave the map.** Rejected: the map is the reading a lifter sees first, and the two would keep disagreeing.

## Consequences

- Body map, muscle balance, fatigue, volume projection, the Home hero and the routine preview move together for bodypart-only customs. The 1,324 built-in exercises already carried a Primary and Secondaries, so their readings do not change.
- A frozen `muscleSnapshot` on a past Entry still wins for that Entry: a re-derived catalogue entry must not rewrite what a past session trained, and both the map and the rows read the snapshot the same way.
- ADR 0024's shoulder heads are untouched: a plain Shoulders already reads as front 1, side 0.4, rear 0.4 when primary.
