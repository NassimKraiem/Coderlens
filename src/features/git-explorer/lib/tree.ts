import type { DirectoryNode, TreeEntry } from "@/features/git-explorer/types";

export type FilterId =
  | "all"
  | "repositories"
  | "nonGit"
  | "nested"
  | "dirty"
  | "noRemote";

export type SortId = "name-asc" | "name-desc";

export interface FilterCounts {
  all: number;
  repositories: number;
  nonGit: number;
  nested: number;
  dirty: number;
  noRemote: number;
}

export const FILTER_OPTIONS: {
  id: FilterId;
  label: string;
  countKey: keyof FilterCounts;
}[] = [
  { id: "all", label: "All", countKey: "all" },
  { id: "repositories", label: "Repositories", countKey: "repositories" },
  { id: "nonGit", label: "Non-Git", countKey: "nonGit" },
  { id: "nested", label: "Nested", countKey: "nested" },
  { id: "dirty", label: "Uncommitted", countKey: "dirty" },
  { id: "noRemote", label: "No remote", countKey: "noRemote" },
];

export function walkDirectories(
  root: DirectoryNode,
  visit: (node: DirectoryNode) => void,
): void {
  visit(root);
  for (const child of root.children) {
    if (child.type === "directory") walkDirectories(child, visit);
  }
}

export function countDescendantRepositories(
  root: DirectoryNode,
): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (node: DirectoryNode): number => {
    let total = 0;
    for (const child of node.children) {
      if (child.type !== "directory") continue;
      const below = visit(child);
      total += below + (child.kind === "repository" ? 1 : 0);
    }
    counts.set(node.path, total);
    return total;
  };
  visit(root);
  return counts;
}

export function findEntry(
  root: DirectoryNode,
  path: string,
): TreeEntry | undefined {
  if (root.path === path) return root;
  for (const child of root.children) {
    if (child.path === path) return child;
    if (child.type === "directory") {
      const found = findEntry(child, path);
      if (found) return found;
    }
  }
  return undefined;
}

export function isDirty(node: DirectoryNode): boolean {
  return (
    node.kind === "repository" &&
    node.repo?.status !== undefined &&
    !node.repo.status.clean
  );
}

export function matchesFilter(node: DirectoryNode, filter: FilterId): boolean {
  switch (filter) {
    case "all":
      return true;
    case "repositories":
      return node.kind === "repository";
    case "nonGit":
      return node.kind === "notRepository";
    case "nested":
      return node.kind === "repository" && node.nested;
    case "dirty":
      return isDirty(node);
    case "noRemote":
      return (
        node.kind === "repository" &&
        node.repo !== undefined &&
        node.repo.remotes.length === 0
      );
  }
}

export function filterDirectories(
  root: DirectoryNode,
  filter: FilterId,
  search: string,
): DirectoryNode[] {
  const needle = search.trim().toLowerCase();
  const results: DirectoryNode[] = [];
  walkDirectories(root, (node) => {
    if (!matchesFilter(node, filter)) return;
    if (needle && !node.name.toLowerCase().includes(needle)) return;
    results.push(node);
  });
  return results;
}

export function computeCounts(root: DirectoryNode): FilterCounts {
  const counts: FilterCounts = {
    all: 0,
    repositories: 0,
    nonGit: 0,
    nested: 0,
    dirty: 0,
    noRemote: 0,
  };
  walkDirectories(root, (node) => {
    counts.all += 1;
    if (matchesFilter(node, "repositories")) counts.repositories += 1;
    if (matchesFilter(node, "nonGit")) counts.nonGit += 1;
    if (matchesFilter(node, "nested")) counts.nested += 1;
    if (matchesFilter(node, "dirty")) counts.dirty += 1;
    if (matchesFilter(node, "noRemote")) counts.noRemote += 1;
  });
  return counts;
}

export function sortDirectories(
  nodes: DirectoryNode[],
  sort: SortId,
): DirectoryNode[] {
  return [...nodes].sort((a, b) => compareNames(a.name, b.name, sort));
}

export function sortTreeEntries(
  entries: TreeEntry[],
  sort: SortId,
): TreeEntry[] {
  return [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return compareNames(a.name, b.name, sort);
  });
}

function compareNames(a: string, b: string, sort: SortId): number {
  const diff = a.toLowerCase().localeCompare(b.toLowerCase());
  return sort === "name-asc" ? diff : -diff;
}
