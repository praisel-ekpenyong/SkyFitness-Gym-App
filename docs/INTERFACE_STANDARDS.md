# Interface design standards

Part of the coding standards: the opening of [`CODING_STANDARDS.md`](../CODING_STANDARDS.md) says how to read a rule (**Runs**, **To add**, **Judgement call, no tooth**) and lists the tools.


### Deep modules

Every `lib/` module is a **deep module**: a small **interface** over a hidden implementation. Tests cross the **seam** and nothing else. A test-only export is a **seam leak**. A module that only re-exports is a **middle man**. Exception: none.

**Why:** `lib/active-workout.js` was a middle man before ADR 0023: five re-exports, 17 store wrappers, and about 95 render tests checking domain rules through React. It is now one deep module, `act` and `activeWorkoutView`.

**Runs:** `frontend/scripts/check-test-only-exports.mjs`, in `npm run lint` (failing fixture: `check-test-only-exports.test.mjs`), flags `lib/` and `platform/` module exports imported only from test files (`*.test.*`, `*.spec.*`, `src/test/**`) and exports no file imports. Its <!-- ratchet: test-only-exports-baseline.json#* -->15 hits in 10 files<!-- /ratchet --> sit in the `testOnly` section of `frontend/test-only-exports-baseline.json`, the unimported ones in its `unimported` section, and both may only shrink (`npm run lint:exports:baseline`). Module depth, sibling-module coupling, and public object/type properties remain a **judgement call, no tooth**.

### Pure training logic boundary

Pure training logic lives exclusively in `frontend/src/lib/` (progression, 1RM,
recovery, catalogue search, volume). `lib/` must never import from `store/`,
`views/`, `sheets/`, `components/`, or `platform/`. It has zero knowledge of the
DOM or browser APIs. Exception: none.
**Runs:** `frontend/src/lib/purity.test.js`.

### `lib/` holds no styling

