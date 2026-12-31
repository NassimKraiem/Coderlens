import { useCallback } from "react";
import {
  cancelCurrentStorageScan,
  getStorageScanSelection,
  startStorageScan,
  storageScanStore,
} from "@/features/storage-analyzer/services/snapshots";
import type {
  StorageProgress,
  StorageScanOptions,
  StorageScanResult,
} from "@/features/storage-analyzer/types";
import { useSelectedSnapshot } from "@/shared/hooks/useSnapshot";
import type { SnapshotStatus } from "@/shared/lib/snapshot-store";

export type StorageScanStatus = SnapshotStatus;

export interface StorageScanner {
  result: StorageScanResult | null;
  status: StorageScanStatus;
  error: string | null;
  progress: StorageProgress | null;
  scanning: boolean;
  scan: (
    root: string,
    options: StorageScanOptions,
  ) => Promise<StorageScanResult | null>;
  cancel: () => void;
}

export function useStorageScanner(): StorageScanner {
  const snapshot = useSelectedSnapshot(
    storageScanStore,
    getStorageScanSelection(),
  );

  const scan = useCallback(
    (root: string, options: StorageScanOptions) =>
      startStorageScan(root, options),
    [],
  );
  const cancel = useCallback(() => cancelCurrentStorageScan(), []);

  return {
    result: snapshot.data,
    status: snapshot.status,
    error: snapshot.error,
    progress: snapshot.progress,
    scanning: snapshot.status === "loading",
    scan,
    cancel,
  };
}
