import {
  createKeySelection,
  SnapshotStore,
} from "@/shared/lib/snapshot-store";
import {
  pathsOverlap,
  subscribeInvalidation,
} from "@/shared/lib/invalidation";
import {
  analyzeRepositoryStorage,
  cancelStorageScan,
  getGlobalCaches,
  listenStorageProgress,
  scanStorage,
} from "@/features/storage-analyzer/services/api";
import type {
  GlobalCache,
  StorageProgress,
  StorageScanOptions,
  StorageScanResult,
} from "@/features/storage-analyzer/types";

export const GLOBAL_CACHE_SNAPSHOT_TTL_MS = 60_000;
export const GLOBAL_CACHES_KEY = "global-caches";

export const storageScanStore = new SnapshotStore<
  StorageScanResult,
  StorageProgress
>({ maxEntries: 4 });
const storageScanSelection = createKeySelection();

export const repositoryStorageStore = new SnapshotStore<StorageScanResult>({
  maxEntries: 12,
});

export const globalCachesStore = new SnapshotStore<GlobalCache[]>({
  ttlMs: GLOBAL_CACHE_SNAPSHOT_TTL_MS,
});

let storageProgressListenerStarted = false;

function ensureStorageProgressListener() {
  if (storageProgressListenerStarted) return;
  storageProgressListenerStarted = true;
  void listenStorageProgress((update) => {
    const key = storageScanSelection.get();
    if (key) storageScanStore.setProgress(key, update);
  }).catch(() => {
    // Progress events are optional; the scan still resolves normally.
    storageProgressListenerStarted = false;
  });
}

function storageScanOptionsKey(options: StorageScanOptions): string {
  const additionalIgnored = Array.from(
    new Set(
      options.additionalIgnored
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).sort();
  return JSON.stringify({ additionalIgnored });
}

function storageScanKey(
  root: string,
  options: StorageScanOptions,
): string {
  return JSON.stringify([root, storageScanOptionsKey(options)]);
}

function rootFromStorageScanKey(key: string): string | null {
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

export function getStorageScanSelection() {
  return storageScanSelection;
}

export function startStorageScan(
  root: string,
  options: StorageScanOptions,
): Promise<StorageScanResult | null> {
  ensureStorageProgressListener();
  const key = storageScanKey(root, options);
  storageScanSelection.set(key);
  return storageScanStore.load(key, () => scanStorage(root, options), {
    force: true,
    initialProgress: {
      scanned: 0,
      artifacts: 0,
      bytes: 0,
      currentPath: root,
    },
  });
}

export function cancelCurrentStorageScan(): void {
  void cancelStorageScan().catch(() => {});
}

export function loadRepositoryStorage(
  root: string,
  force = false,
): Promise<StorageScanResult | null> {
  return repositoryStorageStore.load(
    root,
    () => analyzeRepositoryStorage(root),
    { force },
  );
}

export function loadGlobalCaches(
  force = false,
): Promise<GlobalCache[] | null> {
  return globalCachesStore.load(GLOBAL_CACHES_KEY, getGlobalCaches, { force });
}

subscribeInvalidation((event) => {
  if (event.type === "global-caches-mutated") {
    globalCachesStore.invalidate(GLOBAL_CACHES_KEY);
    return;
  }
  if (event.reason !== "cleanup") return;

  const affectedPaths = [event.root, ...event.paths];
  storageScanStore.invalidateWhere((key) => {
    const root = rootFromStorageScanKey(key);
    return (
      root !== null &&
      affectedPaths.some((affected) => pathsOverlap(root, affected))
    );
  });
  repositoryStorageStore.invalidateWhere(
    (key) => affectedPaths.some((affected) => pathsOverlap(key, affected)),
    { discard: true },
  );
});
