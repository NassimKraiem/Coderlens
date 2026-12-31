import { createContext, useContext } from "react";
import type {
  Artifact,
  CleanupHistoryEntry,
  CleanupProgress,
  CleanupResult,
  StorageProgress,
  StorageScanResult,
} from "@/features/storage-analyzer/types";

export interface StorageWorkspaceContextValue {
  rootPath: string | null;
  result: StorageScanResult | null;
  scanning: boolean;
  error: string | null;
  progress: StorageProgress | null;
  extraIgnored: string[];
  addIgnored: (name: string) => boolean;
  removeIgnored: (name: string) => void;
  scanRoot: (root: string) => Promise<StorageScanResult | null>;
  rescan: () => void;
  cancelScan: () => void;
  ensureLoaded: () => void;
  selectedPaths: string[];
  selectedArtifacts: Artifact[];
  selectedBytes: number;
  toggleSelection: (artifact: Artifact) => void;
  selectSafe: () => void;
  clearSelection: () => void;
  cleaning: boolean;
  cleanupProgress: CleanupProgress | null;
  lastCleanup: CleanupResult | null;
  cleanupHistory: CleanupHistoryEntry[];
  cleanupSelected: () => Promise<CleanupResult | null>;
}

export const StorageWorkspaceContext =
  createContext<StorageWorkspaceContextValue | null>(null);

export function useStorageWorkspace(): StorageWorkspaceContextValue {
  const context = useContext(StorageWorkspaceContext);
  if (!context) {
    throw new Error(
      "useStorageWorkspace must be used inside StorageWorkspaceProvider",
    );
  }
  return context;
}
