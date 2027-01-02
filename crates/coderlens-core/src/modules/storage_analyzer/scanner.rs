use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use crate::shared::fs as shared_fs;

use super::detectors;
use super::markers::ProjectContext;
use super::models::{
    Artifact, ArtifactKind, CleanupSafety, ScanIssue, StorageProgress, StorageScanOptions,
    StorageScanResult, StorageScanStats,
};

const MAX_ISSUES: usize = 100;

pub fn scan(
    root: &Path,
    options: &StorageScanOptions,
    cancel: &Arc<AtomicBool>,
    on_progress: &mut dyn FnMut(StorageProgress),
) -> Result<StorageScanResult, String> {
    let root = shared_fs::absolute_path(root)?;
    let metadata =
        fs::metadata(&root).map_err(|err| format!("Cannot access {}: {err}", root.display()))?;
    if !metadata.is_dir() {
        return Err(format!("{} is not a directory", root.display()));
    }
    if !root.exists() {
        return Err(format!("Path does not exist: {}", root.display()));
    }

    let ignored = options
        .additional_ignored
        .iter()
        .map(|name| name.trim().to_lowercase())
        .filter(|name| !name.is_empty())
        .collect();
    let started = Instant::now();
    let mut scanner = Scanner {
        ignored,
        cancel: cancel.as_ref(),
        on_progress,
        cancelled: false,
        stats: StorageScanStats::default(),
        artifacts: Vec::new(),
        issues: Vec::new(),
        current_artifact_bytes: 0,
    };

    let context = ProjectContext::default();
    scanner.scan_directory(&root, &context);

    scanner.artifacts.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.path.cmp(&b.path))
    });

    Ok(StorageScanResult {
        root: root.to_string_lossy().into_owned(),
        cancelled: scanner.cancelled,
        duration_ms: started.elapsed().as_millis() as u64,
        stats: scanner.stats,
        artifacts: scanner.artifacts,
        issues: scanner.issues,
    })
}

struct Scanner<'a> {
    ignored: HashSet<String>,
    cancel: &'a AtomicBool,
    on_progress: &'a mut dyn FnMut(StorageProgress),
    cancelled: bool,
    stats: StorageScanStats,
    artifacts: Vec<Artifact>,
    issues: Vec<ScanIssue>,
    current_artifact_bytes: u64,
}

impl Scanner<'_> {
    fn scan_directory(&mut self, dir: &Path, inherited: &ProjectContext) {
        if self.is_cancelled() {
            return;
        }
        self.stats.directories_scanned += 1;
        self.emit_progress(dir);

        let names = match read_entry_names(dir) {
            Ok(names) => names,
            Err(message) => {
                self.record_issue(dir, message);
                return;
            }
        };
        let mut context = inherited.clone();
        context.observe_directory(dir, &names.files, &names.dirs);

        let entries = match read_entries(dir) {
            Ok(entries) => entries,
            Err(message) => {
                self.record_issue(dir, message);
                return;
            }
        };

        for entry in entries {
            if self.is_cancelled() {
                break;
            }
            let lower = entry.name.to_lowercase();
            if lower == ".git" || entry.is_symlink {
                continue;
            }
            if entry.is_dir && self.ignored.contains(&lower) {
                self.stats.ignored_directories += 1;
                continue;
            }

            if let Some((detection, detector_id)) =
                detectors::detect(&entry.name, entry.is_dir, &context)
            {
                if let Some(outcome) = self.measure(&entry.path, entry.is_dir) {
                    self.stats.artifacts_found += 1;
                    self.stats.total_artifact_bytes += outcome.bytes;
                    self.stats.measured_files += outcome.files;
                    for issue in outcome.issues {
                        self.push_issue(issue.path, issue.message);
                    }
                    self.artifacts.push(Artifact {
                        path: entry.path.to_string_lossy().into_owned(),
                        name: entry.name,
                        kind: if entry.is_dir {
                            ArtifactKind::Directory
                        } else {
                            ArtifactKind::File
                        },
                        category: detection.category,
                        ecosystem: detection.ecosystem,
                        size_bytes: outcome.bytes,
                        file_count: outcome.files,
                        detection_reason: detection.reason,
                        detector: detector_id.to_string(),
                        confidence: detection.confidence,
                        safety: detection.safety,
                        project_path: context.project_path.clone(),
                    });
                    self.emit_progress(&entry.path);
                }
                // Artifact contents are measured once and never scanned again.
                continue;
            }

            if entry.is_dir {
                self.scan_directory(&entry.path, &context);
            }
        }
    }

    fn measure(&mut self, path: &Path, is_dir: bool) -> Option<MeasureOutcome> {
        let cancel = self.cancel;
        let current_bytes = &mut self.current_artifact_bytes;
        let on_progress = &mut self.on_progress;
        let stats = &self.stats;
        let outcome = measure_tree(path, is_dir, cancel, &mut |current, bytes| {
            *current_bytes = bytes;
            (on_progress)(StorageProgress {
                scanned: stats.directories_scanned,
                artifacts: stats.artifacts_found,
                bytes: stats.total_artifact_bytes + bytes,
                current_path: current.to_string_lossy().into_owned(),
            });
        });
        self.current_artifact_bytes = 0;
        outcome
    }

    fn is_cancelled(&mut self) -> bool {
        if self.cancel.load(Ordering::Relaxed) {
            self.cancelled = true;
        }
        self.cancelled
    }

    fn emit_progress(&mut self, path: &Path) {
        (self.on_progress)(StorageProgress {
            scanned: self.stats.directories_scanned,
            artifacts: self.stats.artifacts_found,
            bytes: self.stats.total_artifact_bytes + self.current_artifact_bytes,
            current_path: path.to_string_lossy().into_owned(),
        });
    }

    fn record_issue(&mut self, path: &Path, message: String) {
        self.push_issue(path.to_string_lossy().into_owned(), message);
    }

    fn push_issue(&mut self, path: String, message: String) {
        self.stats.errors += 1;
        if self.issues.len() < MAX_ISSUES {
            self.issues.push(ScanIssue { path, message });
        }
    }
}

