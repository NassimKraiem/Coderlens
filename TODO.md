# TODO

Core Git Explorer, Storage Analyzer, and Cleanup Manager functionality is implemented. The items below are known limitations or optional future work, not blockers for the current feature set.

## Cleanup safety

- [ ] Add an optional Recycle Bin / trash / quarantine flow so deletion is recoverable. Current cleanup permanently deletes files and the UI states this explicitly.
- [ ] Add a cleanup dry-run mode that revalidates selection and reports what would happen without deleting.
- [ ] Add cancellation or pause support for long cleanup runs. Cleanup currently processes items sequentially and cannot be cancelled once started.
- [ ] Persist per-item cleanup result details (beyond the current summary history) if users need a longer audit trail.

## Storage detection

- [ ] Expand detectors for additional ecosystems/tools (for example Bazel, CMake/Conan build trees, Terraform caches, Flutter/Dart build folders, SwiftPM) while preserving project-context guards.
- [ ] Allow user-defined artifact rules/exclusions beyond folder-name exclusions; current detection rules are built-in.
- [ ] Consider using `DirEntry::file_type`/metadata variants to skip extra syscalls in the traversal hot path, and evaluate a shared low-level walker with Git Explorer.
- [ ] Report physical allocated size / hard-link deduplication as an optional metric; sizes currently report logical file lengths.
- [ ] Add detection tests for more edge cases (nested projects, mixed ecosystems, case-insensitive names, unreadable artifact subtrees).

## Global caches

- [ ] Add automatic official cleanup for Yarn, Cargo, and Gradle caches where a safe, version-stable command can be confirmed. They are currently manual-only with instructions.
- [ ] Auto-refresh global cache sizes when Cleanup Manager opens, or cache discovery results with an explicit staleness timestamp. Discovery currently runs only when the user clicks **Detect global caches**.
- [ ] Add additional tool-discovered caches (Composer, RubyGems, uv, Poetry, Bun, Homebrew, etc.) with fixed allowlisted commands or manual hints.
- [ ] Document/verify global cache behavior on macOS and Linux; command discovery is primarily validated on Windows.

## Frontend and quality

- [ ] Add Vitest coverage for pure frontend helpers (`git-explorer/lib/tree.ts`, `git-remote.ts`, `storage-analyzer/lib/storage.ts`, `shared/lib/format.ts`).
- [ ] Address the production Vite chunk-size warning (currently about 539 kB minified JS) with route/feature code splitting if startup size becomes important.
- [ ] Consider replacing the two remaining ESLint `react-refresh/only-export-components` warnings in shared UI primitives (`badge.tsx`, `button.tsx`) by moving variant helpers into separate files.
- [ ] Add end-to-end smoke automation that launches the built desktop binary and exercises both feature pages.
