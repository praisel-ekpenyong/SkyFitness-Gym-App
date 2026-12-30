# Dual-write storage, newest-timestamp-wins

Status: Superseded by [0061](0061-how-sky-stores-the-log.md).

Device-local storage is the whole persistence story after ADR 0001, but localStorage alone is evictable (iOS WebView storage pressure) and IndexedDB alone is async and clunkier to debug — so ticket 04 introduces one storage module that writes every save to both localStorage and IndexedDB, and reconciles at boot by newest `_ts` wins. This generalizes the pattern the mobile build already uses for its Capacitor file mirror (debounced write, hidden-flush, `_ts` comparison), keeps a human-readable copy for debugging/backup, and makes the storage decision the app's single new tested seam (in-memory fakes in tests). Consequence: all persistence goes through this one module; code that touches `localStorage` directly elsewhere is a bug.

2026-08 amendment: the module owns the protocol end-to-end — `_ts` stamping, the shared debounce, flush-on-hidden, boot reconcile and mirror seeding all live in `lib/storage.js` behind `save`/`flush`/`load`/`registerSink`, and the store supplies only app-side facts (running state, `hasData`, DEF overlay). Mirrors plug in as sinks (`{id, read, write}`); the Capacitor file mirror registers from `main.tsx`. Boot tie rules are frozen per platform: mobile file wins ties (`>=`), web keeps the running copy on a tie (`>`).

2026-11 amendment: the reason above was wrong. IndexedDB lives in the same origin storage as localStorage, and WebKit evicts them together (after 7 days without interaction for sites not on the Home Screen, or under storage pressure). The web mirror is cheap insurance against a single-store fault such as a failed or cleared localStorage write, not protection against eviction. The native file mirror is the durable copy. Boot now calls `navigator.storage.persist()` on web (feature-detected, never blocking), and a failed mirror write is recorded (`isMirrorFailing()`) instead of being swallowed.

2026-11-19 amendment: Sky no longer calls `persist()` at boot. Firefox answers every call with a doorhanger that stays until the lifter ticks "Remember this decision", so a boot call asked on every load, before Sky held anything worth keeping. `persistOnFirstKeep` in `platform/storage.ts` now asks after the first change that adds a Workout or a Weigh-in, skips the request when `persisted()` is already true, and records `sky_persist_asked` in localStorage so it asks at most once per device. The rule is the same in every browser, with no browser check. A Chromium refusal is never retried; the backup reminder remains the safety net. Native builds never ask.

2026-12-07 amendment: the storage module's mutable state (sinks, mirror failures, the blocked flag, the debounce timer and pending snapshot) lives in an instance built by `createStorage({ sinks, localWrite })`, not in module variables. The module exports `createStorage` (plus helpers such as `loadLocal`, `persistOnFirstKeep`, `backupDue` and `onStorageSync`) and no default instance. The store module builds the app's instance itself, `appStorage = createStorage()` in `store/useStore.ts` (#405); `createStore(storage)` builds a store over one, defaulting to `appStorage`, and `useStore` is the default store. This replaces the test-only setters and resets: a test builds its own storage over a fake sink (`src/test/fake-storage.js`) instead of resetting shared state. `localWrite` exists because stubbing `localStorage.setItem` in happy-dom does not reliably take effect once an earlier call has used it. The protocol above is unchanged.

2026-12-07 amendment (accepted; lands with the mirror-seam branch): the sink interface becomes two-directional. `save()` keeps writing the stored form to every sink, and `load()` reads `localStorage` plus every sink's `read`, then takes the newest copy under one declared tie policy — the per-platform rules from the 2026-08 amendment still hold (mobile prefers the file on a tie, web keeps the running copy). A sink whose read throws counts as "no copy" and never blocks boot; it is not recorded. Mirror seeding leaves this module: once boot settles, the store seeds any registered sink that returned no copy with the admitted Profile's stored form through `save`, so every write edge passes `toStoredProfile` (ADR 0027) and no seed writes the in-memory shape. `isMirrorFailing()` and `isStorageBlocked()` go with that failure record: both were read only by this module's tests, and the blocked flag the app shows already comes from `save()`'s return value.

2026-12-08 amendment: a sink carries a `rank`. The interface is `{ id, rank, read, write }`, and `load()` reads `localStorage` plus every sink's `read` concurrently, then takes the newest copy by `_ts` and breaks a tie by the higher `rank`; the running Profile ranks 0 with the local copy. This is how the 2026-08 per-platform tie rules are now expressed rather than branched on: mobile registers the native file at rank 1, so the durable file still wins its tie, and web registers no sink above the local copy, so the running copy keeps its tie. `load()` returns `{ state, missing }`: a throwing read is "no copy" and is listed missing, and boot seeds each missing sink through `save(toStoredProfile(S))`. This supersedes the `{id, read, write}` sink shape and the tie sentence in the 2026-12-07 amendment.

## Amendment 2026-12-08 (boot rules).

Boot ranks the newest copy by `_ts`, then by sink rank, and seeds an empty sink through the store's one save edge. The full rules are in [ADR 0043](./0043-storage-ranking-seeding-and-persistence.md).

## Amendment 2026-12-22 (mirror failures).

A failed mirror write now surfaces through the blocked-storage notice. This replaces the 2026-12-07 mirror-seam amendment's statement that the blocked flag comes from `save()`'s return value; a sink failure sets it too. The rules are in the 2026-12-22 amendment to [ADR 0043](./0043-storage-ranking-seeding-and-persistence.md).

## Amendment 2026-12-23 (one state per copy).

Each copy's failure is now tracked on its own, and the banner shows only when the data is at risk. The rules are in the 2026-12-23 amendment to [ADR 0043](./0043-storage-ranking-seeding-and-persistence.md).

## Amendment 2026-12-23 (a failed read is not an empty copy).

A sink whose read throws no longer counts as "no copy". Boot tries again, and never saves over it unless another copy holds a Profile. The rules are in the last 2026-12-23 amendment to [ADR 0043](./0043-storage-ranking-seeding-and-persistence.md).
