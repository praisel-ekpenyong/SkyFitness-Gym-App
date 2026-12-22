# Storage ranking, seeding and persistence

Status: Accepted, 2026-12-08; amended 2026-12-22 below. Extends [ADR 0004](./0004-dual-write-storage.md).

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

## Amendment 2026-12-22 (mirror failures).

This replaces the Decision line "A failed mirror write is best effort. The app's blocked flag comes from `save()`, not from the mirror." It records behaviour that already shipped.

- A failed mirror write surfaces through the blocked-storage notice. When a sink's write throws or rejects, `platform/storage.js` reports it through `onSinkFailure`, and `store/useStore.js` sets `storageBlocked`, the same flag it sets when the localStorage write fails. Every sink reports the same way, IndexedDB and the native file alike. An IndexedDB transaction that aborts without an error event, as a full disk at commit can cause, is reported like any other failed write. A write that never settles is not reported.
- A failed mirror write still blocks nothing. The running Profile keeps the change, and so does localStorage if its own write landed. The remaining sinks are still written, and no error reaches the caller.
- On each save the store sets the flag from the localStorage result alone, so a save that lands there clears it. Any sink failure that arrives later raises it again, even one from an earlier save. A successful mirror write does not clear it.
- A Profile from a newer Sky is the exception: a sink failure does not set the flag then. The store starts no new save, and the app shows its reload notice instead.
- A failed mirror read is unchanged. It counts as "no copy" and raises no notice by itself.
