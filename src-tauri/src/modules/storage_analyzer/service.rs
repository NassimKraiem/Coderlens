use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use coderlens_core::shared::progress::ProgressReporter;
use coderlens_core::storage_analyzer::{
    global_caches, scan as scan_storage, GlobalCache, GlobalCacheCleanResult, StorageProgress,
    StorageScanOptions, StorageScanResult,
};

use crate::app::state::StorageTaskState;

/// Runs a storage scan on a blocking worker, emitting throttled
/// `storage-scan-progress` events and honouring cancellation.
pub async fn scan(
    app: AppHandle,
    root: String,
    options: StorageScanOptions,
) -> Result<StorageScanResult, String> {
    let token = app.state::<StorageTaskState>().begin()?;
    let cancel = Arc::clone(&token);
    let progress_app = app.clone();

    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut emit_progress = |progress: StorageProgress| {
            let _ = progress_app.emit("storage-scan-progress", progress);
        };
        let mut reporter = ProgressReporter::new(&mut emit_progress);
        scan_storage(Path::new(&root), &options, &cancel, &mut |progress| {
            reporter.report(progress)
        })
    })
    .await
    .map_err(|err| format!("Storage scan task failed: {err}"))?;

    app.state::<StorageTaskState>().finish(&token);
    result
}

/// Scans a single directory (typically a Git repository) for artifacts without
/// disturbing an in-flight main workspace scan.
pub async fn analyze_repository(root: String) -> Result<StorageScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cancel = Arc::new(AtomicBool::new(false));
        scan_storage(
            Path::new(&root),
            &StorageScanOptions::default(),
            &cancel,
            &mut |_| {},
        )
    })
    .await
    .map_err(|err| format!("Repository storage analysis failed: {err}"))?
}

pub async fn list_global_caches() -> Result<Vec<GlobalCache>, String> {
    tauri::async_runtime::spawn_blocking(global_caches::list)
        .await
        .map_err(|err| format!("Global cache discovery failed: {err}"))
}

pub async fn clean_global_cache(id: String) -> Result<GlobalCacheCleanResult, String> {
    tauri::async_runtime::spawn_blocking(move || global_caches::clean(&id))
        .await
        .map_err(|err| format!("Global cache cleanup failed: {err}"))?
}
