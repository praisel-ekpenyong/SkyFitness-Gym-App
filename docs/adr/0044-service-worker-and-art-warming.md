# Service worker caching and art warming

Status: Accepted, 2026-12-08.

## Context

The host answers every unknown path with `index.html` (the SPA fallback), and the service worker reads response bodies once. Both shape how the worker may cache, and when artwork is warmed.

## Decision

- `public/sw.js` stores only a real image. A missing local file comes back as the app page, which must not be kept under an image's name.
- The worker clones a response before anything awaits. By the time `caches.open` resolves, the page has started reading the response body, so a late clone throws and nothing is cached.
- `platform/media-warm.js` fetches artwork only when the device is online and a service worker controls the page.
- The real warming policy reads the store when the idle callback fires, not at boot.

## Consequences

- `App.warm-art.test.jsx` covers the online and controlled-page gate, and the idle-time read.
