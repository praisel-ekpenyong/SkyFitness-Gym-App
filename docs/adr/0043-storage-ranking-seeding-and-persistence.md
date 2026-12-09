# Storage ranking, seeding and persistence

Status: Accepted, 2026-12-08. Extends [ADR 0004](./0004-dual-write-storage.md).

## Context

Boot reads localStorage and every durable sink, and must pick one Profile. Ties, failed reads, evicted stores and the persistence prompt all need one answer, so the rules live in one place.

## Decision

- `platform/storage.js` reads localStorage plus every sink's read half and picks the newest copy by `_ts`, then by rank. A rank breaks a `_ts` tie. The evictable stores and the running Profile both rank 0, so the running copy keeps a tie. A sink that declares a higher rank (the native file) takes it.
- A read that throws counts as "no copy". Boot proceeds, and the sink is reported missing for the store to seed.
- `store/useStore.js` seeds a sink that boot found empty through the store's one save edge, so the admitted Profile reaches it in its stored form. It keeps `_ts`. A legacy Profile with none gets one, so the durable copy can still win a boot if localStorage is evicted before the next save.
- A failed mirror write is best effort. The app's blocked flag comes from `save()`, not from the mirror.
- Sky asks the browser for persistent storage once per device. Firefox prompts on every `persist()` call until the lifter ticks "Remember".
- Persisted keys are string literals on purpose. Renaming one strands saved data.

## Consequences

- Storage tests read the persisted keys as literals, so a rename fails a test instead of silently losing a log.
