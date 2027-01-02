use std::fmt::Write as _;

use coderlens_core::cleanup_manager::{CleanupItemStatus, CleanupResult};
use coderlens_core::git_explorer::{DirKind, DirectoryNode, RepoHead, ScanResult, TreeEntry};
use coderlens_core::storage_analyzer::{
    ArtifactCategory, CleanupSafety, GlobalCache, GlobalCacheCleanResult, GlobalCacheCleanupKind,
    StorageScanResult,
};

pub fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KiB", "MiB", "GiB", "TiB"];
    if bytes < 1024 {
        return format!("{bytes} B");
    }
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    format!("{value:.1} {}", UNITS[unit])
}

pub fn render_git_scan(result: &ScanResult) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "Root: {}", result.root);
    let _ = writeln!(out, "Cancelled: {}", result.cancelled);
    let _ = writeln!(out, "Duration: {} ms", result.duration_ms);
    let _ = writeln!(out, "Directories: {}", result.stats.directories);
    let _ = writeln!(out, "Repositories: {}", result.stats.repositories);
    let _ = writeln!(
        out,
        "Nested repositories: {}",
        result.stats.nested_repositories
    );
    let _ = writeln!(
        out,
        "Non-Git directories: {}",
        result.stats.non_git_directories
    );
    let _ = writeln!(
        out,
        "Ignored directories: {}",
        result.stats.ignored_directories
    );
    let _ = writeln!(out, "Errors: {}", result.stats.errors);
    let _ = writeln!(out, "Tree:");
    render_git_directory(&mut out, &result.tree, 0);
    out
}

fn render_git_directory(out: &mut String, node: &DirectoryNode, depth: usize) {
    let indent = "  ".repeat(depth);
    let nested = if node.nested { " (nested)" } else { "" };
    let _ = writeln!(
        out,
        "{indent}{}/ [{}]{nested} {}",
        node.name,
        dir_kind_label(node.kind),
        node.path
    );
    if let Some(note) = &node.note {
        let _ = writeln!(out, "{indent}  note: {note}");
    }
    if let Some(error) = &node.error {
        let _ = writeln!(out, "{indent}  error: {error}");
    }
    if let Some(repo) = &node.repo {
        let _ = writeln!(out, "{indent}  head: {}", repo_head_label(&repo.head));
        let remotes = if repo.remotes.is_empty() {
            "none".to_string()
        } else {
            repo.remotes
                .iter()
                .map(|remote| match &remote.push_url {
                    Some(push_url) => {
                        format!("{} {} (push: {push_url})", remote.name, remote.url)
                    }
                    None => format!("{} {}", remote.name, remote.url),
                })
                .collect::<Vec<_>>()
                .join(", ")
        };
        let _ = writeln!(out, "{indent}  remotes: {remotes}");
        let status = match &repo.status {
            None => "none (bare repository)".to_string(),
            Some(status) if status.clean => "clean".to_string(),
            Some(status) => format!(
                "modified={} untracked={} conflicts={}",
                status.modified, status.untracked, status.conflicts
            ),
        };
        let _ = writeln!(out, "{indent}  status: {status}");
        if let Some(commit) = &repo.last_commit {
            let _ = writeln!(
                out,
                "{indent}  last commit: {} {} {}",
                commit.hash, commit.date, commit.message
            );
        }
    }
    for child in &node.children {
        match child {
            TreeEntry::Directory(child) => render_git_directory(out, child, depth + 1),
            TreeEntry::File(file) => {
                let _ = writeln!(out, "{}{} {}", "  ".repeat(depth + 1), file.name, file.path);
            }
        }
    }
}

fn dir_kind_label(kind: DirKind) -> &'static str {
    match kind {
        DirKind::Repository => "repository",
        DirKind::InsideRepository => "inside repository",
        DirKind::NotRepository => "not a repository",
        DirKind::Ignored => "ignored",
        DirKind::Error => "error",
    }
}

fn repo_head_label(head: &RepoHead) -> String {
    match head {
        RepoHead::Branch { name } => format!("branch {name}"),
        RepoHead::Detached {
            commit: Some(commit),
        } => format!("detached at {commit}"),
        RepoHead::Detached { commit: None } => "detached".to_string(),
        RepoHead::Unborn {
            branch: Some(branch),
        } => format!("unborn branch {branch}"),
        RepoHead::Unborn { branch: None } => "unborn".to_string(),
    }
}

