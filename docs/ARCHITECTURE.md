# Architecture

GitTracker is split into a Rust backend (Tauri v2) that owns all filesystem and Git access, and a React frontend that renders scans and dispatches commands over Tauri IPC.

## High-level flow

1. The user picks a root folder (Tauri dialog plugin) or reuses the last scanned root from `localStorage`.
2. The frontend calls `scan_directory(root, options)`.
3. The backend runs the scan on a blocking worker thread, emitting throttled `scan-progress` events, and returns a serialized `ScanResult`.
4. The frontend stores the result in the `useScanner` hook, derives filtered/sorted views with pure helpers, and renders the dashboard, tree, and details panel.
5. Detail actions call backend commands (`open_in_*`, `init_git`, `open_url`). Initializing a repository triggers a rescan.

## Backend (`src-tauri/src`)

| Module | Responsibility |
| --- | --- |
| `models.rs` | Serializable models shared with the frontend: `DirKind`, `TreeEntry` (tagged by `type`), `DirectoryNode`, `FileNode`, `RepoInfo`, `RepoHead`, `WorktreeStatus`, `RemoteInfo`, `CommitInfo`, `ScanOptions`, `ScanResult`, `ScanStats`, `Progress`. |
| `git.rs` | Thin wrapper around the system `git` CLI: availability check, repository marker precheck, `rev-parse` probing, inside-repository detection, repository inspection (status, remotes, last commit), and `git init`. Runs Git with `GIT_OPTIONAL_LOCKS=0`, `LC_ALL=C`, and hidden console on Windows. |
| `scanner.rs` | Traversal and classification. Holds ignore rules (built-in defaults + additional names, case-insensitive), handles symlinks/junctions, accumulates stats, emits progress, checks cancellation, and builds the `DirectoryNode` tree. |
| `actions.rs` | `open_in_explorer`, `open_in_vscode`, `open_terminal`, `open_url`, `init_git` with platform-specific implementations and input validation for URLs. |
| `lib.rs` | Tauri command handlers, `ScanState` (cancellation token of the active scan), `scan-progress` throttling (80 ms), and app builder setup. |

### IPC commands

| Command | Arguments | Result |
| --- | --- | --- |
| `scan_directory` | `root: string`, `options: ScanOptions` | `ScanResult` |
| `cancel_scan` | none | `void` |
| `get_default_ignored_dirs` | none | `string[]` |
| `open_in_explorer` | `path: string` | `void` |
| `open_in_vscode` | `path: string` | `void` |
| `open_terminal` | `path: string` | `void` |
| `open_url` | `url: string` | `void` |
| `init_git` | `path: string` | `void` |

`ScanOptions` fields: `additionalIgnored: string[]`, `includeFiles: boolean` (both default to empty/false).

### Event

`scan-progress` payload:

```ts
{ scanned: number; repositories: number; currentPath: string }
```

Emitted from the scanner during traversal, throttled to at most one event per 80 ms.

### Concurrency and cancellation

- `ScanState` stores an `Arc<AtomicBool>` for the active scan in a `Mutex`.
- Starting a scan replaces the token and sets the previous one to `true`, so at most one scan is active.
- The scanner checks the flag periodically; when set, it returns a partial `ScanResult` with `cancelled: true`.
- The Rust scan executes inside `tauri::async_runtime::spawn_blocking` so the async command does not block the runtime.
- When a scan finishes, the state is cleared only if it is still the current token.

## Frontend (`src`)

### State and orchestration

- **`App.tsx`** owns application state:
  - persisted: `rootPath`, `history`, `extraIgnored`, `showFiles`, theme;
  - session: `filter`, `search`, `sort`, `expandedState` (keyed by scan root so a new root starts with only the root expanded), `selectedPath` (falls back to the root entry if it is no longer in the tree), sidebar/details slide-over visibility, and repository initialization dialog state.
