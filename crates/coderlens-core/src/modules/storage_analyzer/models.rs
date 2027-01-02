use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ArtifactCategory {
    Dependencies,
    BuildOutput,
    Cache,
    Coverage,
    Logs,
    Temp,
    Generated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Ecosystem {
    JavaScript,
    Python,
    Java,
    DotNet,
    Rust,
    Go,
    Unity,
    Unreal,
    Mobile,
    Native,
    Infrastructure,
    Swift,
    Php,
    Ruby,
    General,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Confidence {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CleanupSafety {
    SafeToRegenerate,
    PotentiallyRemovable,
    RequiresCaution,
    DoNotRecommend,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ArtifactKind {
    Directory,
    File,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub path: String,
    pub name: String,
    pub kind: ArtifactKind,
    pub category: ArtifactCategory,
    pub ecosystem: Ecosystem,
    pub size_bytes: u64,
    pub file_count: u32,
    pub detection_reason: String,
    pub detector: String,
    pub confidence: Confidence,
    pub safety: CleanupSafety,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_path: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StorageScanOptions {
    pub additional_ignored: Vec<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageScanStats {
    pub directories_scanned: u32,
    pub artifacts_found: u32,
    pub total_artifact_bytes: u64,
    pub measured_files: u32,
    pub ignored_directories: u32,
    pub errors: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanIssue {
    pub path: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageScanResult {
    pub root: String,
    pub cancelled: bool,
    pub duration_ms: u64,
    pub stats: StorageScanStats,
    pub artifacts: Vec<Artifact>,
    pub issues: Vec<ScanIssue>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageProgress {
    pub scanned: u32,
    pub artifacts: u32,
    pub bytes: u64,
    pub current_path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GlobalCacheCleanupKind {
    OfficialCommand,
    Manual,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalCache {
    pub id: String,
    pub name: String,
    pub ecosystem: Ecosystem,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u32,
    pub description: String,
    pub cleanup_kind: GlobalCacheCleanupKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cleanup_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalCacheCleanResult {
    pub id: String,
    pub name: String,
    pub message: String,
}
