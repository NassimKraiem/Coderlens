use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DirKind {
    Repository,
    InsideRepository,
    NotRepository,
    Ignored,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TreeEntry {
    Directory(Box<DirectoryNode>),
    File(FileNode),
}

impl TreeEntry {
    pub fn name(&self) -> &str {
        match self {
            TreeEntry::Directory(node) => &node.name,
            TreeEntry::File(node) => &node.name,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryNode {
    pub name: String,
    pub path: String,
    pub kind: DirKind,
    pub nested: bool,
    pub children: Vec<TreeEntry>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo: Option<RepoInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl DirectoryNode {
    pub fn new(name: impl Into<String>, path: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            path: path.into(),
            kind: DirKind::NotRepository,
            nested: false,
            children: Vec::new(),
            repo: None,
            error: None,
            note: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileNode {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub path: String,
    pub is_bare: bool,
    pub is_worktree: bool,
    pub head: RepoHead,
    pub remotes: Vec<RemoteInfo>,
    pub status: Option<WorktreeStatus>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_commit: Option<CommitInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum RepoHead {
    Branch { name: String },
    Detached { commit: Option<String> },
    Unborn { branch: Option<String> },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteInfo {
    pub name: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub push_url: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeStatus {
    pub clean: bool,
    pub modified: u32,
    pub untracked: u32,
    pub conflicts: u32,
}

impl WorktreeStatus {
    pub fn from_counts(modified: u32, untracked: u32, conflicts: u32) -> Self {
        Self {
            clean: modified == 0 && untracked == 0 && conflicts == 0,
            modified,
            untracked,
            conflicts,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub hash: String,
    pub date: String,
    pub message: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ScanOptions {
    pub additional_ignored: Vec<String>,
    pub include_files: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanStats {
    pub directories: u32,
    pub repositories: u32,
    pub nested_repositories: u32,
    pub non_git_directories: u32,
    pub errors: u32,
    pub ignored_directories: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub root: String,
    pub cancelled: bool,
    pub duration_ms: u64,
    pub stats: ScanStats,
    pub tree: DirectoryNode,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub scanned: u32,
    pub repositories: u32,
    pub current_path: String,
}
