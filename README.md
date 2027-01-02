# CoderLens

**A clearer view of your development workspace.**

CoderLens is a cross-platform desktop application for exploring source workspaces, finding Git repositories, identifying development artifacts, and safely reclaiming disk space. A headless Linux CLI (`coderlens`) exposes the same Git, storage, and cleanup engine for servers, containers, and SSH sessions.

It brings three tools together:

- **Git Explorer** — discover and inspect Git repositories across a workspace.
- **Storage Analyzer** — find development artifacts and see how much disk space they use.
- **Cleanup Manager** — review cleanup candidates and remove selected artifacts with safety checks.

> **Download:** Get the latest Windows or Linux desktop build and the Linux CLI tarball from [GitHub Releases](../../releases).

> [!WARNING]
> **Cleanup is permanent.** CoderLens does not use the Recycle Bin. Always use **Preview cleanup** and review the exact paths in the confirmation dialog before deleting anything.

---

## Features

### Git Explorer

Explore a workspace and understand where its Git repositories are.

- Recursively scan a directory with live progress, cancellation, and partial results.
- Classify directories as repositories, nested repositories, directories inside another repository, non-repositories, ignored directories, or errors.
- Inspect repository details using the system Git CLI, including:
  - Current branch, detached HEAD, and unborn branch states.
  - Working-tree change counts.
  - Bare repositories and linked worktrees.
  - Remotes and last commit.
- Browse an expandable directory tree or switch to a flat list when filtering or searching.
- Search and filter by repository status, nested repositories, dirty working trees, and missing remotes.
- Open paths in your file manager, VS Code, or a terminal; copy paths; and open recognized GitHub or GitLab remote links.
- Initialize a Git repository in a non-repository directory.
- Review a repository's storage summary and open it directly in Storage Analyzer.
- Configure additional directory names to ignore during scans.

### Storage Analyzer

Find development-related files and folders that may be taking up disk space.

- Scan a workspace without following symlinks or junctions.
- Detect regenerable development artifacts across JavaScript/TypeScript, Python, Rust, Go, .NET, Java/Kotlin, Unity, Unreal Engine, mobile development, build systems, and common project or operating-system caches.
- Use project markers and manifest files to reduce false positives for generic directory names such as `build`, `target`, and `bin`.
- See each detected artifact's ecosystem, category, safety level, confidence, file count, size, path, and detection reason.
- Browse results in a searchable, filterable list or hierarchical tree.
- Select artifacts according to their safety classification:
  - **Safe to regenerate**
  - **Potentially removable**
  - **Requires caution**
  - **Do not remove** — cleanup is disabled for these items.
- Rescan, cancel scans, and exclude additional directory names from future scans.

### Cleanup Manager

Review selected artifacts before removing them.

- Review selected paths, estimated space, safety classifications, and detection reasons.
- Preview a cleanup as a dry run. Preview revalidates the selected paths and reports what would be removed or skipped without deleting anything.
- Review the exact paths in a confirmation dialog and explicitly acknowledge the permanent deletion.
- Revalidate candidates immediately before deletion.
- Reject unsafe candidates, including paths outside the scanned root, the scanned root itself, `.git` metadata, symlink or junction components, non-artifacts, and overlapping selections.
- See per-item results and a locally stored history of recent cleanups.
- Discover global developer caches for tools including npm, pnpm, Yarn, Bun, pip, uv, Poetry, Go, NuGet, Cargo, Gradle, Composer, and RubyGems.
- Run automatic cleanup only for caches with allowlisted official-tool commands. Caches that require manual action are never deleted by CoderLens.

---

## Download and install

Download the latest release from [GitHub Releases](../../releases). Each release includes `SHA256SUMS.txt` so you can verify the downloaded files.

### Windows

Available packages:

- **NSIS installer:** `Coderlens_<version>_x64-setup.exe`
- **MSI installer:** `Coderlens_<version>_x64_en-US.msi`
- **Standalone executable:** `coderlens-desktop.exe` for portable use.

The standalone executable requires the WebView2 runtime. It is included with current Windows 10 and Windows 11 installations.

Release builds are currently unsigned, so Windows SmartScreen may display a warning.

### Linux

Available packages:

- **Debian/Ubuntu:** `.deb`
- **Portable:** `.AppImage` (make it executable with `chmod +x` before running).

Linux builds are produced by CI, but Linux desktop integration is newer and less tested than Windows. Desktop actions rely on `xdg-open`, `code` being available on `PATH`, and a supported terminal emulator (`gnome-terminal`, `konsole`, or `xfce4-terminal`).

### Linux CLI (headless)

Each release also includes `coderlens-cli-linux-x64.tar.gz` for servers, containers, and SSH sessions. The `coderlens` binary requires Git on `PATH` and does not require a graphical session, GTK, or WebKitGTK.

```bash
tar -xzf coderlens-cli-linux-x64.tar.gz
sudo install -m 0755 coderlens-cli-linux-x64/coderlens /usr/local/bin/coderlens
coderlens --version
```

