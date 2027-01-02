# Linux CLI Mode Plan

Status: **Phases 1-4 implemented; Phase 5 planned.**

## Goal

Add a headless Linux CLI for CoderLens that reuses the existing Git detection, storage analysis, and cleanup safety logic without requiring the Tauri desktop runtime, WebKitGTK, or a graphical session.

The CLI should be useful on servers, containers, SSH sessions, and developer machines where the desktop app is not installed.

## Recommended approach: workspace, separate crates

Keep everything in this repository as a Cargo workspace, but split the Rust code into a reusable core library, the existing Tauri desktop shell, and a separate CLI binary.

```text
Cargo.toml                  # workspace manifest and shared dependency versions
crates/
  coderlens-core/           # pure Rust: models, detection, scanners, cleanup safety/service
  coderlens-cli/            # clap binary; calls coderlens-core
src-tauri/                  # desktop app; thin Tauri command/event adapters over coderlens-core
```

### Why this split

- **Do not add the CLI as a flag to the Tauri binary.** It would still link Tauri, GTK, and WebKitGTK, making the CLI unsuitable for headless environments and bloating its dependency footprint.
- **Do not create a separate repository.** Detection rules, safety classifications, and cleanup validation must stay in one place so desktop and CLI behavior cannot drift.
- **Keep one source of truth for cleanup safety.** The CLI must call the same revalidation, path containment, symlink, `.git`, overlap, and dry-run logic as the desktop app.

## Executable naming decision

There is no universal cross-platform standard for projects that ship both a CLI and a GUI. Common conventions are:

- Short unscoped name for the CLI, with a suffix for the GUI variant, for example `git` / `git-gui`, `transmission-cli` / `transmission-gtk`, or `vim` / `gvim`.
- Short unscoped name for the GUI (if the GUI is the primary audience), with a suffix for the CLI, for example `foo` / `foo-cli`.
- Debian and other Linux packaging guidelines require executable names to be unique and avoid conflicts, but do not mandate a particular suffix.

**Recommendation for CoderLens: reserve `coderlens` for the CLI and name the desktop executable `coderlens-desktop`.**

Reasons:

- `coderlens` is the name users and scripts will type most often; `coderlens-cli` is longer for no benefit once a CLI exists.
- `coderlens-desktop` is unambiguous and matches the product being a desktop app.
- The GUI installer and Start Menu entry still display **CoderLens**; only the executable/launcher name changes.
- Windows users normally launch the GUI through the Start Menu shortcut or installer, so the executable name is rarely typed. Linux desktop launchers use the `.desktop` entry, not the raw executable name.
- Make this one-time rename before the project reaches `1.0` rather than renaming later. Installer/package filenames can remain `Coderlens_<version>_...` because Tauri `productName` stays `Coderlens`.

Tauri supports this through `mainBinaryName` in `src-tauri/tauri.conf.json`:

```json
"mainBinaryName": "coderlens-desktop"
```

Also declare the explicit binary target in `src-tauri/Cargo.toml` (`[[bin]] name = "coderlens-desktop"` with `path = "src/main.rs"`) so direct Cargo workspace builds do not collide with the CLI's `coderlens` binary target.

Keep `productName` as `Coderlens` so release assets and installed application branding do not change. Verify the actual produced binary name on Windows and Linux during the naming migration, then update release staging, docs, and smoke-test commands from `coderlens.exe` / `coderlens` to `coderlens-desktop.exe` / `coderlens-desktop`.

If the rename is rejected, the fallback is to keep the desktop binary as `coderlens` and name the CLI `coderlens-cli`. That works but is less convenient for CLI users and should also be decided before `1.0`.

## Target crate responsibilities

### `crates/coderlens-core`

Move or extract all logic that does not require Tauri:

- `git_explorer`: `git.rs`, `models.rs`, `scanner.rs`, and pure repository operations such as `init_repository`.
- `storage_analyzer`: `models.rs`, `markers.rs`, `detectors.rs`, `scanner.rs`, `global_caches.rs`, and repository storage analysis.
- `cleanup_manager`: `models.rs` and the pure cleanup/preview engine.
- `shared`: filesystem helpers, process helpers, throttling/progress types, and platform-neutral path/safety utilities.
- Existing unit tests move with the code they test.

