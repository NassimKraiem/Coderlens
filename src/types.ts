export type DirKind =
  | "repository"
  | "insideRepository"
  | "notRepository"
  | "ignored"
  | "error";

export interface DirectoryNode {
  type: "directory";
  name: string;
  path: string;
  kind: DirKind;
  nested: boolean;
  children: TreeEntry[];
  repo?: RepoInfo;
  error?: string;
  note?: string;
}

export interface FileNode {
  type: "file";
  name: string;
  path: string;
}

export type TreeEntry = DirectoryNode | FileNode;

export type RepoHead =
  | { state: "branch"; name: string }
  | { state: "detached"; commit?: string }
  | { state: "unborn"; branch?: string };

export interface RemoteInfo {
  name: string;
  url: string;
  pushUrl?: string;
}

export interface WorktreeStatus {
  clean: boolean;
  modified: number;
  untracked: number;
  conflicts: number;
}

export interface CommitInfo {
  hash: string;
  date: string;
  message: string;
}

export interface RepoInfo {
  path: string;
  isBare: boolean;
  isWorktree: boolean;
  head: RepoHead;
  remotes: RemoteInfo[];
  status?: WorktreeStatus;
  lastCommit?: CommitInfo;
}

export interface ScanOptions {
  additionalIgnored: string[];
  includeFiles: boolean;
}

export interface ScanStats {
  directories: number;
  repositories: number;
  nestedRepositories: number;
  nonGitDirectories: number;
  errors: number;
  ignoredDirectories: number;
}

export interface ScanResult {
  root: string;
  cancelled: boolean;
  durationMs: number;
  stats: ScanStats;
  tree: DirectoryNode;
}

export interface Progress {
  scanned: number;
  repositories: number;
  currentPath: string;
}

export interface HistoryEntry {
  path: string;
  scannedAt: string;
  repositories: number;
}
