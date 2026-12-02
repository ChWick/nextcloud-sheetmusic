# Sheetmusic App Engineering Rules

## Code & Component Reuse
- **Search before building**: Before creating a new UI widget, dialog, or helper, search `src/components/` and `src/utils/` for existing reusable components or composables.
- **Prefer official Nextcloud primitives**: Use `@nextcloud/vue` (`NcActions`, `NcActionButton`, `NcDialog`, `NcButton`, etc.) and `@nextcloud/dialogs` (`getFilePickerBuilder` with `setButtonFactory` for multi-action pickers like Copy/Move) instead of hand-rolling custom containers or extra follow-up confirmation dialogs.
- **Extract shared patterns & deduplicate**: When the same interaction (such as Upload + Select from Nextcloud with Copy/Move) is needed in more than one view, extract a shared component/helper (e.g. `SongFileAddActions.vue`, `src/utils/nextcloudFilePicker.ts`) and check existing call sites to remove duplicated code.
