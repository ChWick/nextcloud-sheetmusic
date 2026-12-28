# Sheet Music for Nextcloud

[![Nextcloud](https://img.shields.io/badge/Nextcloud-31%20--%2036-0082c9?logo=nextcloud&logoColor=white)](https://apps.nextcloud.com/)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Vue 3](https://img.shields.io/badge/Vue.js-3.5-4FC08D?logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![PHP](https://img.shields.io/badge/PHP-8.1+-777BB4?logo=php&logoColor=white)](https://www.php.net/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

> [!WARNING]
> **Vibe-coded project.** Sheet Music is built through a fast, AI-assisted and experimentation-driven workflow. It is actively evolving: please review changes carefully and avoid using it as the only copy of important data until you have tested it in your own Nextcloud environment.

**Sheet Music** is a comprehensive sheet music management, annotation, and stage performance studio built natively for Nextcloud.

Whether you are a solo musician, choir director, orchestra member, or band leader, Sheet Music turns your Nextcloud instance into a centralized sheet music hub. It provides an intuitive web and installable Progressive Web App (PWA) interface for organizing, annotating, editing, sharing, and performing scores on any tablet or desktop—with offline setlist caching and one-time import from existing **[MobileSheets](https://www.zubersoft.com/mobilesheets/)** libraries.

---

## Screenshots

| Library & Filter Bar | Score Viewer & Annotations |
| --- | --- |
| ![Library view](screenshots/Songs.png) | ![Score viewer and annotations](screenshots/Song.png) |

| Fullscreen Performance Mode | In-Browser PDF Tools |
| --- | --- |
| ![Fullscreen two-page performance mode](screenshots/Play.png) | ![In-browser PDF editor](screenshots/PdfEditor.png) |

| Song Metadata Editor | Setlist Management |
| --- | --- |
| ![Song metadata editor](screenshots/SongMetadata.png) | ![Setlist management](screenshots/Setlist.png) |

| Library & Sub-Library Sharing | Offline Setlist Mode |
| --- | --- |
| ![Library and sub-library sharing](screenshots/Share.png) | ![Offline setlist mode](screenshots/OfflineSetlist.png) |

---

## What This Project Is Really About

Managing digital sheet music across multiple devices, band members, or ensembles usually involves painful compromises:
- Sharing raw PDF files leaves libraries disorganized and strips essential metadata like tempo, key, composers, works, and versions.
- Keeping separate copies of scores and markings across tablets leads to out-of-date parts, lost annotations, and manual file wrangling.
- Different musicians in an ensemble (e.g., brass vs. woodwinds vs. rhythm section) need distinct subsets of scores rather than duplicating entire gigabytes of files.

**Sheet Music solves these problems at the architectural level:**
1. **Nextcloud as the Single Source of Truth**: Your songs, files, taxonomies, annotations, preferences, and setlists reside safely in Nextcloud's relational database and managed file storage.
2. **All-in-One Performance Reader & Offline PWA**: Read, annotate with a stylus, and perform directly in any modern browser or installable fullscreen PWA—with offline setlist caching, Bluetooth pedal support, and Web MIDI integration.
3. **Sub-Libraries & Role-Based Sharing**: Define filtered sub-libraries (by voice/instrument, ensemble, work, or composer) and share them with Nextcloud users, groups, or public links without duplicating PDFs.
4. **In-Browser PDF Studio & Easy Migration**: Edit metadata, assemble setlists, reorder pages, rotate or crop margins, clean up scans, and import existing MobileSheets (`mobilesheets.db`) databases directly inside Nextcloud.

---

## Key Features

### 🎼 Comprehensive Score & Library Catalog
- **Multiple Layout Views**: Switch seamlessly between **Card View**, **Table View**, and **Simple List View** with an inline resizable file preview sidebar.
- **Rich Musical Metadata**:
  - Title & Alternative Titles
  - Composers, Lyricists, Artists, Arrangers
  - **Works** (parent musical works such as operas, musicals, oratorios, and cycles)
  - **Books** (Real Books, anthologies, songbooks)
  - **Tags**, Genres, **Voices** (instruments/parts), and **Version Labels** with grouped **Versions**
  - Musical Key (with automated ♯/♭ normalization), Tempo (BPM), Time Signature
  - Difficulty, Star Rating, Duration, Years, Notes
- **Smart Responsive Filter Bar & Smart Collections**: Filter simultaneously by composers, works, books, tags, genres, voices, keys, and ratings, or browse server-synced smart collections such as **Recently Opened (30d)**.
- **Deep Linking & Shareable URLs**: Filter states and active song selections sync with the browser address bar (`?composers=3&song=12`), enabling bookmarks, browser back/forward navigation, and instant sharing.
- **Inline Table Editing**: Edit metadata cells directly in the table view for rapid updates.
- **Batch Operations**: Bulk edit metadata, batch add to setlists, batch delete scores, and intelligently merge duplicate songs with interactive conflict resolution.
- **Taxonomy Management**: Dedicated management views for Composers, Artists, Works, Books, Tags, Genres, Voices, and Keys with duplicate entity merging.
- **Multi-File Song Support**: Attach multiple scores, parts, lead sheets, images (with one-click Convert to PDF), or audio/MIDI tracks to a single song.
- **MobileSheets Library Import**: One-time import of existing `mobilesheets.db` libraries to bring your songs, books, tags, bookmarks, and setlists straight into Nextcloud.

### 📄 Score Viewer & Annotations
- **Embedded Score & Document Viewer**: High-performance canvas-rendered PDF viewer supporting continuous scroll, single-page, and two-page side-by-side layouts, plus built-in MusicXML/MuseScore, `.docx`, and `.xlsx` document preview and one-click external viewer launch.
- **Musician Page-Turning Modes**: Choose between **Half-page** (`1/2 → 3/2 → 3/4`), **1-page step** (`1/2 → 2/3 → 3/4`), and **2-page jump** (`1/2 → 3/4`) in two-page view.
- **Full Annotation Studio, Layers & Custom Stamps**: Freehand stylus drawing with pressure sensitivity and palm rejection, behind-the-notes highlighter blending (`multiply`) with straight-line snapping (`Shift`), handwriting recognition (`$P+`) with bundled SMuFL music fonts (Bravura, Leland, Petaluma), text boxes, custom stamps (drawing, Text Badge generator, JSON pack import/export), shapes, and clickable jump links with a floating return chip. Organize markings across toggleable annotation layers and draw directly in Performance Mode.
- **PDF Bookmarks & Bounded Movements**: Define multiple bookmarks per page and bounded movement ranges (`pageNum`–`endPage`) for instant jumping and clean setlist playback.

### 🎭 Performance Mode, Stage Control & Practice Tools
- **Fullscreen Performance Viewer**: Launch gig mode from any song or setlist with responsive orientation layout (`Auto` single-page portrait / two-page landscape), screen wake lock, live Song Inspector drawer, and background preloading of adjacent songs and annotations for flicker-free transitions.
- **Interleaved Song Transitions & Voice Workflows**: Preview the first page of the next song alongside the last page of the current song in two-page mode, filter setlists by your active voice, and display a themed **TACET** sheet when your voice is absent from a song.
- **Customizable Tap Zones, Pedal Mapping & Web MIDI**: Configure screen tap zones (`Left / Right`, `Top / Bottom`, `Wide Right`, or `Off`), map up to 4 Bluetooth foot-pedal keys plus `Spacebar` and `Enter`, and configure **Web MIDI presets** with MIDI Learn, output routing, page-turn send, and song selection.
- **Concert Mode & Score Appearance**: Lock accidental HUD taps with hold-to-unlock Concert Mode, adjust Night / Sepia / Brightness filters, and enable tight on-the-fly margin cropping.
- **Auto-Scroll**: Smooth continuous scrolling with configurable speed, start countdown, Spacebar/tap pause-resume, and automatic speed calibration from song duration.
- **Built-in Practice Tools**: Integrated **Metronome** (tap tempo, time signatures, accented beat, visual flash, song-tempo sync), **Chromatic Pitch Pipe**, **Browser Microphone Tuner**, and audio/MIDI playback & recording, available both in Performance Mode and in the dedicated **Tools** view.

### 🛠️ In-Browser PDF Processing Tools
No need to install desktop PDF editors—Sheet Music includes built-in tools tailored for musicians:
- **Page Order Editor**: Easily configure complex repeat sequences (e.g., `1, 2, 3, 2, 4` for Codas and Da Capos) using visual drag-and-drop page cards, thumbnail previews, and sequence presets.
- **PDF Rotate & Fit to Page**: Rotate individual pages or whole scores in 90° increments or arbitrary angles with a draggable alignment grid, and place cropped or landscape pages onto standard paper sizes (A4, US Letter, US Legal, A5).
- **PDF Margin Cropping**: Crop whitespace margins interactively with visual guideline overlays (or automatically on the fly in Performance Mode) to maximize score size on tablet and e-ink displays.
- **PDF Split, Join & Merge**: Extract individual songs from multi-page anthologies, join separate movement PDFs, or merge multiple song PDFs into a single piece.
- **Scan Enhancer & Image-to-PDF**: Clean up scanned sheet music directly in the browser (contrast adjustment, grayscale conversion, adaptive binarization, deskewing) with an operation stack and undo/redo history, or convert attached images to PDF.
- **Bookmarks & Movement Outlines**: Add, rename, and reorganize PDF document bookmarks (including multiple movements starting on the same page and explicit start/end ranges).
- **File Version History & Change Log**: Inspect song edit history, revert metadata changes, and restore previous score revisions using Nextcloud's built-in versioning system.
- **Trash Bin Protection**: Deleted songs and associated files move to the Nextcloud Trash Bin where they can be restored safely.

### 📋 Setlist Management, Timing & Offline Mode
- Create, rename, and manage setlists for rehearsals, gigs, and concerts with drag-and-drop reordering, supplemental files/notes, and persistent sorting modes.
- Add whole songs or specific bounded bookmarks (movements) to setlists—Performance Mode automatically stops at a movement's `endPage` and advances to the next setlist item.
- **Setlist Timing, Breaks & Stage Clock**: Track per-song durations, insert intermission break markers with segment subtotals, and monitor live wall-clock time, remaining setlist duration, estimated finish time, or a countdown timer on stage.
- **Offline Setlists & PWA**: Cache entire setlists and their scores locally in the browser for reliable offline playback on stage.
- **Library & Sub-Library Sharing**: Share libraries or instrument-specific sub-libraries with other Nextcloud users, groups, or via public links.

### 🩺 Library Health & Maintenance Automation
- **Sync File Paths & Metadata**: Automatically organize physical files on disk according to customizable naming rules (`Songs/Composer - Title/Title.pdf`) and embed song metadata (Title, Composer, Work, Tags, Keywords) into standard PDF document properties.
- **Integrity Checker & Orphan Fixer**: Automated diagnostic tool that scans for missing files, duplicate file paths, naming rule mismatches, and orphan files in storage, offering one-click batch repairs.
- **Page Order Audit**: Audit and correct invalid or out-of-bounds page order definitions across your entire library.

---

## Architecture & How It Works

```
                     ┌─────────────────────────────────────────┐
                     │          Nextcloud Server               │
                     │                                         │
                     │   ┌─────────────────────────────────┐   │
                     │   │       Sheet Music App           │   │
                     │   │   (Vue 3 + PHP Backend)         │   │
                     │   └───────────────┬─────────────────┘   │
                     │                   │                     │
                     │   ┌───────────────┴─────────────────┐   │
                     │   │  Nextcloud DB + File Storage    │   │
                     │   │  (Songs, Works, Books, Tags,    │   │
                     │   │   Annotations, Setlists, PDFs)  │   │
                     │   └───────────────▲─────────────────┘   │
                     └───────────────────┼─────────────────────┘
                                         │ REST API / Offline Cache
                                         │
                         ┌───────────────┴───────────────┐
                         │                               │
                ┌────────▼────────┐             ┌────────▼────────┐
                │   Tablet / PWA  │             │ Desktop Browser │
                │ (Offline Stage) │             │ (Library / Edit)│
                └─────────────────┘             └─────────────────┘
```

1. **Storage**: Your PDF, MusicXML, image, and audio/MIDI files reside inside your standard Nextcloud Files folder (e.g., `SheetMusic/`).
2. **Relational Catalog**: Songs, versions, taxonomies (Works, Books, Tags, Voices, Composers, etc.), annotations, setlists, and user preferences are stored in Nextcloud's database.
3. **Offline PWA & Stage Playback**: Browsers and installed PWAs cache setlists, PDFs, and annotations in Cache Storage for reliable offline playback on stage, syncing edits back to Nextcloud when online.
4. **PDF Metadata Reflection**: Standard document properties (Title, Authors/Composers, Work, Tags/Keywords) are embedded into the PDF files themselves, ensuring external readers also recognize the score metadata.

---

## Requirements

- **Nextcloud**: `31.0.0` to `36.x`
- **PHP**: `8.1` or higher (with `pdo`, `sqlite3`, `zlib`, `mbstring`, and `gd` extensions enabled)
- **Database**: MariaDB / MySQL, PostgreSQL, or SQLite (managed by Nextcloud)
- **Client**: Any modern desktop or tablet browser (Chromium, Firefox, Safari) with optional PWA installation for fullscreen offline stage use

---

## Getting Started

### 1. Installation

#### Via Nextcloud App Store (Recommended)
1. Log in to your Nextcloud instance as an administrator.
2. Navigate to **Apps** > **Multimedia** / **Organization**.
3. Search for **Sheet Music** and click **Download and enable**.

#### Manual Installation
1. Clone or extract this repository into your Nextcloud `apps-extra/` (or `apps/`) directory:
   ```bash
   cd /path/to/nextcloud/apps-extra
   git clone https://github.com/ChWick/nextcloud-sheetmusic.git sheetmusic
   ```
2. Enable the app using the Nextcloud command line:
   ```bash
   php occ app:enable sheetmusic
   ```

### 2. Creating or Importing a Library
1. Open **Sheet Music** from the Nextcloud top navigation bar.
2. Click **Add Library** in the sidebar.
3. You can either:
   - **Create New Library**: Select any Nextcloud folder containing your sheet music files.
   - **Import Existing MobileSheets Library**: Point to an existing `mobilesheets.db` file in your Nextcloud files for a one-time import of your songs, books, tags, bookmarks, and setlists.

### 3. Installing as an Offline Stage PWA & Sharing Sub-Libraries
- **Offline Stage Mode**: Open any setlist and enable **Save for Offline** to cache all scores and annotations locally; use your browser's **Install App / Add to Home Screen** option for fullscreen standalone stage use.
- **Ensemble & Instrument Sub-Libraries**: Create a Sub-Library (e.g., filtered to `Saxophone` or a specific `Work`) and share it with individual Nextcloud users, groups, or via a public share link without duplicating files.

---

## Development

The repository includes a complete local development environment using Docker Compose.

### Starting the Development Environment

```bash
# Start Nextcloud container
docker compose -f .docker/docker-compose.yml up -d

# Enable the Sheet Music app in the container
docker compose -f .docker/docker-compose.yml exec nextcloud php occ app:enable sheetmusic

# Install frontend dependencies and run the file watcher
npm install
npm run watch
```

### Hot Reloading & PHP Opcache
The frontend is compiled directly into the mounted app directory. PHP files are loaded by the container; `.docker/opcache-dev.ini` is mounted into the container to apply PHP changes immediately:

```bash
docker compose -f .docker/docker-compose.yml up -d --force-recreate nextcloud
```

If you add new routes in `appinfo/routes.php` or change DI containers, restart the container:
```bash
docker compose -f .docker/docker-compose.yml restart nextcloud
```

### Testing & Code Quality

```bash
# Frontend Unit & Component Tests (Vitest)
npm run test:frontend

# End-to-End Tests (Playwright)
npm run test:e2e

# Code Style & Linter Checks
npm run lint
npm run stylelint
composer cs:check
composer psalm

# PHP Unit Tests
composer test:unit

# Seed a test library with sample multi-page PDFs, a bookmark, and a setlist (idempotent)
php occ sheetmusic:seed-test-library --user=admin --path=/SheetMusicTest
```

---

## License

This project is licensed under the **GNU Affero General Public License v3.0 or later** ([AGPL-3.0-or-later](LICENSE)).

## Author & Support

- **Author**: Christoph Wick ([wick.chr.info@gmail.com](mailto:wick.chr.info@gmail.com))
- **Bug Tracker & Issues**: [GitHub Issues](https://github.com/ChWick/nextcloud-sheetmusic/issues)
- **Nextcloud Developer Documentation**: [https://docs.nextcloud.com/](https://docs.nextcloud.com/)
