import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CleanupProgress,
  CleanupResult,
  GlobalCache,
  GlobalCacheCleanResult,
  StorageProgress,
  StorageScanOptions,
  StorageScanResult,
} from "@/features/storage-analyzer/types";

export function scanStorage(
  root: string,
  options: StorageScanOptions,
): Promise<StorageScanResult> {
  return invoke<StorageScanResult>("scan_storage", { root, options });
}

export function cancelStorageScan(): Promise<void> {
  return invoke<void>("cancel_storage_scan");
}

export function analyzeRepositoryStorage(
  root: string,
): Promise<StorageScanResult> {
  return invoke<StorageScanResult>("analyze_repository_storage", { root });
}

export function cleanupArtifacts(
  root: string,
  paths: string[],
): Promise<CleanupResult> {
  return invoke<CleanupResult>("cleanup_artifacts", { root, paths });
}

export function previewCleanup(
  root: string,
  paths: string[],
): Promise<CleanupResult> {
  return invoke<CleanupResult>("preview_cleanup", { root, paths });
}

export function getGlobalCaches(): Promise<GlobalCache[]> {
  return invoke<GlobalCache[]>("get_global_caches");
}

export function cleanGlobalCache(id: string): Promise<GlobalCacheCleanResult> {
  return invoke<GlobalCacheCleanResult>("clean_global_cache", { id });
}

export function listenStorageProgress(
  handler: (progress: StorageProgress) => void,
): Promise<UnlistenFn> {
  return listen<StorageProgress>("storage-scan-progress", (event) =>
    handler(event.payload),
  );
}

export function listenCleanupProgress(
  handler: (progress: CleanupProgress) => void,
): Promise<UnlistenFn> {
  return listen<CleanupProgress>("cleanup-progress", (event) =>
    handler(event.payload),
  );
}

const repositoryCache = new Map<string, StorageScanResult>();
const repositoryRequests = new Map<string, Promise<StorageScanResult>>();

export function analyzeRepositoryCached(
  root: string,
  force = false,
): Promise<StorageScanResult> {
  if (!force) {
    const cached = repositoryCache.get(root);
    if (cached) return Promise.resolve(cached);
    const pending = repositoryRequests.get(root);
    if (pending) return pending;
  }
  const request = analyzeRepositoryStorage(root)
    .then((result) => {
      repositoryCache.set(root, result);
      return result;
    })
    .catch((error: unknown) => {
      repositoryCache.delete(root);
      throw error;
    })
    .finally(() => {
      if (repositoryRequests.get(root) === request) {
        repositoryRequests.delete(root);
      }
    });
  repositoryRequests.set(root, request);
  return request;
}

export function invalidateRepositoryStorage(): void {
  repositoryCache.clear();
  repositoryRequests.clear();
}
