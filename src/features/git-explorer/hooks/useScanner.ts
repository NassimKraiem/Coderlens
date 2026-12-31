import { useCallback } from "react";
import {
  cancelCurrentScan,
  getGitScanSelection,
  gitScanSnapshotStore,
  startScan,
  type ScanStatus,
} from "@/features/git-explorer/services/scan-store";
import type {
  Progress,
  ScanOptions,
  ScanResult,
} from "@/features/git-explorer/types";
import { useSelectedSnapshot } from "@/shared/hooks/useSnapshot";

export type { ScanStatus } from "@/features/git-explorer/services/scan-store";

export interface Scanner {
  result: ScanResult | null;
  status: ScanStatus;
  error: string | null;
  progress: Progress | null;
  scanning: boolean;
  scan: (root: string, options: ScanOptions) => Promise<ScanResult | null>;
  cancel: () => void;
}

export function useScanner(): Scanner {
  const snapshot = useSelectedSnapshot(
    gitScanSnapshotStore,
    getGitScanSelection(),
  );

  const scan = useCallback(
    (root: string, options: ScanOptions) => startScan(root, options),
    [],
  );
  const cancel = useCallback(() => cancelCurrentScan(), []);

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
