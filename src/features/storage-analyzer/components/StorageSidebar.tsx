import { useState, type FormEvent, type ReactNode } from "react";
import {
  FolderOpen,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  SAFETY_META,
  type SafetyMeta,
} from "@/features/storage-analyzer/lib/storage";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

interface StorageSidebarProps {
  rootPath: string | null;
  scanning: boolean;
  onChooseFolder: () => void;
  onRescan: () => void;
  onCancel: () => void;
  extraIgnored: string[];
  onAddIgnored: (name: string) => boolean;
  onRemoveIgnored: (name: string) => void;
}

export function StorageSidebar({
  rootPath,
  scanning,
  onChooseFolder,
  onRescan,
  onCancel,
  extraIgnored,
  onAddIgnored,
  onRemoveIgnored,
}: StorageSidebarProps) {
  const [draft, setDraft] = useState("");

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (onAddIgnored(draft)) setDraft("");
  };

  return (
    <div className="scrollbar-thin h-full space-y-6 overflow-y-auto p-4">
      <SidebarSection title="Workspace root">
        <div className="rounded-lg border bg-card p-3">
          <div className="mb-3 flex items-start gap-2">
            <FolderOpen
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <p
              className="min-w-0 flex-1 font-mono text-xs leading-relaxed break-all text-foreground/90"
              title={rootPath ?? undefined}
            >
              {rootPath ?? "No directory selected yet"}
            </p>
          </div>
          <div className="space-y-1.5">
            <Button className="w-full" onClick={onChooseFolder} disabled={scanning}>
              <FolderOpen />
              {rootPath ? "Change folder…" : "Choose folder…"}
            </Button>
            {scanning ? (
              <Button
                variant="outline"
                className="w-full"
                onClick={onCancel}
              >
                <Loader2 className="animate-spin" />
                Cancel scan
              </Button>
            ) : (
              rootPath && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={onRescan}
                >
                  <RefreshCw />
                  Rescan workspace
                </Button>
              )
            )}
          </div>
        </div>
      </SidebarSection>

      <SidebarSection title="Excluded directories">
        <div className="space-y-2.5 rounded-lg border bg-card p-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Folder names skipped entirely during storage scans, in addition to{" "}
            <span className="font-mono">.git</span> and detected artifacts.
            Applies on the next scan.
          </p>
          {extraIgnored.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {extraIgnored.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[11px]"
                >
                  {name}
                  <button
                    type="button"
                    onClick={() => onRemoveIgnored(name)}
                    aria-label={`Remove excluded directory ${name}`}
                    className="rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <form onSubmit={handleAdd} className="flex gap-1.5">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Add folder name…"
              className="h-8 text-xs"
              aria-label="Additional excluded directory name"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={!draft.trim()}
            >
              <Plus />
              Add
            </Button>
          </form>
        </div>
      </SidebarSection>

      <SidebarSection title="Cleanup safety legend">
        <ul className="space-y-3 rounded-lg border bg-card p-3">
          {(
            Object.entries(SAFETY_META) as [string, SafetyMeta][]
          ).map(([key, meta]) => (
            <li key={key} className="flex items-start gap-2">
              <span
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", meta.dotClass)}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium">{meta.label}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  {meta.description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </SidebarSection>

      <SidebarSection title="Detection notes">
        <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <p>
            Artifact contents are measured once and never scanned for nested
            artifacts. Symbolic links and junctions are never followed; Git
            metadata is never reported as an artifact.
          </p>
        </div>
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <p>
            Protected configuration and source folders such as{" "}
            <span className="font-mono">.env</span>,{" "}
            <span className="font-mono">.git</span> and{" "}
            <span className="font-mono">src</span> are never recommended for
            cleanup.
          </p>
        </div>
      </SidebarSection>
    </div>
  );
}

function SidebarSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}
