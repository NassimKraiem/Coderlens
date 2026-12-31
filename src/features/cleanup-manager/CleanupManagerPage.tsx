import { useCallback, useEffect, useState } from "react";
import {
  CircleCheck,
  CircleSlash,
  FolderMinus,
  HardDrive,
  Info,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { CleanupPreviewDialog } from "@/features/cleanup-manager/CleanupPreviewDialog";
import {
  ECOSYSTEM_SHORT_LABELS,
  isSelectable,
  SAFETY_META,
} from "@/features/storage-analyzer/lib/storage";
import {
  cleanGlobalCache,
  getGlobalCaches,
  previewCleanup,
} from "@/features/storage-analyzer/services/api";
import { useStorageWorkspace } from "@/features/storage-analyzer/storage-context";
import type {
  Artifact,
  CleanupItem,
  CleanupResult,
  GlobalCache,
} from "@/features/storage-analyzer/types";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Switch } from "@/shared/components/ui/switch";
import {
  baseName,
  formatBytes,
  formatDateTime,
  relativePath,
} from "@/shared/lib/format";
import { cn, errorMessage } from "@/shared/lib/utils";

export interface CleanupManagerPageProps {
  onNavigateAnalyzer: () => void;
}

export function CleanupManagerPage({
  onNavigateAnalyzer,
}: CleanupManagerPageProps) {
  const {
    rootPath,
    result,
    scanning,
    error,
    progress,
    rescan,
    ensureLoaded,
    selectedArtifacts,
    selectedBytes,
    toggleSelection,
    selectSafe,
    clearSelection,
    cleaning,
    cleanupProgress,
    lastCleanup,
    cleanupHistory,
    cleanupSelected,
  } = useStorageWorkspace();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<CleanupResult | null>(
    null,
  );

  useEffect(() => {
    queueMicrotask(() => ensureLoaded());
  }, [ensureLoaded]);

  const handlePreview = useCallback(async () => {
    if (!result || selectedArtifacts.length === 0) return;
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewResult(null);
    try {
      const preview = await previewCleanup(
        result.root,
        selectedArtifacts.map((artifact) => artifact.path),
      );
      setPreviewResult(preview);
    } catch (err) {
      setPreviewError(errorMessage(err));
    } finally {
      setPreviewLoading(false);
    }
  }, [result, selectedArtifacts]);

  const continueFromPreview = useCallback(() => {
    setPreviewOpen(false);
    setConfirmChecked(false);
    setConfirmOpen(true);
  }, []);

  const handleConfirmCleanup = useCallback(async () => {
    setConfirmOpen(false);
    setConfirmChecked(false);
    const res = await cleanupSelected();
    if (!res) return;
    if (res.removed > 0) {
      toast.success(
        `Removed ${res.removed.toLocaleString()} ${res.removed === 1 ? "artifact" : "artifacts"} and freed ${formatBytes(res.freedBytes)}.`,
      );
    }
    if (res.failed > 0) {
      toast.error(
        `${res.failed.toLocaleString()} ${res.failed === 1 ? "artifact" : "artifacts"} could not be removed. Review the results below.`,
      );
    }
    if (res.removed === 0 && res.failed === 0) {
      toast.message("Nothing was deleted", {
        description:
          "Every selected path was skipped by the safety checks.",
      });
    }
  }, [cleanupSelected]);

  if (!result) {
    return (
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="mx-auto w-full max-w-3xl space-y-4">
          <PageHeading
            rootPath={rootPath}
            scanning={scanning}
            onRescan={rescan}
            onNavigateAnalyzer={onNavigateAnalyzer}
          />
          {scanning ? (
            <ScanningCard progress={progress} />
          ) : error ? (
            <div
              className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300"
              role="alert"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-medium">The storage scan could not be completed</p>
                <p className="mt-0.5 break-words">{error}</p>
              </div>
              {rootPath && (
                <Button variant="outline" size="sm" onClick={rescan}>
                  Try again
                </Button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center">
              <FolderMinus
                className="mx-auto size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-sm font-semibold">
                No artifacts are ready for cleanup
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
                Run a storage scan and select artifacts in the Storage Analyzer.
                They will appear here for review and explicit confirmation before
                anything is removed.
              </p>
              <Button className="mt-4" onClick={onNavigateAnalyzer}>
                <HardDrive />
                Open Storage Analyzer
              </Button>
            </div>
          )}
          <GlobalCachesSection />
        </div>
      </div>
    );
  }

  const eligible = result.artifacts.filter(isSelectable);
  const hasSafe = eligible.some(
    (artifact) => artifact.safety === "safeToRegenerate",
  );
  const cautionSelected = selectedArtifacts.filter(
    (artifact) => artifact.safety === "requiresCaution",
  );
  const safeSelectedCount = selectedArtifacts.filter(
    (artifact) => artifact.safety === "safeToRegenerate",
  ).length;

  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <PageHeading
          rootPath={result.root}
          scanning={scanning}
          onRescan={rescan}
          onNavigateAnalyzer={onNavigateAnalyzer}
        />

        {(cleaning || cleanupProgress) && (
          <CleanupProgressCard
            progress={cleanupProgress}
            cleaning={cleaning}
          />
        )}

        {result.cancelled && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <CircleSlash className="size-3.5 shrink-0" aria-hidden="true" />
            The last scan was cancelled, so this list may be incomplete.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <SummaryCard
            label="Selected artifacts"
            value={selectedArtifacts.length.toLocaleString()}
            hint={`${eligible.length.toLocaleString()} eligible of ${result.artifacts.length.toLocaleString()}`}
          />
          <SummaryCard
            label="Estimated space"
            value={formatBytes(selectedBytes)}
            hint="Based on the latest scan"
          />
          <SummaryCard
            label="Safe to regenerate"
            value={safeSelectedCount.toLocaleString()}
            hint="Selected safe artifacts"
            tone="green"
          />
          <SummaryCard
            label="Requires caution"
            value={cautionSelected.length.toLocaleString()}
            hint="Review before deleting"
            tone={cautionSelected.length > 0 ? "amber" : "default"}
          />
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
          <p>
            Cleanup permanently deletes generated artifacts. Nothing is removed
            automatically: every path is revalidated before deletion and you must
            confirm the exact list. Deleted files are not sent to the Recycle Bin.
          </p>
        </div>

        <section className="rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Selected for cleanup</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Toggle items here or select more in the Storage Analyzer.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedArtifacts.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearSelection}
                  disabled={cleaning}
                >
                  Clear selection
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={selectSafe}
                disabled={!hasSafe || cleaning || scanning}
              >
                Select safe to regenerate
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handlePreview()}
                disabled={
                  selectedArtifacts.length === 0 || cleaning || scanning
                }
              >
                <Info />
                Preview cleanup
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setConfirmChecked(false);
                  setConfirmOpen(true);
                }}
                disabled={
                  selectedArtifacts.length === 0 || cleaning || scanning
                }
              >
                <FolderMinus />
                Review &amp; clean up…
              </Button>
            </div>
          </div>

          {selectedArtifacts.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <FolderMinus
                className="mx-auto size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold">
                No artifacts selected
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                Pick artifacts in the Storage Analyzer, or use “Select safe to
                regenerate” to queue only high-confidence build and dependency
                caches.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={onNavigateAnalyzer}
              >
                <HardDrive />
                Browse artifacts
              </Button>
            </div>
          ) : (
            <ul className="divide-y">
              {selectedArtifacts.map((artifact) => (
                <SelectedArtifactRow
                  key={artifact.path}
                  artifact={artifact}
                  root={result.root}
                  disabled={cleaning}
                  onToggle={() => toggleSelection(artifact)}
                />
              ))}
            </ul>
          )}

          {cautionSelected.length > 0 && (
            <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {cautionSelected.length.toLocaleString()} selected{" "}
              {cautionSelected.length === 1 ? "artifact requires" : "artifacts require"}{" "}
              extra caution:{" "}
              <span className="font-medium">
                {cautionSelected.map((artifact) => artifact.name).join(", ")}
              </span>
              . Review the detection reasons before deleting.
            </div>
          )}
        </section>

        {lastCleanup && <CleanupResultCard result={lastCleanup} />}

        {cleanupHistory.length > 0 && (
          <section className="rounded-xl border bg-card">
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Cleanup history</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Recent cleanups on this device (stored locally).
              </p>
            </div>
            <ul className="divide-y">
              {cleanupHistory.map((entry) => (
                <li key={entry.id} className="px-4 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {baseName(entry.root)}
                      <span
                        className="ml-2 font-mono text-[11px] font-normal text-muted-foreground"
                        title={entry.root}
                      >
                        {entry.root}
                      </span>
                    </span>
                    <span className="text-muted-foreground">
                      {formatDateTime(entry.at)}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Removed {entry.removed.toLocaleString()} · failed{" "}
                    {entry.failed.toLocaleString()} · skipped{" "}
                    {entry.skipped.toLocaleString()} · freed{" "}
                    <span className="font-medium text-foreground">
                      {formatBytes(entry.freedBytes)}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <GlobalCachesSection />
      </div>

      <CleanupPreviewDialog
        open={previewOpen}
        loading={previewLoading}
        error={previewError}
        result={previewResult}
        onOpenChange={setPreviewOpen}
        onContinue={continueFromPreview}
      />

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!cleaning) setConfirmOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Permanently delete selected artifacts?</DialogTitle>
            <DialogDescription>
              The following {selectedArtifacts.length.toLocaleString()}{" "}
              {selectedArtifacts.length === 1 ? "path" : "paths"} will be
              removed from disk. This bypasses the Recycle Bin and cannot be
              undone from GitTracker.
            </DialogDescription>
          </DialogHeader>
          <div className="scrollbar-thin max-h-60 space-y-2 overflow-y-auto rounded-lg border bg-muted/30 p-2.5">
            {selectedArtifacts.map((artifact) => (
              <div key={artifact.path} className="flex items-start gap-2 text-xs">
                <span
                  className={cn(
                    "mt-1 size-2 shrink-0 rounded-full",
                    SAFETY_META[artifact.safety].dotClass,
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[11px] leading-relaxed break-all">
                    {artifact.path}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {SAFETY_META[artifact.safety].label} ·{" "}
                    {formatBytes(artifact.sizeBytes)} ·{" "}
                    {artifact.fileCount.toLocaleString()} files
                  </p>
                </div>
              </div>
            ))}
          </div>
          {cautionSelected.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Some selected items are marked “Requires caution” because they
                may contain user settings, logs or ambiguous content.
              </span>
            </div>
          )}
          <div className="flex items-start gap-2.5 rounded-lg border p-3">
            <Switch
              id="confirm-cleanup"
              checked={confirmChecked}
              onCheckedChange={setConfirmChecked}
              className="mt-0.5"
            />
            <label
              htmlFor="confirm-cleanup"
              className="text-xs leading-relaxed"
            >
              I understand these{" "}
              {selectedArtifacts.length === 1 ? "files" : "files and folders"}{" "}
              will be permanently deleted and cannot be recovered from the
              Recycle Bin.
            </label>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={cleaning}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!confirmChecked || cleaning}
              onClick={() => void handleConfirmCleanup()}
            >
              <FolderMinus />
              Delete{" "}
              {selectedArtifacts.length.toLocaleString()}{" "}
              {selectedArtifacts.length === 1 ? "artifact" : "artifacts"} (
              {formatBytes(selectedBytes)})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PageHeading({
  rootPath,
  scanning,
  onRescan,
  onNavigateAnalyzer,
}: {
  rootPath: string | null;
  scanning: boolean;
  onRescan: () => void;
  onNavigateAnalyzer: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight">Cleanup Manager</h1>
        <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate" title={rootPath ?? undefined}>
            {rootPath ?? "No workspace scanned"}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {rootPath && (
          <Button
            variant="outline"
            size="sm"
            onClick={onRescan}
            disabled={scanning}
          >
            {scanning ? (
              <Loader2 className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
            Rescan
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onNavigateAnalyzer}>
          <HardDrive />
          Storage Analyzer
        </Button>
      </div>
    </div>
  );
}

function ScanningCard({
  progress,
}: {
  progress: ReturnType<typeof useStorageWorkspace>["progress"];
}) {
  return (
    <div className="rounded-xl border bg-card p-5" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Loader2 className="size-4 animate-spin text-emerald-500" aria-hidden="true" />
        Scanning workspace for artifacts…
      </div>
      {progress && (
        <>
          <p className="mt-2 text-xs text-muted-foreground tabular-nums">
            {progress.scanned.toLocaleString()} folders ·{" "}
            {progress.artifacts.toLocaleString()} artifacts ·{" "}
            {formatBytes(progress.bytes)}
          </p>
          <p
            className="mt-1 truncate font-mono text-[11px] text-muted-foreground"
            title={progress.currentPath}
          >
            {progress.currentPath}
          </p>
        </>
      )}
    </div>
  );
}

function CleanupProgressCard({
  progress,
  cleaning,
}: {
  progress: ReturnType<typeof useStorageWorkspace>["cleanupProgress"];
  cleaning: boolean;
}) {
  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;
  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-2 font-medium">
          <Loader2 className="size-3.5 animate-spin text-emerald-500" aria-hidden="true" />
          {cleaning ? "Cleaning selected artifacts…" : "Finishing cleanup…"}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {progress
            ? `${progress.completed.toLocaleString()} / ${progress.total.toLocaleString()} · ${formatBytes(progress.freedBytes)} freed`
            : "Working…"}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width]"
          style={{ width: `${progress ? Math.max(percent, 4) : 25}%` }}
        />
      </div>
      {progress?.currentPath && (
        <p
          className="truncate font-mono text-[11px] text-muted-foreground"
          title={progress.currentPath}
        >
          {progress.currentPath}
        </p>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "green" | "amber";
}) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <p className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-2xl leading-none font-semibold tabular-nums",
          tone === "green" && "text-emerald-600 dark:text-emerald-400",
          tone === "amber" && "text-amber-600 dark:text-amber-400",
        )}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-1 truncate text-[11px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

function SelectedArtifactRow({
  artifact,
  root,
  disabled,
  onToggle,
}: {
  artifact: Artifact;
  root: string;
  disabled: boolean;
  onToggle: () => void;
}) {
  const meta = SAFETY_META[artifact.safety];
  return (
    <li className="flex items-start gap-2.5 px-4 py-3">
      <input
        type="checkbox"
        checked
        disabled={disabled}
        aria-label={`Remove ${artifact.name} from cleanup selection`}
        onChange={onToggle}
        className="mt-1 size-3.5 shrink-0 accent-emerald-600"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium break-all">{artifact.name}</span>
          <span
            className={cn(
              "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
              meta.badgeClass,
            )}
            title={meta.description}
          >
            {meta.label}
          </span>
          <span className="rounded bg-muted px-1.5 py-px font-mono text-[10px] text-muted-foreground">
            {ECOSYSTEM_SHORT_LABELS[artifact.ecosystem]}
          </span>
        </div>
        <p
          className="mt-1 truncate font-mono text-[11px] text-muted-foreground"
          title={artifact.path}
        >
          {relativePath(root, artifact.path) || artifact.path}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          {artifact.detectionReason}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <span className="block text-xs font-semibold tabular-nums">
          {formatBytes(artifact.sizeBytes)}
        </span>
        <span className="block text-[10px] text-muted-foreground tabular-nums">
          {artifact.fileCount.toLocaleString()} files
        </span>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="size-7 shrink-0"
        onClick={onToggle}
        disabled={disabled}
        aria-label={`Remove ${artifact.name} from cleanup selection`}
      >
        <X className="size-3.5" />
      </Button>
    </li>
  );
}

function CleanupResultCard({
  result,
}: {
  result: NonNullable<
    ReturnType<typeof useStorageWorkspace>["lastCleanup"]
  >;
}) {
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Last cleanup results</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Completed in {result.durationMs.toLocaleString()} ms.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
            <CircleCheck className="size-3.5" aria-hidden="true" />
            {result.removed.toLocaleString()} removed
          </span>
          <span
            className={cn(
              "flex items-center gap-1.5",
              result.failed > 0
                ? "text-red-700 dark:text-red-400"
                : "text-muted-foreground",
            )}
          >
            <TriangleAlert className="size-3.5" aria-hidden="true" />
            {result.failed.toLocaleString()} failed
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <CircleSlash className="size-3.5" aria-hidden="true" />
            {result.skipped.toLocaleString()} skipped
          </span>
          <span className="font-semibold tabular-nums">
            {formatBytes(result.freedBytes)} freed
          </span>
        </div>
      </div>
      {result.items.length === 0 ? (
        <p className="px-4 py-4 text-xs text-muted-foreground">
          No items were processed.
        </p>
      ) : (
        <ul className="scrollbar-thin max-h-72 divide-y overflow-y-auto">
          {result.items.map((item, index) => (
            <ResultItemRow key={`${item.path}-${index}`} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ResultItemRow({ item }: { item: CleanupItem }) {
  const removed = item.status === "removed";
  const failed = item.status === "failed";
  return (
    <li className="flex items-start gap-2.5 px-4 py-2.5 text-xs">
      {removed ? (
        <CircleCheck
          className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      ) : failed ? (
        <TriangleAlert
          className="mt-0.5 size-3.5 shrink-0 text-red-600 dark:text-red-400"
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
          <span className="font-medium break-all">{item.name}</span>
          <span
            className={cn(
              "rounded-full border px-1.5 py-px text-[10px] font-medium capitalize",
              removed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : failed
                  ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
                  : "bg-muted/50 text-muted-foreground",
            )}
          >
            {item.status}
          </span>
          {removed && (
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {formatBytes(item.sizeBytes)} freed
            </span>
          )}
        </div>
        <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-muted-foreground">
          {item.path}
        </p>
        {item.reason && (
          <p
            className={cn(
              "mt-1 text-[11px] leading-relaxed break-words",
              failed
                ? "text-red-700 dark:text-red-400"
                : "text-muted-foreground",
            )}
          >
            {item.reason}
          </p>
        )}
      </div>
    </li>
  );
}

const GLOBAL_CACHE_SNAPSHOT_TTL_MS = 60_000;

let globalCacheSnapshot: {
  caches: GlobalCache[];
  loadedAt: number;
} | null = null;

function GlobalCachesSection() {
  const [caches, setCaches] = useState<GlobalCache[] | null>(
    () => globalCacheSnapshot?.caches ?? null,
  );
  const [loadedAt, setLoadedAt] = useState<number | null>(
    () => globalCacheSnapshot?.loadedAt ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<GlobalCache | null>(null);
  const [clearingId, setClearingId] = useState<string | null>(null);

  const loadCaches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await getGlobalCaches();
      const now = Date.now();
      globalCacheSnapshot = { caches: next, loadedAt: now };
      setCaches(next);
      setLoadedAt(now);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const snapshotAge = globalCacheSnapshot
      ? Date.now() - globalCacheSnapshot.loadedAt
      : Number.POSITIVE_INFINITY;
    if (snapshotAge < GLOBAL_CACHE_SNAPSHOT_TTL_MS) return;
    queueMicrotask(() => void loadCaches());
  }, [loadCaches]);

  const confirmClean = useCallback(async () => {
    if (!target) return;
    const current = target;
    setClearingId(current.id);
    try {
      const result = await cleanGlobalCache(current.id);
      toast.success(result.message, {
        description: `${current.name} · ${current.path}`,
      });
      setTarget(null);
      await loadCaches();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setClearingId(null);
    }
  }, [loadCaches, target]);

  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Global developer caches</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Tool-discovered caches outside this workspace. Cleanup runs only
            official allowlisted commands; manual locations are never deleted by
            GitTracker.
          </p>
          {loadedAt !== null && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Last checked {formatDateTime(new Date(loadedAt).toISOString())}
            </p>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadCaches()}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="animate-spin" />
          ) : (
            <RefreshCw />
          )}
          {caches ? "Refresh caches" : "Detect global caches"}
        </Button>
      </div>

      {loading && !caches && (
        <div className="flex items-center gap-2 px-4 py-4 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Inspecting installed tool caches and measuring their sizes…
        </div>
      )}

      {error && (
        <div className="m-4 flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="font-medium">Global cache discovery failed</p>
            <p className="mt-0.5 break-words">{error}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadCaches()}>
            Try again
          </Button>
        </div>
      )}

      {!loading && !error && caches === null && (
        <div className="flex items-start gap-2 px-4 py-4 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Checking installed tools for npm, pnpm, Yarn, Bun, pip, uv, Poetry, Go,
          NuGet, Cargo, Gradle, Composer and RubyGems caches. Detection only
          reads cache locations and sizes; nothing is removed until you confirm
          a cleanup.
        </div>
      )}

      {caches && caches.length === 0 && (
        <p className="px-4 py-4 text-xs text-muted-foreground">
          No known global developer caches were found from installed tools on
          this system.
        </p>
      )}

      {caches && caches.length > 0 && (
        <ul className="scrollbar-thin max-h-96 divide-y overflow-y-auto">
          {caches.map((cache) => (
            <li
              key={cache.id}
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium">{cache.name}</span>
                  <span className="rounded bg-muted px-1.5 py-px font-mono text-[10px] text-muted-foreground">
                    {ECOSYSTEM_SHORT_LABELS[cache.ecosystem]}
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                      cache.cleanupKind === "officialCommand"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "bg-muted/50 text-muted-foreground",
                    )}
                  >
                    {cache.cleanupKind === "officialCommand"
                      ? "Official tool command"
                      : "Manual cleanup"}
                  </span>
                </div>
                <p
                  className="mt-1 font-mono text-[11px] leading-relaxed break-all text-muted-foreground"
                  title={cache.path}
                >
                  {cache.path}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {cache.description}
                </p>
                {cache.cleanupHint && (
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground/80">Note:</span>{" "}
                    {cache.cleanupHint}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="text-xs font-semibold tabular-nums">
                  {formatBytes(cache.sizeBytes)}
                </span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {cache.fileCount.toLocaleString()} files
                </span>
                {cache.cleanupKind === "officialCommand" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTarget(cache)}
                    disabled={loading || clearingId !== null}
                  >
                    Clean with tool…
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!clearingId && !open) setTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clean {target?.name}?</DialogTitle>
            <DialogDescription>
              GitTracker will run the official cleanup command from the
              installed tool. Cached packages or build data will be downloaded
              again when needed, which may require network access.
            </DialogDescription>
          </DialogHeader>
          {target && (
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="font-mono text-[11px] leading-relaxed break-all">
                {target.path}
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {formatBytes(target.sizeBytes)} ·{" "}
                {target.fileCount.toLocaleString()} files
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setTarget(null)}
              disabled={clearingId !== null}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmClean()}
              disabled={clearingId !== null}
            >
              {clearingId ? (
                <Loader2 className="animate-spin" />
              ) : (
                <FolderMinus />
              )}
              Clean with tool
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
