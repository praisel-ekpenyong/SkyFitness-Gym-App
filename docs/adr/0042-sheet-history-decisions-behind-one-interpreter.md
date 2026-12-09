# Sheet-history decisions go through one interpreter behind one attach seam

Status: Accepted, 2026-12-08. Extends [ADR 0036](./0036-sheet-history-back-behind-one-attach-seam.md).

## Context

An open sheet owns a browser history entry, so a Back press must close the sheet rather than walk the app's route. The rules for that (who owns the entry, when a press is absorbed, when history moves) were written in several places, and a hardware Back press has to match a browser pop exactly.

## Decision

- `lib/sheet-history.js` holds the pure transitions: whether the Module still owns an entry a Back press should consume; whether a rewind already in flight absorbs the press (the pending pop must be the one consumed, or the browser walks one entry too far); whether a consumed press moves history at all.
- A locked sheet keeps its own history entry while it stays open. Its Back press is absorbed without a rewind, and the entry is rewound when the sheet is eventually closed. If the browser has already walked off a locked sheet's entry, the Module re-pushes the browser's entry so the sheet stays on its page.
- `platform/sheet-history.js` is the one interpreter. A hardware press is the same Back as a browser pop: it steps one browser entry through the interpreter, which closes the sheet and drains tombstones.
- Commit state before closing a sheet, because closing re-enters the sheets subscription synchronously.
- `components/Modals.jsx` attaches once per component. The Module owns both subscriptions and the Back handle, and the disposer is idempotent on unmount.
- `platform/nav.js` is the gate every `nav` call runs through. It holds route changes while a sheet-close rewind is pending.
- Capacitor's BridgeActivity does not handle Back at all. Without a JS listener the activity simply finishes, so `platform/back.js` registers one.
- Bottom sheets attach a non-passive `touchmove` listener so `preventDefault` works. Centred dialogs have no ref and do not attach it.
- `components/ErrorBoundary.jsx` keeps its confirm local: no shared `confirmSheet`, no timeout, and the first tap relabels while the second discards. The shared sheet host may be part of the crashed tree.

## Consequences

- Tests cross the attach seam with three adapters: a store-backed sheets adapter, a browser-history adapter over happy-dom's real history, and a Back adapter whose installed handle the test can fire. Each test starts on "workout", one entry ahead of "home", and checks where the lifter ends up.
- The browser's own history stack stands in for Back. An open sheet owns one entry.
