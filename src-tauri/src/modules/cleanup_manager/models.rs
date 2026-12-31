use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CleanupItemStatus {
    Removed,
    WouldRemove,
    Failed,
    Skipped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupItem {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub status: CleanupItemStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupResult {
    pub root: String,
    pub dry_run: bool,
    pub requested: u32,
    pub removed: u32,
    pub failed: u32,
    pub skipped: u32,
    /// Bytes actually freed, or bytes that would be freed for a dry run.
    pub freed_bytes: u64,
    pub duration_ms: u64,
    pub items: Vec<CleanupItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupProgress {
    pub completed: u32,
    pub total: u32,
    pub current_path: String,
    pub freed_bytes: u64,
}
