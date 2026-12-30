# Storage ranking, seeding and persistence

Status: Accepted, 2026-12-08; amended 2026-12-22, 2026-12-23 and 2026-12-30 below (2026-12-23 and 2026-12-29 replace what a failed read means; 2026-12-30 replaces when an unread sink is written and when the running copy keeps a tie). Extends [ADR 0004](./0004-dual-write-storage.md).

## Context

Boot reads localStorage and every durable sink, and must pick one Profile. Ties, failed reads, evicted stores and the persistence prompt all need one answer, so the rules live in one place.

## Decision

- `platform/storage.ts` reads localStorage plus every sink's read half and picks the newest copy by `_ts`, then by rank. A rank breaks a `_ts` tie. The evictable stores and the running Profile both rank 0, so the running copy keeps a tie. A sink that declares a higher rank (the native file) takes it.
- A read that throws counts as "no copy". Boot proceeds, and the sink is reported missing for the store to seed.
- `store/useStore.ts` seeds a sink that boot found empty through the store's one save edge, so the admitted Profile reaches it in its stored form. It keeps `_ts`. A legacy Profile with none gets one, so the durable copy can still win a boot if localStorage is evicted before the next save.
- A failed mirror write is best effort. The app's blocked flag comes from `save()`, not from the mirror.
- Sky asks the browser for persistent storage once per device. Firefox prompts on every `persist()` call until the lifter ticks "Remember".
- Persisted keys are string literals on purpose. Renaming one strands saved data.

## Consequences

- Storage tests read the persisted keys as literals, so a rename fails a test instead of silently losing a log.

## Amendment 2026-12-22 (mirror failures).

This replaces the Decision line "A failed mirror write is best effort. The app's blocked flag comes from `save()`, not from the mirror." It records behaviour that already shipped.

- A failed mirror write surfaces through the blocked-storage notice. When a sink's write throws or rejects, `platform/storage.ts` reports it through `onSinkFailure`, and `store/useStore.ts` sets `storageBlocked`, the same flag it sets when the localStorage write fails. Every sink reports the same way, IndexedDB and the native file alike. An IndexedDB transaction that aborts without an error event, as a full disk at commit can cause, is reported like any other failed write. A write that never settles is not reported.
- A failed mirror write still blocks nothing. The running Profile keeps the change, and so does localStorage if its own write landed. The remaining sinks are still written, and no error reaches the caller.
- On each save the store sets the flag from the localStorage result alone, so a save that lands there clears it. Any sink failure that arrives later raises it again, even one from an earlier save. A successful mirror write does not clear it.
- A Profile from a newer Sky is the exception: a sink failure does not set the flag then. The store starts no new save, and the app shows its reload notice instead.
- A failed mirror read is unchanged. It counts as "no copy" and raises no notice by itself.

## Amendment 2026-12-23 (one state per copy).

This replaces the 2026-12-22 amendment's rules on when the blocked-storage notice appears and clears (#524). One flag stood for every copy, so the notice showed while data was safe and vanished at the next save while a mirror was still failing.

- `platform/storage.ts` tracks every copy on its own: localStorage and each sink. Only a write to that copy changes its state, so it clears when that same copy next succeeds. When writes to one copy settle out of order, the most recently started one decides.
- The module reports one `StorageHealth` through `onHealthChange`, and `store/useStore.ts` holds it as `storageHealth`. `ok` means no copy is failing. `at-risk` means the copies that count are all failing. `degraded` is any other failure.
- A sink ranked above 0 is durable. Where one exists (the native file), it alone decides `at-risk`. Where none does (web), every copy must be failing.
- `at-risk` shows the "Storage blocked" banner. `degraded` shows a line in Settings, under "Your data", that exports a backup.
- A copy whose write has not settled keeps its last known state, so a localStorage failure reads as `degraded` until the mirror fails too. A write that never settles is still not reported.
- A localStorage error that is not a storage denial still reaches the caller, but the mirror write is now queued before it does, so the change is not left in memory alone.
- A Profile from a newer Sky still shows only its reload notice, because that screen replaces the whole app.

## Amendment 2026-12-23 (the running copy is read last)

Issue #686. Boot compared the stored copies with the Profile it held before the sinks answered. A save from another tab during that wait was overwritten by the older Profile with a fresh stamp.

- `load` reads localStorage and the running Profile after every sink has answered, so anything another tab saved in the meantime takes part in the pick.

## Amendment 2026-12-23 (a failed read is not an empty copy)

