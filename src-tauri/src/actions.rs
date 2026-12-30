use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use crate::git;

#[tauri::command]
pub fn open_in_explorer(path: String) -> Result<(), String> {
    let target = existing_path(&path)?;
    open_in_file_manager(&target)
}

#[tauri::command]
pub fn open_in_vscode(path: String) -> Result<(), String> {
    let target = existing_path(&path)?;
    launch_vscode(&target)
}

#[tauri::command]
pub fn open_terminal(path: String) -> Result<(), String> {
    let target = existing_path(&path)?;
    let directory = if target.is_dir() {
        target
    } else {
        target
            .parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| format!("Cannot determine the parent directory of {path}"))?
    };
    open_terminal_at(&directory)
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    let is_web_url = url.starts_with("https://") || url.starts_with("http://");
    let has_unsafe_characters = url
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || c == '"');
    if !is_web_url || has_unsafe_characters {
        return Err("Only http(s) URLs can be opened".to_string());
    }
    open_web_url(&url)
}

#[tauri::command]
pub fn init_git(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.is_dir() {
        return Err(format!("Not a directory: {path}"));
    }
    git::init_repository(target)
}

fn existing_path(path: &str) -> Result<PathBuf, String> {
    let target = PathBuf::from(path);
    if !target.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    Ok(target)
}

#[cfg(target_os = "windows")]
fn open_in_file_manager(target: &Path) -> Result<(), String> {
    let mut cmd = Command::new("explorer.exe");
    if target.is_dir() {
        cmd.arg(target);
    } else {
        cmd.arg(format!("/select,{}", target.display()));
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open File Explorer: {err}"))
}

#[cfg(target_os = "macos")]
fn open_in_file_manager(target: &Path) -> Result<(), String> {
    let mut cmd = Command::new("open");
    if target.is_dir() {
        cmd.arg(target);
    } else {
        cmd.arg("-R").arg(target);
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open Finder: {err}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_in_file_manager(target: &Path) -> Result<(), String> {
    let directory = if target.is_dir() {
        target
    } else {
        target
            .parent()
            .ok_or_else(|| "Cannot determine the parent directory".to_string())?
    };
    Command::new("xdg-open")
        .arg(directory)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open the file manager: {err}"))
}

#[cfg(target_os = "windows")]
fn launch_vscode(target: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut cmd = Command::new("cmd");
    cmd.args(["/C", "code", "--reuse-window"])
        .arg(target)
        .creation_flags(CREATE_NO_WINDOW);
    let output = cmd
        .output()
        .map_err(|err| format!("Could not launch VS Code: {err}"))?;
    check_launch(
        "VS Code",
        &output,
        "Make sure VS Code is installed and its `bin` folder is on PATH.",
    )
}

#[cfg(not(target_os = "windows"))]
fn launch_vscode(target: &Path) -> Result<(), String> {
    let output = Command::new("code")
        .arg("--reuse-window")
        .arg(target)
        .output()
        .map_err(|err| {
            format!(
                "Could not launch VS Code (`code`): {err}. Make sure VS Code is installed and the `code` command is on PATH."
            )
        })?;
    check_launch(
        "VS Code",
        &output,
        "Make sure the `code` command is on PATH.",
    )
}

fn check_launch(program: &str, output: &Output, hint: &str) -> Result<(), String> {
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let detail = if !stderr.is_empty() {
        stderr
    } else if !stdout.is_empty() {
        stdout
    } else {
        format!("the command exited with status {}", output.status)
    };
    Err(format!("Could not open {program}: {detail}. {hint}"))
}

#[cfg(target_os = "windows")]
fn open_terminal_at(directory: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    Command::new("powershell.exe")
        .arg("-NoExit")
        .current_dir(directory)
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open a terminal window: {err}"))
}

#[cfg(target_os = "macos")]
fn open_terminal_at(directory: &Path) -> Result<(), String> {
    Command::new("open")
        .args(["-a", "Terminal"])
        .arg(directory)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open Terminal: {err}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_terminal_at(directory: &Path) -> Result<(), String> {
    let candidates: &[(&str, &[&str])] = &[
        ("gnome-terminal", &["--working-directory"]),
        ("konsole", &["--workdir"]),
        ("xfce4-terminal", &["--working-directory"]),
    ];
    for (program, args) in candidates {
        if Command::new(program)
            .args(*args)
            .arg(directory)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
    }
    Err(
        "No supported terminal emulator was found (tried gnome-terminal, konsole, xfce4-terminal)"
            .to_string(),
    )
}

#[cfg(target_os = "windows")]
fn open_web_url(url: &str) -> Result<(), String> {
    Command::new("explorer.exe")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open the URL in the default browser: {err}"))
}

#[cfg(target_os = "macos")]
fn open_web_url(url: &str) -> Result<(), String> {
    Command::new("open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open the URL in the default browser: {err}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_web_url(url: &str) -> Result<(), String> {
    Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not open the URL in the default browser: {err}"))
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
