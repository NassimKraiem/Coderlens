use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::app::state::TaskState;
use crate::shared::progress::Throttle;

use super::git;
use super::models::{Progress, ScanOptions, ScanResult};
use super::scanner;

const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);

/// Runs a Git tree scan on a blocking worker thread, emitting throttled
/// `scan-progress` events and honouring cancellation.
pub async fn scan(
    app: AppHandle,
    root: String,
    options: ScanOptions,
) -> Result<ScanResult, String> {
    let token = app.state::<TaskState>().begin()?;
    let cancel = Arc::clone(&token);
    let progress_app = app.clone();

    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut throttle = Throttle::new(PROGRESS_INTERVAL);
        let mut on_progress = |progress: Progress| {
            if throttle.ready() {
                let _ = progress_app.emit("scan-progress", progress);
            }
        };
        scanner::scan(Path::new(&root), &options, &cancel, &mut on_progress)
    })
    .await
    .map_err(|err| format!("Scan task failed: {err}"))?;

    app.state::<TaskState>().finish(&token);
    result
}

/// Initializes a Git repository in an existing directory.
pub fn init_repository(path: &str) -> Result<(), String> {
    let target = Path::new(path);
    if !target.is_dir() {
        return Err(format!("Not a directory: {path}"));
    }
    git::init_repository(target)
}
