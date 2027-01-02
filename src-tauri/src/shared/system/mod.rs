use std::path::Path;
use std::process::Command;

use coderlens_core::shared::fs;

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
    coderlens_core::shared::process::check_launch(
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
    coderlens_core::shared::process::check_launch(
        "VS Code",
        &output,
        "Make sure the `code` command is on PATH.",
    )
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

/// Opens a directory (or reveals a file) in the platform file manager.
pub fn open_path_in_file_manager(path: &str) -> Result<(), String> {
    let target = fs::existing_path(path)?;
    open_in_file_manager(&target)
}

/// Opens a directory or file in VS Code.
pub fn open_path_in_vscode(path: &str) -> Result<(), String> {
    let target = fs::existing_path(path)?;
    launch_vscode(&target)
}

/// Opens a terminal window at a directory, or at a file's parent directory.
pub fn open_path_in_terminal(path: &str) -> Result<(), String> {
    let target = fs::existing_path(path)?;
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

/// Opens a validated http(s) URL in the default browser.
pub fn open_web_url_checked(url: &str) -> Result<(), String> {
    let is_web_url = url.starts_with("https://") || url.starts_with("http://");
    let has_unsafe_characters = url
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || c == '"');
    if !is_web_url || has_unsafe_characters {
        return Err("Only http(s) URLs can be opened".to_string());
    }
    open_web_url(url)
}

pub mod commands;
