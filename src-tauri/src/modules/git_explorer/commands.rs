use tauri::{AppHandle, Manager};

use crate::app::state::TaskState;

use super::models::{ScanOptions, ScanResult};
use super::{scanner, service};

#[tauri::command]
pub async fn scan_directory(
    root: String,
    options: ScanOptions,
    app: AppHandle,
) -> Result<ScanResult, String> {
    service::scan(app, root, options).await
}

#[tauri::command]
pub fn cancel_scan(app: AppHandle) {
    app.state::<TaskState>().cancel();
}

#[tauri::command]
pub fn get_default_ignored_dirs() -> Vec<String> {
    scanner::default_ignored_directories()
}

#[tauri::command]
pub fn init_git(path: String) -> Result<(), String> {
    service::init_repository(&path)
}
