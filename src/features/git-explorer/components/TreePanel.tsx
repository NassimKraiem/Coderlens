import { useMemo, type KeyboardEvent } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  File,
  FolderGit2,
  FolderOpen,
  FolderSearch,
  Loader2,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";
import { DirectoryIcon } from "@/features/git-explorer/components/DirectoryIcon";
import { KindBadge } from "@/features/git-explorer/components/KindBadge";
import { TraitBadges } from "@/features/git-explorer/components/TraitBadges";
import {
  computeCounts,
  countDescendantRepositories,
  FILTER_OPTIONS,
  filterDirectories,
  sortDirectories,
  sortTreeEntries,
  type FilterCounts,
  type FilterId,
  type SortId,
} from "@/features/git-explorer/lib/tree";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { relativePath } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type {
  DirectoryNode,
  FileNode,
  ScanResult,
  TreeEntry,
} from "@/features/git-explorer/types";

const ROW_BASE =
  "group flex cursor-pointer items-center gap-1.5 rounded-md py-1.5 pr-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60";

const ZERO_COUNTS: FilterCounts = {
  all: 0,
  repositories: 0,
  nonGit: 0,
  nested: 0,
  dirty: 0,
  noRemote: 0,
};

function rowStateClass(selected: boolean) {
  return selected
    ? "bg-accent text-accent-foreground"
    : "hover:bg-accent/60";
}

interface TreePanelProps {
  result: ScanResult | null;
  scanning: boolean;
  error: string | null;
  rootPath: string | null;
  filter: FilterId;
  search: string;
  sort: SortId;
  expanded: Set<string>;
  selectedPath: string | null;
  onFilterChange: (filter: FilterId) => void;
  onSearchChange: (value: string) => void;
  onSortChange: (sort: SortId) => void;
  onToggleExpand: (path: string) => void;
  onSelect: (path: string) => void;
  onChooseFolder: () => void;
  onRetry: () => void;
}

