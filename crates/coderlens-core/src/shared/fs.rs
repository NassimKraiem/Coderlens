use std::fs;
use std::path::{Path, PathBuf};

/// Resolves a path against the current working directory when it is relative.
pub fn absolute_path(path: &Path) -> Result<PathBuf, String> {
    if path.is_absolute() {
        Ok(path.to_path_buf())
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(path))
            .map_err(|err| format!("Cannot resolve the current directory: {err}"))
    }
}

/// Returns a display name for a root directory, falling back to the full path.
pub fn root_name(root: &Path) -> String {
    root.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| root.to_string_lossy().into_owned())
}

/// Validates that a path exists and returns it as a `PathBuf`.
pub fn existing_path(path: &str) -> Result<PathBuf, String> {
    let target = PathBuf::from(path);
    if !target.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    Ok(target)
}

/// Reports whether a path currently resolves to a directory (following links).
pub fn points_to_directory(path: &Path) -> bool {
    fs::metadata(path)
        .map(|meta| meta.is_dir())
        .unwrap_or(false)
}
