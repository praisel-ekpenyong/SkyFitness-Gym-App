# Hosting Sky (Static Web App)

Sky is a pure static frontend (React 19 + Vite) with **no backend, no database, and no server**. All training logs, routines, and settings are stored locally in your browser (`localStorage` mirrored to `IndexedDB`).

Deploying Sky consists of building the frontend and serving the resulting static files from `frontend/dist`.

## 1. Build the static files

Requirements: [Node.js](https://nodejs.org/), the version in `engines` in `frontend/package.json`

```bash
cd frontend
npm install
npm run build
```

The production output is emitted to `frontend/dist/`. Because Vite is configured with `base: './'`, the static files use relative paths and will run from any domain, subpath, or static host.

## 2. Deployment Options

### Option A — Cloudflare Pages (Recommended for Free Subdomain & Zero Limits)

1. Connect your GitHub repository in the **Cloudflare Pages** dashboard (**Compute (Workers & Pages) → Create application → Pages → Connect to Git**).
2. Configure build settings:
   - **Framework preset:** `Vite` (or `None`)
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables:** Set `NODE_VERSION` to `22`
3. Choose your project name (e.g. `skyfitness` gives `https://skyfitness.pages.dev`).
4. Static SPA fallback (`_redirects`) and cache headers (`_headers`) in `frontend/public/` are automatically applied by Cloudflare Pages to ensure instant updates for `index.html`/`sw.js` and long-term immutable caching for assets.
   `frontend/public/assets/404.html` makes a missing asset answer 404. Without it Cloudflare Pages sends `index.html` in its place, and the browser keeps that for a year.

### Option B — GitHub Pages / GitLab Pages

1. Push your repository to your Git provider.
2. Configure Pages to publish the `frontend/dist` directory (or configure a static build step `cd frontend && npm install && npm run build`).
3. Your site is served over HTTPS automatically.

### Option C — Netlify

Sky itself does not deploy to Netlify and the repository ships no `netlify.toml`. If you host your own copy there, configure the site yourself:

1. **Via Netlify Web UI (Git Continuous Deployment):**
   - Connect your repository.
   - Set the base directory to `frontend`, the build command to `npm run build` and the publish directory to `dist`.
   - Netlify reads `_redirects` (SPA fallback) and `_headers` (security and cache headers) from the published folder, so the files in `frontend/public/` apply as they are.
   - Click **Deploy**.

2. **Via Netlify CLI:**
   - Build the frontend: `cd frontend && npm run build`
   - Deploy preview: `npx netlify deploy --dir frontend/dist`
   - Deploy to production: `npx netlify deploy --dir frontend/dist --prod`

### Option D — Vercel

- **Root directory:** `frontend`
- **Build command:** `npm run build`
- **Output directory:** `dist`

### Option E — Caddy (Automatic HTTPS)

```caddy
sky.example.com {
    root * /var/www/sky/dist
    file_server
    try_files {path} /index.html
}
```

### Option F — Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name sky.example.com;

    root /var/www/sky/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Option G — Local static preview

To test the production build locally:

```bash
cd frontend
npm run preview
```

## 3. PWA Installation & HTTPS

Sky is installable as a Progressive Web App (PWA):

- **iOS (Safari):** Open your Sky URL in Safari → Tap the **Share** button → Tap **Add to Home Screen**.
- **Android (Chrome):** Open your Sky URL in Chrome → Tap **⋮** (Menu) → Tap **Install app** or **Add to Home screen**.

> [!IMPORTANT]
> Modern browsers require **HTTPS** (or `http://localhost`) for PWA installation and for the **Wake Lock API** (which keeps your phone screen awake while logging a workout). When hosting on a custom domain, ensure TLS/HTTPS is configured.

## 4. Exercise Media & Offline Support

- **Exercise Media:** Exercise thumbnails and animated demonstration GIFs stream on-demand from a pinned CDN dataset ([hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)). The ~140 MB media library does not need to be hosted on your server.
- **Offline Logging:** The service worker caches the application shell. Workout logging, routine management, fatigue calculations, and history work fully offline.

## 5. Backups & Portability

Because your data lives directly in your browser:
- Use **Settings → Back up now** to save your complete training history as a `sky-backup-<date>.json` file.
- To transfer data to another device or browser, use **Settings → Restore a backup** with your backup file.
- A gentle reminder will appear in Settings if you have not backed up within 14 days.
