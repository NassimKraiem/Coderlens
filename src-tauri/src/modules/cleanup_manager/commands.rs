use tauri::AppHandle;

use super::models::CleanupResult;
use super::service;

#[tauri::command]
pub async fn cleanup_artifacts(
    root: String,
    paths: Vec<String>,
    app: AppHandle,
) -> Result<CleanupResult, String> {
    service::run(app, root, paths).await
}

#[tauri::command]
pub async fn preview_cleanup(root: String, paths: Vec<String>) -> Result<CleanupResult, String> {
    service::preview(root, paths).await
}
