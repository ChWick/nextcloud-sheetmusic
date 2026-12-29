# Backend Rules (`lib/`)

## Controllers & Services
- **Auth & public-token guards**: Use `SheetMusicControllerTrait` (`runAuthenticated()`, `extractPublicShareToken()`, `resolvePublicTokenInfo()`) in OCS controllers instead of repeating guard logic.
- **Focused services**: Split large PHP services into single-responsibility helper services injected via optional constructor parameters with lazy defaults so existing callers and tests remain backwards-compatible.

## Database & Configuration
- **Normalized tables vs `IConfig`**:
  - Use `IConfig::getUserValue` / `setUserValue` only for simple scalar preferences or lightweight history lists (e.g. Recently Opened).
  - For structured, repeatable per-user entities (MIDI presets, smart collections, practice sessions, etc.), create a dedicated normalized `sheetmusic_*` table (`lib/Migration/Version*.php` + mapper, scoped by `user_id`) instead of packing JSON blobs into `oc_preferences`.
- **Bump app version for migrations**: Nextcloud only runs pending `lib/Migration/Version*.php` steps automatically on upgrade when `<version>` in `appinfo/info.xml` (synced with `package.json` and `package-lock.json`) is bumped above the previously released version. Remove superseded unreleased intermediate migrations before release.

## OpenAPI Spec Sync
- **Extractor requirements**: Keep at least one non-ignored OCS controller (e.g. `CustomStampController`) exposed to `nextcloud/openapi-extractor`. Use typed method parameters (never `$this->request->getParam()`, which fails spec generation) and omit trailing periods in docblock summaries.
- **Regenerate specs**: After changing OCS routes or controllers, run `vendor-bin/openapi-extractor/vendor/bin/generate-spec` to update `openapi.json`. When updating `openapi.yaml`, also run `npx openapi-typescript openapi.yaml -o src/types/api.generated.ts`.

## PHPUnit Testing
- **Real layers**: Use the real SQLite test database, mappers, and services instead of mocking internal layers.
- **No `class_alias()` shims**: Never mask renamed PHP classes with `class_alias()` in `tests/bootstrap.php` — update `use` imports directly in `lib/` and `tests/` so missing production imports fail immediately.
