# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.2] - 2026-12-31

### Added

- **Book ↔ Work Conversion**: Added in-place conversion between Books and Works (from the Books/Works views and Book/Work Details sidebars) with source summary, editable target metadata and composer sync, preserved entry/movement numbers, atomic DB transactions, and conflict resolution supporting selective song overwrite, overwrite all, and skip conflicting songs (keep existing works).
- **Structured Musical Keys & Engraved Picker**: Added structured `sheetmusic_song_keys` persistence and an engraved SVG `MusicalKeyPicker` with concert treble clef/accidentals, modes, German/English notation toggle, secondary keys, tonic pitch pipe, Circle-of-Fifths sorting, smart search, and live pitch-shift transposition.
- **Structured Time Signatures & Engraved Picker**: Added structured `sheetmusic_song_signatures` persistence and an engraved `TimeSignaturePicker` supporting simple, compound, additive, and combined meters with example help popovers and app-wide formatting/search.
- **Book & Work Details Sidebars, Batch Labels & Integrity Propagation**: Added clickable Book/Work details sidebars in the Song Editor, natural Work + part number sorting, clickable Song Hub metadata filter chips, Book publisher duplication/orphan integrity checks with auto-fixes, inherited Work opus/catalog and Book publisher propagation to exports and auto-paths, inline Work/Book labels in Batch Song Editor, and unsaved-changes guard/discard confirmation in Song Editor.

### Changed

- **Streamlined Entity Row Actions & Destructive Styling**: Grouped Book, Work, and Voice row actions into a Nextcloud `NcActions` ellipsis menu alongside the primary Edit button, applied consistent Nextcloud error-red styling to destructive menu actions across the app, unified default Nextcloud button sizing, and shared Book/Work metadata form components across dialogs, sidebars, and conversion.

### Fixed

- **Editor, Key Order & PWA Caching**: Preserved unsaved song edits during inline Work/Book updates, preserved Main/Secondary musical key ordering, and prevented the PWA service worker from serving OCS API responses cache-first.

## [0.3.1] - 2026-12-29

### Added

- **Structured Work & Book Metadata**: Added Work metadata (work type, default composers, opus, catalog number, alternate titles) with per-song work part numbers and Book metadata (publisher, edition, editor, ISBN), complete with inline picker labels, inline creation/editing from the Song Editor and Inspector, and pre-fill/move prompts.
- **Work Integrity Audit & Test Library Examples**: Added automated integrity audit checks and one-click auto-fixes for missing/mismatched work composers, mixed-composer works, duplicate/promotable opus & catalog numbers, and orphaned work metadata, plus labeled example cases in `occ sheetmusic:seed-test-library`.
- **Smart Multi-Field Song Search**: Added tokenized smart search with umlaut digraph matching, field scopes (`composer:`, `work:`, `book:`, `opus:`, `cat:`, `publisher:`, etc.), and OR matching across song fields and linked Work / Book metadata.

### Changed

- **Song Metadata Editor Overhaul**: Reorganized the Song Metadata Editor into responsive grouped sections (`Work, Credits & Books`, `Musical Details`, collapsible `Catalog, Publishing & Performers` and `Additional & Custom Fields`) with interactive 5-star rating & 5-level difficulty pickers, Work context strip, one-click duplicate clearing, `Save & add next in work` rapid entry, tab count badges, labeled sticky footer actions, and `Ctrl/Cmd+S` save shortcut.

## [0.3.0] - 2026-12-22

### Added

- **Work Entity**: Added a dedicated `Work` taxonomy (single-value autocomplete in Song Editor, sidebar management view, filters, batch editing, Sub-libraries, and PDF Info metadata) for parent musical works such as operas, musicals, oratorios, and cycles.

### Changed

