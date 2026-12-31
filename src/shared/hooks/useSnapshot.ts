import { useCallback, useSyncExternalStore } from "react";
import type {
  KeySelection,
  Snapshot,
  SnapshotStore,
} from "@/shared/lib/snapshot-store";

function noopUnsubscribe(): void {}

export function useSnapshot<TData, TProgress>(
  store: SnapshotStore<TData, TProgress>,
  key: string | null,
): Snapshot<TData, TProgress> {
  const subscribe = useCallback(
    (listener: () => void) =>
      key === null ? noopUnsubscribe : store.subscribe(key, listener),
    [key, store],
  );
  const getSnapshot = useCallback(
    () =>
      key === null ? store.getEmptySnapshot() : store.getSnapshot(key),
    [key, store],
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}

export function useSelectedSnapshot<TData, TProgress>(
  store: SnapshotStore<TData, TProgress>,
  selection: KeySelection,
): Snapshot<TData, TProgress> {
  const key = useSyncExternalStore(selection.subscribe, selection.get);
  return useSnapshot(store, key);
}
