use tauri::{AppHandle, Manager};

use coderlens_core::storage_analyzer::{
    GlobalCache, GlobalCacheCleanResult, StorageScanOptions, StorageScanResult,
};

use crate::app::state::StorageTaskState;

use super::service;

#[tauri::command]
pub async fn scan_storage(
    root: String,
    options: StorageScanOptions,
    app: AppHandle,
) -> Result<StorageScanResult, String> {
    service::scan(app, root, options).await
}

#[tauri::command]
pub fn cancel_storage_scan(app: AppHandle) {
    app.state::<StorageTaskState>().cancel();
}

#[tauri::command]
pub async fn analyze_repository_storage(root: String) -> Result<StorageScanResult, String> {
    service::analyze_repository(root).await
}

#[tauri::command]
pub async fn get_global_caches() -> Result<Vec<GlobalCache>, String> {
    service::list_global_caches().await
}

#[tauri::command]
pub async fn clean_global_cache(id: String) -> Result<GlobalCacheCleanResult, String> {
    service::clean_global_cache(id).await
}
