import type { DirKind } from "@/features/git-explorer/types";

export interface KindMeta {
  label: string;
  dotClass: string;
  badgeClass: string;
}

export const KIND_META: Record<DirKind, KindMeta> = {
  repository: {
    label: "Git Repository",
    dotClass: "bg-emerald-500",
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  insideRepository: {
    label: "Inside Repository",
    dotClass: "bg-zinc-400",
    badgeClass:
      "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-300",
  },
  notRepository: {
    label: "Not a Repository",
    dotClass: "bg-red-500",
    badgeClass: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
  },
  ignored: {
    label: "Ignored",
    dotClass: "bg-zinc-400",
    badgeClass:
      "border-zinc-400/40 bg-zinc-500/10 text-zinc-500 dark:text-zinc-400",
  },
  error: {
    label: "Scan Error",
    dotClass: "bg-amber-500",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  },
};

export const LEGEND_ITEMS: { kind: DirKind; label: string }[] = [
  { kind: "repository", label: "Git repository" },
  { kind: "insideRepository", label: "Inside a repository" },
  { kind: "notRepository", label: "Not a repository" },
  { kind: "error", label: "Scan error or inaccessible" },
  { kind: "ignored", label: "Ignored or skipped" },
];
