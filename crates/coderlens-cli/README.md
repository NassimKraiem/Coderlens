# CoderLens CLI (`coderlens`)

Headless Linux CLI for CoderLens. It reuses the same Git discovery, storage analysis, and cleanup safety engine as the desktop app without requiring a graphical session, GTK, or WebKitGTK.

Requires Git installed and available on `PATH`.

## Install

Extract the release archive and put `coderlens` on your `PATH`:

```bash
tar -xzf coderlens-cli-linux-x64.tar.gz
sudo install -m 0755 coderlens-cli-linux-x64/coderlens /usr/local/bin/coderlens
coderlens --version
```

The binary is built against glibc for x86_64 Linux.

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

- `--ignore` and `--exclude` may be repeated to add directory names to skip.
- Cleanup accepts only explicitly supplied `--path` values and requires at least one. `cleanup apply` also requires `--yes`.
- `caches clean` requires `--yes` and executes only allowlisted official tool commands; manual-only caches return their cleanup hint as an error.
- Results go to stdout as JSON with `--json` or as a text summary. Progress and diagnostics go to stderr, so stdout can be piped safely.
- Exit codes: `0` success, `1` operational failure or `cleanup apply` items that failed, `2` invalid usage, `130` cancelled scan.

## Examples

```bash
# Discover Git repositories in a workspace.
coderlens git scan /srv/project --json

# Analyze artifacts and save machine-readable output.
coderlens storage scan /srv/project --json > scan.json

# Analyze one repository.
coderlens storage repo /srv/project

# Preview a cleanup without deleting anything.
coderlens cleanup preview /srv/project \
  --path /srv/project/target \
  --path /srv/project/dist

# Apply the same cleanup after reviewing the preview.
coderlens cleanup apply /srv/project --path /srv/project/target --yes

# List global developer caches, then clean one by its ID.
coderlens caches list --json
coderlens caches clean npm-cache --yes
```

> **Cleanup is permanent.** CoderLens bypasses the Recycle Bin. Always run `cleanup preview` first, and pass only paths you intend to remove. Apply revalidates every path and rejects unsafe selections such as the root directory, `.git` metadata, symlinks, paths outside the root, non-artifacts, and overlapping selections. Global cache cleanup uses only the hardcoded allowlisted catalog; it never passes a discovered or user-supplied path to a shell command.

## Build from source

```bash
cargo build -p coderlens-cli --release --locked
```

The binary is written to `target/release/coderlens`.

## License

This repository does not currently include a license. Until a license is added, do not assume that the code or binary may be reused, modified, or redistributed. See the repository's `README.md` and `CONTRIBUTING.md` for the current license status.
