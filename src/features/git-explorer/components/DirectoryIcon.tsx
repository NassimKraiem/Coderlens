import {
  Folder,
  FolderGit2,
  FolderMinus,
  FolderOpen,
  FolderX,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { DirKind } from "@/features/git-explorer/types";

interface DirectoryIconProps {
  kind: DirKind;
  open?: boolean;
  className?: string;
}

export function DirectoryIcon({ kind, open = false, className }: DirectoryIconProps) {
  const base = cn("size-4 shrink-0", className);

  switch (kind) {
    case "repository":
      return (
        <FolderGit2
          className={cn(base, "text-emerald-600 dark:text-emerald-400")}
          aria-hidden="true"
        />
      );
    case "insideRepository":
      return open ? (
        <FolderOpen className={cn(base, "text-muted-foreground")} aria-hidden="true" />
      ) : (
        <Folder className={cn(base, "text-muted-foreground")} aria-hidden="true" />
      );
    case "notRepository":
      return (
        <Folder
          className={cn(base, "text-red-500/80 dark:text-red-400/80")}
          aria-hidden="true"
        />
      );
    case "ignored":
      return (
        <FolderMinus
          className={cn(base, "text-muted-foreground/60")}
          aria-hidden="true"
        />
      );
    case "error":
      return (
        <FolderX className={cn(base, "text-amber-500")} aria-hidden="true" />
      );
  }
}
