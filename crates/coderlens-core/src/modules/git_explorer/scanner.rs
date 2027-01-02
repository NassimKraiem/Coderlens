use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use crate::shared::fs as shared_fs;

use super::git;
use super::models::{
    DirKind, DirectoryNode, FileNode, Progress, ScanOptions, ScanResult, ScanStats, TreeEntry,
};

pub const DEFAULT_IGNORED_DIRECTORIES: &[&str] = &[
    "node_modules",
    ".next",
    "dist",
    "build",
    ".venv",
    "venv",
    "__pycache__",
    "vendor",
    "bin",
    "obj",
];

pub fn default_ignored_directories() -> Vec<String> {
    DEFAULT_IGNORED_DIRECTORIES
        .iter()
        .map(|name| (*name).to_string())
        .collect()
}

pub fn scan(
    root: &Path,
    options: &ScanOptions,
    cancel: &Arc<AtomicBool>,
    on_progress: &mut dyn FnMut(Progress),
) -> Result<ScanResult, String> {
    let root = shared_fs::absolute_path(root)?;
    let metadata =
        fs::metadata(&root).map_err(|err| format!("Cannot access {}: {err}", root.display()))?;
    if !metadata.is_dir() {
        return Err(format!("{} is not a directory", root.display()));
    }
    git::git_available()?;

    let ignored = build_ignore_set(&options.additional_ignored);
    let inside_parent = git::is_inside_repository(&root);
    let started = Instant::now();
    let mut scanner = Scanner {
        ignored,
        include_files: options.include_files,
        cancel: cancel.as_ref(),
        on_progress,
        cancelled: false,
        stats: ScanStats::default(),
    };
    let tree = scanner.scan_directory(&root, shared_fs::root_name(&root), inside_parent);

    Ok(ScanResult {
        root: root.to_string_lossy().into_owned(),
        cancelled: scanner.cancelled,
        duration_ms: started.elapsed().as_millis() as u64,
        stats: scanner.stats,
        tree,
    })
}

struct Scanner<'a> {
    ignored: HashSet<String>,
    include_files: bool,
    cancel: &'a AtomicBool,
    on_progress: &'a mut dyn FnMut(Progress),
    cancelled: bool,
    stats: ScanStats,
}

