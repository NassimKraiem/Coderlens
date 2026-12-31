import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { errorMessage } from "@/shared/lib/utils";
import {
  cancelScan,
  listenScanProgress,
  scanDirectory,
} from "@/features/git-explorer/services/api";
import type {
  Progress,
  ScanOptions,
  ScanResult,
} from "@/features/git-explorer/types";

export type ScanStatus = "idle" | "scanning" | "error";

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
  const [result, setResult] = useState<ScanResult | null>(null);
  const [status, setStatus] = useState<ScanStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    listenScanProgress((update) => setProgress(update))
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {
        // Without progress events the scan still completes and shows its result.
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const scan = useCallback(
    async (root: string, options: ScanOptions): Promise<ScanResult | null> => {
      const id = ++requestId.current;
      setStatus("scanning");
      setError(null);
      setProgress({ scanned: 0, repositories: 0, currentPath: root });

      try {
        const next = await scanDirectory(root, options);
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
    void cancelScan().catch(() => {
      // A scan that already finished has nothing left to cancel.
    });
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
