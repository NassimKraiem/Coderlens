# Headless CLI (`coderlens`)

`coderlens` is a headless CLI for CoderLens that reuses the same Git detection, storage analysis, and cleanup safety engine as the desktop app. It has no Tauri, GTK, WebKitGTK, or frontend dependencies, so it works on servers, containers, and SSH sessions without a graphical session.

Git must be available on `PATH` for `git scan`. Global cache discovery and cleanup invoke official tool commands available on `PATH`. Release packages target x86_64 Linux (glibc).

## Installation

Download `coderlens-cli-linux-x64.tar.gz` from the latest GitHub release. The archive contains the `coderlens` binary and [`crates/coderlens-cli/README.md`](../crates/coderlens-cli/README.md):

```bash
tar -xzf coderlens-cli-linux-x64.tar.gz
sudo install -m 0755 coderlens-cli-linux-x64/coderlens /usr/local/bin/coderlens
coderlens --version
```

Build from source:

```bash
cargo build -p coderlens-cli --release --locked
```

The binary is written to `target/release/coderlens` (`coderlens.exe` on Windows).

## Commands

```text
coderlens git scan <PATH> [--json] [--ignore <NAME>]...
coderlens storage scan <PATH> [--json] [--exclude <NAME>]...
coderlens storage repo <PATH> [--json]
coderlens cleanup preview <ROOT> --path <ARTIFACT_PATH>... [--json]
coderlens cleanup apply <ROOT> --path <ARTIFACT_PATH>... --yes [--json]
coderlens caches list [--json]
coderlens caches clean <ID> --yes [--json]
```

| Command | Behavior |
| --- | --- |
| `git scan` | Classifies a directory tree by Git repository membership with the same metadata aggregation as Git Explorer. `--ignore` adds repeatable directory names to skip. |
| `storage scan` | Runs the Storage Analyzer detector registry, project-marker accumulation, exclusions, and safety classification over a workspace. `--exclude` adds repeatable directory names to skip. |
| `storage repo` | Analyzes one repository directory without a workspace-wide scan. |
| `cleanup preview` | Non-destructively revalidates explicitly selected artifact paths, exactly like desktop cleanup preview. |
| `cleanup apply` | Deletes explicitly selected artifact paths after the same pre-deletion revalidation as the desktop app. Requires `--yes`. |
| `caches list` | Lists discovered global developer caches, sizes, ecosystems, cleanup kinds, and cleanup hints with the same catalog as Cleanup Manager. |
| `caches clean` | Runs the allowlisted official cleanup command for one cache ID from `caches list`. Requires `--yes`; manual-only caches return their cleanup hint as an operational error. |

Cleanup accepts only explicitly supplied `--path` values and requires at least one. There is no implicit "delete every detected artifact" flag; always review a `cleanup preview` before applying.

### Examples

```bash
# Discover repositories and emit machine-readable output.
coderlens git scan /srv/project --json

# Analyze artifacts and save JSON for automation.
coderlens storage scan /srv/project --json > scan.json

# Analyze a single repository.
coderlens storage repo /srv/project

# Preview selected cleanup paths without deleting anything.
coderlens cleanup preview /srv/project \
  --path /srv/project/target \
  --path /srv/project/dist

# Apply a vetted cleanup selection.
coderlens cleanup apply /srv/project --path /srv/project/target --yes

# List global developer caches, including manual-only caches and hints.
coderlens caches list --json

# Run the official cleanup command for one cache ID.
coderlens caches clean npm-cache --yes
```

## Output and exit codes

- JSON or text results are written to stdout; progress and diagnostics go to stderr, so `--json` output can be piped safely.
- JSON output mirrors the core Rust model structures (`camelCase` field names) used by the desktop backend.
- Progress updates are throttled by `coderlens-core` using the same policy as the desktop app.
- Ctrl-C sets the core cancellation token. A cancelled scan still prints its partial result and exits with code `130`.

| Exit code | Meaning |
| --- | --- |
| `0` | Command completed and, for `cleanup apply`, every item succeeded or was intentionally skipped. |
| `1` | Operational failure, such as an inaccessible root, unknown or manual-only global cache clean, a failed core operation, or one or more failed items during `cleanup apply`. The `cleanup apply` result is still emitted before the command exits with code `1`. |
| `2` | Invalid usage or arguments, including `cleanup apply` or `caches clean` without `--yes`. |
| `130` | Scan cancelled by Ctrl-C; partial results are still emitted. |

