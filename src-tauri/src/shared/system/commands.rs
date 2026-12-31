use super::{
    open_path_in_file_manager, open_path_in_terminal, open_path_in_vscode, open_web_url_checked,
};

#[tauri::command]
pub fn open_in_explorer(path: String) -> Result<(), String> {
    open_path_in_file_manager(&path)
}

#[tauri::command]
pub fn open_in_vscode(path: String) -> Result<(), String> {
    open_path_in_vscode(&path)
}

#[tauri::command]
pub fn open_terminal(path: String) -> Result<(), String> {
    open_path_in_terminal(&path)
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    open_web_url_checked(&url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_url_rejects_non_web_or_malformed_urls() {
        assert!(open_url("file:///etc/passwd".to_string()).is_err());
        assert!(open_url("javascript:alert(1)".to_string()).is_err());
        assert!(open_url("https://example.com/a b".to_string()).is_err());
        assert!(open_url("https://example.com/\"quoted\"".to_string()).is_err());
    }
}
