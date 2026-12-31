import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { useStorageScanner } from "@/features/storage-analyzer/hooks/useStorageScanner";
import { isSelectable } from "@/features/storage-analyzer/lib/storage";
import {
  cleanupArtifacts,
  listenCleanupProgress,
} from "@/features/storage-analyzer/services/api";
import { publishInvalidation } from "@/shared/lib/invalidation";
import {
  StorageWorkspaceContext,
  type StorageWorkspaceContextValue,
} from "@/features/storage-analyzer/storage-context";
import type {
  Artifact,
  CleanupHistoryEntry,
  CleanupProgress,
  CleanupResult,
  StorageScanResult,
} from "@/features/storage-analyzer/types";
import { useLocalStorageState } from "@/shared/hooks/useLocalStorageState";
import { errorMessage } from "@/shared/lib/utils";

const MAX_CLEANUP_HISTORY = 10;

export function StorageWorkspaceProvider({ children }: { children: ReactNode }) {
  const { result, error, progress, scanning, scan, cancel } =
    useStorageScanner();
  const [rootPath, setRootPath] = useLocalStorageState<string | null>(
    "gittracker.storage.root",
    null,
  );
  const [extraIgnored, setExtraIgnored] = useLocalStorageState<string[]>(
    "gittracker.storage.extraIgnored",
    [],
  );
  const [cleanupHistory, setCleanupHistory] = useLocalStorageState<
    CleanupHistoryEntry[]
  >("gittracker.storage.cleanupHistory", []);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupProgress, setCleanupProgress] =
    useState<CleanupProgress | null>(null);
  const [lastCleanup, setLastCleanup] = useState<CleanupResult | null>(null);
  const attemptedRoot = useRef<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listenCleanupProgress((update) => setCleanupProgress(update))
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const runScan = useCallback(
    async (
      targetRoot: string,
      preserveSelection: boolean,
    ): Promise<StorageScanResult | null> => {
      attemptedRoot.current = targetRoot;
      setRootPath(targetRoot);
      if (!preserveSelection) {
        setSelectedPaths([]);
        setLastCleanup(null);
      }
      return scan(targetRoot, { additionalIgnored: extraIgnored });
    },
    [extraIgnored, scan, setRootPath],
  );

  const scanRoot = useCallback(
    (targetRoot: string) => runScan(targetRoot, false),
    [runScan],
  );

  const rescan = useCallback(() => {
    if (rootPath) void runScan(rootPath, false);
  }, [rootPath, runScan]);

  const ensureLoaded = useCallback(() => {
    if (!rootPath || result || scanning || error) return;
    if (attemptedRoot.current === rootPath) return;
    void runScan(rootPath, false);
  }, [error, result, rootPath, runScan, scanning]);

  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);
  const selectedArtifacts = useMemo(() => {
    if (!result) return [];
    return result.artifacts.filter((artifact) => selectedSet.has(artifact.path));
  }, [result, selectedSet]);
  const selectedBytes = useMemo(
    () => selectedArtifacts.reduce((sum, item) => sum + item.sizeBytes, 0),
    [selectedArtifacts],
  );

  const toggleSelection = useCallback((artifact: Artifact) => {
    if (!isSelectable(artifact)) return;
    setSelectedPaths((current) =>
      current.includes(artifact.path)
        ? current.filter((path) => path !== artifact.path)
        : [...current, artifact.path],
    );
  }, []);

  const selectSafe = useCallback(() => {
    if (!result) return;
    setSelectedPaths(
      result.artifacts
        .filter(
          (artifact) =>
            artifact.safety === "safeToRegenerate" && isSelectable(artifact),
        )
        .map((artifact) => artifact.path),
    );
  }, [result]);

  const clearSelection = useCallback(() => setSelectedPaths([]), []);

  const addIgnored = useCallback(
    (name: string): boolean => {
      const value = name.trim();
      if (!value) return false;
      if (/[\\/]/.test(value) || value === "." || value === "..") {
        toast.error("Enter a single folder name without path separators.");
        return false;
      }
      if (
        extraIgnored.some(
          (entry) => entry.toLowerCase() === value.toLowerCase(),
        )
      ) {
        toast.error(`"${value}" is already excluded from storage scans.`);
        return false;
      }
      setExtraIgnored((current) => [...current, value]);
      toast.success(`"${value}" will be skipped on the next storage scan.`);
      return true;
    },
    [extraIgnored, setExtraIgnored],
  );

  const removeIgnored = useCallback(
    (name: string) => {
      setExtraIgnored((current) => current.filter((entry) => entry !== name));
    },
    [setExtraIgnored],
  );

  const cleanupSelected = useCallback(async (): Promise<CleanupResult | null> => {
    if (!result || selectedArtifacts.length === 0 || cleaning) return null;
    const root = result.root;
    const paths = selectedArtifacts.map((artifact) => artifact.path);
    setCleaning(true);
    setCleanupProgress({
      completed: 0,
      total: paths.length,
      currentPath: "",
      freedBytes: 0,
    });
    try {
      const cleanupResult = await cleanupArtifacts(root, paths);
      publishInvalidation({
        type: "workspace-mutated",
        root,
        paths,
        reason: "cleanup",
      });
      setLastCleanup(cleanupResult);
      const failedPaths = new Set(
        cleanupResult.items
          .filter((item) => item.status === "failed")
          .map((item) => item.path),
      );
      setSelectedPaths((current) =>
        current.filter((path) => failedPaths.has(path)),
      );
      const entry: CleanupHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        root,
        requested: cleanupResult.requested,
        removed: cleanupResult.removed,
        failed: cleanupResult.failed,
        skipped: cleanupResult.skipped,
        freedBytes: cleanupResult.freedBytes,
      };
      setCleanupHistory((current) =>
        [entry, ...current].slice(0, MAX_CLEANUP_HISTORY),
      );
      setCleaning(false);
      setCleanupProgress(null);
      await runScan(root, true);
      return cleanupResult;
    } catch (err) {
      toast.error(errorMessage(err));
      setCleaning(false);
      setCleanupProgress(null);
      return null;
    }
  }, [
    cleaning,
    result,
    runScan,
    selectedArtifacts,
    setCleanupHistory,
  ]);

  const value = useMemo<StorageWorkspaceContextValue>(
    () => ({
      rootPath,
      result,
      scanning,
      error,
      progress,
      extraIgnored,
      addIgnored,
      removeIgnored,
      scanRoot,
      rescan,
      cancelScan: cancel,
      ensureLoaded,
      selectedPaths,
      selectedArtifacts,
      selectedBytes,
      toggleSelection,
      selectSafe,
      clearSelection,
      cleaning,
      cleanupProgress,
      lastCleanup,
      cleanupHistory,
      cleanupSelected,
    }),
    [
      addIgnored,
      cancel,
      cleanupHistory,
      cleanupProgress,
      cleanupSelected,
      clearSelection,
      cleaning,
      ensureLoaded,
      error,
      extraIgnored,
      lastCleanup,
      progress,
      removeIgnored,
      rescan,
      result,
      rootPath,
      scanRoot,
      scanning,
      selectSafe,
      selectedArtifacts,
      selectedBytes,
      selectedPaths,
      toggleSelection,
    ],
  );

  return (
    <StorageWorkspaceContext.Provider value={value}>
      {children}
    </StorageWorkspaceContext.Provider>
  );
}