- **Simplified Musical Taxonomy**: Merged legacy `Collections` into `Books` (deduplicated automatically on upgrade), renamed `Custom Groups` to `Tags`, renamed `Source Types` to `Version Label` (removed from the sidebar and kept inline on the Versions panel & Song Editor), and unified all song-cluster UI labels under **Versions**.
- **Database & Backend Cleanup**: Renamed `sheetmusic_song_clusters` to `sheetmusic_song_versions`, renamed `MobileSheetsSong` to `Song`, renamed `MobileSheetsPdfMetadata` to `PdfMetadataService` (adding `Work` and `Tags` metadata support), and remapped existing Sub-library and Smart Collection filter keys automatically.

### Removed

- **MobileSheets Live WebDAV Sync**: Removed the WebDAV virtual-file plugin (`mobilesheets.db` / `mobilesheets_hashcodes.txt`), SQLite exporter, `mobilesheets_sync_enabled` setting, and obsolete sync tables (`sheetmusic_annotation_sync`, `sheetmusic_misc_schema`, `sheetmusic_misc_data`), while keeping one-time `.db` library import.

## [0.2.6] - 2026-12-21

### Added

- **Custom Stamps & Web MIDI Presets**: Added per-user Custom Stamps (drawing, Text Badge generator, rotation, PDF export, and JSON pack import/export) and Web MIDI presets with MIDI Learn, output routing, page-turn send, and song selection.
- **Server-Synced Preferences & Inspector in Players**: Synced UI, voice, and stage input preferences server-side via Nextcloud DB tables, enabled the Song Inspector drawer directly from Songs list and Setlist players, and added server-precomputed PDF thumbnails with IndexedDB page-strip caching.

### Changed

- **Frontend & Backend Performance**: Code-split heavy views and vendor chunks, migrated per-file/entity metadata out of global `oc_appconfig`, batched song/file queries, and wrapped multi-step writes in transactions.

### Fixed

- **Offline Mode & PWA Reliability**: Prevented offline `vite:preloadError` recovery from purging the app-shell cache and reloading into a plain `"Offline"` screen, statically bundled `OfflineSetlistsView`, recursively precached transitive `.chunk.mjs` modules, added cross-version app-shell fallback and styled offline HTML fallback in the Service Worker, and fixed the app updater reload flow.
- **Security & UI Stability**: Enforced library authorization checks and public share token fallback, bound `@closing` across `@nextcloud/vue` v9 `NcDialog` modals, and repaired checkbox bindings and theme tokens.

## [0.2.1] - 2026-12-07

### Added

- **PDF Modifier — Fit to Page & Movable Rotate Preview**: Added a **Fit to Page…** tool to place cropped or landscape-aspect pages onto blank standard pages (A4, US Letter, US Legal, A5 in Portrait or Landscape) with alignment, margins, scaling, and live preview; made the **Rotate by Angle** preview draggable (mouse/touch) with double-click and **Center Page** re-centering for aligning staves directly against the grid.
- **Image-to-PDF Conversion**: Added a **Convert to PDF** action for attached image files (JPG, PNG, WebP, etc.) directly in the Song Hub.
- **Setlist Voice Workflows & Tacet Sheet**: Added per-song voice indicators, a read-only voices dropdown, a **My voice only** filter toggle, and a themed **TACET** sheet page in the player when the active voice is absent from a song.
- **Songs List, Preview Sidebar & Offline Setlists**: Added inline resizable file preview sidebars (Songs & Setlists), overlay playback from the Songs list, Selection mode with batch **Add to setlist**, cross-device **Recently Opened (30d)** smart collection synced via Nextcloud `IConfig`, inline metadata editing in the Song Hub, and offline setlist **Sync now** + automatic re-sync after local edits.

### Fixed

- **Nextcloud Theme Color Tokens**: Aligned status (`--color-success-text`, `--color-warning-text`, `--color-error-text`, `--color-element-*`) and selection (`--color-primary-element-light-text`) colors across the app for crisp contrast in light and dark Nextcloud themes.
- **Nextcloud UI & Dialog Stability**: Replaced raw `<select>` controls in Setlists with Nextcloud `NcActions` dropdowns, fixed `SongViewer` keying so live updates do not unmount open dialogs, and aligned Vue 3 `NcCheckboxRadioSwitch` bindings.

## [0.1.0] - 2026-11-26