Examples:

```bash
coderlens git scan /srv/project --json
coderlens storage scan /srv/project --json > scan.json
coderlens storage repo /srv/project
coderlens cleanup preview /srv/project --path /srv/project/target --path /srv/project/dist
coderlens cleanup apply /srv/project --path /srv/project/target --yes
coderlens caches list --json
coderlens caches clean npm-cache --yes
```

- `--ignore` and `--exclude` may be repeated; cleanup requires at least one explicit `--path`, and `apply` requires `--yes`.
- Global cache cleanup uses only allowlisted official tool commands; manual-only caches return their cleanup hint instead of running a command.
- JSON/text results go to stdout; progress and errors go to stderr.
- Exit codes: `0` success, `1` operational failure or `cleanup apply` items that failed, `2` invalid usage, `130` cancelled scan.
- The CLI uses the same cleanup safety validation as the desktop app; see the [CLI documentation](docs/CLI.md) and the [CLI README](crates/coderlens-cli/README.md).

**Cleanup is permanent.** Always run `coderlens cleanup preview` first, and pass only paths you intend to remove.

---

## Getting started

1. Launch CoderLens.
2. Choose a feature from the application navigation:
   - **Git Explorer** to find and inspect repositories.
   - **Storage Analyzer** to identify development artifacts.
   - **Cleanup Manager** to review and clean selected artifacts.
3. Choose a workspace folder when prompted.
4. Browse the results, use search and filters to narrow them down, and select an item to inspect its details.

### A typical cleanup workflow

1. Open **Storage Analyzer** and scan a workspace.
2. Review detected artifacts and their safety classifications.
3. Select the artifacts you want to consider removing. Items marked **Do not remove** cannot be selected.
4. Open **Cleanup Manager** and review the selected items and estimated space.
5. Select **Preview cleanup** to see what would be removed or skipped. This does not delete anything.
6. Choose **Review & clean up…**, inspect every exact path, enable the acknowledgement switch, and confirm.
7. Review the results and cleanup history.

**Remember:** deletion is permanent and bypasses the Recycle Bin. Do not proceed unless you understand and accept the paths being deleted.

---

## Requirements for building from source

- Node.js 20.19 or newer.
- Rust 1.96.1 with Cargo.
- Git installed and available on `PATH`.
- WebView2 runtime on Windows.

The project has been verified with Node.js 24.13.0, Rust 1.96.1, and Git 2.46.0.

Building only the headless CLI requires Rust and Git; Node.js, WebView2, and the desktop libraries below are needed only for the desktop application and its installers.

For Debian/Ubuntu, install the Tauri Linux prerequisites:

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl wget file \
  libwebkit2gtk-4.1-dev libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf
```

## Development

Install dependencies and start the Tauri development application:

```bash
npm install
npm run tauri dev
```

Build the production desktop application:

```bash
npm run tauri build
```

Useful project commands:

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 1420. |
| `npm run build` | Type-check and build the frontend into `dist/`. |
| `npm run preview` | Preview the frontend in a browser. Tauri commands are unavailable in this mode. |
| `npm run typecheck` | Run the TypeScript project build without emitting output. |
| `npm run lint` | Run ESLint. |
| `npm run tauri` | Run the Tauri CLI. |
| `cargo test --workspace --locked` | Run Rust workspace tests (desktop, core, and CLI). |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | Run Clippy on all Rust crates. |
| `cargo build -p coderlens-cli --release --locked` | Build the headless `coderlens` CLI. |

For architecture, detection rules, and implementation details, see the documentation links below.

---

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — application modules and data flow.
- [Git detection](docs/GIT_DETECTION.md) — Git directory classification and detection rules.
- [Storage detection](docs/STORAGE_DETECTION.md) — artifact detection rules, cleanup safety, and global cache behavior.
- [CLI](docs/CLI.md) — headless `coderlens` CLI, command surface, and packaging.
- [TODO](TODO.md) — known follow-up work.

---

## Platform support

CoderLens is built with Tauri v2 and is designed for Windows and Linux. Windows is currently the primary target. Linux packages are built by CI, but Linux desktop integration is newer and less tested. The release workflow also builds and packages the headless `coderlens` CLI as a Linux x64 tarball. macOS is not currently packaged.

---

## Contributing

Contributions, bug reports, and suggestions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

Before submitting a pull request, run the relevant checks:

```bash
npm run typecheck
npm run lint
npm run build
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

For changes involving artifact detection or cleanup, review the [storage detection and cleanup documentation](docs/STORAGE_DETECTION.md). Changes to cleanup behavior should preserve the existing safety checks and dry-run workflow.

When reporting a bug, include the steps to reproduce it, the expected behavior, and what happened instead. Avoid including private workspace paths or other sensitive information in public reports.

---

## License

This repository does not currently include a license. Until a license is added, do not assume that the code may be reused, modified, or redistributed.