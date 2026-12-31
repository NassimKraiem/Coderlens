# GitTracker

GitTracker is a Tauri v2 desktop application for exploring source workspaces. It scans a directory tree to show where Git repositories live, analyzes development artifacts and large regenerable folders, and provides a guarded cleanup workflow for reclaiming disk space.

## Features

### Git Explorer

- Recursive directory scan with live progress, cancellation, and partial results when cancelled.
- Per-directory classification: repository, nested repository, inside another repository, not a repository, ignored, error.
- Repository inspection via the system `git` CLI: branch / detached HEAD / unborn branch, dirty working-tree counts, bare repositories, linked worktrees, remotes, and last commit.
- Expandable tree view with search, sort order, filter chips (repositories, non-Git, nested, dirty, no remote), and an optional flat list view when filtering or searching.
- Folder rows show a compact repository count badge when repositories exist anywhere in their subfolders.
- Dashboard with totals: directories, repositories, nested repositories, non-Git directories, ignored directories, errors, and duration.
- Details panel (desktop side panel or slide-over) with path copy, open in Explorer / VS Code / Terminal, remote links for GitHub and GitLab, and "Initialize Git repository…" for non-repository directories.
- Repository details include a cached storage summary (artifact count, total size, top artifacts) with an **Open in Storage Analyzer** action.
- Configurable ignore list: built-in defaults plus user-added folder names, applied case-insensitively.
- Optional file display (`includeFiles` scan option).

### Storage Analyzer

- Scans a workspace without following symlinks or junctions and reports total artifact bytes, measured files, ignored directories, and unreadable paths.
- Detects regenerable development artifacts across JavaScript/TypeScript, Python, Rust, Go, .NET, Java/Kotlin, Unity, Unreal Engine, mobile (Expo/Metro, Xcode, CocoaPods, Flutter/Dart), Bazel, CMake/Conan, Terraform, SwiftPM, and general OS/project caches.
- Uses project marker context (`package.json`, lockfiles, `Cargo.toml`, `go.mod`, `*.csproj`, Gradle/Maven files, Unity/Xcode/Unreal markers) so generic names such as `build`, `target`, and `bin` are not misclassified.
- Each artifact reports ecosystem, category, safety level, confidence, file count, size, exact path, detection reason, and detector ID.
- Explorer UI with search, ecosystem/category/safety filters, sorting, flat list and hierarchical tree views, desktop details panel, and mobile slide-overs.
- Selection workflow distinguishes **Safe to regenerate**, **Potentially removable**, **Requires caution**, and **Do not remove** (cleanup disabled).
- Rescan, cancellation, additional excluded folder names, and per-project context. Detected artifact subtrees are measured once and not scanned recursively.

### Cleanup Manager

- Shows the current selection with sizes, safety badges, detection reasons, and caution callouts.
- Dry-run **Preview cleanup** dialog that revalidates every selected path with the same safety checks as deletion and reports what would be removed or skipped without touching disk.
- Permanent-delete confirmation dialog listing every exact path, requiring an explicit acknowledgement switch.
- Backend revalidation of every candidate against the same detector registry and filesystem safety checks immediately before deletion.
- Rejects the scanned root, paths outside the root, `.git` metadata, symlink/junction components, non-artifacts, `doNotRecommend` items, duplicates, and nested/overlapping selections.
- Progress events and a per-item result report (removed, failed, skipped with reason), plus a locally persisted history of recent cleanups.
- Global developer cache discovery and cleanup for npm, pnpm, Yarn, Bun, pip, uv, Poetry, Go, NuGet, Cargo, Gradle, Composer, and RubyGems. Caches are checked automatically when Cleanup Manager opens (with a short-lived snapshot and timestamp), and automatic cleanup runs only hardcoded allowlisted tool commands; manual-only caches are never deleted by GitTracker.
- Permanent deletion does not use the Recycle Bin; this is stated in the UI and tracked in [TODO.md](TODO.md).

### Application shell

- Feature navigation between Git Explorer, Storage Analyzer, and Cleanup Manager; the active feature is persisted.
- Light/dark theme, persisted preferences, and shared tooltip/toast infrastructure.
- Cross-platform architecture (Windows, macOS, Linux) with platform-specific open actions; primary target is Windows.

## Requirements

- Node.js 20.19+ (verified with v24.13.0)
- Rust 1.96.1 (verified) with Cargo
- Git installed and on `PATH` (verified with 2.46.0.windows.1)
- WebView2 runtime on Windows (preinstalled on current Windows 10/11)

## Getting started

```powershell
npm install
npm run tauri dev
```

Production build:

```powershell
npm run tauri build
```

Debug build of the desktop app without installers (useful for quick verification):

```powershell
npm run build
cargo build --manifest-path src-tauri\Cargo.toml
```

> **Dependency pin:** `src-tauri/Cargo.lock` keeps `cargo-platform` at `0.3.3`. Newer `0.3.5` requires Rust 1.97, while this project is verified with Rust 1.96.1. If Cargo updates it, restore the pin with:
>
> ```powershell
> cargo update -p cargo-platform --precise 0.3.3 --manifest-path src-tauri\Cargo.toml
> ```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on port 1420 (used by Tauri). |
| `npm run build` | Type-check (`tsc -b`) and build the frontend into `dist/`. |
| `npm run preview` | Preview the built frontend (browser only; Tauri commands unavailable). |
| `npm run typecheck` | TypeScript project build without emitting output. |
| `npm run lint` | ESLint over the repository. |
| `npm run tauri` | Tauri CLI passthrough (`dev`, `build`, `icon`, …). |
| `cargo test --manifest-path src-tauri\Cargo.toml --lib` | Run backend unit tests. |
| `cargo clippy --manifest-path src-tauri\Cargo.toml --all-targets` | Lint the Rust backend. |

