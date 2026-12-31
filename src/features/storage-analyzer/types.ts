export type ArtifactCategory =
  | "dependencies"
  | "buildOutput"
  | "cache"
  | "coverage"
  | "logs"
  | "temp"
  | "generated";

export type Ecosystem =
  | "javaScript"
  | "python"
  | "java"
  | "dotNet"
  | "rust"
  | "go"
  | "unity"
  | "unreal"
  | "mobile"
  | "native"
  | "infrastructure"
  | "swift"
  | "php"
  | "ruby"
  | "general";

export type Confidence = "low" | "medium" | "high";

export type CleanupSafety =
  | "safeToRegenerate"
  | "potentiallyRemovable"
  | "requiresCaution"
  | "doNotRecommend";

export type ArtifactKind = "directory" | "file";

export interface Artifact {
  path: string;
  name: string;
  kind: ArtifactKind;
  category: ArtifactCategory;
  ecosystem: Ecosystem;
  sizeBytes: number;
  fileCount: number;
  detectionReason: string;
  detector: string;
  confidence: Confidence;
  safety: CleanupSafety;
  projectPath?: string;
}

export interface StorageScanOptions {
  additionalIgnored: string[];
}

export interface StorageScanStats {
  directoriesScanned: number;
  artifactsFound: number;
  totalArtifactBytes: number;
  measuredFiles: number;
  ignoredDirectories: number;
  errors: number;
}

export interface ScanIssue {
  path: string;
  message: string;
}

export interface StorageScanResult {
  root: string;
  cancelled: boolean;
  durationMs: number;
  stats: StorageScanStats;
  artifacts: Artifact[];
  issues: ScanIssue[];
}

export interface StorageProgress {
  scanned: number;
  artifacts: number;
  bytes: number;
  currentPath: string;
}

export interface CleanupItem {
  path: string;
  name: string;
  sizeBytes: number;
  status: "removed" | "wouldRemove" | "failed" | "skipped";
  reason?: string;
}

export interface CleanupResult {
  root: string;
  dryRun: boolean;
  requested: number;
  removed: number;
  failed: number;
  skipped: number;
  freedBytes: number;
  durationMs: number;
  items: CleanupItem[];
}

export interface CleanupProgress {
  completed: number;
  total: number;
  currentPath: string;
  freedBytes: number;
}

export interface CleanupHistoryEntry {
  id: string;
  at: string;
  root: string;
  requested: number;
  removed: number;
  failed: number;
  skipped: number;
  freedBytes: number;
}

export interface GlobalCache {
  id: string;
  name: string;
  ecosystem: Ecosystem;
  path: string;
  sizeBytes: number;
  fileCount: number;
  description: string;
  cleanupKind: "officialCommand" | "manual";
  cleanupHint?: string;
}

export interface GlobalCacheCleanResult {
  id: string;
  name: string;
  message: string;
}