export function TreePanel({
  result,
  scanning,
  error,
  rootPath,
  filter,
  search,
  sort,
  expanded,
  selectedPath,
  onFilterChange,
  onSearchChange,
  onSortChange,
  onToggleExpand,
  onSelect,
  onChooseFolder,
  onRetry,
}: TreePanelProps) {
  const counts = useMemo(
    () => (result ? computeCounts(result.tree) : ZERO_COUNTS),
    [result],
  );
  const flat = useMemo(
    () =>
      result
        ? sortDirectories(filterDirectories(result.tree, filter, search), sort)
        : [],
    [result, filter, search, sort],
  );
  const descendantRepos = useMemo(
    () =>
      result ? countDescendantRepositories(result.tree) : new Map<string, number>(),
    [result],
  );

  const isFlat = filter !== "all" || search.trim() !== "";

  const clearFilters = () => {
    onFilterChange("all");
    onSearchChange("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {result && (
        <div className="flex shrink-0 flex-col gap-2.5 border-b px-4 py-3 lg:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search directories or repositories…"
                className="h-8 pr-8 pl-8 text-sm"
                aria-label="Search directories or repositories"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <Select
              value={sort}
              onValueChange={(value) => onSortChange(value as SortId)}
            >
              <SelectTrigger
                size="sm"
                className="w-[9.5rem] text-xs"
                aria-label="Sort order"
              >
                <ArrowUpDown className="size-3.5" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name-asc">Name (A–Z)</SelectItem>
                <SelectItem value="name-desc">Name (Z–A)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map((option) => {
              const active = filter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onFilterChange(option.id)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    active
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {option.label}
                  <span
                    className={cn(
                      "text-[10px] tabular-nums",
                      active ? "opacity-80" : "opacity-70",
                    )}
                  >
                    {counts[option.countKey].toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto px-2 py-2">
        {!result ? (
          scanning ? (
            <LoadingState rootPath={rootPath} />
          ) : error ? (
            <ScanErrorState
              message={error}
              rootPath={rootPath}
              onRetry={onRetry}
              onChooseFolder={onChooseFolder}
            />
          ) : (
            <EmptyState onChooseFolder={onChooseFolder} />
          )
        ) : isFlat ? (
          flat.length === 0 ? (
            <NoMatchesState onClear={clearFilters} />
          ) : (
            <div>
              <p className="px-2 pb-1.5 text-[11px] text-muted-foreground">
                Showing {flat.length.toLocaleString()} of{" "}
                {counts.all.toLocaleString()} directories
              </p>
              <ul className="space-y-px">
                {flat.map((node) => (
                  <FlatRow
                    key={node.path}
                    node={node}
                    root={result.root}
                    descendantRepos={descendantRepos.get(node.path) ?? 0}
                    selected={selectedPath === node.path}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            </div>
          )
        ) : (
          <ul role="tree" aria-label="Directory tree" className="space-y-px">
            <TreeNodeItem
              node={result.tree}
              depth={0}
              expanded={expanded}
              selectedPath={selectedPath}
              sort={sort}
              descendantRepos={descendantRepos}
              onToggleExpand={onToggleExpand}
              onSelect={onSelect}
            />
          </ul>
        )}
      </div>
    </div>
  );
}

function DescendantReposBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = `${count} ${count === 1 ? "repository" : "repositories"} in subfolders`;
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border bg-muted/50 px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground"
    >
      <FolderGit2 className="size-3" aria-hidden="true" />
      <span className="tabular-nums">{count.toLocaleString()}</span>
    </span>
  );
}

interface TreeNodeItemProps {
  node: DirectoryNode;
  depth: number;
  expanded: Set<string>;
  selectedPath: string | null;
  sort: SortId;
  descendantRepos: Map<string, number>;
  onToggleExpand: (path: string) => void;
  onSelect: (path: string) => void;
}

function TreeNodeItem({
  node,
  depth,
  expanded,
  selectedPath,
  sort,
  descendantRepos,
  onToggleExpand,
  onSelect,
}: TreeNodeItemProps) {
  const expandable = node.children.length > 0;
  const open = expandable && expanded.has(node.path);
  const selected = selectedPath === node.path;

  const sortedChildren = useMemo(
    () => (open ? sortTreeEntries(node.children, sort) : []),
    [open, node.children, sort],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(node.path);
    } else if (event.key === "ArrowRight" && expandable && !open) {
      event.preventDefault();
      onToggleExpand(node.path);
    } else if (event.key === "ArrowLeft" && open) {
      event.preventDefault();
      onToggleExpand(node.path);
    }
  };

  return (
    <li role="none">
      <div
        role="treeitem"
        aria-expanded={expandable ? open : undefined}
        aria-selected={selected}
        tabIndex={0}
        onClick={() => onSelect(node.path)}
        onDoubleClick={() => {
          if (expandable) onToggleExpand(node.path);
        }}
        onKeyDown={handleKeyDown}
        className={cn(ROW_BASE, rowStateClass(selected))}
        style={{ paddingLeft: depth * 18 + 4 }}
      >
        <button
          type="button"
          tabIndex={-1}
          disabled={!expandable}
          aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggleExpand(node.path);
          }}
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors",
            expandable ? "hover:bg-muted hover:text-foreground" : "invisible",
          )}
        >
          {open ? (
            <ChevronDown className="size-3.5" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-3.5" aria-hidden="true" />
          )}
        </button>
        <DirectoryIcon kind={node.kind} open={open} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            node.kind === "ignored"
              ? "text-muted-foreground"
              : "font-medium",
          )}
          title={node.error ?? node.note ?? node.path}
        >
          {node.name}
        </span>
        <DescendantReposBadge count={descendantRepos.get(node.path) ?? 0} />
        <TraitBadges node={node} className="hidden sm:inline-flex" />
        <KindBadge kind={node.kind} nested={node.nested} />
      </div>

      {open && (
        <ul role="group">
          {sortedChildren.map((child: TreeEntry) =>
            child.type === "directory" ? (
              <TreeNodeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                selectedPath={selectedPath}
                sort={sort}
                descendantRepos={descendantRepos}
                onToggleExpand={onToggleExpand}
                onSelect={onSelect}
              />
            ) : (
              <FileRow
                key={child.path}
                file={child}
                depth={depth + 1}
                selected={selectedPath === child.path}
                onSelect={onSelect}
              />
            ),
          )}
        </ul>
      )}
    </li>
  );
}

interface FileRowProps {
  file: FileNode;
  depth: number;
  selected: boolean;
  onSelect: (path: string) => void;
}