Core APIs should accept plain Rust inputs and callbacks rather than Tauri types:

```rust
pub type ProgressCallback<'a> = &'a mut dyn FnMut(Progress);

pub fn scan(
    root: &Path,
    options: &ScanOptions,
    cancel: &Arc<AtomicBool>,
    on_progress: ProgressCallback<'_>,
) -> Result<ScanResult, String>;
```

Core must not depend on `tauri`, `tauri-plugin-dialog`, or `tauri-build`. This lets the CLI build without desktop libraries.

### `src-tauri`

Keep the desktop shell and Tauri integration:

- `lib.rs`, `main.rs`, `app/state.rs`.
- Tauri command wrappers in each feature's `commands.rs`.
- Event emission (`scan-progress`, `storage-scan-progress`, cleanup progress), `AppHandle` usage, dialog plugin, and `tauri::async_runtime::spawn_blocking` orchestration.
- `shared/system/commands.rs` desktop launchers (open folder, VS Code, terminal, URL).

Desktop service wrappers should call `coderlens-core` and translate core progress callbacks into Tauri events. The cancellation tokens currently managed by `TaskState`/`StorageTaskState` stay in the desktop shell; core receives an `Arc<AtomicBool>`.

Keep the existing Tauri command names, argument names, and serialized response shapes unchanged so the frontend requires no changes.

### `crates/coderlens-cli`

A small binary crate:

- Binary name: `coderlens`.
- CLI parsing: `clap` with derive support.
- Serialization: `serde` and `serde_json`.
- No Tauri, GTK, WebKitGTK, or frontend dependencies.
- Calls only `coderlens-core`.
- Prints progress and diagnostics to stderr; stdout is reserved for structured output (`--json`) or primary text output.
- Handles Ctrl-C by setting the core cancellation token.

## CLI commands

Initial command surface:

```text
coderlens git scan <PATH> [--json] [--ignore <NAME>]...
coderlens storage scan <PATH> [--json] [--exclude <NAME>]...
coderlens storage repo <PATH> [--json]
coderlens cleanup preview <ROOT> --path <ARTIFACT_PATH>... [--json]
coderlens cleanup apply <ROOT> --path <ARTIFACT_PATH>... --yes [--json]
```

Command behavior:

- `git scan` uses the same Git classification and metadata aggregation as Git Explorer.
- `storage scan` uses the same detector registry, project-context marker accumulation, exclusions, and safety classification as Storage Analyzer.
- `storage repo` scans one repository without a workspace-wide scan.
- `cleanup preview` is always non-destructive and revalidates selected paths exactly like the desktop preview.
- `cleanup apply` requires an explicit `--yes` flag in addition to an apply command; do not make deletion the default.
- Cleanup accepts only explicitly supplied artifact paths. Do not add an implicit "delete every detected artifact" convenience flag.
- Global cache discovery can be added after the first iteration (`coderlens caches list`, `coderlens caches clean <ID>`), using the same allowlisted-command restrictions as the desktop app.
- JSON output mirrors the existing Rust model structures so automation can consume scan results without scraping text.
- Stable exit codes: `0` success, `1` operational failure, `2` invalid usage, and a distinct nonzero code for cancelled scans if useful.

Example flow:

```bash
coderlens storage scan /srv/project --json > scan.json
coderlens cleanup preview /srv/project --path /srv/project/target --path /srv/project/dist
coderlens cleanup apply /srv/project --path /srv/project/target --yes
```

## Workspace and build changes

1. Add a root `Cargo.toml` with workspace members:

   ```toml
   [workspace]
   members = ["crates/coderlens-core", "crates/coderlens-cli", "src-tauri"]
   resolver = "2"
   ```

