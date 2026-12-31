use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::app::state::StorageTaskState;
use crate::shared::progress::Throttle;

use super::models::{
    GlobalCache, GlobalCacheCleanResult, StorageProgress, StorageScanOptions, StorageScanResult,
};
use super::scanner;
use super::{global_caches, models};

const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);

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
        let mut throttle = Throttle::new(PROGRESS_INTERVAL);
        let mut on_progress = |progress: StorageProgress| {
            if throttle.ready() {
                let _ = progress_app.emit("storage-scan-progress", progress);
            }
        };
        scanner::scan(Path::new(&root), &options, &cancel, &mut on_progress)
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
        let cancel = AtomicBool::new(false);
        scanner::scan(
            Path::new(&root),
            &models::StorageScanOptions::default(),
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
