# Frontend Rules (`src/`)

## Component & Helper Reuse
- **Search before building**: Reuse existing widgets, composables, and helpers in `src/components/`, `src/composables/`, and `src/utils/` (e.g. `SongFileAddActions.vue`, `src/utils/nextcloudFilePicker.ts`, `ConfirmDeleteDialog.vue`, `ViewHeader.vue`) and extract shared UI flows used in more than one view.
- **Prefer official Nextcloud primitives**: Use `@nextcloud/vue` (`NcActions`, `NcActionButton`, `NcDialog`, `NcButton`, etc.) and `@nextcloud/dialogs` (`getFilePickerBuilder` with `setButtonFactory` for multi-action pickers like Copy/Move).
- **Subpath imports only**: Import from `@nextcloud/vue/components/<Component>`, never barrel-import `from '@nextcloud/vue'` (enforced by ESLint; avoids pulling in `NcBlurHash`/`p-queue` which breaks `happy-dom` and bloats bundles).
- **Canonical payload & store helpers**:
  - Build `POST /api/songs/{id}` payloads via `buildSongSavePayload()` (`src/utils/song-payload.ts`) so partial updates never drop unrelated fields.
  - Use `createSyncedCollectionStore()` (`src/composables/createSyncedCollectionStore.ts`) for localStorage-cached OCS collections.

## Nextcloud UI Guardrails
- **No native browser dialogs or raw form controls**: Never use `alert`/`confirm`/`prompt` (enforced by ESLint), raw `<select>`, or bare `<input type="radio|checkbox">`. Use `ConfirmDeleteDialog.vue`/`NcDialog`, `NcActions`/`NcSelect`/`ViewportPopover`, and `NcCheckboxRadioSwitch`.
- **`NcSelect` (v9) gotchas**: Never pass `:searchable="false"` on single-selects (collapses the wrapper). Inside flex rows, set `min-width: 0; max-width: 100%; width: 100%; margin: 0` on `.input-field`, `.input-field__main-wrapper`, and `.vs__dropdown-toggle` so dropdowns never overlap adjacent controls.
- **Theme color tokens**: Never hardcode hex/rgba UI colors (hex colors are banned by Stylelint `color-no-hex`; use an inline disable only for physical white paper canvases).
  - Pair `--color-primary-element-light` backgrounds with `var(--color-primary-element-light-text, var(--color-main-text))` and a `var(--color-primary-element)` border (never `--color-primary-element-text`, which is for solid primary fills).
  - Treat `--color-success`, `--color-warning`, and `--color-error` as pastel **backgrounds**; use `--color-element-*` / `--color-*-text` for icons, text, and borders.
- **Headers & toolbars**:
  - Use `ViewHeader.vue` (`:show-back="true"` on detail views) so titles align with Nextcloud's navigation toggle.
  - Keep toolbars compact: group related actions (e.g. export formats) and infrequent actions into `NcActions` menus. Never set `flex-shrink: 0` on wrapping action bars (`min-width: 0; max-width: 100%`).
- **Sidebars & tabs**:
  - Render preview sidebars (e.g. `SongFilePreviewSidebar.vue`) inline inside a viewport-height flex row (`height: calc(var(--body-height, calc(100vh - var(--header-height, 50px))) - ...)` with `overflow: hidden`), not floating overlays.
  - Scope `NcAppSidebarTab` flex styles to `:global(.app-sidebar__tab--active)` — never set `display: flex` on `.app-sidebar-tabs__content > section`.
- **Labels & row states**: Use musician-friendly UI labels (`Group`, `Related Songs`, not schema terms like `cluster`). Never put `cursor: pointer` or `:hover` on non-clickable rows. For clickable rows, distinguish default (`--color-border` + `--color-background-hover`), hover (`--color-primary-element` border), and active/selected (`--color-primary-element-light` + primary border, only while actually open/selected).

## Vue 3 Reactivity & Modals
- **Vue 3 `NcCheckboxRadioSwitch`**: Bind with `:model-value` / `@update:model-value` (not `:checked`).
- **Stable keys & live modal targets**: Key detail views by stable IDs (`song.id`, not `lastModified`). Store open modal/player targets by stable ID (`ref<number | null>`) and derive live entities via `computed()` — never snapshot entity objects. Watch data readiness alongside `isOpen` when a modal can transition from empty to populated while open.
- **Event handler safety**: Never bind `@click="fn"` directly to functions with optional parameters (Vue passes `MouseEvent` as the first argument). Wrap in `() => fn()` and guard optional callbacks with `typeof cb === 'function'`.

## Performance & Code-Splitting
- **Large libraries on tablets**: Store read-mostly catalog arrays (`songs`, entity lists) in `shallowRef`, use `Set` for `O(1)` membership lookups, debounce text-search URL sync, memoize per-column helpers, and precompute sort keys with a shared `Intl.Collator`.
- **Filter dropdowns**: Memoize each `NcSelect` filter's `options` independently from selections, stabilize unchanged selection references across unrelated URL query changes, and cap lists >150 items with search narrowing.
- **Safe lazy loading**: Use `defineAsyncComponent(() => import(...))` with `v-if="isOpen"` on modals (and `{ immediate: true }` on `props.open` watchers). Never wrap a component in `defineAsyncComponent` if its parent calls `defineExpose` methods via template `ref`.

## Frontend Testing
- **Vitest**: Mount real `@nextcloud/vue` components (stubbing only `teleport: true` when needed). Include deterministic fake-clock tests (`vi.useFakeTimers()` / mocked media clocks) for timers, playback loops, schedulers, auto-scroll, synced page turns, debounces, and polling.
- **Playwright E2E**: For hardware/device APIs (Web MIDI, camera, audio), inject a virtual device via `page.addInitScript` (e.g. `tests/e2e/helpers/mock-midi.ts`). Add bounding-box overlap/overflow assertions for dense multi-control editor layouts.
