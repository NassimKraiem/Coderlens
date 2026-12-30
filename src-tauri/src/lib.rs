mod actions;
mod git;
mod models;
mod scanner;

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use models::{Progress, ScanOptions, ScanResult};

#[derive(Default)]
struct ScanState {
    cancel: Mutex<Option<Arc<AtomicBool>>>,
}

#[tauri::command]
async fn scan_directory(
    root: String,
    options: ScanOptions,
    app: AppHandle,
) -> Result<ScanResult, String> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let state = app.state::<ScanState>();
        let mut guard = state
            .cancel
            .lock()
            .map_err(|_| "Scan state is unavailable".to_string())?;
        if let Some(previous) = guard.replace(Arc::clone(&cancel)) {
            previous.store(true, Ordering::Relaxed);
        }
    }

    let scan_cancel = Arc::clone(&cancel);
    let progress_app = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut last_emit: Option<Instant> = None;
        let mut on_progress = |progress: Progress| {
            let now = Instant::now();
            let due = last_emit
                .map(|at| now.duration_since(at) >= Duration::from_millis(80))
                .unwrap_or(true);
            if due {
                last_emit = Some(now);
                let _ = progress_app.emit("scan-progress", progress);
            }
        };
        scanner::scan(Path::new(&root), &options, &scan_cancel, &mut on_progress)
    })
    .await
    .map_err(|err| format!("Scan task failed: {err}"))?;

    {
        let state = app.state::<ScanState>();
        if let Ok(mut guard) = state.cancel.lock() {
            let is_current = guard
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(current, &cancel));
            if is_current {
                *guard = None;
            }
        };
    }

    result
}

#[tauri::command]
fn cancel_scan(app: AppHandle) {
    let state = app.state::<ScanState>();
    if let Ok(guard) = state.cancel.lock() {
        if let Some(cancel) = guard.as_ref() {
            cancel.store(true, Ordering::Relaxed);
        }
    };
}

#[tauri::command]
fn get_default_ignored_dirs() -> Vec<String> {
    scanner::default_ignored_directories()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ScanState::default())
        .invoke_handler(tauri::generate_handler![
            scan_directory,
            cancel_scan,
            get_default_ignored_dirs,
            actions::open_in_explorer,
            actions::open_in_vscode,
            actions::open_terminal,
            actions::open_url,
            actions::init_git,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitTracker");
}
