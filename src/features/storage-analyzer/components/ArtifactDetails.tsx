import {
  CircleCheck,
  Code2,
  Copy,
  FolderOpen,
  HardDrive,
  Info,
  SquareTerminal,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  CATEGORY_LABELS,
  CONFIDENCE_LABELS,
  ECOSYSTEM_LABELS,
  isSelectable,
  SAFETY_META,
} from "@/features/storage-analyzer/lib/storage";
import type { Artifact } from "@/features/storage-analyzer/types";
import {
  openInExplorer,
  openInVscode,
  openTerminal,
} from "@/shared/api/system";
import { Button } from "@/shared/components/ui/button";
import { copyText } from "@/shared/lib/clipboard";
import { formatBytes } from "@/shared/lib/format";
import { cn, errorMessage } from "@/shared/lib/utils";

function runAction(action: () => Promise<void>, successMessage?: string) {
  void action()
    .then(() => {
      if (successMessage) toast.success(successMessage);
    })
    .catch((error: unknown) => toast.error(errorMessage(error)));
}

interface ArtifactDetailsProps {
  artifact: Artifact | undefined;
  selected: boolean;
  onToggleSelection: (artifact: Artifact) => void;
  hideHeader?: boolean;
}

export function ArtifactDetails({
  artifact,
  selected,
  onToggleSelection,
  hideHeader = false,
}: ArtifactDetailsProps) {
  return (
    <div className="flex h-full flex-col">
      {!hideHeader && (
        <div className="flex h-12 shrink-0 items-center border-b px-4">
          <h2 className="text-sm font-semibold">Artifact details</h2>
        </div>
      )}
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        {!artifact ? (
          <div className="flex h-full min-h-[240px] items-center justify-center p-6">
            <p className="max-w-[16rem] text-center text-xs leading-relaxed text-muted-foreground">
              Select an artifact to inspect its size, detection reason and
              cleanup safety.
            </p>
          </div>
        ) : (
          <ArtifactDetailsBody
            artifact={artifact}
            selected={selected}
            onToggleSelection={onToggleSelection}
          />
        )}
      </div>
    </div>
  );
}

function ArtifactDetailsBody({
  artifact,
  selected,
  onToggleSelection,
}: {
  artifact: Artifact;
  selected: boolean;
  onToggleSelection: (artifact: Artifact) => void;
}) {
  const safetyMeta = SAFETY_META[artifact.safety];
  const selectable = isSelectable(artifact);
  const warning = artifact.safety === "requiresCaution" ||
    artifact.safety === "doNotRecommend";

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card",
            safetyMeta.badgeClass,
          )}
        >
          <HardDrive className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold break-all">{artifact.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                safetyMeta.badgeClass,
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", safetyMeta.dotClass)}
                aria-hidden="true"
              />
              {safetyMeta.label}
            </span>
            <span className="rounded-full border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {ECOSYSTEM_LABELS[artifact.ecosystem]}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Metric label="Size" value={formatBytes(artifact.sizeBytes)} />
        <Metric
          label="Files"
          value={artifact.fileCount.toLocaleString()}
        />
        <Metric label="Category" value={CATEGORY_LABELS[artifact.category]} />
        <Metric
          label="Confidence"
          value={CONFIDENCE_LABELS[artifact.confidence]}
        />
      </div>

      <div
        className={cn(
          "flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed",
          warning
            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            : "bg-muted/40 text-muted-foreground",
        )}
      >
        {warning ? (
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <CircleCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{safetyMeta.description}</span>
      </div>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Why it was detected
        </h3>
        <p className="rounded-lg border bg-card p-3 text-xs leading-relaxed text-foreground/90">
          {artifact.detectionReason}
        </p>
        <p className="text-[11px] text-muted-foreground">
          Detector: <span className="font-mono">{artifact.detector}</span>
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Path
        </h3>
        <div className="flex items-start gap-1.5 rounded-lg border bg-card p-2.5">
          <p className="min-w-0 flex-1 font-mono text-xs leading-relaxed break-all text-foreground/90">
            {artifact.path}
          </p>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1 shrink-0"
            aria-label="Copy path"
            onClick={() =>
              runAction(() => copyText(artifact.path), "Path copied to clipboard")
            }
          >
            <Copy />
          </Button>
        </div>
        {artifact.projectPath && (
          <p className="text-[11px] leading-relaxed break-all text-muted-foreground">
            Project context:{" "}
            <span className="font-mono">{artifact.projectPath}</span>
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() => runAction(() => openInExplorer(artifact.path))}
        >
          <FolderOpen />
          Reveal
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() => runAction(() => openInVscode(artifact.path))}
        >
          <Code2 />
          VS Code
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          disabled={artifact.kind !== "directory"}
          title={
            artifact.kind === "directory"
              ? undefined
              : "Terminal can only be opened for directories"
          }
          onClick={() => runAction(() => openTerminal(artifact.path))}
        >
          <SquareTerminal />
          Terminal
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() =>
            runAction(() => copyText(artifact.path), "Path copied to clipboard")
          }
        >
          <Copy />
          Copy path
        </Button>
      </div>

      <Button
        variant={selected ? "secondary" : "default"}
        className="w-full"
        disabled={!selectable}
        onClick={() => onToggleSelection(artifact)}
      >
        {selected ? (
          <>
            <Info />
            Remove from cleanup selection
          </>
        ) : (
          <>
            <HardDrive />
            Select for cleanup
          </>
        )}
      </Button>
      {!selectable && (
        <p className="text-center text-[11px] text-muted-foreground">
          Cleanup is disabled for protected items.
        </p>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-semibold" title={value}>
        {value}
      </p>
    </div>
  );
}

