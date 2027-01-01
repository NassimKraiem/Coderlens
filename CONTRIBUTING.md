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
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
```

If your change only affects one part of the application, run the checks relevant to that part and mention any checks you did not run in the pull request.

## Changes involving storage detection or cleanup

These features can affect user data, so changes need particular care.

- Read [Storage Detection](docs/STORAGE_DETECTION.md) before changing artifact detection or cleanup behavior.
- Preserve the distinction between safe-to-regenerate, potentially removable, requires-caution, and do-not-remove items.
- Do not weaken path validation or cleanup safety checks without discussing the implications.
- Preserve the preview workflow: previewing a cleanup must not delete files.
- Explain how you tested detection, preview, and deletion behavior in your pull request.

## Current license status

CoderLens does not currently have a repository license. Please do not assume that the project is available for reuse or redistribution. The project owner should add a license before external contributions are merged, so the terms governing contributed code are clear.
