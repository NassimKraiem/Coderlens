# Git repository detection

This document describes how GitTracker decides what each directory is, what metadata it collects, and how edge cases are handled. The implementation lives in `src-tauri/src/modules/git_explorer/git.rs` and `src-tauri/src/modules/git_explorer/scanner.rs`.

## Classification

Every visited directory receives one `kind`:

| Kind | Meaning |
| --- | --- |
| `repository` | The directory is the top level of a Git repository (normal, bare, or linked worktree). |
| `insideRepository` | The directory is not itself a repository top level, but it lies inside an enclosing Git repository (its own marker is absent; ancestor discovery finds a repository). |
| `notRepository` | The directory is not a Git repository and is not inside one. |
| `ignored` | The directory name matches an ignore rule, or the entry is a symbolic link to a directory (not followed). |
| `error` | The directory could not be read (permission denied, I/O error); the message is stored in `error`. |

Additional flags on `DirectoryNode`:

- `nested: true` marks a repository discovered inside another repository.
- `note` explains non-error skips (for example, ignored by rule or "Symbolic link to a directory (not followed)").

### Top-level root

The scan root is classified with the same rules as any other directory. If the root itself is not inside a repository and has no marker, it can be `notRepository`. Ancestor discovery uses Git, so scanning a subdirectory of a repository typically classifies the root as `insideRepository` (unless the root is itself the repository top level).

## Detection algorithm

For each non-ignored directory:

1. **Ignore check** (before anything else): directory name compared case-insensitively against built-in defaults and user-provided names.
2. **Symlink check**: symbolic links (including Windows junctions) to directories are reported as `ignored` and not followed, preventing cycles and duplicate trees.
3. **Marker precheck**: cheap filesystem check for either
   - a `.git` entry (directory or file, covering normal repositories, submodules, and linked worktrees), or
   - a `HEAD` file plus an `objects` directory (bare repository layout).
4. If a marker is present, Git is invoked to confirm and classify:
   - `git -C <dir> rev-parse --path-format=absolute --is-inside-work-tree --is-bare-repository --git-dir --git-common-dir`
   - `--show-toplevel` is used to confirm the repository top level for non-bare repositories.
   - Worktree detection: `git-dir` differs from `git-common-dir`.
   - The result is accepted as a repository only when the directory is the actual top level. A fake `.git` inside an outer repository resolves to the outer repository instead (so the directory is treated as inside that repository, not as its own repository).
5. If no marker is present and the directory is not already known to be inside a repository, ancestor discovery (`git rev-parse`) determines `insideRepository` vs `notRepository`.
6. Children inherit the "inside repository" context: once a directory is known to be inside a repository (or is a repository), descendants without their own marker are classified as `insideRepository` without extra Git calls. A descendant with its own marker is inspected independently and, if it really is a repository, marked `nested: true` when discovered below another repository.

### Traversal rules

- Ignored directories are recorded in the tree with kind `ignored` but are never descended into.
- `.git` directories are always skipped as children.
- Bare repositories (`isBare = true`) are not descended into.
- Directories that cannot be read are recorded as `error` with the OS error message; traversal continues with siblings.
- Symbolic links to directories are recorded as ignored and not followed.
- When `includeFiles` is true, regular files (and symlinks to files) are included as file entries sorted after directories.

## Repository inspection

For each confirmed repository, `inspect_repository` gathers:

- **Bare / worktree flags** from the `rev-parse` probe.
- **HEAD state**:
  - Normal working trees: derived from `git status --porcelain=v2 --branch -z`:
    - `# branch.head (detached)` → `detached` (short commit from `--short HEAD` when available);
    - `# branch.oid (initial)` → `unborn` with the branch name;
    - otherwise `branch` with the current branch name.
  - Bare repositories: `git symbolic-ref --short -q HEAD` plus `git rev-parse --verify -q HEAD` / `--short HEAD` to distinguish branch, detached, and unborn.
- **Working tree status** (`status`, `None` for bare repositories): parsed from porcelain v2 `-z` records, counting modified (tracked changes), untracked, and conflicted entries; `clean` is true when all counts are zero. Rename records skip their extra NUL-separated path token.
- **Remotes** from `git remote -v`: fetch URL per remote plus an optional distinct push URL.
- **Last commit** from `git log -1 --format=%h%x00%cI%x00%s`: short hash, committer date (ISO 8601), subject. Absent for unborn repositories.

Git is invoked with `GIT_OPTIONAL_LOCKS=0` (avoids lock files), `LC_ALL=C` (stable parseable output), and no console window on Windows.

## Ignored directories

Built-in defaults (matched by exact name, case-insensitive):

`node_modules`, `.next`, `dist`, `build`, `.venv`, `venv`, `__pycache__`, `vendor`, `bin`, `obj`

Users can add folder names in the sidebar. Ignore matching applies to directory names only (not path segments or files), and ignore rules take precedence over repository detection. The scan includes the current user list in `ScanOptions.additionalIgnored`; changing the list takes effect on the next scan.

## Statistics

- `directories`: non-ignored directories visited, including the root and error directories.
- `repositories`: directories classified as `repository` (including nested ones).
- `nestedRepositories`: repositories with `nested = true`.
- `nonGitDirectories`: directories classified as `notRepository` only (not `insideRepository`).
- `ignoredDirectories`: directories skipped by ignore rules plus symlinked directories.
- `errors`: directories classified as `error`.

## Edge cases

- **Nested repositories**: a repository below another repository is inspected normally and flagged "Nested Repository" in the UI.
- **Inside a repository**: subdirectories of a repository (without their own `.git`) show as `insideRepository`; they are not listed as repositories.
- **Worktrees**: the worktree directory has a `.git` file pointing to the common Git directory; it is detected as a repository with `isWorktree = true` when `git-dir != git-common-dir`.
- **Bare repositories**: detected via the `HEAD` + `objects` marker; HEAD may resolve through `symbolic-ref`; no working-tree status is collected and the directory is not descended into.
- **Unborn repositories**: freshly initialized repositories with no commits report `head.state = "unborn"`, last commit absent, while status still reports untracked files.
- **Detached HEAD**: reported as `detached` with the short commit hash; the amber warning is shown in details.
- **No remotes / multiple remotes**: all remotes are listed; only `github.com` and `gitlab.com` remotes (HTTPS or SSH) get an "Open on GitHub/GitLab" link.
- **Fake or broken `.git`**: a `.git` directory that Git does not accept (for example a plain folder) falls back to inside/not-repository classification. If it lies inside an outer repository, Git resolves to the outer repository.
- **Permission errors**: recorded per-directory as `error` with the OS message; remaining siblings are still scanned.
- **Git missing from `PATH`**: `scan_directory` returns an error before traversal; the UI shows the error state with a retry action.
- **Path ownership / safe.directory**: Git may refuse to inspect repositories owned by another user (`safe.directory` errors). These surface as scan or inspection errors containing Git's message rather than being silently ignored.
- **Case-insensitive filesystems**: ignore matching is case-insensitive; `.git` detection treats the marker case-insensitively (e.g. `.GIT` on Windows).
- **Symlinks and junctions**: never followed, avoiding loops and escaping the scanned root.
- **Cancelled scans**: return the partial tree with `cancelled: true`; the UI keeps displaying it and does not add the cancelled scan to history.
