import { errorMessage } from "@/shared/lib/utils";

export type SnapshotStatus = "idle" | "loading" | "ready" | "error";

export interface Snapshot<TData, TProgress = unknown> {
  data: TData | null;
  status: SnapshotStatus;
  error: string | null;
  progress: TProgress | null;
  updatedAt: number | null;
  stale: boolean;
}

export interface SnapshotStoreOptions {
  ttlMs?: number;
  maxEntries?: number;
}

export interface LoadSnapshotOptions<TProgress> {
  force?: boolean;
  initialProgress?: TProgress | null;
}

export interface InvalidateOptions {
  discard?: boolean;
}

function createEmptySnapshot<TData, TProgress>(): Snapshot<TData, TProgress> {
  return {
    data: null,
    status: "idle",
    error: null,
    progress: null,
    updatedAt: null,
    stale: false,
  };
}

export class SnapshotStore<TData, TProgress = unknown> {
  private readonly ttlMs: number | null;
  private readonly maxEntries: number | null;
  private readonly empty: Snapshot<TData, TProgress>;
  private readonly entries = new Map<string, Snapshot<TData, TProgress>>();
  private readonly generations = new Map<string, number>();
  private readonly inflight = new Map<string, Promise<TData | null>>();
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(options: SnapshotStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? null;
    this.maxEntries = options.maxEntries ?? null;
    this.empty = createEmptySnapshot();
  }

  getEmptySnapshot(): Snapshot<TData, TProgress> {
    return this.empty;
  }

  getSnapshot(key: string): Snapshot<TData, TProgress> {
    return this.entries.get(key) ?? this.empty;
  }

  subscribe(key: string, listener: () => void): () => void {
    let listeners = this.listeners.get(key);
    if (!listeners) {
      listeners = new Set();
      this.listeners.set(key, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.listeners.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.listeners.delete(key);
    };
  }

  hasEntry(key: string): boolean {
    return this.entries.has(key);
  }

  isStale(key: string): boolean {
    const entry = this.entries.get(key);
    return !entry || entry.stale;
  }

  isFresh(key: string): boolean {
    const entry = this.entries.get(key);
    return entry !== undefined && this.entryIsFresh(entry);
  }

  load(
    key: string,
    loader: () => Promise<TData>,
    options: LoadSnapshotOptions<TProgress> = {},
  ): Promise<TData | null> {
    const force = options.force ?? false;
    if (!force) {
      const pending = this.inflight.get(key);
      if (pending) return pending;
      const current = this.entries.get(key);
      if (current && this.entryIsFresh(current)) {
        return Promise.resolve(current.data);
      }
    }

    const generation = (this.generations.get(key) ?? 0) + 1;
    this.generations.set(key, generation);
    const current = this.entries.get(key) ?? this.empty;
    this.setEntry(key, {
      ...current,
      status: "loading",
      error: null,
      progress:
        options.initialProgress !== undefined ? options.initialProgress : null,
      stale: false,
    });

    const request = Promise.resolve()
      .then(loader)
      .then((data) => {
        if (this.generations.get(key) !== generation) return null;
        this.setEntry(key, {
          data,
          status: "ready",
          error: null,
          progress: null,
          updatedAt: Date.now(),
          stale: false,
        });
        return data;
      })
      .catch((error: unknown) => {
        if (this.generations.get(key) !== generation) return null;
        const latest = this.entries.get(key) ?? this.empty;
        this.setEntry(key, {
          ...latest,
          status: "error",
          error: errorMessage(error),
          progress: null,
          stale: false,
        });
        return null;
      })
      .finally(() => {
        if (this.generations.get(key) === generation) {
          this.inflight.delete(key);
        }
      });

    this.inflight.set(key, request);
    return request;
  }

  setProgress(key: string, progress: TProgress): void {
    const current = this.entries.get(key);
    if (!current || current.status !== "loading") return;
    this.setEntry(key, { ...current, progress });
  }

  invalidate(key: string, options: InvalidateOptions = {}): void {
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
    this.inflight.delete(key);

    if (options.discard) {
      if (this.entries.delete(key)) this.notify(key);
      return;
    }

    const current = this.entries.get(key);
    if (!current) return;
    this.setEntry(key, {
      ...current,
      status: current.data !== null ? "ready" : "idle",
      error: current.data !== null ? null : current.error,
      progress: null,
      stale: true,
    });
  }

  invalidateWhere(
    predicate: (key: string) => boolean,
    options: InvalidateOptions = {},
  ): void {
    for (const key of [...this.entries.keys()]) {
      if (predicate(key)) this.invalidate(key, options);
    }
  }

  private entryIsFresh(entry: Snapshot<TData, TProgress>): boolean {
    if (entry.status !== "ready" || entry.data === null || entry.stale) {
      return false;
    }
    if (this.ttlMs === null) return true;
    return (
      entry.updatedAt !== null && Date.now() - entry.updatedAt < this.ttlMs
    );
  }

  private setEntry(key: string, next: Snapshot<TData, TProgress>): void {
    this.entries.set(key, next);
    this.notify(key);
    this.evictIfNeeded(key);
  }

  private evictIfNeeded(protectedKey: string): void {
    if (this.maxEntries === null) return;
    while (this.entries.size > this.maxEntries) {
      let oldestKey: string | null = null;
      let oldestUpdatedAt = Number.POSITIVE_INFINITY;
      for (const [key, entry] of this.entries) {
        if (key === protectedKey || entry.status === "loading") continue;
        const updatedAt = entry.updatedAt ?? 0;
        if (updatedAt < oldestUpdatedAt) {
          oldestKey = key;
          oldestUpdatedAt = updatedAt;
        }
      }
      if (oldestKey === null) return;
      this.entries.delete(oldestKey);
      this.notify(oldestKey);
    }
  }

  private notify(key: string): void {
    const listeners = this.listeners.get(key);
    if (!listeners) return;
    for (const listener of [...listeners]) listener();
  }
}

export interface KeySelection {
  get: () => string | null;
  set: (key: string | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createKeySelection(): KeySelection {
  let current: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (key) => {
      if (key === current) return;
      current = key;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
