use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use crate::modules::storage_analyzer::{revalidate_candidate, ArtifactKind};
use crate::shared::fs as shared_fs;
use crate::shared::progress::Throttle;

use super::models::{CleanupItem, CleanupItemStatus, CleanupProgress, CleanupResult};

const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);

/// Validates and deletes selected artifacts. Every candidate is re-checked
/// against the analyzer's detector registry and canonical root containment
/// immediately before deletion. Overlapping selections are resolved by keeping
/// the outer artifact and skipping the nested one.
pub fn cleanup(
    root: &str,
    paths: &[String],
    dry_run: bool,
    on_progress: &mut dyn FnMut(CleanupProgress),
) -> Result<CleanupResult, String> {
    let started = Instant::now();
    let display_root = shared_fs::absolute_path(Path::new(root))?;
    let metadata = fs::metadata(&display_root)
        .map_err(|err| format!("Cannot access {}: {err}", display_root.display()))?;
    if !metadata.is_dir() {
        return Err(format!("{} is not a directory", display_root.display()));
    }
    let root_canonical = fs::canonicalize(&display_root)
        .map_err(|err| format!("Cannot resolve {}: {err}", display_root.display()))?;

    let total = paths.len() as u32;
    let mut items: Vec<CleanupItem> = Vec::new();
    let mut resolved: Vec<Resolved> = Vec::new();
    let mut completed = 0u32;
    let mut freed_bytes = 0u64;

    for input in paths {
        let display = shared_fs::absolute_path(Path::new(input))?;
        let name = display
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| input.clone());

        match resolve_candidate(&display_root, &root_canonical, &display) {
            Ok(canonical) => {
                let display_path = display.to_string_lossy().into_owned();
                resolved.push(Resolved {
                    display_path,
                    name,
                    canonical,
                });
            }
            Err(reason) => {
                items.push(CleanupItem {
                    path: display.to_string_lossy().into_owned(),
                    name,
                    size_bytes: 0,
                    status: CleanupItemStatus::Skipped,
                    reason: Some(reason),
                });
                completed += 1;
                emit(on_progress, completed, total, &display, freed_bytes);
            }
        }
    }

    resolved.sort_by(|a, b| {
        component_count(&a.canonical)
            .cmp(&component_count(&b.canonical))
            .then_with(|| a.canonical.cmp(&b.canonical))
    });

    let mut accepted: Vec<Resolved> = Vec::new();
    for candidate in resolved {
        let overlap = accepted.iter().find(|existing| {
            existing.canonical == candidate.canonical
                || candidate.canonical.starts_with(&existing.canonical)
        });
        if let Some(existing) = overlap {
            let reason = if existing.canonical == candidate.canonical {
                "Duplicate selection".to_string()
            } else {
                format!(
                    "Covered by the selected parent artifact {}",
                    existing.display_path
                )
            };
            let current_path = candidate.display_path.clone();
            items.push(CleanupItem {
                path: candidate.display_path,
                name: candidate.name,
                size_bytes: 0,
                status: CleanupItemStatus::Skipped,
                reason: Some(reason),
            });
            completed += 1;
            emit(
                on_progress,
                completed,
                total,
                Path::new(&current_path),
                freed_bytes,
            );
            continue;
        }
        accepted.push(candidate);
    }

    for candidate in accepted {
        let item = match revalidate_candidate(&root_canonical, &candidate.canonical) {
            Err(reason) => CleanupItem {
                path: candidate.display_path,
                name: candidate.name,
                size_bytes: 0,
                status: CleanupItemStatus::Skipped,
                reason: Some(reason),
            },
            Ok(artifact) => {
                let recheck = fs::symlink_metadata(&candidate.canonical);
                let kind_allowed = recheck
                    .as_ref()
                    .map(|meta| !meta.file_type().is_symlink())
                    .unwrap_or(false);
                if !kind_allowed {
                    CleanupItem {
                        path: candidate.display_path,
                        name: candidate.name,
                        size_bytes: artifact.size_bytes,
                        status: CleanupItemStatus::Skipped,
                        reason: Some(if dry_run {
                            "The path is missing or is a symbolic link".to_string()
                        } else {
                            "The path changed or became a symbolic link before removal".to_string()
                        }),
                    }
                } else if dry_run {
                    freed_bytes += artifact.size_bytes;
                    CleanupItem {
                        path: candidate.display_path,
                        name: candidate.name,
                        size_bytes: artifact.size_bytes,
                        status: CleanupItemStatus::WouldRemove,
                        reason: None,
                    }
                } else {
                    let removal = if artifact.kind == ArtifactKind::Directory {
                        fs::remove_dir_all(&candidate.canonical)
                    } else {
                        fs::remove_file(&candidate.canonical)
                    };
                    match removal {
                        Ok(()) => {
                            freed_bytes += artifact.size_bytes;
                            CleanupItem {
                                path: candidate.display_path,
                                name: candidate.name,
                                size_bytes: artifact.size_bytes,
                                status: CleanupItemStatus::Removed,
                                reason: None,
                            }
                        }
                        Err(err) => CleanupItem {
                            path: candidate.display_path,
                            name: candidate.name,
                            size_bytes: artifact.size_bytes,
                            status: CleanupItemStatus::Failed,
                            reason: Some(err.to_string()),
                        },
                    }
                }
            }
        };
        completed += 1;
        emit(
            on_progress,
            completed,
            total,
            Path::new(&item.path),
            freed_bytes,
        );
        items.push(item);
    }

    let removed = count_status(&items, CleanupItemStatus::Removed);
    let failed = count_status(&items, CleanupItemStatus::Failed);
    let skipped = count_status(&items, CleanupItemStatus::Skipped);

    Ok(CleanupResult {
        root: display_root.to_string_lossy().into_owned(),
        dry_run,
        requested: total,
        removed,
        failed,
        skipped,
        freed_bytes,
        duration_ms: started.elapsed().as_millis() as u64,
        items,
    })
}