struct EntryInfo {
    name: String,
    path: PathBuf,
    is_dir: bool,
    is_symlink: bool,
}

struct EntryNames {
    files: Vec<String>,
    dirs: Vec<String>,
}

fn read_entry_names(dir: &Path) -> Result<EntryNames, String> {
    let entries = fs::read_dir(dir).map_err(|err| err.to_string())?;
    let mut names = EntryNames {
        files: Vec::new(),
        dirs: Vec::new(),
    };
    for entry in entries {
        let entry = entry.map_err(|err| err.to_string())?;
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(_) => continue,
        };
        if file_type.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if file_type.is_dir() {
            names.dirs.push(name);
        } else {
            names.files.push(name);
        }
    }
    Ok(names)
}

fn read_entries(dir: &Path) -> Result<Vec<EntryInfo>, String> {
    let entries = fs::read_dir(dir).map_err(|err| err.to_string())?;
    let mut result = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => continue,
        };
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        result.push(EntryInfo {
            name,
            path: entry.path(),
            is_dir: file_type.is_dir(),
            is_symlink: file_type.is_symlink(),
        });
    }
    Ok(result)
}

struct MeasureOutcome {
    bytes: u64,
    files: u32,
    issues: Vec<ScanIssue>,
}

fn measure_tree(
    path: &Path,
    is_dir: bool,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(&Path, u64),
) -> Option<MeasureOutcome> {
    if cancel.load(Ordering::Relaxed) {
        return None;
    }
    let metadata = fs::symlink_metadata(path).ok()?;
    if metadata.file_type().is_symlink() {
        return None;
    }

    let mut outcome = MeasureOutcome {
        bytes: 0,
        files: 0,
        issues: Vec::new(),
    };

    if !is_dir {
        if metadata.is_file() {
            outcome.bytes = metadata.len();
            outcome.files = 1;
            on_progress(path, outcome.bytes);
            return Some(outcome);
        }
        return None;
    }

    let mut stack = vec![path.to_path_buf()];
    on_progress(path, 0);
    while let Some(dir) = stack.pop() {
        if cancel.load(Ordering::Relaxed) {
            return None;
        }
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(err) => {
                outcome.issues.push(ScanIssue {
                    path: dir.to_string_lossy().into_owned(),
                    message: err.to_string(),
                });
                continue;
            }
        };
        for entry in entries {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            let entry = match entry {
                Ok(entry) => entry,
                Err(err) => {
                    outcome.issues.push(ScanIssue {
                        path: dir.to_string_lossy().into_owned(),
                        message: err.to_string(),
                    });
                    continue;
                }
            };
            let file_type = match entry.file_type() {
                Ok(file_type) => file_type,
                Err(err) => {
                    outcome.issues.push(ScanIssue {
                        path: entry.path().to_string_lossy().into_owned(),
                        message: err.to_string(),
                    });
                    continue;
                }
            };
            if file_type.is_symlink() {
                // Links are never followed or counted as removable bytes.
                continue;
            }
            let child = entry.path();
            if file_type.is_dir() {
                stack.push(child);
            } else {
                match entry.metadata() {
                    Ok(meta) => {
                        outcome.bytes += meta.len();
                        outcome.files += 1;
                        on_progress(&child, outcome.bytes);
                    }
                    Err(err) => outcome.issues.push(ScanIssue {
                        path: child.to_string_lossy().into_owned(),
                        message: err.to_string(),
                    }),
                }
            }
        }
    }
    Some(outcome)
}

