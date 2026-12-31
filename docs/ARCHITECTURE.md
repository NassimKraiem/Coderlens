# Architecture

GitTracker is a modular monolith: a Rust backend (Tauri v2) owns filesystem, Git and OS integration; a React frontend renders feature modules inside an application shell. The current implemented feature is **Git Explorer**; the structure reserves boundaries for **Storage Analyzer** and **Cleanup Manager** without implementing them.

## High-level flow

1. The user picks a root folder (Tauri dialog plugin) or reuses the last scanned root from `localStorage`.
2. The frontend calls `scan_directory(root, options)`.
3. The backend runs the scan on a blocking worker thread, emitting throttled `scan-progress` events, and returns a serialized `ScanResult`.
4. The frontend stores the result in the feature's `useScanner` hook, derives filtered/sorted views with pure helpers, and renders the dashboard, tree, and details panel.
5. Detail actions call backend commands (`open_in_*`, `init_git`, `open_url`). Initializing a repository triggers a rescan.

## Backend (`src-tauri/src`)

```
main.rs                      native entry point
lib.rs                       app bootstrap: plugins, managed state, command registration
app/
  state.rs                   TaskState: active-task cancellation registry
shared/
  fs.rs                      path resolution, existing_path, symlink target helper
  process.rs                 hidden process configuration, failure_message, check_launch
  progress.rs                Throttle for progress-style emissions
  system/
    mod.rs                   OS launch service (file manager, VS Code, terminal, URL)
    commands.rs              thin Tauri commands for system actions
modules/
  git_explorer/
    mod.rs                   public module declaration
    commands.rs              thin Tauri commands (scan/cancel/ignored/init)
    service.rs               scan orchestration, progress throttling, git init
    scanner.rs               traversal, classification, ignore rules, stats, tests
    git.rs                   Git CLI adapter, detection/inspection parsing, tests
    models.rs                serialized Git Explorer models
  storage_analyzer/mod.rs    reserved placeholder (no functionality yet)
  cleanup_manager/mod.rs     reserved placeholder (no functionality yet)
```

### Layer responsibilities

| Layer | Owns | Must not contain |
| --- | --- | --- |
| `lib.rs` | Plugins, managed state, command registration | Business logic, scanner code, OS launching |
| `app::state` | Active task cancellation token lifecycle | Feature-specific scan logic |
| `shared::fs` | Path resolution and filesystem predicates | Git classification or feature policy |
| `shared::process` | Process configuration and output parsing helpers | Git-specific arguments or feature commands |
| `shared::progress` | Generic emission throttling | Progress payloads or event names |
| `shared::system` | OS launch service and thin IPC wrappers for open actions | Git repository logic |
| `modules::git_explorer::commands` | Tauri command adapters with the existing public names | Business logic |
| `modules::git_explorer::service` | Scan orchestration, cancellation integration, progress emission, init delegation | Tauri command registration, OS launch implementation |
| `modules::git_explorer::scanner` | Directory traversal/classification, ignore rules, stats, tree building | Tauri commands, process configuration |
| `modules::git_explorer::git` | Git CLI invocation, repository detection, status/remote/commit parsing | Traversal, stats, commands |

`lib.rs` is the only place that registers commands. `modules::git_explorer::mod` exports only `commands`; internals (`git`, `scanner`, `models`, `service`) stay private to the module. Shared infrastructure is reusable without importing Git Explorer internals.

### IPC commands (unchanged contract)

| Command | Arguments | Result | Registered from |
| --- | --- | --- | --- |
| `scan_directory` | `root: string`, `options: ScanOptions` | `ScanResult` | `modules::git_explorer::commands` |
| `cancel_scan` | none | `void` | `modules::git_explorer::commands` |
| `get_default_ignored_dirs` | none | `string[]` | `modules::git_explorer::commands` |
| `open_in_explorer` | `path: string` | `void` | `shared::system::commands` |
| `open_in_vscode` | `path: string` | `void` | `shared::system::commands` |
| `open_terminal` | `path: string` | `void` | `shared::system::commands` |
| `open_url` | `url: string` | `void` | `shared::system::commands` |
| `init_git` | `path: string` | `void` | `modules::git_explorer::commands` |

