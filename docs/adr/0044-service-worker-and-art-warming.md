# Service worker caching and art warming

Status: Accepted, 2026-12-08.

## Context

The host answers every unknown path with `index.html` (the SPA fallback), and the service worker reads response bodies once. Both shape how the worker may cache, and when artwork is warmed.

**Amendment 2026-12-25:** a missing file under `/assets/` now answers 404 on Cloudflare Pages, through `frontend/public/assets/404.html`. Before that, a page opened while a deploy was spreading could get `index.html` in place of its stylesheet and keep it for a year. Every other unknown path still answers with `index.html`.

## Decision

- `public/sw.js` stores only a real image. A missing local file comes back as the app page, which must not be kept under an image's name.
- The worker clones a response before anything awaits. By the time `caches.open` resolves, the page has started reading the response body, so a late clone throws and nothing is cached.
- `platform/media-warm.ts` fetches artwork only when the device is online and a service worker controls the page.
- The real warming policy reads the store when the idle callback fires, not at boot.

## Consequences

- `App.warm-art.test.jsx` covers the online and controlled-page gate, and the idle-time read.

## Amendment 2026-12-29 (exercise pictures have their own limit)

Issue #793. In a build that bundles exercise media, pictures were kept with Sky's own files, and the limit of 400 counted both. Enough pictures deleted the app's files, and Sky no longer opened offline.

- Bundled media is kept in the media cache, as streamed media is. The limit of 400 applies to that cache alone.
- On activate, the worker moves pictures that an earlier version kept with the app's files into the media cache, so they still show offline. A picture that could not be moved, for lack of room, is still served from where it is.