struct Resolved {
    display_path: String,
    name: String,
    canonical: PathBuf,
}

fn resolve_candidate(
    display_root: &Path,
    root_canonical: &Path,
    display: &Path,
) -> Result<PathBuf, String> {
    let metadata = fs::symlink_metadata(display)
        .map_err(|err| format!("No longer exists or cannot be accessed: {err}"))?;
    if metadata.file_type().is_symlink() {
        return Err("Symbolic links cannot be removed".to_string());
    }
    if !metadata.is_dir() && !metadata.is_file() {
        return Err("Only regular files and directories can be removed".to_string());
    }

    if let Ok(relative) = display.strip_prefix(display_root) {
        reject_git_and_links(display_root, relative)?;
    }

    let canonical = fs::canonicalize(display)
        .map_err(|err| format!("Cannot resolve the selected path: {err}"))?;
    if canonical == root_canonical {
        return Err("Refusing to remove the scanned root directory".to_string());
    }
    let relative = canonical
        .strip_prefix(root_canonical)
        .map_err(|_| "Refusing to remove a path outside the scanned root".to_string())?;
    if relative.as_os_str().is_empty() {
        return Err("Refusing to remove the scanned root directory".to_string());
    }
    reject_git_and_links(root_canonical, relative)?;
    Ok(canonical)
}

fn reject_git_and_links(base: &Path, relative: &Path) -> Result<(), String> {
    let mut current = base.to_path_buf();
    for component in relative.components() {
        let Component::Normal(part) = component else {
            return Err("Path traversal components are not allowed".to_string());
        };
        if part.to_string_lossy().eq_ignore_ascii_case(".git") {
            return Err("Refusing to remove Git metadata (.git)".to_string());
        }
        current.push(part);
        let metadata = fs::symlink_metadata(&current)
            .map_err(|err| format!("Cannot inspect path component: {err}"))?;
        if metadata.file_type().is_symlink() {
            return Err("Refusing to traverse or remove a symbolic link".to_string());
        }
    }
    Ok(())
}

fn component_count(path: &Path) -> usize {
    path.components().count()
}

fn count_status(items: &[CleanupItem], status: CleanupItemStatus) -> u32 {
    items.iter().filter(|item| item.status == status).count() as u32
}

fn emit(
    on_progress: &mut dyn FnMut(CleanupProgress),
    completed: u32,
    total: u32,
    current_path: &Path,
    freed_bytes: u64,
) {
    on_progress(CleanupProgress {
        completed,
        total,
        current_path: current_path.to_string_lossy().into_owned(),
        freed_bytes,
    });
}

pub async fn run(
    app: AppHandle,
    root: String,
    paths: Vec<String>,
) -> Result<CleanupResult, String> {
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut throttle = Throttle::new(PROGRESS_INTERVAL);
        let mut on_progress = |progress: CleanupProgress| {
            if throttle.ready() {
                let _ = progress_app.emit("cleanup-progress", progress);
            }
        };
        cleanup(&root, &paths, false, &mut on_progress)
    })
    .await
    .map_err(|err| format!("Cleanup task failed: {err}"))?
}

/// Validates and measures a cleanup selection without deleting anything.
/// No progress events are emitted so an in-flight cleanup UI is unaffected.
pub async fn preview(root: String, paths: Vec<String>) -> Result<CleanupResult, String> {
    tauri::async_runtime::spawn_blocking(move || cleanup(&root, &paths, true, &mut |_| {}))
        .await
        .map_err(|err| format!("Cleanup preview task failed: {err}"))?
}
