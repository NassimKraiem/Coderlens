use tauri::{AppHandle, Manager};

use coderlens_core::git_explorer::{default_ignored_directories, ScanOptions, ScanResult};

use crate::app::state::TaskState;

use super::service;

#[tauri::command]
pub async fn scan_directory(
    root: String,
    options: ScanOptions,
    app: AppHandle,
) -> Result<ScanResult, String> {
    service::scan_directory(app, root, options).await
}

#[tauri::command]
pub fn cancel_scan(app: AppHandle) {
    app.state::<TaskState>().cancel();
}

#[tauri::command]
pub fn get_default_ignored_dirs() -> Vec<String> {
    default_ignored_directories()
}

#[tauri::command]
pub fn init_git(path: String) -> Result<(), String> {
    service::init_repository_at(&path)
}