/// Measures a directory or file without following links. Used for global cache
/// locations, which live outside the scanned workspace root.
pub(crate) fn measure_path_size(path: &Path, is_dir: bool) -> (u64, u32) {
    let cancel = AtomicBool::new(false);
    measure_tree(path, is_dir, &cancel, &mut |_, _| {})
        .map(|outcome| (outcome.bytes, outcome.files))
        .unwrap_or((0, 0))
}

/// Re-validates a single cleanup candidate using the same detector registry as
/// a full scan. The cleanup module calls this through the analyzer's public
/// interface before deleting anything.
pub(crate) fn inspect_candidate(root: &Path, candidate: &Path) -> Result<Artifact, String> {
    let root = shared_fs::absolute_path(root)?;
    let candidate = shared_fs::absolute_path(candidate)?;
    let relative = candidate
        .strip_prefix(&root)
        .map_err(|_| format!("Path is outside the scanned root: {}", candidate.display()))?;
    if relative.as_os_str().is_empty() {
        return Err("Refusing to treat the scanned root itself as an artifact".to_string());
    }
    let name = candidate
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| "Candidate has no file name".to_string())?;

    let metadata = fs::symlink_metadata(&candidate)
        .map_err(|err| format!("Cannot access {}: {err}", candidate.display()))?;
    if metadata.file_type().is_symlink() {
        return Err("Symbolic links cannot be cleaned".to_string());
    }
    if !metadata.is_dir() && !metadata.is_file() {
        return Err("Only regular files and directories can be cleaned".to_string());
    }

    let mut context = ProjectContext::default();
    let parent_relative = relative.parent().unwrap_or_else(|| Path::new(""));
    let mut current = root.clone();
    observe_path(&mut context, &current);
    for component in parent_relative.components() {
        current.push(component.as_os_str());
        observe_path(&mut context, &current);
    }

    let (detection, detector_id) = detectors::detect(&name, metadata.is_dir(), &context)
        .ok_or_else(|| {
            "The selected path is no longer recognized as a removable development artifact"
                .to_string()
        })?;
    if detection.safety == CleanupSafety::DoNotRecommend {
        return Err("This path is marked as do not remove".to_string());
    }

    let cancel = AtomicBool::new(false);
    let outcome = measure_tree(&candidate, metadata.is_dir(), &cancel, &mut |_, _| {})
        .ok_or_else(|| format!("Could not measure {}", candidate.display()))?;
    Ok(Artifact {
        path: candidate.to_string_lossy().into_owned(),
        name,
        kind: if metadata.is_dir() {
            ArtifactKind::Directory
        } else {
            ArtifactKind::File
        },
        category: detection.category,
        ecosystem: detection.ecosystem,
        size_bytes: outcome.bytes,
        file_count: outcome.files,
        detection_reason: detection.reason,
        detector: detector_id.to_string(),
        confidence: detection.confidence,
        safety: detection.safety,
        project_path: context.project_path,
    })
}

