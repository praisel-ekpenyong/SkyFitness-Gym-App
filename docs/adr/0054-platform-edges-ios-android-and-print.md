# Platform edges: iOS input, native files, notifications and print

Status: Accepted, 2026-12-08.

## Context

The same code runs in a browser, in an iOS WebView and in an Android Capacitor shell. Each has its own rules for input zoom, file saving, scheduling and background locks, and the differences are not visible in the code that uses them.

## Decision

- **Input zoom** (`styles/base.css`, `styles/tokens.css`): form fields are 16px, the line below which iOS Safari zooms the page on focus.
- **Installed iPhone app height** (`styles/base.css`): opened from the Home Screen with a `black-translucent` status bar, iOS can start with a viewport one status bar shorter than the screen, so everything fixed to the bottom, the tab bar first, floats above an empty strip. Moving the tab bar down does not help, because iOS does not draw below the short edge. iOS gives the page the whole screen once the page is as tall as the screen, so an installed app's `html` is at least one status bar taller than the viewport it was given, and never taller than `100lvh`, so that a screen that fits does not scroll. Chromium does not have the fault, so a change here is checked on an iPhone.
- **Decimal input** (`components/ui.tsx`): iOS decimal keypads in many locales offer only a comma, and `type="number"` reports `""` for it, so the value would snap to 0. A decimal field must take the comma as well as the point.
- **Saving a file** (`platform/json-file.ts`): the OS share sheet on mobile builds, a browser download on the web. WKWebView cannot do blob-URL downloads, so the mobile build hands the file to the share sheet. A phone browser also gets the share sheet when `navigator.canShare` accepts the file, because a download can stay on the phone the backup is meant to outlive. Any share error except a cancel falls back to the download.
- **Installing from a browser** (`platform/install.ts`): an iPhone gives the Home Screen app its own storage, so Sky asks before the first plan is loaded, while there is nothing to leave behind. Android shares the browser's storage, so Sky keeps the browser's install prompt and offers it after a workout. The answers are kept on the device, not in the profile.
- **Weekday numbers** (`platform/mobile.ts`): Capacitor weekdays are 1 (Sunday) to 7 (Saturday). The Week schedule uses `getDay()`, which is 0 to 6. The mapping is explicit at the boundary.
- **Weekly reminders** (`platform/mobile.ts`): scheduled on native builds only. Web builds never call it, because the Capacitor web plugin cannot schedule a repeating notification and would show every one at once. Permission is asked only when the lifter switches the reminder on.
- **Rest alert** (`platform/rest-alert.ts`): native builds only. JavaScript is suspended in the background, so the alert is scheduled with the OS when the Rest starts. The OS would also show it over the app, so it is withdrawn about a second before a Rest ends on screen. When the Rest ends in the background it is left pending, because an inexact Android alarm may still be waiting to fire.
- **Back** (`platform/back.ts`): see [ADR 0042](./0042-sheet-history-decisions-behind-one-interpreter.md).
- **Wake lock** (`platform/wakelock.ts`): `request()` rejects on a hidden document. iOS refuses in Low Power Mode, and some browsers refuse on low battery. Dropping the lock is all the app can do.
- **Print** (`platform/plan-print-document.ts`): the printed page is a standalone document outside the app, so it carries its own fixed light palette instead of the app's theme tokens.
- **Notifications and service workers** are allowed only in `platform/`, which owns them. Everything else is banned by the lint rule in [ADR 0051](./0051-lint-ratchets-and-static-guards.md).

## Consequences

- A change to input, file or notification behaviour is made in the platform module, and the reason stays with the code that needs it.