function FileRow({ file, depth, selected, onSelect }: FileRowProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(file.path);
    }
  };

  return (
    <li role="none">
      <div
        role="treeitem"
        aria-selected={selected}
        tabIndex={0}
        onClick={() => onSelect(file.path)}
        onKeyDown={handleKeyDown}
        className={cn(ROW_BASE, rowStateClass(selected))}
        style={{ paddingLeft: depth * 18 + 30 }}
      >
        <File className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate" title={file.path}>
          {file.name}
        </span>
      </div>
    </li>
  );
}

interface FlatRowProps {
  node: DirectoryNode;
  root: string;
  descendantRepos: number;
  selected: boolean;
  onSelect: (path: string) => void;
}

function FlatRow({
  node,
  root,
  descendantRepos,
  selected,
  onSelect,
}: FlatRowProps) {
  const relative = relativePath(root, node.path) || ".";
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(node.path)}
        aria-pressed={selected}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          rowStateClass(selected),
        )}
      >
        <DirectoryIcon kind={node.kind} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn(
              "truncate",
              node.kind === "ignored" ? "text-muted-foreground" : "font-medium",
            )}
          >
            {node.name}
          </span>
          <span
            className="truncate font-mono text-[11px] text-muted-foreground"
            title={node.path}
          >
            {relative}
          </span>
        </span>
        <DescendantReposBadge count={descendantRepos} />
        <TraitBadges node={node} className="hidden md:inline-flex" />
        <KindBadge kind={node.kind} nested={node.nested} />
      </button>
    </li>
  );
}

function EmptyState({ onChooseFolder }: { onChooseFolder: () => void }) {
  return (
    <div className="flex h-full min-h-[320px] items-center justify-center p-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <FolderSearch className="size-7" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight">
          Explore your Git repositories
        </h2>
        <p className="mt-1.5 text-sm text-balance text-muted-foreground">
          Pick a folder to scan. GitTracker maps every directory as a Git
          repository, part of a repository, or not version-controlled at all.
        </p>
        <Button className="mt-5" onClick={onChooseFolder}>
          <FolderOpen />
          Choose folder…
        </Button>
      </div>
    </div>
  );
}

function LoadingState({ rootPath }: { rootPath: string | null }) {
  return (
    <div className="flex h-full min-h-[320px] items-center justify-center p-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <Loader2
          className="mb-4 size-7 animate-spin text-emerald-500"
          aria-hidden="true"
        />
        <p className="text-sm font-medium">Scanning the directory tree…</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Inspecting repositories with Git. Large folders may take a moment.
        </p>
        {rootPath && (
          <p
            className="mt-3 max-w-full truncate font-mono text-[11px] text-muted-foreground"
            title={rootPath}
          >
            {rootPath}
          </p>
        )}
      </div>
    </div>
  );
}

interface ScanErrorStateProps {
  message: string;
  rootPath: string | null;
  onRetry: () => void;
  onChooseFolder: () => void;
}

function ScanErrorState({
  message,
  rootPath,
  onRetry,
  onChooseFolder,
}: ScanErrorStateProps) {
  return (
    <div className="flex h-full min-h-[320px] items-center justify-center p-6">
      <div className="flex max-w-lg flex-col items-center text-center">
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-7" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight">
          Unable to scan this folder
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Check that the folder exists, is readable, and that Git is installed
          and available on PATH.
        </p>
        <p className="mt-3 w-full rounded-md border bg-muted/40 px-3 py-2 text-left font-mono text-[11px] break-words whitespace-pre-wrap text-muted-foreground">
          {message}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {rootPath && (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
          <Button onClick={onChooseFolder}>
            <FolderOpen />
            Choose another folder
          </Button>
        </div>
      </div>
    </div>
  );
}

function NoMatchesState({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex h-full min-h-[280px] items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-xl border bg-muted/40 text-muted-foreground">
          <Search className="size-5" aria-hidden="true" />
        </div>
        <h2 className="text-base font-semibold">No directories match</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Try a different search term or clear the active filter.
        </p>
        <Button variant="outline" className="mt-4" onClick={onClear}>
          Clear search and filters
        </Button>
      </div>
    </div>
  );
}
