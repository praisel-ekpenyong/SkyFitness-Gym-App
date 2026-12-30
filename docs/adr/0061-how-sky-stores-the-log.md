# How Sky stores the log

Status: Accepted, 2026-12-30. Supersedes 0004 and 0043.

## Context

Sky has no server, so the Profile on the device is the only copy a lifter has ([ADR 0001](./0001-static-only-no-backend.md)). One store can be cleared, full, closed by the browser or unreadable, so every save goes to more than one, and Sky must never take a copy it could not read for an empty one.

## Decision

`platform/storage.ts` owns saving, reading and picking copies. `store/useStore.ts` owns stamping, boot and what the lifter is told. All Profile persistence goes through them.

### The copies

- Every save writes `localStorage` (`gym_state_v1`) at once, and every sink 800 ms after the last change. When the page is hidden, a waiting write goes out at once.
- A sink is `{ id, rank, read, write }`. The web has one, IndexedDB (`sky-state`), at rank 0. Native builds add a file (`platform/mobile.ts`) at rank 1.
- IndexedDB guards against one store failing. It is not safe from eviction, because the browser clears it together with `localStorage`. The native file is the durable copy.
- The persisted keys are string literals in the tests, because renaming one strands saved data.
- `createStorage({ sinks, localWrite })` holds the state of saving in one instance. The app's is `appStorage`; a test builds its own. Only the open IndexedDB connection is shared by the module.

### Stamping a save

- `_ts` is the later of the current time and one more than the `_ts` the tab holds. Commands, Restore, reset and boot all stamp this way, so the last change wins when the clock is set back. A Restore counts from the running Profile's stamp, not the Backup's.
- A held `_ts` of `Number.MAX_SAFE_INTEGER` or more is damaged and counts as none when stamping. Picking a copy still takes it as written.

### Reading a copy

A read has three outcomes: a Profile, no copy, or unreadable.

- **No copy** means the store answered that it holds nothing: a missing file, or a database with no store or no record. A browser without IndexedDB, or one that forbids storage, also holds no copy. Storage is forbidden when the open or a `localStorage` read fails with a `SecurityError`; the open's own error name is not enough, because Chromium reports `UnknownError`.
- **Unreadable** is any other failure, a database that will not open and text that does not parse included. A sink's read is tried again after 150 ms and after a further 450 ms first.
- An open that never answers is not handled. Boot waits for it.

### Picking a copy at boot

- `load` reads `localStorage` and the running Profile after every sink has answered, so a save from another tab in the meantime takes part.
- The highest `_ts` wins, then the highest rank. The running Profile ranks 0 and keeps a tie with a rank 0 copy, so the native file wins a tie.
- A running Profile with no `_ts` is used only when no copy holds a Profile. A stored copy with no `_ts` opens with its data and is saved with a stamp.
- A Profile that boot takes from a stored copy, or changes, is saved with a new stamp. Otherwise boot saves only when a sink held no copy, and the Profile keeps the `_ts` it has.

### When a copy is unreadable

- If no other copy holds a Profile, Sky saves nothing and shows "Sky can't read your log", with a reload and, behind a second yes, a start with an empty log.
- If another copy does, Sky opens with it and marks the unreadable sink as failing. Nothing is written to that sink until a read of it succeeds. Each save tries that read once first:
  - no copy, one no newer than the Profile Sky opened with, or one another tab has sent: the save is written.
  - a newer copy: Sky switches to it. If the lifter had made a change since opening, the message bar says so. The change is dropped, because two logs are not merged.
  - a copy from a newer Sky: it is left alone and the reload notice shows.
- `localStorage` is not held back this way: once another copy opens, the next save replaces text there that does not parse.
- Restore, reset and starting with an empty log replace the whole log on purpose, so they write over an unread copy.

### When a write fails

- A failed write never blocks the lifter. The running Profile keeps the change and the other copies are still written. An error from `localStorage` that is not a storage denial still reaches the caller, after the sinks are queued.
- A write that finds the IndexedDB connection closed (`InvalidStateError`) opens a new one and tries once more before it counts as failed. A transaction that aborts counts as failed.
- Each copy has its own state, which only a write to it or a failed read of it changes. When writes to one copy settle out of order, the latest started decides. A write that never settles changes nothing.

### What the lifter is told

| `StorageHealth` | Means | Shown |
|---|---|---|
| `ok` | No copy is failing | Nothing |
| `degraded` | A copy is failing, but not all that count | "A saved copy is failing" in Settings, with a backup |
| `at-risk` | Every copy that counts is failing | "Sky can't save on this phone" with Back up now: above every page, and as a small label while logging |

- A sink ranked above 0 alone decides `at-risk`. Without one, every copy counts.
- A message that claims a change was saved goes through `toastSaved()`, and reads "Not saved on this phone" while storage is `at-risk`.
- A Profile from a newer Sky shows only its reload notice.

### Asking the browser to keep the data

On the web, `persistOnFirstKeep` calls `navigator.storage.persist()` after the first change that adds a Workout or a Weigh-in, at most once per device. Firefox asks the lifter on every call, so Sky does not ask at boot. Native builds never ask.

## Consequences

- A log is replaced as a whole. Two copies that both changed are never merged; the newer one wins.
- Holding back from an unread sink lasts while Sky is open. If that copy was the newer one and never read, changes saved to `localStorage` in the meantime are newer at the next launch and replace it.
- A mirror that is damaged for good stays failing, because Sky does not repair it by writing over it. Restore, reset or starting empty does.
- `localWrite` exists because stubbing `localStorage.setItem` in happy-dom does not reliably take effect after an earlier call.

## History

- **0004** (2026-08): one module writes both stores and picks the newest `_ts` at boot. Later amendments corrected the reason (IndexedDB is not safe from eviction), moved the `persist()` request to the first kept entry, put the state in an instance, and gave sinks a `read` and a `rank`.
- **0043** (2026-12-08): the ranking, seeding and persistence rules. Its amendments came from faults. A failed write became visible (2026-12-22) and then tracked per copy (#524). Boot reads the running copy last (#686). A failed read (2026-12-23), then a failed open (#790), stopped counting as an empty copy. Saves are stamped past the held one (#791), a closed connection is reopened (#792), an unread copy is read before it is written (#799), and an unstamped running Profile is not a copy (#800).
