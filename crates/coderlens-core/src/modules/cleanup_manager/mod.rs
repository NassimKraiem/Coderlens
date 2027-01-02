//! Cleanup Manager feature: validates and removes artifacts reported by the
//! Storage Analyzer.
//!
//! Deletion is intentionally isolated in this module. Every candidate is
//! revalidated through the analyzer's public interface and must pass canonical
//! root containment, symlink and `.git` checks before removal.

pub mod models;
mod service;

pub use models::*;
pub use service::cleanup;

#[cfg(test)]
mod tests {
    use super::models::{CleanupItemStatus, CleanupResult};
    use super::service::cleanup;
    use std::fs;
    use std::path::{Path, PathBuf};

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

    fn run(root: &Path, paths: &[PathBuf]) -> CleanupResult {
        let paths: Vec<String> = paths
            .iter()
            .map(|path| path.to_string_lossy().into_owned())
            .collect();
        cleanup(&root.to_string_lossy(), &paths, false, &mut |_| {}).expect("cleanup")
    }

    fn run_preview(root: &Path, paths: &[PathBuf]) -> CleanupResult {
        let paths: Vec<String> = paths
            .iter()
            .map(|path| path.to_string_lossy().into_owned())
            .collect();
        cleanup(&root.to_string_lossy(), &paths, true, &mut |_| {}).expect("preview")
    }

