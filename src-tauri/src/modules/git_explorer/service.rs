use std::path::Path;
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use coderlens_core::git_explorer::{init_repository, scan, Progress, ScanOptions, ScanResult};
use coderlens_core::shared::progress::ProgressReporter;

use crate::app::state::TaskState;

/// Runs a Git tree scan on a blocking worker thread, emitting throttled
/// `scan-progress` events and honouring cancellation.
pub async fn scan_directory(
    app: AppHandle,
    root: String,
    options: ScanOptions,
) -> Result<ScanResult, String> {
    let token = app.state::<TaskState>().begin()?;
    let cancel = Arc::clone(&token);
    let progress_app = app.clone();

    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut emit_progress = |progress: Progress| {
            let _ = progress_app.emit("scan-progress", progress);
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        scan(Path::new(&root), &options, &cancel, &mut |progress| {
            reporter.report(progress)
        })
    })
    .await
    .map_err(|err| format!("Scan task failed: {err}"))?;

    app.state::<TaskState>().finish(&token);
    result
}

/// Initializes a Git repository in an existing directory.
pub fn init_repository_at(path: &str) -> Result<(), String> {
    init_repository(Path::new(path))
}