pub fn render_storage_scan(result: &StorageScanResult) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "Root: {}", result.root);
    let _ = writeln!(out, "Cancelled: {}", result.cancelled);
    let _ = writeln!(out, "Duration: {} ms", result.duration_ms);
    let _ = writeln!(
        out,
        "Directories scanned: {}",
        result.stats.directories_scanned
    );
    let _ = writeln!(out, "Artifacts found: {}", result.stats.artifacts_found);
    let _ = writeln!(
        out,
        "Total artifact bytes: {} ({})",
        result.stats.total_artifact_bytes,
        format_bytes(result.stats.total_artifact_bytes)
    );
    let _ = writeln!(out, "Measured files: {}", result.stats.measured_files);
    let _ = writeln!(
        out,
        "Ignored directories: {}",
        result.stats.ignored_directories
    );
    let _ = writeln!(out, "Errors: {}", result.stats.errors);

    if result.artifacts.is_empty() {
        let _ = writeln!(out, "Artifacts: none");
    } else {
        let _ = writeln!(out, "Artifacts ({}):", result.artifacts.len());
        for artifact in &result.artifacts {
            let _ = writeln!(
                out,
                "  {} [{}] {} / {}: {}",
                format_bytes(artifact.size_bytes),
                safety_label(artifact.safety),
                category_label(artifact.category),
                format!("{:?}", artifact.ecosystem).to_lowercase(),
                artifact.path
            );
            let _ = writeln!(
                out,
                "    name={} files={} detector={} confidence={:?}",
                artifact.name,
                artifact.file_count,
                artifact.detector,
                format!("{:?}", artifact.confidence).to_lowercase()
            );
            let _ = writeln!(out, "    reason: {}", artifact.detection_reason);
            if let Some(project_path) = &artifact.project_path {
                let _ = writeln!(out, "    project: {project_path}");
            }
        }
    }

    if !result.issues.is_empty() {
        let _ = writeln!(out, "Issues ({}):", result.issues.len());
        for issue in &result.issues {
            let _ = writeln!(out, "  {}: {}", issue.path, issue.message);
        }
    }
    out
}

fn safety_label(safety: CleanupSafety) -> &'static str {
    match safety {
        CleanupSafety::SafeToRegenerate => "safe to regenerate",
        CleanupSafety::PotentiallyRemovable => "potentially removable",
        CleanupSafety::RequiresCaution => "requires caution",
        CleanupSafety::DoNotRecommend => "do not recommend",
    }
}

fn category_label(category: ArtifactCategory) -> &'static str {
    match category {
        ArtifactCategory::Dependencies => "dependencies",
        ArtifactCategory::BuildOutput => "build output",
        ArtifactCategory::Cache => "cache",
        ArtifactCategory::Coverage => "coverage",
        ArtifactCategory::Logs => "logs",
        ArtifactCategory::Temp => "temp",
        ArtifactCategory::Generated => "generated",
    }
}

pub fn render_cleanup(result: &CleanupResult) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "Root: {}", result.root);
    let mode = if result.dry_run {
        "preview (dry run)"
    } else {
        "apply"
    };
    let _ = writeln!(out, "Mode: {mode}");
    let _ = writeln!(out, "Requested: {}", result.requested);
    let _ = writeln!(out, "Removed: {}", result.removed);
    let _ = writeln!(out, "Failed: {}", result.failed);
    let _ = writeln!(out, "Skipped: {}", result.skipped);
    let freed_label = if result.dry_run {
        "Would free"
    } else {
        "Freed"
    };
    let _ = writeln!(
        out,
        "{freed_label}: {} ({})",
        result.freed_bytes,
        format_bytes(result.freed_bytes)
    );
    let _ = writeln!(out, "Duration: {} ms", result.duration_ms);

    if result.items.is_empty() {
        let _ = writeln!(out, "Items: none");
    } else {
        let _ = writeln!(out, "Items ({}):", result.items.len());
        for item in &result.items {
            let mut line = format!(
                "  [{}] {} ({}) - {}",
                cleanup_status_label(item.status),
                item.path,
                item.name,
                format_bytes(item.size_bytes)
            );
            if let Some(reason) = &item.reason {
                let _ = write!(line, " - {reason}");
            }
            let _ = writeln!(out, "{line}");
        }
    }
    out
}

