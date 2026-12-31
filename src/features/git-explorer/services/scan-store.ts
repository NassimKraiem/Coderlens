import {
  createKeySelection,
  SnapshotStore,
  type SnapshotStatus,
} from "@/shared/lib/snapshot-store";
import {
  pathsOverlap,
  subscribeInvalidation,
} from "@/shared/lib/invalidation";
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

export type ScanStatus = SnapshotStatus;

const gitScanStore = new SnapshotStore<ScanResult, Progress>({
  maxEntries: 4,
});
const gitScanSelection = createKeySelection();
let progressListenerStarted = false;

function ensureProgressListener() {
  if (progressListenerStarted) return;
  progressListenerStarted = true;
  void listenScanProgress((update) => {
    const key = gitScanSelection.get();
    if (key) gitScanStore.setProgress(key, update);
  }).catch(() => {
    // Without progress events the scan still completes and shows its result.
    progressListenerStarted = false;
  });
}

export function scanOptionsKey(options: ScanOptions): string {
  const additionalIgnored = Array.from(
    new Set(
      options.additionalIgnored
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).sort();
  return JSON.stringify({
    additionalIgnored,
    includeFiles: options.includeFiles,
  });
}

function gitScanKey(root: string, options: ScanOptions): string {
  return JSON.stringify([root, scanOptionsKey(options)]);
}

function rootFromScanKey(key: string): string | null {
  try {
    const parsed: unknown = JSON.parse(key);
    if (Array.isArray(parsed) && typeof parsed[0] === "string") {
      return parsed[0];
    }
  } catch {
    return null;
  }
  return null;
}

export function getGitScanSelection() {
  return gitScanSelection;
}

export const gitScanSnapshotStore = gitScanStore;

export function hasMatchingScan(root: string, options: ScanOptions): boolean {
  const key = gitScanKey(root, options);
  return (
    gitScanSelection.get() === key &&
    gitScanStore.hasEntry(key) &&
    !gitScanStore.isStale(key)
  );
}

export async function startScan(
  root: string,
  options: ScanOptions,
): Promise<ScanResult | null> {
  ensureProgressListener();
  const key = gitScanKey(root, options);
  gitScanSelection.set(key);
  return gitScanStore.load(key, () => scanDirectory(root, options), {
    force: true,
    initialProgress: { scanned: 0, repositories: 0, currentPath: root },
  });
}

export function cancelCurrentScan(): void {
  void cancelScan().catch(() => {
    // A scan that already finished has nothing left to cancel.
  });
}

subscribeInvalidation((event) => {
  if (event.type !== "workspace-mutated") return;
  const affectedPaths = [event.root, ...event.paths];
  gitScanStore.invalidateWhere((key) => {
    const root = rootFromScanKey(key);
    return (
      root !== null &&
      affectedPaths.some((affected) => pathsOverlap(root, affected))
    );
  });
});