    #[test]
    fn removes_valid_artifact_and_skips_everything_else() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"0123456789");
        fixture.write("web/src/app.ts", b"source");
        fixture.write("web/.env", b"SECRET=1");
        let outside = fixture._temp.path().join("outside");
        fs::create_dir_all(&outside).expect("outside");
        fs::write(outside.join("data.txt"), b"keep").expect("outside file");

        let node_modules = fixture.root.join("web/node_modules");
        let result = run(
            &fixture.root,
            &[
                node_modules.clone(),
                fixture.root.clone(),
                fixture.root.join("web/src"),
                fixture.root.join("web/.env"),
                outside.clone(),
                fixture.root.join("missing"),
            ],
        );

        assert_eq!(result.requested, 6);
        assert_eq!(result.removed, 1);
        assert_eq!(result.failed, 0);
        assert_eq!(result.skipped, 5);
        assert_eq!(result.freed_bytes, 10);
        assert!(!node_modules.exists());
        assert!(fixture.root.join("web/src/app.ts").exists());
        assert!(fixture.root.join("web/.env").exists());
        assert!(outside.join("data.txt").exists());

        let removed: Vec<_> = result
            .items
            .iter()
            .filter(|item| item.status == CleanupItemStatus::Removed)
            .collect();
        assert_eq!(removed.len(), 1);
        assert_eq!(removed[0].name, "node_modules");
        assert_eq!(removed[0].size_bytes, 10);
    }

    #[test]
    fn skips_nested_overlapping_selection() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"12345");
        fixture.write("web/node_modules/.cache/data.bin", b"123");

        let node_modules = fixture.root.join("web/node_modules");
        let nested_cache = node_modules.join(".cache");
        let result = run(&fixture.root, &[nested_cache.clone(), node_modules.clone()]);

        assert_eq!(result.requested, 2);
        assert_eq!(result.removed, 1);
        assert_eq!(result.skipped, 1);
        assert_eq!(result.freed_bytes, 8);
        assert!(!node_modules.exists());
        let skipped = result
            .items
            .iter()
            .find(|item| item.status == CleanupItemStatus::Skipped)
            .expect("nested skip");
        assert_eq!(skipped.path, nested_cache.to_string_lossy());
        assert!(skipped
            .reason
            .as_deref()
            .unwrap_or_default()
            .contains("parent artifact"));
    }

    #[test]
    fn skips_duplicate_and_non_artifact_paths() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/a.js", b"x");
        let node_modules = fixture.root.join("project/node_modules");

        let result = run(&fixture.root, &[node_modules.clone(), node_modules.clone()]);

        assert_eq!(result.removed, 1);
        assert_eq!(result.skipped, 1);
        let skipped = result
            .items
            .iter()
            .find(|item| item.status == CleanupItemStatus::Skipped)
            .expect("duplicate skip");
        assert!(skipped
            .reason
            .as_deref()
            .unwrap_or_default()
            .contains("Duplicate"));
    }

    #[test]
    fn skips_junction_without_touching_target() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        let outside = fixture.dir("outside");
        fs::write(outside.join("keep.txt"), b"keep").expect("outside file");
        let link = fixture.root.join("project").join("node_modules");

        #[cfg(windows)]
        {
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
            std::os::unix::fs::symlink(&outside, &link).expect("symlink");
        }

        let result = run(&fixture.root, std::slice::from_ref(&link));
        assert_eq!(result.removed, 0);
        assert_eq!(result.skipped, 1);
        assert!(outside.join("keep.txt").exists());
    }

    #[test]
    fn reports_progress_for_each_requested_item() {
        let fixture = Fixture::new();
        fixture.write("project/package.json", b"{}");
        fixture.write("project/package-lock.json", b"{}");
        fixture.write("project/node_modules/a.js", b"12");
        let node_modules = fixture.root.join("project/node_modules");
        let paths = vec![
            node_modules.to_string_lossy().into_owned(),
            fixture.root.join("missing").to_string_lossy().into_owned(),
        ];
        let mut updates = Vec::new();

        let result = cleanup(
            &fixture.root.to_string_lossy(),
            &paths,
            false,
            &mut |progress| updates.push(progress),
        )
        .expect("cleanup");

        assert_eq!(result.removed, 1);
        assert_eq!(updates.len(), 2);
        assert_eq!(updates.last().expect("last").completed, 2);
        assert_eq!(updates.last().expect("last").total, 2);
        assert_eq!(updates.last().expect("last").freed_bytes, 2);
    }

    #[test]
    fn rejects_missing_or_non_directory_root() {
        let fixture = Fixture::new();
        assert!(cleanup(
            &fixture.root.join("missing").to_string_lossy(),
            &[],
            false,
            &mut |_| {},
        )
        .is_err());
        let file = fixture.write("file.txt", b"x");
        let error = cleanup(
            &file.to_string_lossy(),
            &[file.to_string_lossy().into_owned()],
            false,
            &mut |_| {},
        )
        .expect_err("file root");
        assert!(error.contains("not a directory"));
    }

    #[test]
    fn preview_reports_candidates_without_deleting_anything() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"0123456789");
        fixture.write("web/src/app.ts", b"source");
        let outside = fixture._temp.path().join("outside");
        fs::create_dir_all(&outside).expect("outside");
        fs::write(outside.join("data.txt"), b"keep").expect("outside file");

        let node_modules = fixture.root.join("web/node_modules");
        let result = run_preview(
            &fixture.root,
            &[
                node_modules.clone(),
                fixture.root.join("web/src"),
                fixture.root.clone(),
                outside.clone(),
                fixture.root.join("missing"),
            ],
        );

        assert!(result.dry_run);
        assert_eq!(result.requested, 5);
        assert_eq!(result.removed, 0);
        assert_eq!(result.failed, 0);
        assert_eq!(result.skipped, 4);
        assert_eq!(result.freed_bytes, 10);
        assert!(node_modules.join("pkg/index.js").exists());
        assert!(fixture.root.join("web/src/app.ts").exists());
        assert!(outside.join("data.txt").exists());

        let would_remove: Vec<_> = result
            .items
            .iter()
            .filter(|item| item.status == CleanupItemStatus::WouldRemove)
            .collect();
        assert_eq!(would_remove.len(), 1);
        assert_eq!(would_remove[0].name, "node_modules");
        assert_eq!(would_remove[0].size_bytes, 10);
    }

    #[test]
    fn preview_skips_duplicate_and_overlapping_selections() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"12345");
        let node_modules = fixture.root.join("web/node_modules");
        let nested = node_modules.join("pkg");
        let result = run_preview(
            &fixture.root,
            &[nested.clone(), node_modules.clone(), node_modules.clone()],
        );

        assert!(result.dry_run);
        assert_eq!(result.removed, 0);
        assert_eq!(result.skipped, 2);
        assert_eq!(
            result
                .items
                .iter()
                .filter(|item| item.status == CleanupItemStatus::WouldRemove)
                .count(),
            1
        );
        assert!(nested.join("index.js").exists());
    }

    #[test]
    fn preview_and_apply_share_safety_and_accounting() {
        let fixture = Fixture::new();
        fixture.write("web/package.json", b"{}");
        fixture.write("web/package-lock.json", b"{}");
        fixture.write("web/node_modules/pkg/index.js", b"0123456789");
        fixture.write("web/src/app.ts", b"source");
        let node_modules = fixture.root.join("web/node_modules");
        let paths = [
            node_modules.clone(),
            fixture.root.join("web/src"),
            fixture.root.clone(),
            fixture.root.join("missing"),
            node_modules.clone(),
        ];

        let preview = run_preview(&fixture.root, &paths);
        assert!(preview.dry_run);
        assert!(node_modules.exists());

        let applied = run(&fixture.root, &paths);
        assert!(!applied.dry_run);
        assert!(!node_modules.exists());

        assert_eq!(preview.requested, applied.requested);
        assert_eq!(preview.freed_bytes, applied.freed_bytes);
        assert_eq!(preview.skipped, applied.skipped);
        assert_eq!(preview.failed, applied.failed);
        assert_eq!(preview.removed, 0);
        assert_eq!(
            applied.removed,
            preview
                .items
                .iter()
                .filter(|item| item.status == CleanupItemStatus::WouldRemove)
                .count() as u32
        );
        assert_eq!(preview.items.len(), applied.items.len());
        for (preview_item, applied_item) in preview.items.iter().zip(applied.items.iter()) {
            assert_eq!(preview_item.path, applied_item.path);
            assert_eq!(preview_item.name, applied_item.name);
            assert_eq!(preview_item.size_bytes, applied_item.size_bytes);
            assert_eq!(preview_item.reason, applied_item.reason);
            match preview_item.status {
                CleanupItemStatus::WouldRemove => {
                    assert_eq!(applied_item.status, CleanupItemStatus::Removed);
                }
                other => assert_eq!(other, applied_item.status),
            }
        }
    }
}