fn cleanup_status_label(status: CleanupItemStatus) -> &'static str {
    match status {
        CleanupItemStatus::Removed => "removed",
        CleanupItemStatus::WouldRemove => "would remove",
        CleanupItemStatus::Failed => "failed",
        CleanupItemStatus::Skipped => "skipped",
    }
}

pub fn render_caches_list(caches: &[GlobalCache]) -> String {
    let mut out = String::new();
    if caches.is_empty() {
        let _ = writeln!(out, "Global caches: none");
        return out;
    }

    let _ = writeln!(out, "Global caches ({}):", caches.len());
    for cache in caches {
        let _ = writeln!(
            out,
            "  {} [{}] {}: {} ({})",
            format_bytes(cache.size_bytes),
            cleanup_kind_label(cache.cleanup_kind),
            format!("{:?}", cache.ecosystem).to_lowercase(),
            cache.name,
            cache.id
        );
        let _ = writeln!(out, "    path: {}", cache.path);
        let _ = writeln!(out, "    files: {}", cache.file_count);
        let _ = writeln!(out, "    description: {}", cache.description);
        if let Some(hint) = &cache.cleanup_hint {
            let _ = writeln!(out, "    cleanup hint: {hint}");
        }
    }
    out
}

fn cleanup_kind_label(kind: GlobalCacheCleanupKind) -> &'static str {
    match kind {
        GlobalCacheCleanupKind::OfficialCommand => "official command",
        GlobalCacheCleanupKind::Manual => "manual",
    }
}

pub fn render_cache_clean(result: &GlobalCacheCleanResult) -> String {
    format!(
        "Cache: {} ({})\nMessage: {}\n",
        result.name, result.id, result.message
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use coderlens_core::storage_analyzer::Ecosystem;

    #[test]
    fn formats_byte_sizes() {
        assert_eq!(format_bytes(0), "0 B");
        assert_eq!(format_bytes(10), "10 B");
        assert_eq!(format_bytes(1024), "1.0 KiB");
        assert_eq!(format_bytes(1536), "1.5 KiB");
        assert_eq!(format_bytes(1024 * 1024), "1.0 MiB");
    }

    #[test]
    fn renders_global_cache_lists() {
        let caches = vec![
            GlobalCache {
                id: "npm-cache".to_string(),
                name: "npm cache".to_string(),
                ecosystem: Ecosystem::JavaScript,
                path: "/home/user/.npm".to_string(),
                size_bytes: 1024,
                file_count: 12,
                description: "Downloaded npm packages.".to_string(),
                cleanup_kind: GlobalCacheCleanupKind::OfficialCommand,
                cleanup_hint: None,
            },
            GlobalCache {
                id: "yarn-cache".to_string(),
                name: "Yarn cache".to_string(),
                ecosystem: Ecosystem::JavaScript,
                path: "/home/user/.cache/yarn".to_string(),
                size_bytes: 2048,
                file_count: 3,
                description: "Yarn package cache.".to_string(),
                cleanup_kind: GlobalCacheCleanupKind::Manual,
                cleanup_hint: Some("Run yarn cache clean.".to_string()),
            },
        ];

        let text = render_caches_list(&caches);
        assert!(text.contains("Global caches (2):"));
        assert!(text.contains("1.0 KiB [official command] javascript: npm cache (npm-cache)"));
        assert!(text.contains("2.0 KiB [manual] javascript: Yarn cache (yarn-cache)"));
        assert!(text.contains("cleanup hint: Run yarn cache clean."));
        assert_eq!(render_caches_list(&[]), "Global caches: none\n");
    }

    #[test]
    fn renders_global_cache_clean_results() {
        let result = GlobalCacheCleanResult {
            id: "npm-cache".to_string(),
            name: "npm cache".to_string(),
            message: "Cleaned npm cache using npm.".to_string(),
        };
        let text = render_cache_clean(&result);
        assert!(text.contains("Cache: npm cache (npm-cache)"));
        assert!(text.contains("Message: Cleaned npm cache using npm."));
    }
}
