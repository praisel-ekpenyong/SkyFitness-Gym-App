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

## Amendment 2026-12-29 (each version is saved whole)

Issue #794. The worker saved each file as the page asked for it. A signal that dropped partway through an update could leave a new page saved without its files, and old files were never removed.

- The build writes the version's code, style, font and install files into `dist/sw.js` (`frontend/scripts/sw-version.ts`). A change in any of them, or in the page, is a new worker.
- A version is saved in its own cache, `sky-v-<id>`, when the worker installs. If one listed file is missing or comes back as a web page, or the page is not this version's, the install fails. The previous worker and its version stay in use, and the browser tries again on a later open.
- A page request still goes to the network first, so a good signal gives the newest version. The answer is not saved: only an install changes the saved version.
- Hashed files are served from the cache first.
- Background photos have a cache of their own and are not listed, so a missing one holds nothing back.
- The worker keeps the current and the previous version and deletes the rest. The previous one serves a tab that was open during the update. It records both names in `sky-versions`, because the order of cache names does not say which was in use.
- On a device with the earlier single cache, `sky-rt-v1`, that cache counts as the previous version, and is deleted at the update after, along with any picture that could not be moved out of it.
- While the earlier worker is still in control, it goes on saving each page it fetches. An update that stops partway on that one first move can still leave the newer page without its files.

## Amendment 2026-12-29 (a weak signal waits 2 seconds)

Issue #795. A network that connected but never answered left Sky blank, with a saved version on the device.

- A page request waits 2 seconds for the network, then gets the saved page. A network that fails sooner gets it straight away.
- With no saved version, the worker keeps waiting for the network.
- The 2 seconds cover the whole page. One that starts to arrive and then stops, or is cut off, gets the saved page too.
- "Reload Sky" on the newer-Profile screen asks for the newest version with `?latest`, and the worker sets no limit on that request. A saved page could not read the log. The mark is removed once the page is open.
- A page that answers late is not saved, as no page answer is. The update arrives whole, through the browser's check for a new worker, and shows on a later open.