impl Scanner<'_> {
    fn scan_directory(&mut self, dir: &Path, name: String, inside_parent: bool) -> DirectoryNode {
        self.stats.directories += 1;
        self.emit_progress(dir);

        let mut node = DirectoryNode::new(name, dir.to_string_lossy().into_owned());
        let marker_present = git::has_repository_marker(dir);
        let child_inside_repo = inside_parent || marker_present;
        let mut detected_bare = None;

        if marker_present {
            match git::probe_repository(dir) {
                Ok(Some(probe)) => match git::inspect_repository(dir, &probe) {
                    Ok(repo) => {
                        detected_bare = Some(repo.is_bare);
                        node.repo = Some(repo);
                    }
                    Err(message) => self.record_error(&mut node, message),
                },
                Ok(None) => {}
                Err(message) => self.record_error(&mut node, message),
            }
        }

        if let Some(is_bare) = detected_bare {
            node.kind = DirKind::Repository;
            node.nested = inside_parent;
            self.stats.repositories += 1;
            if inside_parent {
                self.stats.nested_repositories += 1;
            }
            self.emit_progress(dir);
            if is_bare {
                return node;
            }
        }

        let mut children: Vec<TreeEntry> = Vec::new();
        let mut read_error: Option<String> = None;

        match fs::read_dir(dir) {
            Ok(entries) => {
                for entry in entries {
                    if self.is_cancelled() {
                        break;
                    }
                    let entry = match entry {
                        Ok(entry) => entry,
                        Err(err) => {
                            self.record_entry_error(&mut children, dir, io_error_message(&err));
                            continue;
                        }
                    };
                    let entry_name = entry.file_name().to_string_lossy().into_owned();
                    if entry_name.eq_ignore_ascii_case(".git") {
                        continue;
                    }
                    let path = entry.path();
                    let file_type = match entry.file_type() {
                        Ok(file_type) => file_type,
                        Err(err) => {
                            self.record_entry_error(&mut children, &path, io_error_message(&err));
                            continue;
                        }
                    };

                    if file_type.is_symlink() {
                        let points_to_directory = shared_fs::points_to_directory(&path);
                        if points_to_directory {
                            self.stats.ignored_directories += 1;
                            children.push(ignored_directory(
                                entry_name,
                                &path,
                                "Symbolic link to a directory (not followed)".to_string(),
                            ));
                        } else if self.include_files {
                            children.push(file_entry(entry_name, &path));
                        }
                        continue;
                    }

                    if file_type.is_dir() {
                        if self.ignored.contains(&entry_name.to_lowercase()) {
                            self.stats.ignored_directories += 1;
                            children.push(ignored_directory(
                                entry_name.clone(),
                                &path,
                                format!("Excluded by ignore rule \"{entry_name}\""),
                            ));
                            continue;
                        }
                        let child = self.scan_directory(&path, entry_name, child_inside_repo);
                        children.push(TreeEntry::Directory(Box::new(child)));
                    } else if self.include_files {
                        children.push(file_entry(entry_name, &path));
                    }
                }
            }
            Err(err) => read_error = Some(io_error_message(&err)),
        }

        if let Some(message) = read_error {
            match node.kind {
                DirKind::Repository => {
                    if node.error.is_none() {
                        node.error = Some(message);
                    }
                }
                DirKind::Error => {}
                _ => {
                    node.kind = DirKind::Error;
                    node.error = Some(message);
                    self.stats.errors += 1;
                }
            }
        }

        if node.kind == DirKind::NotRepository {
            if inside_parent {
                node.kind = DirKind::InsideRepository;
            } else {
                self.stats.non_git_directories += 1;
            }
        }

        sort_entries(&mut children);
        node.children = children;
        node
    }

    fn is_cancelled(&mut self) -> bool {
        if self.cancel.load(Ordering::Relaxed) {
            self.cancelled = true;
        }
        self.cancelled
    }

    fn emit_progress(&mut self, dir: &Path) {
        let progress = Progress {
            scanned: self.stats.directories,
            repositories: self.stats.repositories,
            current_path: dir.to_string_lossy().into_owned(),
        };
        (self.on_progress)(progress);
    }

    fn record_error(&mut self, node: &mut DirectoryNode, message: String) {
        node.kind = DirKind::Error;
        node.error = Some(message);
        self.stats.errors += 1;
    }

    fn record_entry_error(&mut self, children: &mut Vec<TreeEntry>, path: &Path, message: String) {
        self.stats.errors += 1;
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "<unknown>".to_string());
        let mut node = DirectoryNode::new(name, path.to_string_lossy().into_owned());
        node.kind = DirKind::Error;
        node.error = Some(message);
        children.push(TreeEntry::Directory(Box::new(node)));
    }
}

fn build_ignore_set(additional: &[String]) -> HashSet<String> {
    DEFAULT_IGNORED_DIRECTORIES
        .iter()
        .copied()
        .chain(additional.iter().map(String::as_str))
        .map(|name| name.trim().to_lowercase())
        .filter(|name| !name.is_empty())
        .collect()
}

fn ignored_directory(name: String, path: &Path, note: String) -> TreeEntry {
    let mut node = DirectoryNode::new(name, path.to_string_lossy().into_owned());
    node.kind = DirKind::Ignored;
    node.note = Some(note);
    TreeEntry::Directory(Box::new(node))
}

fn file_entry(name: String, path: &Path) -> TreeEntry {
    TreeEntry::File(FileNode {
        name,
        path: path.to_string_lossy().into_owned(),
    })
}

fn io_error_message(err: &std::io::Error) -> String {
    err.to_string()
}

