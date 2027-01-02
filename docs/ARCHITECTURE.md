# Architecture

Coderlens is a modular monolith: a Rust backend (Tauri v2) owns filesystem, Git, cleanup, and OS integration; a React frontend renders three feature modules inside an application shell. The implemented features are **Git Explorer**, **Storage Analyzer**, and **Cleanup Manager**. Storage Analyzer and Cleanup Manager share a workspace selection through a feature-level provider, while Git Explorer remains independent. Async scan and cache data use a shared in-memory snapshot engine with typed invalidation, described under [Frontend snapshots and invalidation](#frontend-snapshots-and-invalidation).

## Workspace layout

The repository is a Cargo workspace rooted at `Cargo.toml`; `Cargo.lock` and build output live at the repository root. `src-tauri/` contains the desktop Tauri shell, whose executable target and `mainBinaryName` are `coderlens-desktop`; its feature modules are thin adapters that manage Tauri state, spawn blocking work, and emit events. `crates/coderlens-core` contains the shared pure-Rust models, Git and storage scanners, cleanup safety engine, and progress/cancellation helpers, with no Tauri dependency. `crates/coderlens-cli` builds the headless `coderlens` CLI over `coderlens-core` with Git, storage, cleanup, and global cache commands; see [CLI.md](CLI.md).

## High-level flows

### Git Explorer

1. The user picks a root folder (Tauri dialog plugin) or reuses the last scanned root from `localStorage`.
2. The frontend calls `scan_directory(root, options)`.
3. The backend runs the scan on a blocking worker thread, emits throttled `scan-progress` events, and returns a serialized `ScanResult`.
4. The frontend stores the result in the shared snapshot engine via `useScanner`, derives filtered/sorted views with pure helpers, and renders the dashboard, tree, and details panel. Returning to the Git tab restores the matching cached snapshot instead of rescanning.
5. Detail actions call backend commands (`open_in_*`, `init_git`, `open_url`). Initializing a repository publishes a `git-init` workspace invalidation and triggers a fresh rescan.
6. Selecting a repository calls the public `useRepositoryStorage(path)` hook from Storage Analyzer, which runs `analyze_repository_storage(root)` through a keyed snapshot store with in-flight deduplication and displays a compact summary in repository details.

### Storage Analyzer and Cleanup Manager

1. `App` wraps the shell in `StorageWorkspaceProvider` so selection and cleanup state survive feature navigation; the scan result itself lives in the shared snapshot engine.
2. The user picks a workspace root (dialog or `scan_storage`) or opens a repository from Git Explorer. The shell calls `scanRoot(path)` and switches to Storage Analyzer.
3. The backend runs `scan_storage(root, options)` on a blocking worker, emits throttled `storage-scan-progress` events, and returns a `StorageScanResult` with artifacts sorted by size.
4. The frontend context derives the scan result/progress from the shared snapshot store while owning root, exclusions, selection, cleanup history, cleanup progress, and last cleanup. Selection is derived from artifact paths and filtered through the current result.
5. Cleanup Manager reviews the selection and can call `preview_cleanup(root, paths)` for a dry run. The backend revalidates every candidate with the same safety checks, reports `wouldRemove` / skipped items, and touches nothing.
6. Actual cleanup calls `cleanup_artifacts(root, paths)`. The backend revalidates every candidate through Storage Analyzer's public `revalidate_candidate` bridge, deletes accepted paths, emits `cleanup-progress`, and returns a per-item report. The frontend publishes a `cleanup` workspace invalidation (marking overlapping storage/Git scans stale and discarding affected repository storage snapshots), rescans, and keeps only failed paths selected.
7. Global caches are discovered automatically when Cleanup Manager opens through the shared snapshot store (60-second TTL and timestamp) or explicitly via `get_global_caches`, then cleaned with `clean_global_cache(id)` using only hardcoded allowlisted commands. A successful clean publishes a `global-caches-mutated` invalidation before forcing a reload.

## Backend (`src-tauri/src`)

```
main.rs                      native entry point
lib.rs                       app bootstrap: plugins, managed state, command registration
app/
  state.rs                   TaskState (Git) and StorageTaskState (storage) cancellation registries
shared/
  fs.rs                      path resolution, existing_path, symlink target helper
  process.rs                 hidden process configuration, failure_message, check_launch
  progress.rs                Throttle for progress-style emissions
  system/
    mod.rs                   OS launch service (file manager, VS Code, terminal, URL)
    commands.rs              thin Tauri commands for system actions
modules/
  git_explorer/
    mod.rs / commands.rs / service.rs
    scanner.rs               traversal, classification, ignore rules, stats, tests
    git.rs                   Git CLI adapter, detection/inspection parsing, tests
    models.rs                serialized Git Explorer models
  storage_analyzer/
    mod.rs                   public interface: command re-exports, ArtifactKind, revalidate_candidate
    models.rs                artifacts, stats, progress, global cache models
    markers.rs               ProjectContext marker accumulation
    detectors.rs             Detector trait, registry, and ecosystem rules + tests
    scanner.rs               traversal, subtree measurement, cancellation, inspect_candidate + tests
    global_caches.rs         tool-discovered cache catalog, allowlisted commands + tests
    service.rs               blocking scan/repository/global-cache services, progress events
    commands.rs              thin Tauri commands
  cleanup_manager/
    mod.rs                   module declaration + tests
    models.rs                cleanup result/progress/item models
    service.rs               safety validation, overlap resolution, deletion, progress
    commands.rs              thin cleanup and preview commands
```

### Layer responsibilities

| Layer | Owns | Must not contain |
| --- | --- | --- |
| `lib.rs` | Plugins, managed state, command registration | Business logic, scanner code, OS launching |
| `app::state` | Cancellation token lifecycle for Git and storage scans | Feature-specific scan logic |
| `shared::fs` | Path resolution and filesystem predicates | Git classification or feature policy |
| `shared::process` | Process configuration and output parsing helpers | Git-specific arguments or feature commands |
| `shared::progress` | Generic emission throttling | Progress payloads or event names |
| `shared::system` | OS launch service and thin IPC wrappers for open actions | Git repository logic |
| `modules::git_explorer` | Git traversal, classification, inspection, init | Storage or cleanup policy |
| `modules::storage_analyzer` | Artifact models, marker context, detector registry, scanning, size measurement, global cache catalog and cleanup | Tauri registration, file deletion policy |
| `modules::cleanup_manager` | Cleanup selection validation, deletion, reporting | Detector rules (calls `storage_analyzer::revalidate_candidate`) |

`lib.rs` is the only place that registers commands. Feature modules expose only their public interface to other modules: cleanup manager imports `revalidate_candidate` and `ArtifactKind` from `modules::storage_analyzer`, not its scanner internals.

### IPC commands

| Command | Arguments | Result | Registered from |
| --- | --- | --- | --- |
| `scan_directory` | `root: string`, `options: ScanOptions` | `ScanResult` | `modules::git_explorer::commands` |
| `cancel_scan` | none | `void` | `modules::git_explorer::commands` |
| `get_default_ignored_dirs` | none | `string[]` | `modules::git_explorer::commands` |
| `init_git` | `path: string` | `void` | `modules::git_explorer::commands` |
| `scan_storage` | `root: string`, `options: StorageScanOptions` | `StorageScanResult` | `modules::storage_analyzer::commands` |
| `cancel_storage_scan` | none | `void` | `modules::storage_analyzer::commands` |
| `analyze_repository_storage` | `root: string` | `StorageScanResult` | `modules::storage_analyzer::commands` |
| `get_global_caches` | none | `GlobalCache[]` | `modules::storage_analyzer::commands` |
| `clean_global_cache` | `id: string` | `GlobalCacheCleanResult` | `modules::storage_analyzer::commands` |
| `cleanup_artifacts` | `root: string`, `paths: string[]` | `CleanupResult` | `modules::cleanup_manager::commands` |
| `preview_cleanup` | `root: string`, `paths: string[]` | `CleanupResult` (`dryRun: true`) | `modules::cleanup_manager::commands` |
| `open_in_explorer` | `path: string` | `void` | `shared::system::commands` |
| `open_in_vscode` | `path: string` | `void` | `shared::system::commands` |
| `open_terminal` | `path: string` | `void` | `shared::system::commands` |
| `open_url` | `url: string` | `void` | `shared::system::commands` |

`ScanOptions` fields: `additionalIgnored: string[]`, `includeFiles: boolean` (both default to empty/false). `StorageScanOptions` has `additionalIgnored: string[]` (default empty).

### Events

| Event | Payload | Producer |
| --- | --- | --- |
| `scan-progress` | `{ scanned, repositories, currentPath }` | Git Explorer service |
| `storage-scan-progress` | `{ scanned, artifacts, bytes, currentPath }` | Storage Analyzer service |
| `cleanup-progress` | `{ completed, total, currentPath, freedBytes }` | Cleanup Manager service (actual cleanup only) |

All are emitted from blocking worker threads, throttled to at most one event per 80 ms using `shared::progress::Throttle`. Dry-run previews emit no progress events so they cannot interfere with an in-flight cleanup UI.

### Concurrency and cancellation

- `app::state::TaskState` stores an `Arc<AtomicBool>` for the active Git scan behind a `Mutex`.
- `app::state::StorageTaskState` stores a separate token for storage scans. Starting a storage scan cancels only the previous storage scan; Git scans are unaffected, and vice versa.
- Starting a new scan via `begin()` cancels the previous token in the same slot; `finish(&token)` clears the slot only when the token still matches. A superseded frontend request is ignored by its request ID, and a newly started storage scan supersedes the previous one.
- Cancelled scanner runs return partial results with `cancelled: true`; a cancelled artifact measurement is omitted so partial sizes only count fully measured artifacts.
- All long-running scans, repository analysis, global cache operations, and cleanup run inside `tauri::async_runtime::spawn_blocking`.
- Cleanup is intentionally not cancellable once deletion starts; every accepted item is revalidated immediately before removal.

### Safety boundaries

- **Storage scanner:** never follows symlinks or junctions, skips `.git`, caps recorded issues at 100 while still counting errors, measures each detected artifact subtree once, and does not descend into detected artifacts.
- **Detector registry:** rules only emit artifacts when marker context or a specific tool-generated name justifies it. Source/config/runtime paths (`.env`, `.vscode`, `.idea`, `src`, `assets`, `config`, etc.) are never emitted. `node_modules` safety depends on manifest + lockfile; ambiguous folders (`env`, Unity `Saved`, `.vs`) require caution; `doNotRecommend` blocks cleanup.
- **Cleanup service:** canonicalizes root and candidates; rejects missing/non-regular paths, symlink components, `.git` path segments, the root itself, outside-root paths, duplicates, overlapping parent/child selections, detector failures, and `doNotRecommend` results. It performs the detector revalidation and symlink check immediately before `remove_dir_all`/`remove_file`.
- **Dry-run preview:** `preview_cleanup` runs the same validation, overlap resolution, detector revalidation, and measuring without deletion. Valid candidates get status `wouldRemove` and `freedBytes` reports projected reclaimable bytes; `removed` stays zero. Preview does not emit progress events or write cleanup history.
- **Global caches:** paths are discovered from tool commands or standard environment locations. Cleanup only runs hardcoded catalog commands (npm, pnpm, Bun, pip, uv, Go, NuGet, Composer); Windows batch shims run through `cmd.exe /D /S /C` with fixed catalog arguments. No user or directory-derived string is passed to a command. Yarn, Poetry, Cargo, Gradle, and RubyGems caches are manual-only with instructions. Global cache cleanup is a separate explicit action, not part of workspace cleanup.

## Frontend (`src`)

```
main.tsx                     React entry point
app/
  App.tsx                    shell: StorageWorkspaceProvider, theme, header, feature pages, toaster
  AppHeader.tsx              top bar, feature navigation, theme toggle, mobile sidebar trigger
shared/
  api/system.ts              Tauri wrappers: open-in commands, folder picker
  components/
    SlideOver.tsx            shared slide-over panel (responsive layout primitive)
    ui/                      shadcn-style primitives
  hooks/
    useLocalStorageState.ts  JSON-persisted state hook
    useSnapshot.ts           useSnapshot / useSelectedSnapshot for shared stores
    useTheme.ts              theme persistence and DOM class toggling
  lib/
    clipboard.ts             clipboard write with fallback
    format.ts                bytes, date/time, path formatting
    invalidation.ts          typed invalidation bus and path-overlap matching
    snapshot-store.ts        generic keyed in-memory snapshot store and key selection
    utils.ts                 cn helper and errorMessage
features/
  git-explorer/
    index.ts                 public interface (GitExplorerPage + props)
    GitExplorerPage.tsx      feature composition + feature state orchestration
    components/              Dashboard, TreePanel, DetailsPanel, Sidebar, dialogs, badges
    hooks/useScanner.ts      subscribes to the keyed Git scan snapshot store
    services/api.ts          Git Explorer Tauri wrappers + scan-progress listener
    services/scan-store.ts   Git scan snapshot keys, progress, cancel, invalidation
    lib/                     tree filters/counts/sorting, kinds metadata, remote URL parsing
    types.ts                 Git Explorer data/contract types
  storage-analyzer/
    index.ts                 full public interface: page + lightweight public exports
    public.ts                lightweight public API: provider, workspace/repository hooks, SAFETY_META, types
    StorageAnalyzerPage.tsx  analyzer layout, dashboard, explorer, details, scanning states
    StorageWorkspaceContext.tsx  provider: selection, exclusions, cleanup lifecycle, scanner subscription
    storage-context.ts       context object, value type, useStorageWorkspace hook
    hooks/useStorageScanner.ts   subscribes to the keyed storage scan snapshot store
    hooks/useRepositoryStorage.ts subscribes to keyed repository storage snapshots
    components/              ArtifactExplorer, ArtifactDetails, StorageSidebar
    services/api.ts          storage/cleanup/global-cache wrappers + event listeners
    services/snapshots.ts    storage scan, repository, global-cache stores + invalidation
    lib/storage.ts           labels, safety metadata, selectability, artifact tree builder
    types.ts                 artifact, scan, cleanup, global cache types
  cleanup-manager/
    index.ts                 public interface (CleanupManagerPage + props)
    CleanupManagerPage.tsx   selection review, preview, confirmation, results, history, global caches
    CleanupPreviewDialog.tsx dry-run validation report dialog
```

### Frontend boundaries

- **Application shell (`app/`):** owns theme, `StorageWorkspaceProvider`, `TooltipProvider`, `AppHeader`, global `Toaster`, feature navigation (`coderlens.feature`), mobile sidebar flag, and navigation callbacks. It renders one feature page at a time and passes explicit props (`onOpenStorage`, `onOpenCleanup`, `onNavigateAnalyzer`). Git Explorer is eagerly loaded; Storage Analyzer and Cleanup Manager are `React.lazy` chunks behind a `Suspense` fallback. Features do not import each other's internals.
- **Git Explorer:** imports only the lightweight public Storage Analyzer API (`useRepositoryStorage`, `SAFETY_META`) for its repository details summary. It accepts `onOpenStorage` from the shell and does not own storage state.
- **Storage Analyzer:** owns workspace selection state, exclusions, and cleanup execution via `StorageWorkspaceProvider`; scanning is delegated to its shared snapshot store. `@/features/storage-analyzer` (`index.ts`) exposes the page plus all public exports; `@/features/storage-analyzer/public.ts` exposes the non-UI API used by the shell and Git Explorer so importing the provider/hook does not pull the analyzer page into the main chunk. Context/hook live in `storage-context.ts` so the provider component file only exports a component (Fast Refresh compatible).
- **Cleanup Manager:** lazy-loaded page that uses the public workspace hook value for selection/results and renders dedicated dry-run preview, cleanup, and global-cache workflows. It keeps only dialog/progress/preview/cache UI state locally; cache data comes from the shared snapshot store.
- **Shared frontend infrastructure (`shared/`):** reusable UI primitives, `SlideOver`, general hooks, formatting/clipboard/system utilities, the generic snapshot store/hooks, and the invalidation bus.
- **Backend communication (`services/api.ts`, `shared/api/system.ts`):** the only place invoking Tauri commands; typed wrappers mirror Rust models. Feature-specific snapshot modules wrap these calls with caching and invalidation; they do not add new IPC.

### Feature state

- **Git Explorer:** persisted `rootPath`, `history`, `extraIgnored`, `showFiles` (`coderlens.root`, `coderlens.history`, `coderlens.extraIgnored`, `coderlens.showFiles`); session `filter`, `search`, `sort`, `expandedState`, `selectedPath`, slide-over, and init-dialog state. Auto-loads the last root once with a StrictMode-safe guard.
- **Storage workspace:** persisted `rootPath`, extra exclusions, cleanup history, and explorer view (`coderlens.storage.*`); selection, cleaning flag, cleanup progress, and last cleanup live in the root provider. The scan result/progress is read from the shared storage scan snapshot store. `ensureLoaded` auto-scans a remembered root once per root. New root scans clear selection and last cleanup; cleanup rescans preserve only failed paths.
- **Cleanup preview:** local dialog state in Cleanup Manager calls `preview_cleanup`; previews never alter context selection, cleanup history, or last-cleanup results.
- **Page-local UI state:** Git Explorer session filter/search/sort/expanded/selection/details and Storage Analyzer session search/filter/sort/details still live in the mounted page components and reset on feature switch. They are intentionally kept out of async data snapshots; persisting them would be a separate view-state concern.
- **Shell:** active feature, theme, and mobile sidebar drawer flag.

### Frontend snapshots and invalidation

All async scan/cache data uses `SnapshotStore<TData, TProgress>` from `shared/lib/snapshot-store.ts`:

- **Keyed entries:** each cache is a feature-owned store keyed by a request key. Git scans use normalized root + normalized options (`additionalIgnored` sorted/lowercased, `includeFiles`). Storage scans use normalized root + ignored options. Repository storage summaries use the repository path. Global caches use a single `global-caches` key.
- **Snapshot shape:** `data`, `status` (`idle | loading | ready | error`), `error`, optional `progress`, `updatedAt`, and `stale`.
- **In-flight behavior:** `load(key, loader, { force })` deduplicates concurrent non-forced loads, keeps previous data visible while refreshing the same key, and uses a per-key generation counter so superseded/invalidated responses cannot overwrite newer state. Explicit user actions (rescan, folder/history selection, refresh button) pass `force: true`.
- **Freshness:** stores may define `ttlMs`; only global caches use a TTL (60 seconds). A non-forced load serves fresh data without calling the backend. Errors are not served as fresh; a non-forced call retries, while feature mount policies decide whether to auto-load.
- **Bounded memory:** stores may define `maxEntries`; eviction runs after inserting/updating an entry, skips loading entries and the entry being written, and removes the oldest completed entries first (Git/storage scans: 4; repository storage summaries: 12). Evicted keys notify subscribers and fall back to the empty snapshot.
- **React consumption:** `useSnapshot(store, key)` wraps `useSyncExternalStore`; `useSelectedSnapshot(store, selection)` first resolves the active key through a small `KeySelection` store and then subscribes to that key. This preserves feature unmount/remount behavior while allowing in-flight scans to continue updating the module store.
- **Persistence boundary:** snapshots are **in-memory only** and intentionally do not survive an app restart. Large/stale scan results and machine paths are not written to `localStorage`. Existing `coderlens.*` keys remain limited to roots, ignore lists, history, cleanup history, view preference, theme, and feature selection.
- **Feature ownership:** `git-explorer/services/scan-store.ts` owns the Git scan store; `storage-analyzer/services/snapshots.ts` owns the storage scan, repository storage, and global cache stores. Shared infrastructure provides mechanics only, not feature payload types.

`shared/lib/invalidation.ts` provides a tiny typed event bus for mutations that make cached snapshots untrustworthy:

| Event | Published by | Reactions |
| --- | --- | --- |
| `workspace-mutated` with `reason: "cleanup"`, `root`, `paths` | Storage workspace provider after successful `cleanup_artifacts` | Storage scan snapshots overlapping the root/paths are marked stale; overlapping repository storage entries are discarded; overlapping Git scan snapshots are marked stale so the next Git mount rescans. |
| `workspace-mutated` with `reason: "git-init"`, `root`, `paths` | Git Explorer after successful `init_git` | Overlapping Git scan snapshots are marked stale (the feature immediately starts a fresh scan); storage snapshots are unaffected because artifact classification does not depend on Git state. |
| `global-caches-mutated` | Cleanup Manager after successful `clean_global_cache` | The global cache snapshot is marked stale before an explicit forced reload. |

Invalidation defaults to **mark stale while retaining data** (`invalidate`); callers that must not show stale data use `{ discard: true }` (repository storage summaries). Overlap uses normalized `/` separators, trailing-slash trimming, and case-insensitive prefix matching; this is an invalidation heuristic only and is not used for cleanup safety decisions. Options changes (ignored folders, show-files) are handled naturally by the request key changing; no separate event is needed.

Git Explorer mount policy: `hasMatchingScan(root, options)` skips the mount auto-scan only when the active key matches and the snapshot exists and is not stale. Explicit **Rescan**, folder/history selection, and Git initialization always force a fresh scan; a cleanup- or init-invalidation makes the next mount rescan. Global caches auto-load on mount unless the snapshot is fresh under the 60-second TTL; **Refresh caches** forces a reload. Repository storage snapshots load on selection (deduplicated) and are discarded for affected paths on cleanup.

### Styling

Tailwind CSS v4 with shadcn-style CSS variables (zinc palette), class-based dark mode (`@custom-variant dark`), `tw-animate-css`, custom `scrollbar-thin` utility, and Radix primitives for dialog, select, switch, slot, and tooltip. Sonner provides toasts from the shell-level `Toaster`.

## Architectural decisions

- **System Git CLI** for accurate worktree/bare/unborn/status detection, with `GIT_OPTIONAL_LOCKS=0` and `LC_ALL=C`.
- **Project-context marker accumulation** for storage detection keeps scans fast and avoids false positives on generic folder names without reading every manifest at each node. Markers now cover Bazel, CMake/Conan, Terraform, Dart/Flutter, and SwiftPM in addition to the original ecosystems.
- **Pluggable detector registry** (`Detector` trait + static slice) keeps each ecosystem's rules isolated while sharing traversal, measurement, and progress.
- **Lazy feature chunks:** Storage Analyzer and Cleanup Manager are loaded with `React.lazy`; a lightweight `storage-analyzer/public.ts` entry prevents the main chunk from eagerly including the analyzer page through shared provider/hook imports.
- **Shared snapshot engine, feature-owned stores:** async data caches share keyed storage, TTL/dedupe/staleness mechanics, and React subscriptions in `shared/`, while each feature owns its request keys, loaders, progress listeners, and invalidation policy. This keeps scan results alive across feature unmounts without a monolithic application store or a unified backend traversal.
- **Typed invalidation instead of cross-feature imports:** features publish path-scoped workspace mutation events (`cleanup`, `git-init`) or global cache mutation events; consuming feature stores react locally. This avoids circular imports and prevents cleanup and Git init from leaving stale cached data behind.
- **Snapshots are memory-only:** scan/cache snapshots are never written to `localStorage`; only small user preferences and history are persisted.
- **Dry-run parity:** preview cleanup reuses the exact cleanup service with a `dry_run` flag, so validation and overlap rules cannot drift from actual deletion behavior.
- **Independent scan cancellation tokens** let Git Explorer and Storage Analyzer run concurrently without cancelling each other, while still enforcing one active scan per feature.
- **Single source of truth for cleanup classification:** cleanup manager reuses the analyzer's detector registry through a public bridge rather than duplicating artifact rules.
- **Permanent deletion only:** cleanup bypasses the Recycle Bin; every confirmation lists exact paths and requires explicit acknowledgement.
- **Allowlisted tool commands only** for global cache cleanup; manual-only caches display instructions, and no shell command ever contains a discovered or user-supplied path.
- **Progress throttling and partial results** keep the UI responsive during large scans.
- **Typed IPC:** Rust models mirror TypeScript feature types with camelCase serialization; thin wrappers isolate `invoke` calls.
- **Cross-platform OS launch layer:** `shared/system/mod.rs` selects Explorer/PowerShell/cmd VS Code on Windows, Finder/Terminal on macOS, and `xdg-open`/`code`/`gnome-terminal`/`konsole`/`xfce4-terminal` on Linux. Scanners and cleanup safety use platform-neutral `std::fs` checks with `cfg`-guarded tests. Release packaging currently targets Windows and Linux.
- **`cargo-platform` pinned to 0.3.3** because newer 0.3.5 requires Rust 1.97 while the local toolchain is Rust 1.96.1; CI runs Cargo with `--locked` so the pin is retained.
- **No frontend test framework:** pure helpers remain small and type-checked; backend logic with parsing/classification/safety complexity has unit tests.

## Build and release pipeline

`.github/workflows/release.yml` is the release entry point. It runs on `v*` tag pushes and on manual `workflow_dispatch`:

| Job | Runner | Output |
| --- | --- | --- |
| `build` (Windows) | `windows-latest` | `coderlens-desktop.exe`, MSI installer, NSIS setup executable |
| `build` (Linux) | `ubuntu-22.04` | `.deb` package, `.AppImage` |
| `cli` | `ubuntu-22.04` | `coderlens-cli-linux-x64.tar.gz` (headless `coderlens` binary + README) |
| `release` | `ubuntu-latest` | Downloads all artifact sets, generates `SHA256SUMS.txt`, and creates one draft GitHub Release with install/safety notes |

The two desktop `build` jobs run the same verification gate: Node 24 with `npm ci`, typecheck, ESLint, `cargo fmt --check`, `cargo clippy --all-targets --locked -D warnings`, and backend tests. On tag builds, an additional check requires the tag (`vX.Y.Z`) to match `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `crates/coderlens-core/Cargo.toml`, and `crates/coderlens-cli/Cargo.toml`. The Linux desktop job installs Tauri's WebKitGTK/GTK development prerequisites and sets `APPIMAGE_EXTRACT_AND_RUN=1` for FUSE-free AppImage bundling. The separate `cli` job installs no desktop libraries: it runs `coderlens-cli` formatting/Clippy/tests, verifies its dependency tree and `ldd` output contain no Tauri/GTK/WebKit libraries, performs a no-display JSON smoke scan, and packages the tarball. Artifacts are uploaded per platform/job; on tags the `release` job creates a single draft release for manual review. `workflow_dispatch` runs the build and CLI jobs and uploads workflow artifacts without creating a release. The workflow uses `GITHUB_TOKEN` with job-scoped `contents: write`, and builds are currently unsigned.

## Remaining architectural limitations

- Git Explorer and Storage Analyzer each implement their own traversal loops because their traversal policies differ (Git stops at ignored directories and skips bare repo contents; Storage measures artifact subtrees and does not follow links). A shared low-level walker could reduce duplication later.
- No Recycle Bin/quarantine integration; deletion is permanent. See [TODO.md](../TODO.md).
- Global cache detection covers common tools only and relies on installed CLI paths or standard environment locations; Yarn, Poetry, Cargo, Gradle, and RubyGems remain manual cleanup.
- Global cache sizes are measured on demand and cached for 60 seconds in the shared snapshot store; they can become stale until refreshed or invalidated.
- Scan snapshots are not persisted across app restarts; restarting rescans as before. Persisting snapshots to disk would require schema versioning and filesystem-change validation and is intentionally out of scope.
- Page-local view state (filters, sort, expanded rows, selection, open details) still resets when switching tabs; only async scan/cache data uses the snapshot engine.
- Invalidation is conservative and path-overlap based; it does not detect external filesystem changes made outside Coderlens. A path-keyed workspace metadata registry for cross-feature enrichment is possible later but not implemented.
- Manual command registration in `lib.rs` is deliberate for clarity; new modules add one line per command there.
- No frontend automated tests yet; adding Vitest for pure helpers (`tree.ts`, `git-remote.ts`, `storage.ts`, `snapshot-store.ts`, `invalidation.ts`) is optional future work.
- Linux bundles are built and backend-tested in CI, but desktop integration (`xdg-open`, terminal emulators, global cache discovery) is not automatically smoke-tested. The headless CLI is smoke-tested in CI without a display, but is packaged only as a glibc x86_64 tarball; static/musl builds and Debian packaging remain future work. macOS launch branches exist, but macOS packaging is not configured.