- **`useScanner`** wraps `scanDirectory` + `cancelScan` + progress listener, exposing `result`, `status`, `error`, `progress`, `scanning`, `scan`, `cancel`. A newer scan supersedes an older one.
- **`useTheme`** / **`useLocalStorageState`** handle theme class toggling and JSON-persisted preferences.
- **`useEffect` startup behavior**: on mount the last root (if any) is scanned once (StrictMode-safe guard), and default ignored names are fetched for display in the sidebar.

### Rendering layout

- `AppHeader`: title, scan state summary, theme toggle, mobile sidebar button.
- Desktop left `aside` (visible ≥ `lg`): `Sidebar` with folder selection, include-files switch, ignore lists, and scan history. On smaller screens the same `Sidebar` is rendered inside a left `SlideOver`.
- Main column: `Dashboard` (stats cards, scan progress/status, retry/cancel) and `TreePanel` (toolbar with search, sort, filter chips; tree or flat list; empty/loading/error/no-match states; keyboard navigation).
- Desktop right `aside` (visible ≥ `xl`): `DetailsPanel`. On smaller screens details open in a right `SlideOver`; on wide screens selecting an item still sets the slide-over state, which is hidden by responsive CSS.
- `InitRepoDialog`: controlled dialog for `init_git` confirmation, including nested-repository warning.

### Pure helpers (`src/lib`)

| Module | Responsibility |
| --- | --- |
| `tree.ts` | Filter definitions, directory flattening for search/filter views, entry lookup, dirty check, filtering, counts, sorting (directories before files in tree mode). |
| `git-remote.ts` | Converts GitHub/GitLab remote URLs (HTTPS and scp-like SSH, `www.` stripped, `.git` suffix removed, GitLab subgroups supported) into web URLs plus provider name. |
| `format.ts` | Date/time formatting, relative time, basename, relative path. |
| `kinds.ts` | Visual metadata for each `DirKind` and legend items. |
| `clipboard.ts` | Clipboard write with fallback. |
| `tauri.ts` | Typed wrappers around `invoke`, dialog picker, and event listener. |
| `utils.ts` | `cn` class merge helper and `errorMessage`. |

### View behavior

- **Tree view** is used when the filter is "all" and search is empty; otherwise a **flat directory list** shows matching directories (including ignored/error nodes if they match the search text).
- Files appear only when the scan option `includeFiles` is enabled; files are always shown at the end of their directory's children and are sorted by name without mixing before directories.
- Filter chips: all, repositories, non-Git, nested, dirty, no remote.
- Tree and flat rows show a descendant repository count badge (computed from the scan tree by `countDescendantRepositories`) when a folder has repositories in its subfolders; directory details repeat the count as text.
- Selection is tracked by path and resolved against the current tree; the details panel never shows a stale entry from a previous scan.

### Styling

Tailwind CSS v4 with shadcn-style CSS variables (zinc palette), class-based dark mode (`@custom-variant dark`), `tw-animate-css`, custom `scrollbar-thin` utility, and Radix primitives for dialog, select, switch, slot, and tooltip. Sonner provides toast notifications.

## Design decisions

- **Use the system Git CLI** instead of reimplementing Git internals: accurate detection for worktrees, bare repos, unborn branches, and status counts, at the cost of requiring `git` on `PATH`.
- **Marker precheck before invoking Git**: only directories that contain a `.git` entry (or bare-repo markers `HEAD` + `objects`) trigger Git subprocesses, keeping scans fast. Directories under a detected repository receive `insideRepository` context without extra Git calls.
- **Ignore rules take precedence** over repository detection, and ignored directories are not descended into.
- **Bounded per-repository Git calls**: one probe plus status, remotes, and last commit (bare repositories use a lighter path).
- **Progress throttling and cancellation** keep the UI responsive on large trees, and returning partial results avoids losing work.
- **Typed IPC surface**: Rust models are mirrored in `src/types.ts` with camelCase serialization; thin wrappers in `src/lib/tauri.ts` are the only place invoking commands.
- **No frontend test framework**: pure helpers remain small and type-checked; backend logic that is difficult to verify visually has unit tests. Adding Vitest is optional future work.
- **`cargo-platform` pinned to 0.3.3** due to the Rust 1.96.1 toolchain available in this environment.