## Cleanup safety

The CLI calls `coderlens-core` directly and never reimplements validation rules. Cleanup preview and apply therefore enforce the same guarantees as the desktop app:

- Preview is always a dry run and never deletes files.
- Apply requires both the `apply` command and an explicit `--yes` flag.
- Candidates are revalidated immediately before deletion.
- Paths outside the scanned root, the root itself, `.git` metadata, symlinks or junctions, non-artifacts, and duplicate or overlapping selections are rejected.
- Cleanup is permanent and bypasses the Recycle Bin.

Global cache cleanup is separate from workspace artifact cleanup. `caches clean` resolves an ID only from `coderlens-core`'s hardcoded catalog and executes only the catalog's fixed official command arguments; discovered or user-supplied paths are never passed to a command. Manual-only caches are never modified and return their cleanup hint instead.

## Architecture

```text
Cargo.toml                  # workspace manifest and shared dependency versions
crates/
  coderlens-core/           # pure Rust: models, detection, scanners, cleanup safety/service, progress helpers
  coderlens-cli/            # clap binary; calls coderlens-core only
src-tauri/                  # desktop app; thin Tauri command/event adapters over coderlens-core
```

- **Separate crates:** Keeping the CLI separate from the Tauri binary avoids linking GTK and WebKitGTK and keeps the headless binary small. Keeping detection and cleanup rules in `coderlens-core` prevents behavior drift between desktop and CLI.
- **Executable naming:** `coderlens` is the CLI binary; the desktop executable is `coderlens-desktop` (configured by `mainBinaryName` in `src-tauri/tauri.conf.json` and an explicit `[[bin]]` target). Product branding and installer filenames remain `Coderlens` / `Coderlens_<version>_*`.
- **Core APIs:** scanners accept `Arc<AtomicBool>` cancellation tokens and progress callbacks; Tauri state and event emission stay in `src-tauri`, while throttling and models stay in `coderlens-core`.
- **Dependencies:** the CLI uses `clap` for parsing, `serde`/`serde_json` for output, `ctrlc` for cancellation, and `tempfile` for tests. Its dependency tree contains no Tauri, GTK, WebKit, wry, or tao crates.

## Release and CI packaging

`.github/workflows/release.yml` builds the CLI in a dedicated `cli` job on `ubuntu-22.04` without installing desktop libraries:

1. Runs `cargo fmt --all --check`, CLI Clippy with `-D warnings`, and `cargo test -p coderlens-cli --locked`.
2. Verifies the CLI dependency tree excludes Tauri/GUI libraries.
3. Builds `cargo build -p coderlens-cli --release --locked` and checks `ldd` for GTK/WebKit/JavaScriptCore/libsoup linkage.
4. Runs a no-display smoke scan with `DISPLAY` and `WAYLAND_DISPLAY` unset and validates its JSON output.
5. Packages `coderlens-cli-linux-x64.tar.gz` containing the `coderlens` binary, `README.md`, and `LICENSE` if present, then uploads it as `coderlens-cli-linux`.

On version tags, the release job downloads the Windows, Linux desktop, and CLI artifacts, generates `SHA256SUMS.txt`, and creates one draft GitHub Release with install and CLI quick-start notes. Desktop installers are unchanged. The tag check requires `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `crates/coderlens-core/Cargo.toml`, and `crates/coderlens-cli/Cargo.toml` to share the same version.

Manual `workflow_dispatch` runs build and upload workflow artifacts without creating a release.

## Development checks

```bash
cargo fmt --all --check
cargo clippy -p coderlens-cli --all-targets --locked -- -D warnings
cargo test -p coderlens-cli --locked
cargo build -p coderlens-cli --release --locked
```

## Future work

- Debian packaging or static/musl builds if demand exists; the current release asset is a glibc x86_64 tarball.
- An automated end-to-end OS-signal Ctrl-C subprocess test; cancellation is covered by core scanner tests, a pre-cancelled token CLI unit test, and a deterministic mid-scan CLI test that cancels when progress is written.
