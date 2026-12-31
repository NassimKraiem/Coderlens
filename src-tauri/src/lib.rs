mod app;
mod modules;
mod shared;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(app::state::TaskState::default())
        .manage(app::state::StorageTaskState::default())
        .invoke_handler(tauri::generate_handler![
            modules::git_explorer::commands::scan_directory,
            modules::git_explorer::commands::cancel_scan,
            modules::git_explorer::commands::get_default_ignored_dirs,
            shared::system::commands::open_in_explorer,
            shared::system::commands::open_in_vscode,
            shared::system::commands::open_terminal,
            shared::system::commands::open_url,
            modules::git_explorer::commands::init_git,
            modules::storage_analyzer::commands::scan_storage,
            modules::storage_analyzer::commands::cancel_storage_scan,
            modules::storage_analyzer::commands::analyze_repository_storage,
            modules::storage_analyzer::commands::get_global_caches,
            modules::storage_analyzer::commands::clean_global_cache,
            modules::cleanup_manager::commands::cleanup_artifacts,
            modules::cleanup_manager::commands::preview_cleanup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitTracker");
}
