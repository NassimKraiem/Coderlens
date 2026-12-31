import { cn } from "@/shared/lib/utils";
import type { DirectoryNode } from "@/features/git-explorer/types";

const CHIP_CLASS =
  "inline-flex shrink-0 items-center rounded border px-1.5 py-px text-[10px] leading-4 font-medium";

interface TraitBadgesProps {
  node: DirectoryNode;
  className?: string;
}

export function TraitBadges({ node, className }: TraitBadgesProps) {
  const repo = node.repo;
  if (node.kind !== "repository" || !repo) return null;

  const dirty = repo.status !== undefined && !repo.status.clean;

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1", className)}>
      {repo.isWorktree && (
        <span
          className={cn(
            CHIP_CLASS,
            "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
          )}
        >
          worktree
        </span>
      )}
      {repo.isBare && (
        <span
          className={cn(
            CHIP_CLASS,
            "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400",
          )}
        >
          bare
        </span>
      )}
      {dirty && (
        <span
          title="Has uncommitted changes"
          className={cn(
            CHIP_CLASS,
            "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
          )}
        >
          dirty
        </span>
      )}
    </span>
  );
}
