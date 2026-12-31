export type WorkspaceMutationReason = "cleanup" | "git-init";

export type InvalidationEvent =
  | {
      type: "workspace-mutated";
      root: string;
      paths: string[];
      reason: WorkspaceMutationReason;
    }
  | { type: "global-caches-mutated" };

const listeners = new Set<(event: InvalidationEvent) => void>();

export function publishInvalidation(event: InvalidationEvent): void {
  for (const listener of [...listeners]) listener(event);
}

export function subscribeInvalidation(
  listener: (event: InvalidationEvent) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function normalizePathForComparison(value: string): string {
  const normalized = value.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized === "" ? "/" : normalized.toLowerCase();
}

export function pathsOverlap(left: string, right: string): boolean {
  const a = normalizePathForComparison(left);
  const b = normalizePathForComparison(right);
  if (a === b) return true;
  const aPrefix = a.endsWith("/") ? a : `${a}/`;
  const bPrefix = b.endsWith("/") ? b : `${b}/`;
  return a.startsWith(bPrefix) || b.startsWith(aPrefix);
}
