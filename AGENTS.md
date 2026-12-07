# Sheetmusic App Engineering Rules

## Code & Component Reuse
- **Search before building**: Before creating a new UI widget, dialog, or helper, search `src/components/` and `src/utils/` for existing reusable components or composables.
- **Prefer official Nextcloud primitives**: Use `@nextcloud/vue` (`NcActions`, `NcActionButton`, `NcDialog`, `NcButton`, etc.) and `@nextcloud/dialogs` (`getFilePickerBuilder` with `setButtonFactory` for multi-action pickers like Copy/Move) instead of hand-rolling custom containers or extra follow-up confirmation dialogs.
- **Extract shared patterns & deduplicate**: When the same interaction (such as Upload + Select from Nextcloud with Copy/Move) is needed in more than one view, extract a shared component/helper (e.g. `SongFileAddActions.vue`, `src/utils/nextcloudFilePicker.ts`) and check existing call sites to remove duplicated code.

## Nextcloud UI Guardrails
- **Never use browser-native dialogs or raw `<select>`**: Always use Nextcloud-themed components — `ConfirmDeleteDialog.vue` / `NcDialog` instead of `window.confirm`/`window.alert`, and `NcActions` + `NcActionButton` (or `NcSelect` / `ViewportPopover`) instead of unstyled `<select>` elements.
- **Use Nextcloud theme color tokens with matching foreground/background pairs**: Never hardcode hex/rgba UI colors (except physical white paper canvases). Pair `--color-primary-element-light` backgrounds with `var(--color-primary-element-light-text, var(--color-main-text))` and a `var(--color-primary-element)` border/inset outline (never `--color-primary-element-text`, which is for solid `--color-primary-element` fills). Treat `--color-success`, `--color-warning`, and `--color-error` as pastel **backgrounds** and use `--color-element-success` / `--color-success-text`, `--color-element-warning` / `--color-warning-text`, and `--color-element-error` / `--color-error-text` for icons, text, and borders.
- **Use inline, resizable sidebars**: Render preview sidebars (e.g. `SongFilePreviewSidebar.vue`) inline inside a viewport-height flex row (`height: calc(var(--body-height, calc(100vh - var(--header-height, 50px))) - ...)` with `overflow: hidden`) rather than floating overlays, so main content shrinks smoothly and only a single inner scrollbar appears.
- **Use `ViewHeader` for view & detail headers**: Always use `ViewHeader.vue` (with `:show-back="true"` for detail views) so the back button and title align cleanly next to Nextcloud's "open navigation" button.
- **Vue 3 `NcCheckboxRadioSwitch` & stable view keys**: Bind `NcCheckboxRadioSwitch` with `:model-value` / `@update:model-value` (not `:checked`), and key detail views by stable IDs (`song.id`) rather than `lastModified` so live updates do not unmount open dialogs.

## Storage & CI Invariants
- **No root-level song files in managed libraries**: When `autoPaths` is enabled, every song file must live inside a dedicated song subfolder (`Songs/<Song Folder>/`), never directly at the library root or `Songs/` root.
- **Sync per-user state across devices**: Never store user-facing history/preferences (e.g. Recently Opened) in `localStorage` alone — persist per-user via Nextcloud `IConfig::getUserValue` / `setUserValue` (with `localStorage` as an offline cache) so each user's data syncs across devices without requiring a DB migration.
- **Verify CI checks before pushing**: Run ESLint, stylelint, affected Vitest/PHPUnit tests, and `npm run build` before committing and pushing.
