# TODO

Core Git Explorer, Storage Analyzer, and Cleanup Manager functionality is implemented. The items below are known limitations or optional future work, not blockers for the current feature set.

## Cleanup safety

- [ ] Add an optional Recycle Bin / trash / quarantine flow so deletion is recoverable. Current cleanup permanently deletes files and the UI states this explicitly.
- [x] Add a cleanup dry-run mode that revalidates selection and reports what would happen without deleting. Implemented as `preview_cleanup`, surfaced as **Preview cleanup** in Cleanup Manager.
- [ ] Add cancellation or pause support for long cleanup runs. Cleanup currently processes items sequentially and cannot be cancelled once started.
- [ ] Persist per-item cleanup result details (beyond the current summary history) if users need a longer audit trail.

## Storage detection

- [x] Expand detectors for additional ecosystems/tools. Added Bazel, CMake/Conan, Terraform, Flutter/Dart, and SwiftPM detection with project-context guards and safety protections.
- [ ] Allow user-defined artifact rules/exclusions beyond folder-name exclusions; current detection rules are built-in.
- [ ] Consider using `DirEntry::file_type`/metadata variants to skip extra syscalls in the traversal hot path, and evaluate a shared low-level walker with Git Explorer.
- [ ] Report physical allocated size / hard-link deduplication as an optional metric; sizes currently report logical file lengths.
- [ ] Add detection tests for more edge cases (nested projects, mixed ecosystems, unreadable artifact subtrees). Case-insensitive marker/artifact matching and the new ecosystems now have detector coverage.

## Global caches

- [ ] Add automatic official cleanup for Yarn, Cargo, and Gradle caches where a safe, version-stable command can be confirmed. They are currently manual-only with instructions (Poetry and RubyGems are also manual-only).
- [x] Auto-refresh global cache sizes when Cleanup Manager opens, with a short-lived snapshot and **Last checked** timestamp. The **Refresh caches** button always forces a new discovery pass.
- [x] Add additional tool-discovered caches. Added Bun, uv, Poetry, Composer, and RubyGems discovery/cleanup entries; remaining ideas include Homebrew and platform-specific caches.
- [ ] Verify global cache discovery and cleanup on Linux at runtime; command discovery is currently validated primarily on Windows (CI compiles and unit-tests Linux).

## Frontend and quality

- [x] Standardize in-memory snapshot persistence and invalidation via a shared keyed snapshot store (`shared/lib/snapshot-store.ts`, `shared/hooks/useSnapshot.ts`) and typed invalidation bus (`shared/lib/invalidation.ts`); migrate Git scans, storage scans, repository storage summaries, and global caches.
- [ ] Add Vitest coverage for pure frontend helpers (`git-explorer/lib/tree.ts`, `git-remote.ts`, `storage-analyzer/lib/storage.ts`, `shared/lib/format.ts`, `shared/lib/snapshot-store.ts`, `shared/lib/invalidation.ts`).
- [x] Address the production Vite chunk-size warning by lazy-loading the Storage Analyzer and Cleanup Manager pages and splitting the lightweight storage public API. The main chunk is now under the 500 kB warning threshold.
- [x] Fix the remaining ESLint `react-refresh/only-export-components` warnings by moving `buttonVariants` and `badgeVariants` into separate variant modules.
- [x] Add a tag-triggered GitHub Actions release workflow for Windows (MSI/NSIS/exe) and Linux (deb/AppImage) with checks and draft release creation (`.github/workflows/release.yml`).
- [ ] Add end-to-end smoke automation that launches the built desktop binary and exercises both feature pages.
- [ ] Add a Linux desktop QA pass covering `xdg-open` and terminal emulators; macOS packaging is not configured yet.
