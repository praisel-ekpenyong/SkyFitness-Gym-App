# Custom exercises live only in the Profile's catalogue

Status: Accepted, 2026-12-06.

## Context

The built-in exercises sat in one shared, mutable index, `EXIDX`. The store called `registerCustom(S.customEx)` on load, on every save and on cross-tab sync, writing the Profile's Custom exercises into that index. Any `lib/` lookup by id therefore gave one answer before the store ran and another after it, and a test or plan scenario that never touched the store saw no Custom exercises at all. A late or missed `registerCustom` showed a stale or missing Custom exercise; the order of calls was the only guarantee.

Tickets #293 and #294 added `catalogueOf(customEx)` in `lib/catalogue.js` and moved every reader to it: a function that has the Profile derives the catalogue, one that does not takes it as an argument.

## Decision

`registerCustom` is deleted. `EXIDX` holds only the built-in exercises and is frozen when the module loads. Custom exercises exist only in the catalogue derived from a Profile's `customEx`, `catalogueOf(customEx)`, memoized on that array's reference. Writes to `customEx` replace the array, so a changed list never reuses an old catalogue.

The store no longer has an exercise step: load, save, Restore and cross-tab sync set `S`, and every screen reads the Catalogue through `useCatalogue()` (React) or `catalogueOfProfile(S)` (everything else), both built on `catalogueOf(customEx)`; a guard test (`catalogue-reads.test.js`) keeps app code from naming `catalogueOf` or `customEx` itself (#374). `isCardio` and `isBodyweightEq` take an exercise, not an id; the catalogue resolves ids.

## Considered Options

- Keep `registerCustom` and call it from every place the Profile changes. Rejected: correctness depends on call order in the store, and `lib/` results still depend on whether the store has run.
- Keep the index mutable but private to the store. Rejected: it is still one shared answer for every caller, so two Profiles (a Restore preview, a test, a plan scenario) cannot be read side by side.

## Consequences

- A `lib/` lookup gives the same answer whether or not the store has run.
- Cross-tab sync and Restore show the incoming Profile's Custom exercises without any extra step (`store/custom-exercise-sync.test.jsx`).
- Two guard tests fail if a mutable shared exercise index returns: one if the built-in index becomes writable again (`lib/exercises.test.js`), one if a `lib/` reading of a Profile changes after the store loads another Profile with different Custom exercises (`store/custom-exercise-sync.test.jsx`).
- Code that needs an exercise by id must have the Profile's `customEx` or a catalogue passed in.
