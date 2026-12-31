import { useEffect, useState } from "react";
import { analyzeRepositoryCached } from "@/features/storage-analyzer/services/api";
import type { StorageScanResult } from "@/features/storage-analyzer/types";
import { errorMessage } from "@/shared/lib/utils";

interface RepositoryStorageState {
  path: string | null;
  result: StorageScanResult | null;
  error: string | null;
  loading: boolean;
}

export interface RepositoryStorage {
  result: StorageScanResult | null;
  loading: boolean;
  error: string | null;
}

export function useRepositoryStorage(
  path: string | null | undefined,
): RepositoryStorage {
  const target = path ?? null;
  const [state, setState] = useState<RepositoryStorageState>({
    path: null,
    result: null,
    error: null,
    loading: false,
  });

  useEffect(() => {
    if (!target) return;
    let active = true;
    analyzeRepositoryCached(target)
      .then((result) => {
        if (!active) return;
        setState({ path: target, result, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          path: target,
          result: null,
          error: errorMessage(err),
          loading: false,
        });
      });
    return () => {
      active = false;
    };
  }, [target]);

  if (!target) return { result: null, loading: false, error: null };
  if (state.path !== target) {
    return { result: null, loading: true, error: null };
  }
  return {
    result: state.result,
    loading: state.loading,
    error: state.error,
  };
}
