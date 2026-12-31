import { useMemo, useState } from "react";
import {
  ChevronRight,
  Folder,
  HardDrive,
  ListTree,
  Search,
} from "lucide-react";
import {
  buildArtifactTree,
  ECOSYSTEM_LABELS,
  ECOSYSTEM_SHORT_LABELS,
  isSelectable,
  SAFETY_META,
  type ArtifactTreeNode,
} from "@/features/storage-analyzer/lib/storage";
import type {
  Artifact,
  CleanupSafety,
  Ecosystem,
} from "@/features/storage-analyzer/types";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { formatBytes, relativePath } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type ArtifactView = "list" | "tree";
export type ArtifactSort = "size-desc" | "size-asc" | "name-asc" | "path-asc";

interface ArtifactExplorerProps {
  root: string;
  artifacts: Artifact[];
  totalCount: number;
  view: ArtifactView;
  onViewChange: (view: ArtifactView) => void;
  search: string;
  onSearchChange: (value: string) => void;
  ecosystem: Ecosystem | "all";
  onEcosystemChange: (value: Ecosystem | "all") => void;
  safety: CleanupSafety | "all";
  onSafetyChange: (value: CleanupSafety | "all") => void;
  sort: ArtifactSort;
  onSortChange: (value: ArtifactSort) => void;
  selectedPath: string | null;
  onSelect: (artifact: Artifact) => void;
  selectedPaths: string[];
  onToggleSelection: (artifact: Artifact) => void;
  hasFilters: boolean;
  onClearFilters: () => void;
  onSelectSafe: () => void;
  onClearSelection: () => void;
}

export function ArtifactExplorer({
  root,
  artifacts,
  totalCount,
  view,
  onViewChange,
  search,
  onSearchChange,
  ecosystem,
  onEcosystemChange,
  safety,
  onSafetyChange,
  sort,
  onSortChange,
  selectedPath,
  onSelect,
  selectedPaths,
  onToggleSelection,
  hasFilters,
  onClearFilters,
  onSelectSafe,
  onClearSelection,
}: ArtifactExplorerProps) {
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="space-y-2 border-b px-4 py-3 lg:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search artifacts, paths or ecosystems…"
              className="h-8 pl-8 text-xs"
              aria-label="Search artifacts"
            />
          </div>
          <Select
            value={ecosystem}
            onValueChange={(value) =>
              onEcosystemChange(value as Ecosystem | "all")
            }
          >
            <SelectTrigger size="sm" aria-label="Filter by ecosystem">
              <SelectValue placeholder="Ecosystem" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ecosystems</SelectItem>
              {Object.entries(ECOSYSTEM_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={safety}
            onValueChange={(value) =>
              onSafetyChange(value as CleanupSafety | "all")
            }
          >
            <SelectTrigger size="sm" aria-label="Filter by cleanup safety">
              <SelectValue placeholder="Safety" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All safety levels</SelectItem>
              {Object.entries(SAFETY_META).map(([value, meta]) => (
                <SelectItem key={value} value={value}>
                  {meta.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={sort}
            onValueChange={(value) => onSortChange(value as ArtifactSort)}
          >
            <SelectTrigger size="sm" aria-label="Sort artifacts">
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="size-desc">Largest first</SelectItem>
              <SelectItem value="size-asc">Smallest first</SelectItem>
              <SelectItem value="name-asc">Name A–Z</SelectItem>
              <SelectItem value="path-asc">Path A–Z</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex rounded-md border p-0.5" role="group" aria-label="View mode">
            <Button
              variant={view === "list" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2"
              onClick={() => onViewChange("list")}
              aria-pressed={view === "list"}
            >
              <HardDrive />
              List
            </Button>
            <Button
              variant={view === "tree" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2"
              onClick={() => onViewChange("tree")}
              aria-pressed={view === "tree"}
            >
              <ListTree />
              Tree
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>
            Showing{" "}
            <span className="font-medium text-foreground tabular-nums">
              {artifacts.length.toLocaleString()}
            </span>{" "}
            of {totalCount.toLocaleString()} artifacts
            {hasFilters && " (filters active)"}
            {selectedPaths.length > 0 &&
              ` · ${selectedPaths.length.toLocaleString()} selected`}
          </span>
          <div className="flex items-center gap-1.5">
            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onClearFilters}
              >
                Clear filters
              </Button>
            )}
            {selectedPaths.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onClearSelection}
              >
                Clear selection
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={onSelectSafe}
                disabled={
                  !artifacts.some(
                    (artifact) => artifact.safety === "safeToRegenerate",
                  )
                }
              >
                Select safe to regenerate
              </Button>
            )}
          </div>
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="max-w-sm rounded-xl border border-dashed p-6 text-center">
            <HardDrive
              className="mx-auto size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-sm font-semibold">
              No development artifacts detected
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              GitTracker looked for known dependency folders, caches and build
              outputs. This workspace may already be clean, or its ecosystems
              are not covered yet.
            </p>
          </div>
        </div>
      ) : artifacts.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="max-w-sm rounded-xl border border-dashed p-6 text-center">
            <Search
              className="mx-auto size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-sm font-semibold">
              No artifacts match these filters
            </h3>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={onClearFilters}
            >
              Clear filters
            </Button>
          </div>
        </div>
      ) : view === "list" ? (
        <ArtifactList
          root={root}
          artifacts={artifacts}
          selectedPath={selectedPath}
          selectedSet={selectedSet}
          onSelect={onSelect}
          onToggleSelection={onToggleSelection}
        />
      ) : (
        <ArtifactTreeView
          key={root}
          root={root}
          artifacts={artifacts}
          selectedPath={selectedPath}
          selectedSet={selectedSet}
          onSelect={onSelect}
          onToggleSelection={onToggleSelection}
        />
      )}
    </div>
  );
}

