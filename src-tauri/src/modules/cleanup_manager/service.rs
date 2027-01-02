use tauri::{AppHandle, Emitter};

use coderlens_core::cleanup_manager::{cleanup, CleanupProgress, CleanupResult};
use coderlens_core::shared::progress::ProgressReporter;

pub async fn run(
    app: AppHandle,
    root: String,
    paths: Vec<String>,
) -> Result<CleanupResult, String> {
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut emit_progress = |progress: CleanupProgress| {
            let _ = progress_app.emit("cleanup-progress", progress);
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        cleanup(&root, &paths, false, &mut |progress| {
            reporter.report(progress)
        })
    })
    .await
    .map_err(|err| format!("Cleanup task failed: {err}"))?
}

/// Validates and measures a cleanup selection without deleting anything.
/// No progress events are emitted so an in-flight cleanup UI is unaffected.
pub async fn preview(root: String, paths: Vec<String>) -> Result<CleanupResult, String> {
    tauri::async_runtime::spawn_blocking(move || cleanup(&root, &paths, true, &mut |_| {}))
        .await
        .map_err(|err| format!("Cleanup preview task failed: {err}"))?
}