fn sort_entries(entries: &mut [TreeEntry]) {
    entries.sort_by(|a, b| {
        let a_is_dir = matches!(a, TreeEntry::Directory(_));
        let b_is_dir = matches!(b, TreeEntry::Directory(_));
        b_is_dir
            .cmp(&a_is_dir)
            .then_with(|| a.name().to_lowercase().cmp(&b.name().to_lowercase()))
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::git_explorer::models::{RemoteInfo, RepoHead, WorktreeStatus};
    use std::path::PathBuf;
    use std::process::Command;

    struct Fixture {
        _temp: tempfile::TempDir,
        root: PathBuf,
    }

    impl Fixture {
        fn new(root_name: &str) -> Self {
            let temp = tempfile::tempdir().expect("create temp dir");
            let root = temp.path().join(root_name);
            fs::create_dir_all(&root).expect("create workspace root");
            Self { _temp: temp, root }
        }

        fn path(&self, relative: &str) -> PathBuf {
            self.root.join(relative)
        }

        fn repo(&self, relative: &str, branch: &str) -> PathBuf {
            let dir = self.path(relative);
            fs::create_dir_all(&dir).expect("create repo dir");
            run_git(&dir, &["init", "-q", "-b", branch]);
            commit_file(&dir, "tracked.txt", "tracked", "initial commit");
            dir
        }
    }

    fn git_command(dir: &Path, args: &[&str]) -> Command {
        let mut cmd = Command::new("git");
        cmd.arg("-C")
            .arg(dir)
            .args(["-c", "commit.gpgsign=false"])
            .args(args)
            .env("GIT_AUTHOR_NAME", "Coderlens Test")
            .env("GIT_AUTHOR_EMAIL", "test@example.com")
            .env("GIT_COMMITTER_NAME", "Coderlens Test")
            .env("GIT_COMMITTER_EMAIL", "test@example.com")
            .env("GIT_CONFIG_NOSYSTEM", "1");
        cmd
    }

    fn run_git(dir: &Path, args: &[&str]) {
        let output = git_command(dir, args).output().expect("run git");
        assert!(
            output.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }

    fn run_git_failing(dir: &Path, args: &[&str]) {
        let output = git_command(dir, args).output().expect("run git");
        assert!(
            !output.status.success(),
            "expected git {args:?} to fail, but it succeeded"
        );
    }

    fn commit_file(dir: &Path, file: &str, contents: &str, message: &str) {
        fs::write(dir.join(file), contents).expect("write file");
        run_git(dir, &["add", "."]);
        run_git(dir, &["commit", "-q", "-m", message]);
    }

    fn run_scan(root: &Path, options: &ScanOptions) -> ScanResult {
        scan(
            root,
            options,
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect("scan should succeed")
    }

    fn find<'a>(node: &'a DirectoryNode, path: &Path) -> Option<&'a DirectoryNode> {
        if Path::new(&node.path) == path {
            return Some(node);
        }
        for child in &node.children {
            if let TreeEntry::Directory(child) = child {
                if let Some(found) = find(child, path) {
                    return Some(found);
                }
            }
        }
        None
    }

    #[test]
    fn classifies_repositories_nested_repositories_and_plain_directories() {
        let fixture = Fixture::new("workspace");
        let alpha = fixture.repo("alpha", "main");
        run_git(
            &alpha,
            &[
                "remote",
                "add",
                "origin",
                "https://github.com/acme/alpha.git",
            ],
        );
        fs::create_dir_all(alpha.join("src")).expect("create src");
        let beta = alpha.join("beta");
        fixture.repo("alpha/beta", "feature");
        fs::create_dir_all(fixture.path("loose/deep")).expect("create deep");
        fs::write(fixture.path("notes.txt"), "notes").expect("write notes");

        let result = run_scan(&fixture.root, &ScanOptions::default());

        assert_eq!(
            result.stats,
            ScanStats {
                directories: 6,
                repositories: 2,
                nested_repositories: 1,
                non_git_directories: 3,
                errors: 0,
                ignored_directories: 0,
            }
        );
        assert_eq!(result.tree.kind, DirKind::NotRepository);
        assert_eq!(result.tree.children.len(), 2);

        let alpha_node = find(&result.tree, &alpha).expect("alpha node");
        assert_eq!(alpha_node.kind, DirKind::Repository);
        assert!(!alpha_node.nested);
        let repo = alpha_node.repo.as_ref().expect("alpha repo info");
        assert_eq!(repo.path, alpha.to_string_lossy());
        assert!(!repo.is_bare);
        assert!(!repo.is_worktree);
        assert_eq!(
            repo.head,
            RepoHead::Branch {
                name: "main".to_string()
            }
        );
        assert_eq!(
            repo.remotes,
            vec![RemoteInfo {
                name: "origin".to_string(),
                url: "https://github.com/acme/alpha.git".to_string(),
                push_url: None,
            }]
        );
        assert_eq!(repo.status, Some(WorktreeStatus::from_counts(0, 1, 0)));
        assert_eq!(
            repo.last_commit
                .as_ref()
                .map(|commit| commit.message.as_str()),
            Some("initial commit")
        );

        let src = find(&result.tree, &alpha.join("src")).expect("src node");
        assert_eq!(src.kind, DirKind::InsideRepository);
        assert!(!src.nested);

        let beta_node = find(&result.tree, &beta).expect("beta node");
        assert_eq!(beta_node.kind, DirKind::Repository);
        assert!(beta_node.nested);

        let loose = find(&result.tree, &fixture.path("loose")).expect("loose node");
        assert_eq!(loose.kind, DirKind::NotRepository);
        assert_eq!(
            find(&result.tree, &fixture.path("loose/deep"))
                .expect("deep node")
                .kind,
            DirKind::NotRepository
        );
    }

    #[test]
    fn detects_worktrees_and_bare_repositories() {
        let fixture = Fixture::new("workspace");
        let main = fixture.repo("main", "main");
        run_git(&main, &["worktree", "add", "-q", "../wt", "-b", "wtbranch"]);
        run_git(
            &fixture.root,
            &[
                "clone",
                "-q",
                "--bare",
                main.to_str().expect("utf-8 path"),
                "bare.git",
            ],
        );

        let result = run_scan(&fixture.root, &ScanOptions::default());

        assert_eq!(result.stats.directories, 4);
        assert_eq!(result.stats.repositories, 3);
        assert_eq!(result.stats.nested_repositories, 0);
        assert_eq!(result.stats.non_git_directories, 1);

        let worktree = find(&result.tree, &fixture.path("wt")).expect("wt node");
        assert_eq!(worktree.kind, DirKind::Repository);
        let worktree_repo = worktree.repo.as_ref().expect("wt repo info");
        assert!(worktree_repo.is_worktree);
        assert!(!worktree_repo.is_bare);
        assert_eq!(
            worktree_repo.head,
            RepoHead::Branch {
                name: "wtbranch".to_string()
            }
        );

        let bare = find(&result.tree, &fixture.path("bare.git")).expect("bare node");
        assert_eq!(bare.kind, DirKind::Repository);
        assert!(bare.children.is_empty());
        let bare_repo = bare.repo.as_ref().expect("bare repo info");
        assert!(bare_repo.is_bare);
        assert!(!bare_repo.is_worktree);
        assert_eq!(bare_repo.status, None);
        assert_eq!(
            bare_repo.head,
            RepoHead::Branch {
                name: "main".to_string()
            }
        );
        assert!(bare_repo.last_commit.is_some());
    }

    #[test]
    fn directory_inside_an_outer_repository_is_not_an_independent_repository() {
        let fixture = Fixture::new("workspace");
        let outer = fixture.repo("outer", "main");
        let packages = outer.join("packages");
        fixture.repo("outer/packages/app", "main");
        fs::create_dir_all(&packages).expect("create packages");

        let result = run_scan(&packages, &ScanOptions::default());

        assert_eq!(result.tree.kind, DirKind::InsideRepository);
        assert_eq!(result.stats.repositories, 1);
        assert_eq!(result.stats.nested_repositories, 1);
        assert_eq!(result.stats.non_git_directories, 0);

        let app = find(&result.tree, &packages.join("app")).expect("app node");
        assert_eq!(app.kind, DirKind::Repository);
        assert!(app.nested);
    }

    #[test]
    fn reports_unborn_detached_and_dirty_repositories() {
        let fixture = Fixture::new("workspace");
        let unborn = fixture.path("unborn");
        fs::create_dir_all(&unborn).expect("create unborn");
        run_git(&unborn, &["init", "-q", "-b", "trunk"]);

        let detached = fixture.repo("detached", "main");
        commit_file(&detached, "second.txt", "two", "second commit");
        run_git(&detached, &["checkout", "-q", "--detach", "HEAD"]);

        let dirty = fixture.repo("dirty", "main");
        commit_file(&dirty, "base.txt", "base", "base");
        run_git(&dirty, &["checkout", "-q", "-b", "feature"]);
        commit_file(&dirty, "base.txt", "feature", "feature change");
        run_git(&dirty, &["checkout", "-q", "main"]);
        commit_file(&dirty, "base.txt", "main", "main change");
        run_git_failing(&dirty, &["merge", "feature"]);
        fs::write(dirty.join("untracked.txt"), "u").expect("write untracked");
        fs::write(dirty.join("tracked.txt"), "modified").expect("modify tracked");

        let result = run_scan(&fixture.root, &ScanOptions::default());

        let unborn_node = find(&result.tree, &unborn).expect("unborn node");
        let unborn_repo = unborn_node.repo.as_ref().expect("unborn repo info");
        assert_eq!(
            unborn_repo.head,
            RepoHead::Unborn {
                branch: Some("trunk".to_string())
            }
        );
        assert_eq!(unborn_repo.last_commit, None);
        assert_eq!(
            unborn_repo.status,
            Some(WorktreeStatus::from_counts(0, 0, 0))
        );

        let detached_node = find(&result.tree, &detached).expect("detached node");
        let detached_repo = detached_node.repo.as_ref().expect("detached repo info");
        let head_short = git_command(&detached, &["rev-parse", "--short", "HEAD"])
            .output()
            .expect("rev-parse head");
        let head_short = String::from_utf8_lossy(&head_short.stdout)
            .trim()
            .to_string();
        assert_eq!(
            detached_repo.head,
            RepoHead::Detached {
                commit: Some(head_short)
            }
        );

        let dirty_node = find(&result.tree, &dirty).expect("dirty node");
        let dirty_repo = dirty_node.repo.as_ref().expect("dirty repo info");
        assert_eq!(
            dirty_repo.status,
            Some(WorktreeStatus::from_counts(1, 1, 1))
        );
        assert!(!dirty_repo.status.expect("status").clean);
        assert_eq!(
            dirty_repo
                .last_commit
                .as_ref()
                .map(|commit| commit.message.as_str()),
            Some("main change")
        );
    }

    #[test]
    fn skips_ignored_directories_and_symbolic_links() {
        let fixture = Fixture::new("workspace");
        fixture.repo("node_modules/hidden", "main");
        fixture.repo("keep", "main");
        fixture.repo("custom-ignored", "main");
        fs::create_dir_all(fixture.path("build")).expect("create build");

        #[cfg(windows)]
        {
            let link = fixture.path("junction");
            let status = Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(&link)
                .arg(fixture.path("keep"))
                .output()
                .expect("create junction");
            assert!(status.status.success(), "junction creation failed");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(fixture.path("keep"), fixture.path("junction"))
                .expect("create symlink");
        }

        let options = ScanOptions {
            additional_ignored: vec!["custom-ignored".to_string(), "  ".to_string()],
            include_files: false,
        };
        let result = run_scan(&fixture.root, &options);

        assert_eq!(result.stats.repositories, 1);
        assert_eq!(result.stats.nested_repositories, 0);
        assert_eq!(result.stats.ignored_directories, 4);
        assert_eq!(result.stats.directories, 2);

        let node_modules =
            find(&result.tree, &fixture.path("node_modules")).expect("node_modules node");
        assert_eq!(node_modules.kind, DirKind::Ignored);
        assert!(node_modules.children.is_empty());
        assert!(node_modules
            .note
            .as_deref()
            .unwrap_or_default()
            .contains("node_modules"));
        assert!(find(&result.tree, &fixture.path("node_modules/hidden")).is_none());

        let build = find(&result.tree, &fixture.path("build")).expect("build node");
        assert_eq!(build.kind, DirKind::Ignored);
        let custom = find(&result.tree, &fixture.path("custom-ignored")).expect("custom node");
        assert_eq!(custom.kind, DirKind::Ignored);

        let junction = find(&result.tree, &fixture.path("junction")).expect("junction node");
        assert_eq!(junction.kind, DirKind::Ignored);
        assert!(junction
            .note
            .as_deref()
            .unwrap_or_default()
            .contains("Symbolic link"));
    }

    #[test]
    fn lists_files_only_when_requested() {
        let fixture = Fixture::new("workspace");
        let repo = fixture.repo("alpha", "main");
        fs::write(repo.join("readme.md"), "readme").expect("write readme");
        fs::write(fixture.path("notes.txt"), "notes").expect("write notes");

        let without_files = run_scan(&fixture.root, &ScanOptions::default());
        let root_children = &without_files.tree.children;
        assert!(!root_children
            .iter()
            .any(|entry| matches!(entry, TreeEntry::File(_))));

        let options = ScanOptions {
            include_files: true,
            ..ScanOptions::default()
        };
        let with_files = run_scan(&fixture.root, &options);
        assert!(
            matches!(with_files.tree.children.last(), Some(TreeEntry::File(file)) if file.name == "notes.txt")
        );

        let alpha_node = find(&with_files.tree, &repo).expect("alpha node");
        let names: Vec<&str> = alpha_node.children.iter().map(TreeEntry::name).collect();
        assert_eq!(names, vec!["readme.md", "tracked.txt"]);
        assert!(alpha_node
            .children
            .iter()
            .all(|entry| matches!(entry, TreeEntry::File(_))));
    }

    #[test]
    fn cancelled_scan_returns_partial_result() {
        let fixture = Fixture::new("workspace");
        fixture.repo("alpha", "main");
        let cancel = Arc::new(AtomicBool::new(true));

        let result = scan(&fixture.root, &ScanOptions::default(), &cancel, &mut |_| {})
            .expect("scan should succeed");

        assert!(result.cancelled);
        assert_eq!(result.stats.directories, 1);
        assert!(result.tree.children.is_empty());
        assert_eq!(result.tree.kind, DirKind::NotRepository);
    }

    #[test]
    fn cancels_when_token_is_signaled_during_scan() {
        let fixture = Fixture::new("workspace");
        fixture.repo("alpha", "main");
        let cancel = Arc::new(AtomicBool::new(false));
        let signal = Arc::clone(&cancel);
        let mut updates = 0;

        let result = scan(&fixture.root, &ScanOptions::default(), &cancel, &mut |_| {
            updates += 1;
            signal.store(true, Ordering::Relaxed);
        })
        .expect("scan should succeed");

        assert!(result.cancelled);
        assert_eq!(updates, 1);
        assert_eq!(result.stats.directories, 1);
        assert!(result.tree.children.is_empty());
    }

    #[test]
    fn reports_progress_while_scanning() {
        let fixture = Fixture::new("workspace");
        fixture.repo("alpha", "main");
        fs::create_dir_all(fixture.path("loose")).expect("create loose");
        let mut updates = Vec::new();

        scan(
            &fixture.root,
            &ScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |progress| updates.push(progress),
        )
        .expect("scan should succeed");

        assert!(updates.iter().any(|progress| progress.repositories == 1));
        assert!(updates
            .iter()
            .any(|progress| progress.current_path.ends_with("alpha")));
        assert_eq!(updates.last().map(|progress| progress.scanned), Some(3));
    }

    #[test]
    fn rejects_missing_or_non_directory_roots() {
        let fixture = Fixture::new("workspace");
        let missing = fixture.path("missing");
        let error = scan(
            &missing,
            &ScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect_err("missing root should fail");
        assert!(error.contains("Cannot access"));

        let file = fixture.path("file.txt");
        fs::write(&file, "x").expect("write file");
        let error = scan(
            &file,
            &ScanOptions::default(),
            &Arc::new(AtomicBool::new(false)),
            &mut |_| {},
        )
        .expect_err("file root should fail");
        assert!(error.contains("is not a directory"));
    }

    #[test]
    fn fake_git_entries_do_not_create_false_repositories() {
        let fixture = Fixture::new("workspace");
        fs::create_dir_all(fixture.path("fake/.git")).expect("create fake .git");
        let outer = fixture.repo("outer", "main");
        fs::create_dir_all(outer.join("nested-fake/.git")).expect("create nested fake .git");

        let result = run_scan(&fixture.root, &ScanOptions::default());

        let fake = find(&result.tree, &fixture.path("fake")).expect("fake node");
        assert_eq!(fake.kind, DirKind::NotRepository);
        assert!(fake.repo.is_none());

        let nested_fake = find(&result.tree, &outer.join("nested-fake")).expect("nested fake node");
        assert_eq!(nested_fake.kind, DirKind::InsideRepository);
        assert!(nested_fake.repo.is_none());
        assert_eq!(result.stats.repositories, 1);
    }
}
