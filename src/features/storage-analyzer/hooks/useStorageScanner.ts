import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import {
  cancelStorageScan,
  listenStorageProgress,
  scanStorage,
} from "@/features/storage-analyzer/services/api";
import type {
  StorageProgress,
  StorageScanOptions,
  StorageScanResult,
} from "@/features/storage-analyzer/types";
import { errorMessage } from "@/shared/lib/utils";

export type StorageScanStatus = "idle" | "scanning" | "error";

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
  const [result, setResult] = useState<StorageScanResult | null>(null);
  const [status, setStatus] = useState<StorageScanStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<StorageProgress | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    listenStorageProgress((update) => setProgress(update))
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {
        // Progress events are optional; the scan still resolves normally.
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const scan = useCallback(
    async (
      root: string,
      options: StorageScanOptions,
    ): Promise<StorageScanResult | null> => {
      const id = ++requestId.current;
      setStatus("scanning");
      setError(null);
      setResult((current) => (current && current.root === root ? current : null));
      setProgress({
        scanned: 0,
        artifacts: 0,
        bytes: 0,
        currentPath: root,
      });
      try {
        const next = await scanStorage(root, options);
        if (requestId.current !== id) return null;
        setResult(next);
        setStatus("idle");
        setProgress(null);
        return next;
      } catch (err) {
        if (requestId.current !== id) return null;
        setError(errorMessage(err));
        setStatus("error");
        setProgress(null);
        return null;
      }
    },
    [],
  );

  const cancel = useCallback(() => {
    void cancelStorageScan().catch(() => {});
  }, []);

  return {
    result,
    status,
    error,
    progress,
    scanning: status === "scanning",
    scan,
    cancel,
  };
}