`lib/` returns the data a screen or a printout shows, never its markup or CSS.
No string or template in a non-test `lib/` file holds a CSS custom property
(`var(--`) or a hex colour (`#abc`, `#aabbcc`, `#aabbccdd`). Styling lives in
`styles/`, `components/`, or the `platform/` print edge
(`platform/plan-print-document.js` builds the printed Plan from
`planPrintData` in `lib/plan-share.js`). Exception: none. `lib/body-paths.js`
is scanned like every other file; its SVG path strings carry no colour.
**Why:** `lib/plan-share.js` built the whole print document, CSS and all,
inside `lib/` (#335). The import and global checks above read code, not
strings, so they could not see it.
**Runs:** `frontend/src/lib/purity.test.js` scans the strings and templates
(not the comments) of every non-test `lib/` file, and fails on a planted
`var(--x)` or `#aabbcc`.

### Platform adapters never import the store

`platform/` never imports `store/`. An adapter takes what it needs (state, a
callback, a setting) by injection from its caller. Exception: none.
**Runs:** `frontend/src/lib/platform-no-store.test.js`.

### One way to read the Catalogue

App code reads the Catalogue through `useCatalogue()` (React) or `catalogueOfProfile(profile)` (everything else). Only `lib/catalogue.js` and the hook name `catalogueOf`, so no caller knows the Catalogue comes from the Profile's custom exercises. Tests may still pass a literal list to `catalogueOf(customEx)`. Check: `catalogue-reads.test.js`.

### One display name

A display name is cleaned by `sanitizeDisplayName` in `lib/profile/display-name.js`,
applied on the way in by the `displayName` cleaner in `PROFILE_CLEAN`
(`lib/profile/fields.js`), which `normalizeState` runs, and by the Profile sheet on
save. No other code trims or normalises a name itself. Exception: none.
**Runs:** `frontend/src/lib/profile/display-name.test.js` asserts the sanitiser and
`frontend/src/lib/profile/fields.test.js` that the field cleaner and `normalizeState` apply it.

### Global APIs have one owner

Each global has an owner. A new call site outside the owner is a bug. The
owners below are the legal ones, including the call sites that exist today.

| API | Owner |
|---|---|
| `localStorage`, `indexedDB` | `frontend/src/platform/storage.js` |
| `AudioContext`, `webkitAudioContext`, `navigator.vibrate` | `frontend/src/platform/sound.js` |
| `wakeLock` | `frontend/src/platform/wakelock.js` |
| `Notification`, `navigator.serviceWorker` | `platform/`. Today `store/useUI.js` calls both (`Notification`, and `navigator.serviceWorker.getRegistration`) and `main.jsx` registers the worker. They are the allowlist until that code moves into `platform/`. `platform/media-warm.js` already reads `navigator.serviceWorker`. |
| `Date.now()`, `new Date()` | See "The clock is an argument in `lib/`". `useStore.js` stamps `_ts`. |
| `Math.random()` | `uid()` in `lib/format.js` |
| `console` | `components/ErrorBoundary.jsx`, `components/Modals.jsx` |
| `fetch` | `platform/media-warm.js`, for static media. There is no API client. |

**Runs:** `purity.test.js` bans `localStorage`, `document`, `window`, and the
other browser globals inside `lib/` only.
**Runs:** oxlint `eslint/no-restricted-globals` and
`eslint/no-restricted-properties` (`checkGlobalObject`, so `window.AudioContext`
and `window.webkitAudioContext` count) for every row but the clock, failing outside the owner file. Allowlisted
with a reason until that code moves into `platform/`: `store/useUI.js` and
`main.jsx` (`Notification` and `navigator.serviceWorker`). Tests that clear
`localStorage` are an overrides entry for `**/*.test.js` and `**/*.test.jsx`;
`ignorePatterns` still skips tests. Non-owner hits in `scripts/` and
`vite.config.js` sit in `frontend/lint-baseline.json` and may only fall:
<!-- ratchet: lint-baseline.json#eslint/no-restricted-globals -->54 hits in 13 files<!-- /ratchet --> for `eslint/no-restricted-globals` and
<!-- ratchet: lint-baseline.json#eslint/no-restricted-properties -->6 hits in 4 files<!-- /ratchet --> for `eslint/no-restricted-properties`
(`console`, `localStorage` in the review scripts, and
`navigator.serviceWorker` in `scripts/review/offline.mjs` and
`scripts/review/audit.mjs`). No non-owner `fetch` hit remains inside `frontend/`.

### Modern ESM: no CommonJS globals

Sky is pure ECMAScript (`"type": "module"`). Use `import.meta.url`,
`import.meta.dirname`, or `import.meta.filename`. Never use CommonJS globals
(`__dirname`, `__filename`, `require`) or create shims named after them.
Exception: none.

**Runs:** oxlint `eslint/no-restricted-globals` bans `__dirname`, `__filename`
and `require`; oxlint skips tests, so ESLint `no-restricted-globals` bans them in
test files. ESLint `no-restricted-syntax` on
`VariableDeclarator[id.name=/^(__dirname|__filename|require)$/]` bans shims. No
baseline entries.

### Session performance: nothing starves the lifter

Work running during an active workout must never drop frames, freeze gestures,
or delay rest timers and audio cues:
- Heavy calculations (30-day EWMA fatigue scans, large CSV imports, PDF plan
  rendering) must not run synchronously on the main thread during an active workout.
- Storage writes must remain debounced (800ms) to prevent IndexedDB disk stalls.
- `warmArt` fetches. `App.jsx` is what schedules it, on `requestIdleCallback`
  (timeout 5s, or a 3s `setTimeout` when the API is missing). Do not call
  `warmArt` from a render or from a logged-set handler.

The first bullet is a judgement call, no tooth.
**Runs:** `platform/storage.test.js` holds the 800ms debounce (`DRAIN_MS`).
`App.warm-art.test.jsx` holds the `warmArt` call in `App.jsx` inside
`requestIdleCallback`.

### Design for testability

1. **Accept dependencies, don't create them** — pass external dependencies in rather than constructing them internally.
2. **Return results, don't produce side effects** — a function that returns a value is easier to test than one that mutates state.
3. **Small surface area** — fewer methods = fewer tests needed, fewer params = simpler test setup.

**Judgement call, no tooth.**
