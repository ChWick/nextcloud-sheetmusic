# Sheetmusic App Engineering Rules

## Code & Component Reuse
- **Search before building**: Before creating a new UI widget, dialog, or helper, search `src/components/` and `src/utils/` for existing reusable components or composables.
- **Prefer official Nextcloud primitives**: Use `@nextcloud/vue` (`NcActions`, `NcActionButton`, `NcDialog`, `NcButton`, etc.) and `@nextcloud/dialogs` (`getFilePickerBuilder` with `setButtonFactory` for multi-action pickers like Copy/Move) instead of hand-rolling custom containers or extra follow-up confirmation dialogs.
- **Extract shared patterns & deduplicate**: When the same interaction (such as Upload + Select from Nextcloud with Copy/Move) is needed in more than one view, extract a shared component/helper (e.g. `SongFileAddActions.vue`, `src/utils/nextcloudFilePicker.ts`) and check existing call sites to remove duplicated code.

## Nextcloud UI Guardrails
- **Never use browser-native dialogs or raw `<select>`**: Always use Nextcloud-themed components — `ConfirmDeleteDialog.vue` / `NcDialog` instead of `window.confirm`/`window.alert`, and `NcActions` + `NcActionButton` (or `NcSelect` / `ViewportPopover`) instead of unstyled `<select>` elements.
- **Dock `NcAppSidebar` to the right edge**: When rendering `NcAppSidebar` from inside a flex-column view, wrap it in `<Teleport to="body">` with a fixed right-edge container (`position: fixed; top: var(--header-height, 50px); right: 0; bottom: 0;`) so it never falls below the main content.

## Storage & CI Invariants
- **No root-level song files in managed libraries**: When `autoPaths` is enabled, every song file must live inside a dedicated song subfolder (`Songs/<Song Folder>/`), never directly at the library root or `Songs/` root.
- **Verify CI checks before pushing**: Run ESLint, stylelint, affected Vitest/PHPUnit tests, and `npm run build` before committing and pushing.