`ScanOptions` fields: `additionalIgnored: string[]`, `includeFiles: boolean` (both default to empty/false).

### Event

`scan-progress` payload (Git Explorer contract):

```ts
{ scanned: number; repositories: number; currentPath: string }
```

Emitted by the Git Explorer service during traversal, throttled to at most one event per 80 ms using `shared::progress::Throttle`.

### Concurrency and cancellation

- `app::state::TaskState` stores an `Arc<AtomicBool>` for the active task behind a `Mutex`, managed by Tauri.
- `service::scan` calls `TaskState::begin()`, which replaces the token and cancels the previous one, so at most one scan runs at a time.
- The scanner checks the token periodically; when cancelled it returns a partial `ScanResult` with `cancelled: true`.
- The scan runs inside `tauri::async_runtime::spawn_blocking`, so the async command does not block the runtime.
- `TaskState::finish(&token)` clears the registration only when it still points to the finished scan.

### Extending the backend

- **New detector (Storage Analyzer):** detectors live inside `modules/storage_analyzer`, registered by a module-internal registry so adding an ecosystem detector does not modify unrelated modules. Reuse `shared::fs`, `shared::process`, `shared::progress`, and `TaskState`; define the analyzer's own progress payload/event name instead of reusing Git Explorer's `scan-progress` contract.
- **New commands:** add thin command handlers in the owning module, delegate to its service, and register them in `lib.rs`. Do not add business logic to `lib.rs`.
- **Shared code:** promote an item to `shared` only when at least two modules need it; avoid feature imports across modules (cleanup manager should call storage analyzer's public interface, not its internals).

## Frontend (`src`)

```
main.tsx                     React entry point
app/
  App.tsx                    shell: providers, theme, header, active feature slot, toaster
  AppHeader.tsx              top bar and mobile sidebar trigger
shared/
  api/system.ts              Tauri wrappers: open-in commands, folder picker
  components/
    SlideOver.tsx            shared slide-over panel (responsive layout primitive)
    ui/                      shadcn-style primitives
  hooks/
    useLocalStorageState.ts  JSON-persisted state hook
    useTheme.ts              theme persistence and DOM class toggling
  lib/
    clipboard.ts             clipboard write with fallback
    format.ts                date/time/path formatting
    utils.ts                 cn helper and errorMessage
features/
  git-explorer/
    index.ts                 explicit public interface (GitExplorerPage + props)
    GitExplorerPage.tsx      feature composition + feature state orchestration
    components/              Dashboard, TreePanel, DetailsPanel, Sidebar, dialogs, badges, icons
    hooks/useScanner.ts      scan lifecycle, progress subscription, cancel
    services/api.ts          Git Explorer Tauri wrappers + scan-progress listener
    lib/                     tree filters/counts/sorting, kinds metadata, remote URL parsing
    types.ts                 Git Explorer data/contract types
  storage-analyzer/index.ts  reserved placeholder (no functionality yet)
  cleanup-manager/index.ts   reserved placeholder (no functionality yet)
```

### Frontend boundaries

- **Application shell (`app/`)**: theme, `TooltipProvider`, `AppHeader`, global `Toaster`, and the active feature slot. It owns only shell-level UI state (currently the mobile sidebar drawer flag) and passes it to the feature through explicit props (`GitExplorerPageProps`). Adding feature navigation means switching the rendered feature page in `App.tsx`; features do not import each other.
- **Feature (`features/git-explorer/`)**: owns all Git Explorer state (root path, history, ignore lists, filters, expansion, selection, dialogs) and layout. External code imports only from `@/features/git-explorer` (`index.ts`); components, hooks and helpers are internal.
- **Shared frontend infrastructure (`shared/`)**: reusable UI primitives, `SlideOver`, general hooks, formatting/clipboard utilities, and system APIs. Items used by only one feature stay inside that feature (e.g. `tree.ts`, `git-remote.ts`, `kinds.ts`).
- **Backend communication (`services/api.ts`, `shared/api/system.ts`)**: the only place invoking Tauri commands; typed wrappers mirror Rust models.

### Feature state (Git Explorer)

- Persisted preferences: `rootPath`, `history`, `extraIgnored`, `showFiles`; theme is shell-level. Storage keys remain `gittracker.root`, `gittracker.history`, `gittracker.extraIgnored`, `gittracker.showFiles`, `gittracker.theme`.
- Session state: `filter`, `search`, `sort`, `expandedState` (keyed by scan root so a new root starts with only the root expanded), `selectedPath` (falls back to the root entry if no longer present), right-hand details slide-over, and repository-initialization dialog state.
- On mount the last root is scanned once (StrictMode-safe guard) and default ignored names are fetched for display.

### Rendering layout and view behavior

- `AppHeader` is rendered by the shell; everything below it is provided by `GitExplorerPage`.
- Desktop left aside (≥ `lg`): feature `Sidebar` with folder selection, include-files switch, ignore lists, and scan history; on smaller screens the same sidebar renders inside a shared left `SlideOver` controlled by the shell.
- Main column: `Dashboard` (stats cards, progress/status, retry/cancel) and `TreePanel` (search, sort, filter chips; tree or flat list; empty/loading/error/no-match states; keyboard navigation).
- Desktop right aside (≥ `xl`): `DetailsPanel`; smaller screens use a right `SlideOver`.
- Tree view is used when filter is "all" and search is empty; otherwise a flat directory list shows matching directories. Files appear only when `includeFiles` is enabled and sort after directories.
- Filter chips: all, repositories, non-Git, nested, dirty, no remote. Folder rows show a descendant repository count badge computed by `countDescendantRepositories`; directory details repeat the count.

### Styling

Tailwind CSS v4 with shadcn-style CSS variables (zinc palette), class-based dark mode (`@custom-variant dark`), `tw-animate-css`, custom `scrollbar-thin` utility, and Radix primitives for dialog, select, switch, slot, and tooltip. Sonner provides toasts from the shell-level `Toaster`.

## Reusable infrastructure identified

- **Backend:** `shared::fs` (path resolution/metadata), `shared::process` (hidden process config, failure parsing, launch check), `shared::progress::Throttle`, `app::state::TaskState` (cancellation), `shared::system` (OS launching). The Git Explorer scanner uses these where applicable; Storage Analyzer/Cleanup Manager should reuse them rather than reimplementing process or progress plumbing.
- **Frontend:** `shared/components/ui`, `shared/components/SlideOver`, `shared/hooks/useTheme`, `shared/hooks/useLocalStorageState`, `shared/lib/format`, `shared/lib/clipboard`, `shared/lib/utils`, `shared/api/system.ts`.

## Architectural decisions

- **System Git CLI** for accurate worktree/bare/unborn/status detection, with `GIT_OPTIONAL_LOCKS=0` and `LC_ALL=C`.
- **Marker precheck before Git calls** keeps scans fast; ignored directories are not descended.
- **Bounded per-repository Git calls**: one probe plus status, remotes, and last commit.
- **Progress throttling and cancellation** keep the UI responsive and return partial results.
- **Typed IPC**: Rust models are mirrored in `features/git-explorer/types.ts` with camelCase serialization; thin wrappers isolate `invoke` calls.
- **Minimal abstractions**: only genuinely reusable items live in `shared`; feature-specific concepts remain inside `features/git-explorer`.
- **`cargo-platform` pinned to 0.3.3** due to the Rust 1.96.1 toolchain in this environment.
- **No frontend test framework**: pure helpers remain small and type-checked; backend logic with parsing/classification complexity has unit tests.

## Remaining architectural limitations

- Traversal/classification is still feature-specific in `modules::git_explorer::scanner`; `shared::fs` provides low-level helpers only. When Storage Analyzer needs full-tree traversal (including ignored directories and sizes), extract a shared walker rather than duplicating traversal logic.
- `TaskState` tracks a single active task globally. Future features that run scans concurrently need per-feature tokens or keyed task tracking (the current single-scan behavior is intentional for Git Explorer).
- Manual command registration in `lib.rs` is deliberate for clarity; new modules add one line per command there.
- The shell has a single feature slot; feature navigation UI will be added when a second feature ships.
- No frontend automated tests yet; adding Vitest for pure helpers (`tree.ts`, `git-remote.ts`) is optional future work.
