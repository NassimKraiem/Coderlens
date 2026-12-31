# GitTracker

GitTracker is a Tauri v2 desktop application that scans a directory tree and shows where Git repositories live in it. It classifies every directory, summarizes repository state (branch, dirty files, remotes, last commit), and lets you open folders, editors, terminals, or remote URLs without leaving the app.

## Features

- Recursive directory scan with live progress, cancellation, and partial results when cancelled.
- Per-directory classification: repository, nested repository, inside another repository, not a repository, ignored, error.
- Repository inspection via the system `git` CLI: branch / detached HEAD / unborn branch, dirty working-tree counts, bare repositories, linked worktrees, remotes, and last commit.
- Expandable tree view with search, sort order, filter chips (repositories, non-Git, nested, dirty, no remote), and an optional flat list view when filtering or searching.
- Folder rows show a compact repository count badge when repositories exist anywhere in their subfolders, so collapsed/overview folders reveal where repositories live.
- Dashboard with totals: directories, repositories, nested repositories, non-Git directories, ignored directories, errors, and duration.
- Details panel (desktop side panel or slide-over) with path copy, open in Explorer / VS Code / Terminal, remote links for GitHub and GitLab, and "Initialize Git repository…" for non-repository directories.
- Configurable ignore list: built-in defaults plus user-added folder names, applied case-insensitively.
- Optional file display (`includeFiles` scan option).
- Light/dark theme, persisted preferences: last root, scan history (up to 8 entries), extra ignored folder names, show-files toggle, theme.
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

1. Click **Choose folder** in the sidebar and pick the directory you want to scan (or reuse a previous scan from history).
2. Watch progress in the dashboard; **Cancel** stops the scan and keeps the partial tree.
3. Browse the tree (or filter/search for a flat directory list). Use the filter chips to focus on repositories, non-Git directories, nested repositories, dirty repositories, or repositories without remotes.
4. Select a directory or file to inspect details and run actions:
   - **Explorer / Reveal** opens Windows Explorer at the folder or selects the file.
   - **VS Code** opens the path with `code --reuse-window`.
   - **Terminal** opens a new PowerShell window in the directory.
   - **Copy path** copies the path to the clipboard.
   - Remote links open GitHub/GitLab repository pages in the browser for recognized `github.com` / `gitlab.com` remote URLs (SSH and HTTPS forms).
   - **Initialize Git repository…** runs `git init` in a non-repository directory after confirmation (warns when the directory is nested inside an existing repository).
5. Manage ignored folder names in the sidebar; changes apply on the next scan.

## Storage keys

Preferences are stored in browser `localStorage` of the app webview:

- `gittracker.root` – last scanned root path
- `gittracker.history` – up to 8 recent scans `{ path, scannedAt, repositories }`
- `gittracker.extraIgnored` – user-defined ignored folder names
- `gittracker.showFiles` – whether scans include files
- `gittracker.theme` – `"light"` or `"dark"`

## Project structure

```
assets/                 app icon source
docs/                   architecture and Git detection documentation
src/                    React + TypeScript frontend
  app/                  application shell (App, AppHeader, providers)
  shared/               reusable UI, hooks, utilities and system APIs
  features/
    git-explorer/       Git Explorer feature (components, hooks, services, types)
    storage-analyzer/   reserved module placeholder
    cleanup-manager/    reserved module placeholder
src-tauri/              Rust backend (Tauri v2)
  src/lib.rs            bootstrap and command registration
  src/app/              managed task state (cancellation)
  src/shared/           reusable fs, process, progress and system helpers
  src/modules/
    git-explorer/       commands, service, models, git adapter, scanner
    storage-analyzer/   reserved module placeholder
    cleanup-manager/    reserved module placeholder
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module details and data flow, and [docs/GIT_DETECTION.md](docs/GIT_DETECTION.md) for classification rules and edge cases.

## Tests and verification

- Backend unit tests cover Git probing/parsing, scanner classification, ignore handling, symlinks, and URL validation (`cargo test --lib`).
- Frontend checks: `npm run typecheck`, `npm run lint`, `npm run build`.
- The debug desktop binary was launched as a smoke check after a full build.
