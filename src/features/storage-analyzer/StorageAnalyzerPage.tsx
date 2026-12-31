import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CircleSlash,
  FolderMinus,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ArtifactExplorer,
  type ArtifactSort,
  type ArtifactView,
} from "@/features/storage-analyzer/components/ArtifactExplorer";
import { ArtifactDetails } from "@/features/storage-analyzer/components/ArtifactDetails";
import { StorageSidebar } from "@/features/storage-analyzer/components/StorageSidebar";
import {
  CATEGORY_LABELS,
  ECOSYSTEM_LABELS,
  ECOSYSTEM_SHORT_LABELS,
} from "@/features/storage-analyzer/lib/storage";
import { useStorageWorkspace } from "@/features/storage-analyzer/storage-context";
import type {
  Artifact,
  CleanupSafety,
  Ecosystem,
  StorageProgress,
} from "@/features/storage-analyzer/types";
import { pickDirectory } from "@/shared/api/system";
import { SlideOver } from "@/shared/components/SlideOver";
import { Button } from "@/shared/components/ui/button";
import { useLocalStorageState } from "@/shared/hooks/useLocalStorageState";
import { formatBytes } from "@/shared/lib/format";
import { errorMessage } from "@/shared/lib/utils";

export interface StorageAnalyzerPageProps {
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
  onOpenCleanup: () => void;
}

