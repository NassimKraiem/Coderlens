import {
  CircleCheck,
  CircleSlash,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import type { CleanupResult } from "@/features/storage-analyzer/types";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { formatBytes } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

interface CleanupPreviewDialogProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  result: CleanupResult | null;
  onOpenChange: (open: boolean) => void;
  onContinue: () => void;
}

export function CleanupPreviewDialog({
  open,
  loading,
  error,
  result,
  onOpenChange,
  onContinue,
}: CleanupPreviewDialogProps) {
  const wouldRemove =
    result?.items.filter((item) => item.status === "wouldRemove") ?? [];
  const skipped =
    result?.items.filter((item) => item.status === "skipped") ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!loading) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cleanup preview</DialogTitle>
          <DialogDescription>
            This is a dry run. Every selected path is revalidated with the same
            safety checks used for deletion, and nothing is removed.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div
            className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-4 text-xs text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <Loader2
              className="size-3.5 animate-spin text-emerald-500"
              aria-hidden="true"
            />
            Validating selected paths and measuring artifact sizes…
          </div>
        )}

        {error && !loading && (
          <div
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300"
            role="alert"
          >
            <TriangleAlert
              className="mt-px size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">
              The cleanup preview failed: {error}
            </span>
          </div>
        )}

        {result && !loading && !error && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <PreviewStat
                label="Would remove"
                value={wouldRemove.length.toLocaleString()}
                tone="green"
              />
              <PreviewStat
                label="Would skip"
                value={skipped.length.toLocaleString()}
                tone={skipped.length > 0 ? "amber" : "default"}
              />
              <PreviewStat
                label="Projected space"
                value={formatBytes(result.freedBytes)}
              />
            </div>

            <ul className="scrollbar-thin max-h-72 divide-y overflow-y-auto rounded-lg border bg-card">
              {result.items.map((item, index) => {
                const removable = item.status === "wouldRemove";
                return (
                  <li
                    key={`${item.path}-${index}`}
                    className="flex items-start gap-2.5 px-3 py-2.5 text-xs"
                  >
                    {removable ? (
                      <CircleCheck
                        className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <CircleSlash
                        className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium break-all">
                          {item.name}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-1.5 py-px text-[10px] font-medium",
                            removable
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                          )}
                        >
                          {removable ? "Would remove" : "Would skip"}
                        </span>
                        {removable && (
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {formatBytes(item.sizeBytes)} ·{" "}
                            {item.sizeBytes === 0
                              ? "empty"
                              : "reclaimable"}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-muted-foreground">
                        {item.path}
                      </p>
                      {item.reason && (
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                          {item.reason}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {wouldRemove.length > 0
                ? "Continuing opens the permanent-delete confirmation. Preview does not delete files, and files can still change before confirmation."
                : "No selected paths would be removed by the safety checks."}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Close
          </Button>
          {result && wouldRemove.length > 0 && !loading && !error && (
            <Button variant="destructive" onClick={onContinue}>
              Continue to delete…
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewStat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "green" | "amber";
}) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-sm font-semibold tabular-nums",
          tone === "green" && "text-emerald-600 dark:text-emerald-400",
          tone === "amber" && "text-amber-600 dark:text-amber-400",
        )}
      >
        {value}
      </p>
    </div>
  );
}
