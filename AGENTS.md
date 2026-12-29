# Sheetmusic App Engineering Guide

Nextcloud app (Vue 3 + TypeScript frontend in `src/`, PHP 8.1+ backend in `lib/`).

## Scope-Specific Guides & Skills
- **Frontend (`src/`)**: Read [src/AGENTS.md](src/AGENTS.md) for Vue 3, Nextcloud UI, performance, and Vitest/Playwright rules.
- **Backend (`lib/`)**: Read [lib/AGENTS.md](lib/AGENTS.md) for PHP controllers, DB migrations, OpenAPI, and PHPUnit rules.
- **Repo Skills**: Check `.agents/skills/` (`debug-build-overlay`, `reinit-nextcloud`) when relevant.

## Environment & Commands
Non-interactive shells may default to system Node 20, which breaks `@nextcloud/eslint-config`. Always load Node 24+ first:
```bash
source "$HOME/.nvm/nvm.sh"
```

| Task | Command |
| --- | --- |
| Build frontend (required after any `src/` edit) | `npm run build` |
| Typecheck / ESLint / Stylelint | `npm run typecheck`, `npm run lint`, `npm run stylelint` |
| Frontend tests (Vitest / Playwright) | `npm run test:frontend`, `npm run test:e2e` |
| PHP CS check / fix | `vendor-bin/cs-fixer/vendor/bin/php-cs-fixer fix --dry-run --diff` (omit `--dry-run --diff` to fix) |
| PHP unit tests | `composer test:unit` |
| Regenerate OpenAPI JSON / TS types | `vendor-bin/openapi-extractor/vendor/bin/generate-spec` / `npx openapi-typescript openapi.yaml -o src/types/api.generated.ts` |

## Cross-Cutting Invariants
- **Managed library paths**: When `autoPaths` is enabled, every song file must live inside a dedicated subfolder (`Songs/<Song Folder>/`), never directly at the library root or `Songs/` root.
- **Server-synced state**: Never store user-facing state in `localStorage` alone — always sync it server-side and use `localStorage` only as an offline cache.
- **Minimal mocking**: Use real `@nextcloud/vue` components in Vitest and the real SQLite test DB/mappers/services in PHPUnit. Mock only external HTTP boundaries or browser APIs unavailable in `happy-dom`.
- **Complete tests on first pass**: Every new, extracted, or modified utility, composable, component, or service needs dedicated unit tests in the initial implementation (including fake-clock tests for time-driven logic and virtual-device Playwright E2E tests via `page.addInitScript` for hardware APIs).
- **Backwards-compatible refactors**: Preserve existing defaults, public APIs, and test expectations when refactoring or optimizing; add new tests rather than rewriting existing assertions.

## Git, Builds & CI
- **Small, atomic Conventional Commits**: Split multi-part work into logically scoped commits using Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), each paired with its tests.
- **Always rebuild & commit generated assets**: Run `npm run build` after any frontend edit (including small follow-ups) so the live Nextcloud instance stays current and CI passes (the `Node` and `OpenAPI` workflows fail if built assets, `openapi.json`, or `src/types/api.generated.ts` are out of sync).
- **Pre-push verification**: Run `npm run lint`, `npm run stylelint`, `npm run typecheck`, `vendor-bin/cs-fixer/vendor/bin/php-cs-fixer fix --dry-run --diff`, and affected Vitest/PHPUnit suites before pushing.
- **Post-push CI check**: Verify all `.github/workflows/` checks (`Node`, `Lint eslint`, `Lint stylelint`, `Lint php-cs`, `PHPUnit`, `Static analysis`, `OpenAPI`) are green and fix any failures immediately.
