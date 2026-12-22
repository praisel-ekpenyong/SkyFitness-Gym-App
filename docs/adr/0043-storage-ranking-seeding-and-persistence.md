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

- A failed mirror write surfaces through the blocked-storage notice. When a sink's write throws or rejects, `platform/storage.js` reports it through `onSinkFailure`, and `store/useStore.js` sets `storageBlocked`, the same flag a failed `save()` sets. This holds for every sink: IndexedDB and the native file.
- A failed mirror write still blocks nothing. The localStorage copy and the running Profile keep the change, the remaining sinks are still written, and no error reaches the caller.
- The flag follows the latest write. Each `save()` sets it from the localStorage result alone, so the next save that lands clears it, and a mirror that is still failing raises it again when the debounced write drains.
- A Profile from a newer Sky is the exception: a sink failure does not set the flag then, because the store saves nothing.
- A failed mirror read is unchanged. It counts as "no copy" and raises no notice by itself.