### Added

- **Tight On-the-Fly PDF Whitespace Cropping**: Automatic margin cropping in performance mode with aligned annotations, backed by `PdfCropService`, per-page crop-box caching on song files, upload-triggered crop jobs, and a periodic `BackfillPdfCropBoxesJob`.
- **Annotation Layers & Performance Visibility Toggles**: Per-file annotation layers API, layer manager UI with multi-layer assignment in the editor, and per-layer visibility toggles in the play-mode top bar.
- **Handwriting Recognition & SMuFL Music Fonts**: Handwriting recognition mode (`$P+` matching with active learning and per-user Nextcloud config persistence) for fingerings (1–9), notes, rests, and musical symbols, plus bundled Bravura, Leland, and Petaluma SMuFL fonts with per-PDF font selection, organ pedal marks, and string marks.
- **Box-Select & Annotation Workflow Enhancements**: Multi-selection box-select tool, hover/select/move in insert modes, immediate drawing on blank tap, and a compact single-row toolbar with overflow menu.
- **Performance Mode Controls**: Background color selector, tight-crop toggle, and a Stop button that exits play mode while preserving fullscreen.
- **PDF Merge Workflow**: Merge and rearrange multiple song PDFs directly from the song editor, viewer, or PDF modifier with optional cleanup of original files.
- **Batch Entity Creation & Viewer Improvements**: Create new entities inline during batch song editing, shared fullscreen file preview in setlists, and Fit-Page as the default viewer zoom mode.
- **Nextcloud App Store Listing**: Added 8 App Store & README screenshots, `multimedia` category, documentation and donation links, and explicit PHP 8.1 / `pdo_sqlite` dependencies.

### Fixed

- **Stylus, Palm Rejection & Touch Ergonomics**: Improved palm-jitter filtering, pen proximity suppression, stamp hit-target precision, and prevented accidental inline table edits on touch-primary devices.
- **PWA Update & Caching Reliability**: Bypassed immutable HTTP cache headers for entry assets in the service worker and improved compressed download progress handling.
- **Annotation & Toolbar Layout**: Kept annotations below play-mode toolbars, debounced style slider saves, and stabilized toolbar button widths against Nextcloud core CSS overrides.

## [0.0.3-rc7] - 2026-11-22

### Added

- **Offline Setlists & Simulated Offline Mode**: Save setlists for offline use with per-setlist sync indicators, instant offline playback from Cache Storage, automatic re-sync on app open/reconnect, and a simulated offline mode toggle in the sidebar.
- **PWA Update Progress & App Version in Settings**: Automatic asset-hash cache versioning, streaming frontend update progress banner with a deferred non-interrupting **Reload** prompt, `/app-version` endpoint, `vite:preloadError` recovery, and an **App Version** section (version, release date, build hash, manual update check) in Settings.
- **Stylus Calibration, Pressure Sensitivity & Palm Rejection**: Added stylus offset calibration, pressure-sensitive annotation strokes, hardware eraser support, and automatic palm rejection.
- **Zoom, Panning & Single-Song Performance Mode**: Added touch pinch-to-zoom and panning (including in annotation mode), Ctrl+wheel zoom and mouse drag panning, and single-song playback via the performance viewer.
- **UI Refinements & Per-Library Sync Control**: Consolidated Songs view/sort/column controls, added progressive disclosure for secondary filters, reusable not-found states for missing routes/entities, and per-library MobileSheets WebDAV sync gating.

### Fixed

- **Double-Page PDF Layout**: Enforced strict 50/50 CSS grid columns and independent per-page sizing for mixed-size and cropped horizontal PDFs.
- **PWA Caching & Build Hygiene**: Fixed Service Worker entry revalidation, precached JS/CSS and PDF.js worker chunks, enabled production Vite minification, and cleaned stale generated chunks before builds.
- **Share Target & Viewer Fixes**: Refreshed active views after share imports with upload rollback on failure, kept stage click zones active when zoomed in, and improved HiDPI PDF rendering performance.

## [0.0.3-rc6] - 2026-11-17

