# Contributing to CoderLens

Thank you for your interest in contributing! Bug reports, ideas, documentation improvements, and code contributions are welcome.

## Before you start

- Check the existing issues and pull requests to avoid duplicating ongoing work.
- For a substantial change, open an issue first to discuss the approach.
- Keep changes focused. If a change affects more than one feature, explain why in the pull request.
- Do not include private workspace paths, credentials, tokens, or other sensitive information in issues, screenshots, logs, or test data.

## Reporting bugs

When opening a bug report, include:

1. The operating system and CoderLens version.
2. The steps needed to reproduce the problem.
3. What you expected to happen.
4. What actually happened.
5. Relevant error messages or logs, with sensitive information removed.

For filesystem scanning or cleanup issues, include a safe example of the directory structure where possible. Do not share private project contents.

## Suggesting features

Describe the problem the feature would solve, the expected user workflow, and any relevant limitations or alternatives. For larger changes, discuss the proposal in an issue before starting implementation.

## Pull requests

1. Fork the repository and create a branch for your change.
2. Make the change, keeping the scope focused.
3. Update relevant documentation when behavior or user-facing workflows change.
4. Run the checks below.
5. Open a pull request describing the motivation, implementation, and how you tested it. Include screenshots for user-interface changes when practical.

There is no required branch naming convention at this time.

## Checks

Run the relevant frontend and backend checks before submitting:

```bash
npm run typecheck
npm run lint
npm run build
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

If your change only affects one part of the application, run the checks relevant to that part and mention any checks you did not run in the pull request.

## Releasing

Releases are built by `.github/workflows/release.yml` when a `v*` tag is pushed.

1. Update the version in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `crates/coderlens-core/Cargo.toml`, and `crates/coderlens-cli/Cargo.toml` so that all five match.
2. Commit and push the version change.
3. Create and push an annotated tag matching the version:

   ```bash
   git tag -a v0.1.0 -m "CoderLens v0.1.0"
   git push origin v0.1.0
   ```

The workflow runs the checks, builds the Windows and Linux desktop bundles and the headless Linux CLI tarball, generates `SHA256SUMS.txt`, and creates a **draft** GitHub Release with install and safety notes. Review the assets and draft text, then publish the release manually. Running the workflow via `workflow_dispatch` builds and uploads workflow artifacts without creating a release.

Draft release creation uses `GITHUB_TOKEN` with job-scoped `contents: write`. If the release job gets a permission error, enable **Settings → Actions → General → Workflow permissions → Read and write permissions**.

## Changes involving storage detection or cleanup

These features can affect user data, so changes need particular care.

- Read [Storage Detection](docs/STORAGE_DETECTION.md) before changing artifact detection or cleanup behavior.
- Preserve the distinction between safe-to-regenerate, potentially removable, requires-caution, and do-not-remove items.
- Do not weaken path validation or cleanup safety checks without discussing the implications.
- Preserve the preview workflow: previewing a cleanup must not delete files.
- Explain how you tested detection, preview, and deletion behavior in your pull request.

## Current license status

CoderLens does not currently have a repository license. Please do not assume that the project is available for reuse or redistribution. The project owner should add a license before external contributions are merged, so the terms governing contributed code are clear.
