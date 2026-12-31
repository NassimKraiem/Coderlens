import { KIND_META } from "@/features/git-explorer/lib/kinds";
import { cn } from "@/shared/lib/utils";
import type { DirKind } from "@/features/git-explorer/types";

interface KindBadgeProps {
  kind: DirKind;
  nested?: boolean;
  className?: string;
}

export function KindBadge({ kind, nested = false, className }: KindBadgeProps) {
  const meta = KIND_META[kind];
  const label =
    kind === "repository" && nested ? "Nested Repository" : meta.label;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap",
        meta.badgeClass,
        className,
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