2. Define shared dependencies in `[workspace.dependencies]` where useful (`serde`, `serde_json`, `tempfile`), and use path dependencies from the member crates.
3. Decide where `Cargo.lock` lives. With a workspace it belongs at the repository root. Move/commit the root lockfile, remove the nested `src-tauri/Cargo.lock`, and keep CI using `--locked`. Build output also lives in the root `target/` directory (ignored by `/target` in `.gitignore`), so release staging reads from `target/release/...`.
4. Keep the release version in sync. Prefer a single workspace/package version source so the existing release workflow can verify the tag against `package.json`, `src-tauri/tauri.conf.json`, and the Rust package version without drifting. The CLI should report the same version.
5. Update existing Rust commands if needed for workspace layout, for example:

   ```bash
   cargo fmt --all --check
   cargo clippy --workspace --all-targets --locked -- -D warnings
   cargo test --workspace --locked
   ```

   Keep the Tauri desktop build working through `npm run tauri build`.

## Implementation phases

### Phase 1: Workspace and naming migration (completed)

- Create the workspace and `crates/coderlens-core` and `crates/coderlens-cli` placeholders.
- Set `mainBinaryName` to `coderlens-desktop` and verify Windows and Linux desktop builds.
- Update release workflow staging paths, README download/build references, smoke-test commands, and docs for the renamed desktop executable.
- Product branding and installer filenames remain unchanged.

### Phase 2: Extract core without behavior changes (completed)

- Move detection/scanner/cleanup logic and tests into `coderlens-core`.
- Remove Tauri imports from core modules.
- Make desktop service wrappers thin adapters that emit events and manage Tauri state.
- Verify existing frontend commands still return identical payloads and existing tests pass.

### Phase 3: Decouple progress and cancellation (completed)

- Replace Tauri-specific scan orchestration in core-facing services with core functions accepting cancellation tokens and progress callbacks.
- Keep throttling behavior and progress payloads in core; keep event emission in `src-tauri`.
- Add a cancel signal handler in the CLI that maps to the same `AtomicBool` mechanism.
- Add tests for cancellation and preview/apply parity.

### Phase 4: Implement the CLI (completed)

- Add `clap` and JSON/text renderers.
- Implement the command surface above using only `coderlens-core`.
- Add CLI unit/integration tests using temporary workspaces and `tempfile`.
- Ensure cleanup refuses unsafe paths and requires `--yes` for apply.
- Verify stderr/stdout separation for JSON piping.

### Phase 5: Linux packaging and release integration

- Build the CLI on Linux with `cargo build -p coderlens-cli --release --locked`; confirm it does not link GTK/WebKit libraries.
- Publish a `coderlens-cli-linux-x64.tar.gz` release asset containing the `coderlens` binary and a short README/license note. Keep desktop installers unchanged.
- Add a CI check that builds and tests the CLI without Tauri dependencies.
- Update release notes and README with CLI installation and examples.
- Consider a Debian package or static/musl build later if demand exists; start with a simple tarball.

## Verification checklist

- Desktop app behavior, Tauri commands, and frontend payload shapes remain unchanged.
- `coderlens-core` has no Tauri dependency in its dependency tree.
- `coderlens` CLI builds and runs on Linux without a graphical session or desktop libraries.
- CLI cleanup preview matches desktop `preview_cleanup` results.
- CLI cleanup apply preserves all existing safety restrictions and performs the same pre-deletion revalidation.
- JSON output is valid and stable; progress goes to stderr only.
- Cancellation works for long-running scans and exits cleanly.
- Release workflow still produces Windows installers, Linux desktop packages, checksums, and release notes.
- Desktop executable naming is consistent across release assets, docs, and smoke checks.
- All workspace checks pass: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`, and existing frontend checks.

## Risks and mitigations

- **Safety logic drift:** keep all detection and cleanup validation in `coderlens-core`; CLI must not reimplement rules.
- **Binary name collision:** use `coderlens` for CLI and `coderlens-desktop` for the GUI before `1.0`; verify staging paths and installers.
- **Workspace lockfile churn:** move `Cargo.lock` intentionally and keep `--locked` in CI.
- **Version drift:** use one version source or extend the release check to cover the CLI/core package versions.
- **Headless build regressions:** build the CLI in a job or step that does not install GTK/WebKitGTK dependencies.
- **Accidental deletion from scripts:** require explicit paths, default to preview, and require `--yes` plus command-level apply intent for real deletion.