function ArtifactList({
  root,
  artifacts,
  selectedPath,
  selectedSet,
  onSelect,
  onToggleSelection,
}: {
  root: string;
  artifacts: Artifact[];
  selectedPath: string | null;
  selectedSet: Set<string>;
  onSelect: (artifact: Artifact) => void;
  onToggleSelection: (artifact: Artifact) => void;
}) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 hidden grid-cols-[2rem_minmax(0,1fr)_7.5rem_9rem_5.5rem] items-center gap-2 border-b bg-background/95 px-4 py-2 text-[11px] font-medium text-muted-foreground backdrop-blur lg:grid">
        <span aria-hidden="true" />
        <span>Artifact</span>
        <span>Ecosystem</span>
        <span>Cleanup safety</span>
        <span className="text-right">Size</span>
      </div>
      <ul className="divide-y">
        {artifacts.map((artifact) => {
          const selected = selectedSet.has(artifact.path);
          const active = selectedPath === artifact.path;
          const selectable = isSelectable(artifact);
          const safetyMeta = SAFETY_META[artifact.safety];
          return (
            <li
              key={artifact.path}
              className={cn(
                "grid cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2 px-4 py-2.5 transition-colors outline-none hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 lg:grid-cols-[2rem_minmax(0,1fr)_7.5rem_9rem_5.5rem]",
                active && "bg-accent/70",
              )}
              tabIndex={0}
              onClick={() => onSelect(artifact)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(artifact);
                }
              }}
            >
              <input
                type="checkbox"
                checked={selected}
                disabled={!selectable}
                aria-label={`Select ${artifact.name} for cleanup`}
                title={
                  selectable
                    ? `Select ${artifact.name} for cleanup`
                    : "This item cannot be selected for cleanup"
                }
                onClick={(event) => event.stopPropagation()}
                onChange={() => onToggleSelection(artifact)}
                className="size-3.5 accent-emerald-600 disabled:opacity-40"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {artifact.name}
                  </span>
                  <span className="rounded bg-muted px-1.5 py-px font-mono text-[10px] text-muted-foreground">
                    {ECOSYSTEM_SHORT_LABELS[artifact.ecosystem]}
                  </span>
                </div>
                <p
                  className="truncate font-mono text-[11px] text-muted-foreground"
                  title={artifact.path}
                >
                  {relativePath(root, artifact.path) || artifact.path}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 lg:hidden">
                  <span
                    className={cn(
                      "rounded-full border px-1.5 py-px text-[10px] font-medium",
                      safetyMeta.badgeClass,
                    )}
                  >
                    {safetyMeta.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatBytes(artifact.sizeBytes)}
                  </span>
                </div>
              </div>
              <span className="hidden truncate text-xs text-muted-foreground lg:block">
                {ECOSYSTEM_LABELS[artifact.ecosystem]}
              </span>
              <span
                className={cn(
                  "hidden w-fit rounded-full border px-1.5 py-0.5 text-[10px] font-medium lg:inline-flex",
                  safetyMeta.badgeClass,
                )}
                title={safetyMeta.description}
              >
                {safetyMeta.label.replace(" to regenerate", "").replace("Removable", "")}
              </span>
              <div className="text-right">
                <span className="text-xs font-semibold tabular-nums">
                  {formatBytes(artifact.sizeBytes)}
                </span>
                <span className="block text-[10px] text-muted-foreground tabular-nums">
                  {artifact.fileCount.toLocaleString()}{" "}
                  {artifact.fileCount === 1 ? "file" : "files"}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ArtifactTreeView({
  root,
  artifacts,
  selectedPath,
  selectedSet,
  onSelect,
  onToggleSelection,
}: {
  root: string;
  artifacts: Artifact[];
  selectedPath: string | null;
  selectedSet: Set<string>;
  onSelect: (artifact: Artifact) => void;
  onToggleSelection: (artifact: Artifact) => void;
}) {
  const tree = useMemo(
    () => buildArtifactTree(root, artifacts),
    [artifacts, root],
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const toggleCollapsed = (key: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 py-2">
      {tree.children.map((node) => (
        <TreeRow
          key={node.key}
          node={node}
          depth={0}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          selectedPath={selectedPath}
          selectedSet={selectedSet}
          onSelect={onSelect}
          onToggleSelection={onToggleSelection}
        />
      ))}
    </div>
  );
}

function TreeRow({
  node,
  depth,
  collapsed,
  onToggleCollapsed,
  selectedPath,
  selectedSet,
  onSelect,
  onToggleSelection,
}: {
  node: ArtifactTreeNode;
  depth: number;
  collapsed: Set<string>;
  onToggleCollapsed: (key: string) => void;
  selectedPath: string | null;
  selectedSet: Set<string>;
  onSelect: (artifact: Artifact) => void;
  onToggleSelection: (artifact: Artifact) => void;
}) {
  const indent = { paddingLeft: `${depth * 1.1 + 0.5}rem` };
  if (node.artifact) {
    const artifact = node.artifact;
    const active = selectedPath === artifact.path;
    const selected = selectedSet.has(artifact.path);
    const selectable = isSelectable(artifact);
    const safetyMeta = SAFETY_META[artifact.safety];
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(artifact)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(artifact);
          }
        }}
        style={indent}
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded-md py-1.5 pr-2 text-sm transition-colors outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50",
          active && "bg-accent/70",
        )}
      >
        <input
          type="checkbox"
          checked={selected}
          disabled={!selectable}
          aria-label={`Select ${artifact.name} for cleanup`}
          onClick={(event) => event.stopPropagation()}
          onChange={() => onToggleSelection(artifact)}
          className="size-3.5 shrink-0 accent-emerald-600 disabled:opacity-40"
        />
        <span
          className={cn("size-2 shrink-0 rounded-full", safetyMeta.dotClass)}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate font-medium">
          {node.name}
        </span>
        <span
          className={cn(
            "hidden rounded-full border px-1.5 py-0.5 text-[10px] font-medium sm:inline-flex",
            safetyMeta.badgeClass,
          )}
        >
          {safetyMeta.label}
        </span>
        <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {formatBytes(artifact.sizeBytes)}
        </span>
      </div>
    );
  }

  const isCollapsed = collapsed.has(node.key);
  return (
    <div>
      <button
        type="button"
        style={indent}
        onClick={() => onToggleCollapsed(node.key)}
        aria-expanded={!isCollapsed}
        className="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm transition-colors outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <ChevronRight
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            !isCollapsed && "rotate-90",
          )}
          aria-hidden="true"
        />
        <Folder
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {node.artifactCount} {node.artifactCount === 1 ? "artifact" : "artifacts"}
        </span>
        <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {formatBytes(node.sizeBytes)}
        </span>
      </button>
      {!isCollapsed &&
        node.children.map((child) => (
          <TreeRow
            key={child.key}
            node={child}
            depth={depth + 1}
            collapsed={collapsed}
            onToggleCollapsed={onToggleCollapsed}
            selectedPath={selectedPath}
            selectedSet={selectedSet}
            onSelect={onSelect}
            onToggleSelection={onToggleSelection}
          />
        ))}
    </div>
  );
}


