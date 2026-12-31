mod app;
mod modules;
mod shared;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(app::state::TaskState::default())
        .invoke_handler(tauri::generate_handler![
            modules::git_explorer::commands::scan_directory,
            modules::git_explorer::commands::cancel_scan,
            modules::git_explorer::commands::get_default_ignored_dirs,
            shared::system::commands::open_in_explorer,
            shared::system::commands::open_in_vscode,
            shared::system::commands::open_terminal,
            shared::system::commands::open_url,
            modules::git_explorer::commands::init_git,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitTracker");
}
