import type { ReactNode } from "react";
import {
  CircleSlash,
  Folder,
  FolderGit2,
  FolderX,
  GitFork,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import type { Progress, ScanResult } from "@/features/git-explorer/types";

interface DashboardProps {
  result: ScanResult | null;
  scanning: boolean;
  error: string | null;
  progress: Progress | null;
  rootPath: string | null;
  onRescan: () => void;
  onCancel: () => void;
  onRetry: () => void;
}

type StatTone = "default" | "green" | "red" | "amber";

const TONE_CLASSES: Record<StatTone, string> = {
  default: "text-muted-foreground",
  green: "text-emerald-600 dark:text-emerald-400",
  red: "text-red-600 dark:text-red-400",
  amber: "text-amber-600 dark:text-amber-400",
};

export function Dashboard({
  result,
  scanning,
  error,
  progress,
  rootPath,
  onRescan,
  onCancel,
  onRetry,
}: DashboardProps) {
  const stats = result?.stats;

  return (
    <section className="shrink-0 border-b px-4 py-3 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FolderGit2
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span
            className="truncate font-mono text-xs text-muted-foreground"
            title={rootPath ?? undefined}
          >
            {rootPath ?? "No folder scanned yet"}
          </span>
        </div>
        {scanning ? (
          <Button variant="outline" size="sm" onClick={onCancel}>
            <X />
            Cancel scan
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={onRescan}
            disabled={!rootPath}
          >
            <RefreshCw />
            Rescan
          </Button>
        )}
      </div>

      {scanning && progress && (
        <div
          className="mb-3 space-y-1.5 rounded-lg border bg-muted/40 p-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
            <span className="flex items-center gap-2 font-medium">
              <Loader2
                className="size-3.5 animate-spin text-emerald-500"
                aria-hidden="true"
              />
              Scanning…
            </span>
            <span className="text-muted-foreground tabular-nums">
              {progress.scanned.toLocaleString()} directories ·{" "}
              {progress.repositories.toLocaleString()} repositories
            </span>
          </div>
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="absolute inset-y-0 left-0 w-1/3 animate-pulse rounded-full bg-emerald-500" />
          </div>
          <p
            className="truncate font-mono text-[11px] text-muted-foreground"
            title={progress.currentPath}
          >
            {progress.currentPath}
          </p>
        </div>
      )}

      {error && !scanning && (
        <div
          className="mb-3 flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300"
          role="alert"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="font-medium">The scan could not be completed</p>
            <p className="mt-0.5 break-words">{error}</p>
          </div>
          {rootPath && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      )}

      {result?.cancelled && !scanning && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <CircleSlash className="size-3.5 shrink-0" aria-hidden="true" />
          Scan cancelled — the tree and statistics reflect the partial scan.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Directories scanned"
          value={stats?.directories ?? 0}
          hint={
            stats && stats.ignoredDirectories > 0
              ? `${stats.ignoredDirectories.toLocaleString()} skipped`
              : undefined
          }
          icon={<Folder />}
        />
        <StatCard
          label="Git repositories"
          value={stats?.repositories ?? 0}
          icon={<FolderGit2 />}
          tone="green"
        />
        <StatCard
          label="Nested repositories"
          value={stats?.nestedRepositories ?? 0}
          icon={<GitFork />}
          tone="green"
        />
        <StatCard
          label="Non-Git directories"
          value={stats?.nonGitDirectories ?? 0}
          icon={<FolderX />}
          tone="red"
        />
        <StatCard
          label="Scan errors"
          value={stats?.errors ?? 0}
          icon={<TriangleAlert />}
          tone="amber"
        />
      </div>
    </section>
  );
}

interface StatCardProps {
  label: string;
  value: number;
  hint?: string;
  icon: ReactNode;
  tone?: StatTone;
}

function StatCard({ label, value, hint, icon, tone = "default" }: StatCardProps) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
        <span
          className={cn("[&_svg]:size-4", TONE_CLASSES[tone])}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl leading-none font-semibold tabular-nums">
          {value.toLocaleString()}
        </span>
        {hint && (
          <span className="truncate text-[11px] text-muted-foreground">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}
