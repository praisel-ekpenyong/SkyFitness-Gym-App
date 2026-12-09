# Platform edges: iOS input, native files, notifications and print

Status: Accepted, 2026-12-08.

## Context

The same code runs in a browser, in an iOS WebView and in an Android Capacitor shell. Each has its own rules for input zoom, file saving, scheduling and background locks, and the differences are not visible in the code that uses them.

## Decision

- **Input zoom** (`styles/base.css`, `styles/tokens.css`): form fields are 16px, the line below which iOS Safari zooms the page on focus.
- **Decimal input** (`components/ui.jsx`): iOS decimal keypads in many locales offer only a comma, and `type="number"` reports `""` for it, so the value would snap to 0. A decimal field must take the comma as well as the point.
- **Saving a file** (`platform/json-file.js`): the OS share sheet on mobile builds, a browser download on the web. WKWebView cannot do blob-URL downloads, so the mobile build hands the file to the share sheet.
- **Weekday numbers** (`platform/mobile.js`): Capacitor weekdays are 1 (Sunday) to 7 (Saturday). The Week schedule uses `getDay()`, which is 0 to 6. The mapping is explicit at the boundary.
- **Weekly reminders** (`platform/mobile.js`): scheduled on native builds only. Web builds never call it, because the Capacitor web plugin cannot schedule a repeating notification and would show every one at once. Permission is asked only when the lifter switches the reminder on.
- **Back** (`platform/back.js`): see [ADR 0042](./0042-sheet-history-decisions-behind-one-interpreter.md).
- **Wake lock** (`platform/wakelock.js`): `request()` rejects on a hidden document. iOS refuses in Low Power Mode, and some browsers refuse on low battery. Dropping the lock is all the app can do.
- **Print** (`platform/plan-print-document.js`): the printed page is a standalone document outside the app, so it carries its own fixed light palette instead of the app's theme tokens.
- **Notifications and service workers** are allowed only in `platform/`, which owns them. Everything else is banned by the lint rule in [ADR 0051](./0051-lint-ratchets-and-static-guards.md).

## Consequences

- A change to input, file or notification behaviour is made in the platform module, and the reason stays with the code that needs it.
