use std::io::Write;
use std::path::Path;

use serde::Serialize;

use coderlens_core::cleanup_manager::{cleanup, CleanupProgress};
use coderlens_core::git_explorer::{scan as scan_git, Progress as GitProgress, ScanOptions};
use coderlens_core::shared::progress::ProgressReporter;
use coderlens_core::storage_analyzer::{scan as scan_storage, StorageProgress, StorageScanOptions};

use crate::args::{
    CleanupApplyArgs, CleanupArgs, CleanupCommand, CleanupPreviewArgs, Cli, Command, GitArgs,
    GitCommand, GitScanArgs, StorageArgs, StorageCommand, StorageRepoArgs, StorageScanArgs,
};
use crate::cancel::CancelToken;
use crate::output;

#[derive(Debug, PartialEq, Eq)]
pub enum CliError {
    Usage(String),
    Operational(String),
}

impl CliError {
    pub fn message(&self) -> &str {
        match self {
            CliError::Usage(message) | CliError::Operational(message) => message,
        }
    }

    pub fn exit_code(&self) -> u8 {
        match self {
            CliError::Usage(_) => 2,
            CliError::Operational(_) => 1,
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum RunOutcome {
    Success,
    Cancelled,
}

pub fn execute(
    cli: Cli,
    cancel: &CancelToken,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    match cli.command {
        Command::Git(GitArgs {
            command: GitCommand::Scan(args),
        }) => run_git_scan(args, cancel, out, err),
        Command::Storage(StorageArgs { command }) => match command {
            StorageCommand::Scan(args) => run_storage_scan_command(args, cancel, out, err),
            StorageCommand::Repo(args) => run_storage_repo_command(args, cancel, out, err),
        },
        Command::Cleanup(CleanupArgs { command }) => match command {
            CleanupCommand::Preview(args) => run_cleanup_preview(args, out, err),
            CleanupCommand::Apply(args) => run_cleanup_apply(args, out, err),
        },
    }
}

fn run_git_scan(
    args: GitScanArgs,
    cancel: &CancelToken,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    let options = ScanOptions {
        additional_ignored: args.ignore,
        include_files: false,
    };
    let result = {
        let mut emit_progress = |progress: GitProgress| {
            let _ = writeln!(
                err,
                "Git scan: {} directories, {} repositories ({})",
                progress.scanned, progress.repositories, progress.current_path
            );
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        let mut on_progress = |progress: GitProgress| reporter.report(progress);
        scan_git(&args.path, &options, cancel, &mut on_progress).map_err(CliError::Operational)?
    };

    write_result(out, args.json, &result, output::render_git_scan)?;
    Ok(if result.cancelled {
        RunOutcome::Cancelled
    } else {
        RunOutcome::Success
    })
}

fn run_storage_scan_command(
    args: StorageScanArgs,
    cancel: &CancelToken,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    let options = StorageScanOptions {
        additional_ignored: args.exclude,
    };
    run_storage_scan(&args.path, options, args.json, cancel, out, err)
}

fn run_storage_repo_command(
    args: StorageRepoArgs,
    cancel: &CancelToken,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    run_storage_scan(
        &args.path,
        StorageScanOptions::default(),
        args.json,
        cancel,
        out,
        err,
    )
}

fn run_storage_scan(
    path: &Path,
    options: StorageScanOptions,
    json: bool,
    cancel: &CancelToken,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    let result = {
        let mut emit_progress = |progress: StorageProgress| {
            let _ = writeln!(
                err,
                "Storage scan: {} directories, {} artifacts, {} ({})",
                progress.scanned,
                progress.artifacts,
                output::format_bytes(progress.bytes),
                progress.current_path
            );
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        let mut on_progress = |progress: StorageProgress| reporter.report(progress);
        scan_storage(path, &options, cancel, &mut on_progress).map_err(CliError::Operational)?
    };

    write_result(out, json, &result, output::render_storage_scan)?;
    Ok(if result.cancelled {
        RunOutcome::Cancelled
    } else {
        RunOutcome::Success
    })
}

fn run_cleanup_preview(
    args: CleanupPreviewArgs,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    run_cleanup(&args.root, &args.paths, true, args.json, out, err)
}

fn run_cleanup_apply(
    args: CleanupApplyArgs,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    if !args.yes {
        return Err(CliError::Usage(
            "cleanup apply requires --yes to confirm deletion".to_string(),
        ));
    }
    run_cleanup(&args.root, &args.paths, false, args.json, out, err)
}

fn run_cleanup(
    root: &Path,
    paths: &[std::path::PathBuf],
    dry_run: bool,
    json: bool,
    out: &mut dyn Write,
    err: &mut dyn Write,
) -> Result<RunOutcome, CliError> {
    let root = root.to_string_lossy().into_owned();
    let path_strings: Vec<String> = paths
        .iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect();
    let result = {
        let mut emit_progress = |progress: CleanupProgress| {
            let _ = writeln!(
                err,
                "Cleanup: {}/{} {} ({} freed)",
                progress.completed,
                progress.total,
                progress.current_path,
                output::format_bytes(progress.freed_bytes)
            );
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        let mut on_progress = |progress: CleanupProgress| reporter.report(progress);
        cleanup(&root, &path_strings, dry_run, &mut on_progress).map_err(CliError::Operational)?
    };

    write_result(out, json, &result, output::render_cleanup)?;
    Ok(RunOutcome::Success)
}

fn write_result<T: Serialize>(
    out: &mut dyn Write,
    json: bool,
    value: &T,
    render: fn(&T) -> String,
) -> Result<(), CliError> {
    if json {
        let text = serde_json::to_string_pretty(value)
            .map_err(|err| CliError::Operational(format!("Could not serialize output: {err}")))?;
        writeln!(out, "{text}").map_err(output_error)
    } else {
        write!(out, "{}", render(value)).map_err(output_error)
    }
}

fn output_error(err: std::io::Error) -> CliError {
    CliError::Operational(format!("Could not write output: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::args::Cli;
    use clap::{CommandFactory, Parser};
    use std::fs;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    fn parse(args: &[&str]) -> Cli {
        Cli::try_parse_from(args).expect("valid CLI arguments")
    }

    #[test]
    fn cancelled_git_scan_returns_partial_json_and_cancelled_outcome() {
        let temp = tempfile::tempdir().expect("temp dir");
        fs::create_dir_all(temp.path().join("nested")).expect("nested dir");
        let mut out = Vec::new();
        let mut err = Vec::new();
        let cancel = Arc::new(AtomicBool::new(true));

        let outcome = execute(
            parse(&[
                "coderlens",
                "git",
                "scan",
                temp.path().to_str().expect("utf-8 temp path"),
                "--json",
            ]),
            &cancel,
            &mut out,
            &mut err,
        )
        .expect("cancelled scan should still return a result");

        assert_eq!(outcome, RunOutcome::Cancelled);
        let output = String::from_utf8(out).expect("utf-8 output");
        let parsed: serde_json::Value = serde_json::from_str(&output).expect("valid JSON");
        assert_eq!(parsed["cancelled"], true);
        assert!(parsed["tree"].is_object());
        assert!(!String::from_utf8(err).expect("utf-8 stderr").is_empty());
    }

    #[test]
    fn cleanup_apply_without_yes_is_usage_error() {
        let temp = tempfile::tempdir().expect("temp dir");
        let artifact = temp.path().join("node_modules");
        fs::create_dir(&artifact).expect("artifact dir");
        let mut out = Vec::new();
        let mut err = Vec::new();
        let cancel = Arc::new(AtomicBool::new(false));

        let error = execute(
            parse(&[
                "coderlens",
                "cleanup",
                "apply",
                temp.path().to_str().expect("utf-8 temp path"),
                "--path",
                artifact.to_str().expect("utf-8 artifact path"),
            ]),
            &cancel,
            &mut out,
            &mut err,
        )
        .expect_err("apply without --yes must fail");

        assert_eq!(error.exit_code(), 2);
        assert!(error.message().contains("--yes"));
        assert!(out.is_empty());
        assert!(artifact.exists());
    }

    #[test]
    fn args_parse_all_commands() {
        Cli::command().debug_assert();
        parse(&["coderlens", "git", "scan", "."]);
        parse(&["coderlens", "storage", "scan", ".", "--exclude", "vendor"]);
        parse(&["coderlens", "storage", "repo", "."]);
        parse(&["coderlens", "cleanup", "preview", ".", "--path", "target"]);
        parse(&[
            "coderlens",
            "cleanup",
            "apply",
            ".",
            "--path",
            "target",
            "--yes",
        ]);
    }
}