fn observe_path(context: &mut ProjectContext, dir: &Path) {
    if let Ok(names) = read_entry_names(dir) {
        context.observe_directory(dir, &names.files, &names.dirs);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::storage_analyzer::models::{ArtifactCategory, Confidence, Ecosystem};

    struct Fixture {
        _temp: tempfile::TempDir,
        root: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            let temp = tempfile::tempdir().expect("temp dir");
            let root = temp.path().join("workspace");
            fs::create_dir_all(&root).expect("root");
            Self { _temp: temp, root }
        }

        fn write(&self, relative: &str, contents: &[u8]) -> PathBuf {
            let path = self.root.join(relative);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).expect("parent");
            }
            fs::write(&path, contents).expect("write");
            path
        }

        fn dir(&self, relative: &str) -> PathBuf {
            let path = self.root.join(relative);
            fs::create_dir_all(&path).expect("dir");
            path
        }
    }

    fn run_scan(root: &Path) -> StorageScanResult {
        scan(
            root,
            &StorageScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect("scan")
    }

    fn find<'a>(result: &'a StorageScanResult, suffix: &str) -> Option<&'a Artifact> {
        result
            .artifacts
            .iter()
            .find(|artifact| artifact.path.replace('\\', "/").ends_with(suffix))
    }

    #[test]
    fn detects_artifacts_across_ecosystems_and_sums_sizes() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"0123456789");
        fixture.write("web/dist/app.js", b"12345");
        fixture.write("service/Cargo.toml", b"[package]");
        fixture.write("service/target/debug/app.exe", b"123");
        fixture.write("py/pyproject.toml", b"[project]");
        fixture.write("py/.venv/pyvenv.cfg", b"home");
        fixture.write("py/__pycache__/mod.pyc", b"1234");
        fixture.write("plain/src/main.ts", b"source");
        fixture.write("plain/.env", b"SECRET=1");

        let result = run_scan(&fixture.root);

        assert!(!result.cancelled);
        let node_modules = find(&result, "/web/node_modules").expect("node_modules");
        assert_eq!(node_modules.category, ArtifactCategory::Dependencies);
        assert_eq!(node_modules.ecosystem, Ecosystem::JavaScript);
        assert_eq!(node_modules.safety, CleanupSafety::SafeToRegenerate);
        assert_eq!(node_modules.confidence, Confidence::High);
        assert_eq!(node_modules.size_bytes, 10);
        assert_eq!(node_modules.file_count, 1);
        assert_eq!(node_modules.detector, "javascript");
        assert!(node_modules.project_path.is_some());

        let dist = find(&result, "/web/dist").expect("dist");
        assert_eq!(dist.size_bytes, 5);
        assert_eq!(dist.safety, CleanupSafety::PotentiallyRemovable);

        let target = find(&result, "/service/target").expect("target");
        assert_eq!(target.ecosystem, Ecosystem::Rust);
        assert_eq!(target.size_bytes, 3);

        let venv = find(&result, "/py/.venv").expect("venv");
        assert_eq!(venv.ecosystem, Ecosystem::Python);
        assert_eq!(venv.safety, CleanupSafety::SafeToRegenerate);

        let pycache = find(&result, "/py/__pycache__").expect("pycache");
        assert_eq!(pycache.size_bytes, 4);

        assert!(find(&result, "plain/src").is_none());
        assert!(find(&result, ".env").is_none());
        assert_eq!(
            result.stats.total_artifact_bytes,
            result
                .artifacts
                .iter()
                .map(|artifact| artifact.size_bytes)
                .sum::<u64>()
        );
    }

    #[test]
    fn nested_artifacts_are_measured_once_not_reported_separately() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/a/package.json", b"{}");
        fixture.write("project/node_modules/a/node_modules/b/index.js", b"1234");
        fixture.write("project/src/index.ts", b"source");

        let result = run_scan(&fixture.root);

        assert_eq!(result.artifacts.len(), 1);
        assert_eq!(result.artifacts[0].name, "node_modules");
        assert_eq!(result.artifacts[0].file_count, 2);
        assert!(result
            .artifacts
            .iter()
            .all(|artifact| !artifact.path.contains("node_modules/a/node_modules")));
    }

    #[test]
    fn supports_files_and_unity_context() {
        let fixture = Fixture::new();
        fixture.dir("game/Assets");
        fixture.dir("game/ProjectSettings");
        fixture.write("game/Library/cache.dat", b"123456");
        fixture.write("game/Build/game.exe", b"12");
        fixture.write("game/Assets/script.cs", b"source");
        let src = fixture.write("src/.DS_Store", b"x");
        assert!(src.exists());

        let result = run_scan(&fixture.root);

        let library = find(&result, "/game/Library").expect("library");
        assert_eq!(library.ecosystem, Ecosystem::Unity);
        let build = find(&result, "/game/Build").expect("build");
        assert_eq!(build.safety, CleanupSafety::PotentiallyRemovable);
        let ds_store = find(&result, "/src/.DS_Store").expect("ds store");
        assert_eq!(ds_store.kind, ArtifactKind::File);
        assert_eq!(ds_store.size_bytes, 1);
    }

    #[test]
    fn skips_additional_ignored_directories() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/x.js", b"x");
        fixture.dir("vendor");
        fixture.write("vendor/cache/x", b"x");

        let result = scan(
            &fixture.root,
            &StorageScanOptions {
                additional_ignored: vec!["VENDOR".to_string(), " ".to_string()],
            },
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect("scan");

        assert!(find(&result, "/vendor").is_none());
        assert!(find(&result, "/project/node_modules").is_some());
        assert_eq!(result.stats.ignored_directories, 1);
    }

    #[test]
    fn does_not_follow_junctions_or_symlinks() {
        let fixture = Fixture::new();
        let outside = fixture._temp.path().join("outside");
        fs::create_dir_all(outside.join("node_modules")).expect("outside");
        fs::write(outside.join("node_modules/big.js"), vec![b'x'; 100]).expect("file");
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");

        #[cfg(windows)]
        {
            let link = fixture.root.join("project").join("link");
            let status = std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(&link)
                .arg(&outside)
                .output()
                .expect("junction");
            assert!(status.status.success());
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, fixture.root.join("project").join("link"))
                .expect("symlink");
        }

        let result = run_scan(&fixture.root);
        assert!(result
            .artifacts
            .iter()
            .all(|artifact| !artifact.path.contains("link")));
        assert_eq!(result.stats.total_artifact_bytes, 0);
    }

    #[test]
    fn cancelled_scan_returns_partial_result() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/node_modules/x.js", b"x");
        let cancel = Arc::new(AtomicBool::new(true));

        let result = scan(
            &fixture.root,
            &StorageScanOptions::default(),
            &cancel,
            &mut |_| {},
        )
        .expect("scan");

        assert!(result.cancelled);
        assert!(result.artifacts.is_empty());
        assert_eq!(result.stats.directories_scanned, 0);
    }

    #[test]
    fn cancels_when_token_is_signaled_during_scan() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/node_modules/x.js", b"x");
        let cancel = Arc::new(AtomicBool::new(false));
        let signal = Arc::clone(&cancel);
        let mut updates = 0;

        let result = scan(
            &fixture.root,
            &StorageScanOptions::default(),
            &cancel,
            &mut |_| {
                updates += 1;
                signal.store(true, Ordering::Relaxed);
            },
        )
        .expect("scan");

        assert!(result.cancelled);
        assert_eq!(updates, 1);
        assert!(result.artifacts.is_empty());
        assert_eq!(result.stats.directories_scanned, 1);
    }

    #[test]
    fn emits_progress_with_bytes_and_paths() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/x.js", b"1234");
        let mut updates = Vec::new();

        scan(
            &fixture.root,
            &StorageScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |progress| updates.push(progress),
        )
        .expect("scan");

        assert!(updates.iter().any(|progress| progress.artifacts == 1));
        assert!(updates.iter().any(|progress| progress.bytes == 4));
        assert!(updates
            .iter()
            .any(|progress| progress.current_path.ends_with("node_modules")));
    }

    #[test]
    fn inspect_candidate_revalidates_artifacts_and_rejects_other_paths() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/x.js", b"1234");
        fixture.write("project/src/app.ts", b"source");
        fixture.write("project/.env", b"SECRET");

        let artifact = inspect_candidate(&fixture.root, &fixture.root.join("project/node_modules"))
            .expect("valid artifact");
        assert_eq!(artifact.size_bytes, 4);
        assert_eq!(artifact.safety, CleanupSafety::SafeToRegenerate);

        for invalid in ["project/src", "project/.env", "project", "missing"] {
            assert!(
                inspect_candidate(&fixture.root, &fixture.root.join(invalid)).is_err(),
                "{invalid} must be rejected"
            );
        }
    }

    #[test]
    fn reports_missing_root() {
        let fixture = Fixture::new();
        let missing = fixture.root.join("missing");
        let error = scan(
            &missing,
            &StorageScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect_err("missing root");
        assert!(error.contains("Cannot access"));
    }
}