export function StorageAnalyzerPage({
  sidebarOpen,
  onCloseSidebar,
  onOpenCleanup,
}: StorageAnalyzerPageProps) {
  const {
    rootPath,
    result,
    scanning,
    error,
    progress,
    extraIgnored,
    addIgnored,
    removeIgnored,
    scanRoot,
    rescan,
    cancelScan,
    ensureLoaded,
    selectedPaths,
    toggleSelection,
    selectSafe,
    clearSelection,
  } = useStorageWorkspace();

  const [view, setView] = useLocalStorageState<ArtifactView>(
    "gittracker.storage.view",
    "list",
  );
  const [search, setSearch] = useState("");
  const [ecosystem, setEcosystem] = useState<Ecosystem | "all">("all");
  const [safety, setSafety] = useState<CleanupSafety | "all">("all");
  const [sort, setSort] = useState<ArtifactSort>("size-desc");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    queueMicrotask(() => ensureLoaded());
  }, [ensureLoaded]);

  const chooseFolder = useCallback(async () => {
    try {
      const selected = await pickDirectory(rootPath ?? undefined);
      if (selected) {
        onCloseSidebar();
        await scanRoot(selected);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [onCloseSidebar, rootPath, scanRoot]);

  const filtered = useMemo(() => {
    const artifacts = result?.artifacts ?? [];
    const query = search.trim().toLowerCase();
    const next = artifacts.filter((artifact) => {
      if (ecosystem !== "all" && artifact.ecosystem !== ecosystem) return false;
      if (safety !== "all" && artifact.safety !== safety) return false;
      if (!query) return true;
      return [
        artifact.name,
        artifact.path,
        artifact.detectionReason,
        artifact.detector,
        ECOSYSTEM_LABELS[artifact.ecosystem],
        ECOSYSTEM_SHORT_LABELS[artifact.ecosystem],
        CATEGORY_LABELS[artifact.category],
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    next.sort((a, b) => {
      switch (sort) {
        case "size-desc":
          return b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name);
        case "size-asc":
          return a.sizeBytes - b.sizeBytes || a.name.localeCompare(b.name);
        case "name-asc":
          return a.name.localeCompare(b.name) || b.sizeBytes - a.sizeBytes;
        case "path-asc":
          return a.path.localeCompare(b.path);
      }
    });
    return next;
  }, [ecosystem, result, safety, search, sort]);

  const selectedArtifact = useMemo(() => {
    if (!result || !selectedPath) return undefined;
    return result.artifacts.find((artifact) => artifact.path === selectedPath);
  }, [result, selectedPath]);

  const selectArtifact = useCallback((artifact: Artifact) => {
    setSelectedPath(artifact.path);
    setDetailsOpen(true);
  }, []);

  const closeDetails = useCallback(() => setDetailsOpen(false), []);

  const clearFilters = useCallback(() => {
    setSearch("");
    setEcosystem("all");
    setSafety("all");
  }, []);

  const hasFilters =
    search.trim().length > 0 || ecosystem !== "all" || safety !== "all";

  const sidebar = (
    <StorageSidebar
      rootPath={rootPath}
      scanning={scanning}
      onChooseFolder={() => void chooseFolder()}
      onRescan={rescan}
      onCancel={cancelScan}
      extraIgnored={extraIgnored}
      onAddIgnored={addIgnored}
      onRemoveIgnored={removeIgnored}
    />
  );

  const stats = result?.stats;
  const artifacts = result?.artifacts ?? [];
  const safeArtifacts = artifacts.filter(
    (artifact) => artifact.safety === "safeToRegenerate",
  );
  const safeBytes = safeArtifacts.reduce(
    (sum, artifact) => sum + artifact.sizeBytes,
    0,
  );
  const reviewCount = artifacts.filter(
    (artifact) =>
      artifact.safety === "potentiallyRemovable" ||
      artifact.safety === "requiresCaution",
  ).length;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-72 shrink-0 border-r bg-muted/20 lg:block">
        {sidebar}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <section className="shrink-0 border-b px-4 py-3 lg:px-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <HardDrive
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
            <div className="flex flex-wrap items-center gap-1.5">
              {scanning ? (
                <Button variant="outline" size="sm" onClick={cancelScan}>
                  <X />
                  Cancel scan
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={rescan}
                  disabled={!rootPath}
                >
                  <RefreshCw />
                  Rescan
                </Button>
              )}
              <Button
                size="sm"
                onClick={onOpenCleanup}
                disabled={!result}
              >
                <FolderMinus />
                Cleanup manager
                {selectedPaths.length > 0 && (
                  <span className="rounded bg-primary-foreground/20 px-1 text-[11px] tabular-nums">
                    {selectedPaths.length}
                  </span>
                )}
              </Button>
            </div>
          </div>

          {scanning && progress && (
            <ScanProgressPanel progress={progress} />
          )}

          {error && !scanning && (
            <div
              className="mb-3 flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300"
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
          )}

          {result?.cancelled && !scanning && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <CircleSlash className="size-3.5 shrink-0" aria-hidden="true" />
              Scan cancelled — showing the artifacts found before cancellation.
            </div>
          )}

          {result && !scanning && stats && stats.errors > 0 && (
            <div
              className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
              title={result.issues[0]?.message}
            >
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {stats.errors.toLocaleString()}{" "}
                {stats.errors === 1 ? "path could" : "paths could"} not be read;
                some artifact sizes may be understated.
                {result.issues[0] && (
                  <span className="text-amber-700/80 dark:text-amber-300/80">
                    {" "}
                    First issue: <span className="font-mono">{result.issues[0].path}</span>
                  </span>
                )}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            <StatCard
              label="Artifacts found"
              value={(stats?.artifactsFound ?? 0).toLocaleString()}
              hint={
                result
                  ? `${result.durationMs.toLocaleString()} ms · ${(stats?.directoriesScanned ?? 0).toLocaleString()} folders`
                  : undefined
              }
              icon={<HardDrive />}
            />
            <StatCard
              label="Artifact size"
              value={formatBytes(stats?.totalArtifactBytes ?? 0)}
              hint={
                stats
                  ? `${stats.measuredFiles.toLocaleString()} files measured`
                  : undefined
              }
              icon={<HardDrive />}
            />
            <StatCard
              label="Safe to regenerate"
              value={formatBytes(safeBytes)}
              hint={`${safeArtifacts.length.toLocaleString()} artifacts`}
              icon={<HardDrive />}
              tone="green"
            />
            <StatCard
              label="Needs review"
              value={reviewCount.toLocaleString()}
              hint="potentially removable or caution"
              icon={<TriangleAlert />}
              tone="amber"
            />
          </div>
        </section>

        {result ? (
          <ArtifactExplorer
            root={result.root}
            artifacts={filtered}
            totalCount={result.artifacts.length}
            view={view}
            onViewChange={setView}
            search={search}
            onSearchChange={setSearch}
            ecosystem={ecosystem}
            onEcosystemChange={setEcosystem}
            safety={safety}
            onSafetyChange={setSafety}
            sort={sort}
            onSortChange={setSort}
            selectedPath={selectedArtifact?.path ?? null}
            onSelect={selectArtifact}
            selectedPaths={selectedPaths}
            onToggleSelection={toggleSelection}
            hasFilters={hasFilters}
            onClearFilters={clearFilters}
            onSelectSafe={selectSafe}
            onClearSelection={clearSelection}
          />
        ) : (
          <EmptyWorkspace
            scanning={scanning}
            rootPath={rootPath}
            onChooseFolder={() => void chooseFolder()}
          />
        )}
      </main>

      <aside className="hidden w-96 shrink-0 border-l bg-muted/20 xl:block">
        <ArtifactDetails
          artifact={selectedArtifact}
          selected={
            selectedArtifact
              ? selectedPaths.includes(selectedArtifact.path)
              : false
          }
          onToggleSelection={toggleSelection}
        />
      </aside>

      {sidebarOpen && (
        <SlideOver side="left" title="Storage analyzer" onClose={onCloseSidebar}>
          {sidebar}
        </SlideOver>
      )}

      {detailsOpen && selectedArtifact && (
        <SlideOver side="right" title="Artifact details" onClose={closeDetails}>
          <ArtifactDetails
            artifact={selectedArtifact}
            selected={selectedPaths.includes(selectedArtifact.path)}
            onToggleSelection={toggleSelection}
            hideHeader
          />
        </SlideOver>
      )}
    </div>
  );
}

function ScanProgressPanel({ progress }: { progress: StorageProgress }) {
  return (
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
          Scanning for development artifacts…
        </span>
        <span className="text-muted-foreground tabular-nums">
          {progress.scanned.toLocaleString()} folders ·{" "}
          {progress.artifacts.toLocaleString()} artifacts ·{" "}
          {formatBytes(progress.bytes)}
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
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: ReactNode;
  tone?: "default" | "green" | "amber";
}) {
  const toneClass =
    tone === "green"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "amber"
        ? "text-amber-600 dark:text-amber-400"
        : "text-muted-foreground";
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
        <span className={toneClass} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl leading-none font-semibold tabular-nums">
          {value}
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

function EmptyWorkspace({
  scanning,
  rootPath,
  onChooseFolder,
}: {
  scanning: boolean;
  rootPath: string | null;
  onChooseFolder: () => void;
}) {
  if (scanning) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Preparing the first storage scan…
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="max-w-sm rounded-xl border border-dashed p-6 text-center">
        <HardDrive
          className="mx-auto size-6 text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="mt-3 text-sm font-semibold">
          Choose a workspace to analyze
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Scan a folder to find development artifacts such as dependencies,
          caches, build output and generated files, with a size and cleanup
          safety assessment for each.
        </p>
        <Button className="mt-4" onClick={onChooseFolder}>
          <FolderOpen />
          {rootPath ? "Choose another folder…" : "Choose folder…"}
        </Button>
      </div>
    </div>
  );
}
