import { useEffect } from "react";
import {
  loadRepositoryStorage,
  repositoryStorageStore,
} from "@/features/storage-analyzer/services/snapshots";
import type { StorageScanResult } from "@/features/storage-analyzer/types";
import { useSnapshot } from "@/shared/hooks/useSnapshot";

export interface RepositoryStorage {
  result: StorageScanResult | null;
  loading: boolean;
  error: string | null;
}

export function useRepositoryStorage(
  path: string | null | undefined,
): RepositoryStorage {
  const target = path ?? null;
  const snapshot = useSnapshot(repositoryStorageStore, target);

  useEffect(() => {
    if (!target) return;
    void loadRepositoryStorage(target);
  }, [target]);

  if (!target) return { result: null, loading: false, error: null };
  const waiting =
    snapshot.status === "idle" &&
    snapshot.data === null &&
    snapshot.error === null;

  return {
    result: snapshot.data,
    loading: snapshot.status === "loading" || waiting,
    error: snapshot.error,
  };
}