### Fixed

- **Dynamic Manifest Endpoint**: Served the PWA web app manifest from `PageController::manifest()` (`/pwa-manifest`) and updated `<link rel="manifest">` at startup via `initPwaManifestLink()` so it works even on servers where static `.json` files in `custom_apps/` are blocked or rewritten.

## [0.0.3-rc5] - 2026-11-17

### Fixed

- **PWA Packaging & WebAPK Icons**: Included `resources/` (`resources/pwa-sw.js`) in the release archive (`release.yml`) and simplified `manifest.json` icons to PNG-only (`192x192`, `512x512`) for Android WebAPK compatibility.

## [0.0.3-rc4] - 2026-11-17

### Added

- **PWA App Manifest & Fullscreen Standalone Mode**: Added Sheet Music `manifest.json`, PWA icons (`pwa-icon.svg`, `pwa-icon-192.png`, `pwa-icon-512.png`, `favicon-touch.png`, `favicon-mask.svg`), and standalone layout styling that hides Nextcloud's global `#header` toolbar and expands the app to fill `100dvh`.
- **Web Share Target for PDF & DOCX**: Added `share_target` manifest support, a dedicated `/sw.js` Service Worker endpoint (`resources/pwa-sw.js`) with a server-side `POST` fallback in `PageController`, and a 3-step `ShareTargetDialog` wizard to import shared `.pdf` / `.docx` files as a **New song**, **Add to existing song**, **Annotation of setlist**, or **New setlist**.

## [0.0.3-rc3] - 2026-11-17

### Added

- **Setlist Performance Mini-Page-Preview**: Added a thumbnail strip in the setlist play bottom bar displaying all setlist songs and pages with mouse-wheel and drag-to-scroll support.
- **Setlist & File Annotations**: Added database migration (`Version1011Date20261117120000`), backend mapper/service/controller support, and a setlist file preview dialog (`SetlistFilePreviewDialog`) powered by a shared `AnnotatableFilePreview` component and `SongAnnotationLogSelect`.

### Changed

- **Setlist & Viewer UI**: Refined `SetlistPerformanceBottomBar` with icon-only buttons and tooltips, moved the setlist items/bookmarks drawer button to the bottom bar, and enabled auto-wrapping for `SetlistDetailHeader` actions.
- **App Store & CI**: Prioritized core Nextcloud features in `appinfo/info.xml` `<description>` and updated `shivammathur/setup-php` to `v2.40.0` (Node.js 24) in `release.yml`.

## [0.0.3-rc2] - 2026-11-17

### Added

- **Initial release of Sheet Music for Nextcloud**.
- **Transparent MobileSheets Synchronization**:
  - Virtual WebDAV synchronization dynamically serving and parsing `mobilesheets.db` and hash codes on the fly.
  - Sublibrary WebDAV endpoints allowing musicians to sync only charts relevant to their instrument or ensemble.
- **Comprehensive Score & Library Management**:
  - Song catalog with customizable layouts (Card, Table, and List views).
  - Rich musical metadata editing: title, composers, lyricists, artists, arrangers, books, collections, genres, keys, tempo, and time signatures.
  - Dedicated taxonomy management views for Composers, Artists, Books, Collections, and Genres with entity merging.
  - Smart responsive filtering by multiple metadata criteria with shareable, deep-linkable URLs.
  - Batch operations including bulk metadata editing, batch deletion, and duplicate song merging.
- **Built-in Score Viewer & Processing**:
  - Responsive in-browser PDF score viewer with external viewer support.
  - Non-destructive PDF processing: page reordering, rotation, extraction, margin cropping, and song splitting.
- **Library Maintenance & Automation**:
  - Configurable file naming rules and path synchronization to keep file storage organized.
  - Automated PDF document properties embedding (title, composers, collections) synced with Nextcloud facts.
  - Library maintenance tool to inspect, verify hash codes, and repair orphan files or database mismatches.
- **Sharing & Collaboration**:
  - Share complete sheet music libraries and song collections across Nextcloud users and groups.
