---
name: debug-build-overlay
description: >-
  How to enable, interpret, and disable Sheet Music's built-in build debug
  overlay (AppBuildDebugOverlay.vue) when testing PWA/Service Worker app
  updates, verifying that a fresh frontend build reloaded, or diagnosing
  HTML vs. JS bundle cache mismatches.
---

# Using the Build Debug Overlay

Sheet Music includes a lightweight, disabled-by-default floating build overlay
(`src/components/AppBuildDebugOverlay.vue`, mounted in `src/App.vue`) that
displays the running app version, asset hash, JS bundle build timestamp
(`__SHEETMUSIC_BUILD_TIME__`), and server HTML build timestamp (`data-build-date`).

## How to Enable (No Rebuild Required)

Pick any of the following in the browser or Playwright test:

1. **URL query parameter** (persists in `localStorage` across reloads):
   - Append `?debugBuild=1` (works in both search params and hash routes, e.g. `/apps/sheetmusic/?debugBuild=1` or `/#/library/1/songs?debugBuild=1`).
   - Disable again with `?debugBuild=0`.
2. **Browser DevTools console**:
   - `window.__sheetmusicDebugBuildOverlay(true)` (disable with `false`), or
   - `localStorage.setItem('sheetmusic_debug_build_overlay', '1')` and reload.
3. **Code default (temporary local testing only)**:
   - Set `DEFAULT_ENABLED = true` in `src/components/AppBuildDebugOverlay.vue` and run `npm run build`. Always reset `DEFAULT_ENABLED = false` before committing.

## What to Verify During an Update / Reload Test

The overlay (`[data-test="app-build-debug-overlay"]`) displays:

- **Version & asset hash** (`[data-test="debug-build-version"]`): `v<appVersion> · <assetVersion>` from `index.php` (`AssetVersionService`).
- **Bundle build time** (`[data-test="debug-build-time"]`): ISO timestamp baked into the JS bundle at `npm run build` time (`__SHEETMUSIC_BUILD_TIME__`).
- **HTML build time** (`[data-test="debug-server-build-time"]`, shown only when it differs from the bundle build time): `data-build-date` injected by `PageController::index()`.

### Diagnosing Stale Caches
- **Both hash and `Built` timestamp changed after clicking Reload**: Full update succeeded cleanly.
- **`HTML` timestamp changed but `Built` timestamp stayed old**: New HTML loaded, but an old JS bundle was served from cache/SW.
- **Neither changed**: Page did not reload or Service Worker served stale cached HTML + JS.

## How to Disable
- Visit `?debugBuild=0`, run `window.__sheetmusicDebugBuildOverlay(false)`, or clear `localStorage.removeItem('sheetmusic_debug_build_overlay')`. (The overlay is click-through with `pointer-events: none` and has no close button.)