This replaces "A read that throws counts as 'no copy'" in the Decision, and the last line of the 2026-12-22 amendment. When localStorage was gone and the one mirror holding the log failed a single read, boot took the device for a new one and saved an empty Profile over the log.

- A sink's `read` returns null only when it holds no copy: a missing file, or a database with no store. Any other failure rejects, a file that does not parse included.
- `load` tries a failed read again after 150 ms and after a further 450 ms, then reports it as `unreadable`. Text in localStorage that does not parse is unreadable too. Storage the browser refuses to open still counts as no copy, because the blocked-storage notice already covers it.
- When a copy is unreadable and nothing else holds a Profile, boot sets `unreadableLog` and the store saves nothing. The app shows "Sky can't read your log", with a reload and, behind a second yes, a start with an empty log.
- When another copy does hold a Profile, boot goes on with it and seeds the unreadable sink as before.

## Amendment 2026-12-27 (the warning offers a backup).

This replaces the 2026-12-23 rule that `at-risk` shows the "Storage blocked" banner.

- `at-risk` shows "Sky can't save on this phone" with a Back up now button above every page. On the logging page it is a small label that opens the same text and button, so the page does not move.
- A message that says a change was made goes through `toastSaved()`. While storage is `at-risk` it reads "Not saved on this phone" instead, also when the write fails after the message appeared.

## Amendment 2026-12-29 (a database that will not open is a failed read).

Issue #790. This replaces "Storage the browser refuses to open still counts as no copy" in the 2026-12-23 amendment. When localStorage was empty, one failed IndexedDB open made boot save an empty Profile over the log.

- An IndexedDB database that fails to open rejects like any other failed read, so `load` tries it again and then reports it as `unreadable`.
- A failed open counts as no copy only when the browser forbids storage: the open or a localStorage read fails with a `SecurityError`. Chromium with site data blocked fails the open with `UnknownError`, so the open's own name is not enough. Boot goes on, and with no copy able to save, `at-risk` shows.
- A browser with no IndexedDB at all holds no copy, as before.

## Amendment 2026-12-29 (a save is newer than what the tab holds)

Issue #791. A device clock set back made a later save carry an earlier `_ts`. A tab holding the later stamp ignored the change and saved over it.

- A save's `_ts` is the later of the current time and one more than the newest `_ts` the tab holds. Commands, Restore, reset and boot all stamp this way. A Restore counts from the running Profile's stamp, not the Backup's.
- When stamping, a held `_ts` of `Number.MAX_SAFE_INTEGER` or more is damaged and counts as none, so later saves do not repeat it. Reading and picking copies still take it as written.
- The stored shape and the rule that picks the newest copy do not change.

## Amendment 2026-12-29 (a closed connection is opened again)

Issue #792. The browser can close the IndexedDB connection while Sky is open. Every later save then failed on that copy until a reload.

- A write that finds the connection closed (`InvalidStateError` when it starts its transaction) drops it, opens a new one and tries once more.
- Only a second failure marks the copy as failing. `StorageHealth` keeps its meaning.

## Amendment 2026-12-30 (an unread copy is read before it is written)

Issue #799. This replaces "seeds the unreadable sink as before" in the 2026-12-23 amendment about failed reads. When the copy that did read was older, that write destroyed the newer log.

- A sink that was unreadable at boot counts as a failing copy, and nothing is written to it until a read of it succeeds. Each save tries that read once first.
- If the copy it then reads is no newer than the one Sky opened with, or is one another tab has sent, the save is written as usual.
- If it is newer, Sky switches to it. When the lifter had made a change since opening, the message bar says so. The change is dropped, because the two logs are not merged.
- A copy from a newer Sky is not written, and the reload notice shows.
- Restore, reset and starting with an empty log replace the whole log on purpose, so they write over an unread copy without reading it.
- A sink that held no copy is still seeded at boot.

Known limit: this lasts while Sky is open. If the copy never read and localStorage saved changes, those changes are newer at the next launch and replace it.

## Amendment 2026-12-30 (an unstamped running Profile is not a copy)

Issue #800. This amends the Decision line "so the running copy keeps a tie". A mirror with Workouts and no `_ts` tied the empty running Profile, so Sky opened with an empty log and the next save overwrote it.

- A running Profile with no `_ts` never outranks a stored copy. It is used only when no copy holds a Profile.
- A stored copy with no `_ts` opens with its data, and boot saves it with a stamp. A stamped copy still outranks it.
- A stamped running Profile keeps a tie with a rank 0 copy, as before. The order between stored copies does not change.