## Usage

### Git Explorer

1. Open **Git Explorer** and click **Choose folder** in the sidebar (or reuse a previous scan from history).
2. Watch progress in the dashboard; **Cancel** stops the scan and keeps the partial tree.
3. Browse the tree or filter/search for a flat directory list. Use filter chips to focus on repositories, non-Git directories, nested repositories, dirty repositories, or repositories without remotes.
4. Select a directory or file to inspect details and run actions:
   - **Explorer / Reveal** opens Windows Explorer at the folder or selects the file.
   - **VS Code** opens the path with `code --reuse-window`.
   - **Terminal** opens a new PowerShell window in the directory.
   - **Copy path** copies the path to the clipboard.
   - Remote links open GitHub/GitLab repository pages for recognized `github.com` / `gitlab.com` remote URLs (SSH and HTTPS forms).
   - **Initialize Git repository…** runs `git init` in a non-repository directory after confirmation (warns when the directory is nested inside an existing repository).
5. Manage ignored folder names in the sidebar; changes apply on the next scan.
6. In repository details, review the **Storage** section and use **Open in Storage Analyzer** to analyze that repository and select artifacts.

### Storage Analyzer

1. Open **Storage Analyzer** and choose a workspace folder, or arrive from a repository's **Open in Storage Analyzer** action.
2. Review totals and browse artifacts in list or tree view. Filter by search text, ecosystem, category, safety, or sort order.
3. Select artifacts individually or use **Select safe**. Items marked **Do not remove** cannot be selected.
4. Inspect a selected artifact for its safety explanation, confidence, detection reason, exact path, and Reveal / VS Code / Terminal actions.
5. Use the sidebar or top controls to change the workspace folder, rescan, or cancel. Add extra folder names to the **Excluded directories** list to skip them on future scans; changes take effect after a rescan.
6. Open **Cleanup Manager** to review the selection and confirm deletion.

### Cleanup Manager

1. Review the selected artifacts, estimated space, and any caution warnings.
2. Use **Select safe to regenerate** to queue only safe artifacts, or return to the Storage Analyzer to add/remove items.
3. Optionally click **Preview cleanup** to dry-run the exact selection and see which paths would be removed or skipped. Nothing is deleted during preview.
4. Click **Review & clean up…** (or **Continue to delete…** from the preview), read the exact path list, enable the acknowledgement switch, and confirm. Deletion is permanent and bypasses the Recycle Bin.
5. Review per-item removed / failed / skipped results and the locally stored cleanup history. Failed items stay selected for another attempt.
6. Global developer caches are checked automatically when the page opens and can be rechecked with **Refresh caches**. Only caches marked **Official tool command** offer cleaning; manual-only locations show instructions and are never modified by GitTracker.

## Storage keys

Preferences are stored in browser `localStorage` of the app webview:

- `gittracker.feature` – active feature (`"git"`, `"storage"`, or `"cleanup"`)
- `gittracker.root` – last scanned Git root path
- `gittracker.history` – up to 8 recent Git scans `{ path, scannedAt, repositories }`
- `gittracker.extraIgnored` – user-defined ignored folder names for Git scans
- `gittracker.showFiles` – whether Git scans include files
- `gittracker.theme` – `"light"` or `"dark"`
- `gittracker.storage.root` – last scanned storage workspace path
- `gittracker.storage.extraIgnored` – additional folder names skipped by storage scans
- `gittracker.storage.cleanupHistory` – up to 10 recent cleanup summaries
- `gittracker.storage.view` – storage explorer view (`"list"` or `"tree"`)

## Project structure

```
assets/                 app icon source
docs/                   architecture, Git detection, and storage detection documentation
src/                    React + TypeScript frontend
  app/                  application shell (App, AppHeader, feature navigation)
  shared/               reusable UI, hooks, utilities and system APIs
  features/
    git-explorer/       Git Explorer feature (components, hooks, services, types)
    storage-analyzer/   Storage Analyzer feature, workspace context, repository storage hook
    cleanup-manager/    Cleanup Manager feature (selection review, cleanup, global caches)
src-tauri/              Rust backend (Tauri v2)
  src/lib.rs            bootstrap and command registration
  src/app/              managed task state (independent Git and storage cancellation)
  src/shared/           reusable fs, process, progress and system helpers
  src/modules/
    git_explorer/       commands, service, models, git adapter, scanner
    storage_analyzer/   models, markers, detectors, scanner, global caches, service, commands
    cleanup_manager/    models, service, commands
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module details and data flow, [docs/GIT_DETECTION.md](docs/GIT_DETECTION.md) for Git classification rules, and [docs/STORAGE_DETECTION.md](docs/STORAGE_DETECTION.md) for artifact rules, cleanup safety, and global cache behavior.

## Tests and verification

- Backend unit tests cover Git probing/parsing, scanner classification, ignore handling, symlinks, URL validation, storage detection across ecosystems, artifact measurement, cancellation, global cache allowlisting, cleanup safety, and dry-run previews (`cargo test --lib`, 43 tests).
- Frontend checks: `npm run typecheck`, `npm run lint`, `npm run build`. Storage Analyzer and Cleanup Manager are lazy-loaded feature chunks.
- Frontend scan/cache snapshots are in-memory and shared across tab switches; cleanup, Git init, and global cache cleanup publish invalidation events so stale data is refreshed. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#frontend-snapshots-and-invalidation) for the snapshot and invalidation model.
- The debug desktop binary can be launched as a smoke check after a full build.
