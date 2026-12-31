import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Dashboard } from "@/features/git-explorer/components/Dashboard";
import { DetailsPanel } from "@/features/git-explorer/components/DetailsPanel";
import { InitRepoDialog } from "@/features/git-explorer/components/InitRepoDialog";
import { Sidebar } from "@/features/git-explorer/components/Sidebar";
import { TreePanel } from "@/features/git-explorer/components/TreePanel";
import { useScanner } from "@/features/git-explorer/hooks/useScanner";
import { findEntry, type FilterId, type SortId } from "@/features/git-explorer/lib/tree";
import {
  getDefaultIgnoredDirs,
  initGit,
} from "@/features/git-explorer/services/api";
import { hasMatchingScan } from "@/features/git-explorer/services/scan-store";
import type {
  DirectoryNode,
  HistoryEntry,
  ScanOptions,
} from "@/features/git-explorer/types";
import { pickDirectory } from "@/shared/api/system";
import { SlideOver } from "@/shared/components/SlideOver";
import { useLocalStorageState } from "@/shared/hooks/useLocalStorageState";
import { publishInvalidation } from "@/shared/lib/invalidation";
import { errorMessage } from "@/shared/lib/utils";

const MAX_HISTORY_ENTRIES = 8;

export interface GitExplorerPageProps {
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
  onOpenStorage?: (path: string) => void;
}

export function GitExplorerPage({
  sidebarOpen,
  onCloseSidebar,
  onOpenStorage,
}: GitExplorerPageProps) {
  const { result, error, progress, scanning, scan, cancel } = useScanner();

  const [rootPath, setRootPath] = useLocalStorageState<string | null>(
    "gittracker.root",
    null,
  );
  const [history, setHistory] = useLocalStorageState<HistoryEntry[]>(
    "gittracker.history",
    [],
  );
  const [extraIgnored, setExtraIgnored] = useLocalStorageState<string[]>(
    "gittracker.extraIgnored",
    [],
  );
  const [showFiles, setShowFiles] = useLocalStorageState<boolean>(
    "gittracker.showFiles",
    false,
  );
  const [defaultIgnored, setDefaultIgnored] = useState<string[]>([]);

  const [filter, setFilter] = useState<FilterId>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortId>("name-asc");
  const [expandedState, setExpandedState] = useState<{
    root: string;
    paths: Set<string>;
  } | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [initTarget, setInitTarget] = useState<DirectoryNode | null>(null);
  const [initializing, setInitializing] = useState(false);

  const autoScanStarted = useRef(false);

  useEffect(() => {
    let active = true;
    getDefaultIgnoredDirs()
      .then((names) => {
        if (active) setDefaultIgnored(names);
      })
      .catch(() => {
        // The sidebar simply omits built-in rules if the backend cannot list them.
      });
    return () => {
      active = false;
    };
  }, []);

  const runScan = useCallback(
    async (targetRoot: string) => {
      onCloseSidebar();
      setRootPath(targetRoot);
      const options: ScanOptions = {
        additionalIgnored: extraIgnored,
        includeFiles: showFiles,
      };
      const next = await scan(targetRoot, options);
      if (next && !next.cancelled) {
        const scannedAt = new Date().toISOString();
        setHistory((entries) =>
          [
            {
              path: next.root,
              scannedAt,
              repositories: next.stats.repositories,
            },
            ...entries.filter((entry) => entry.path !== next.root),
          ].slice(0, MAX_HISTORY_ENTRIES),
        );
      }
    },
    [extraIgnored, onCloseSidebar, showFiles, scan, setHistory, setRootPath],
  );

  useEffect(() => {
    if (autoScanStarted.current) return;
    autoScanStarted.current = true;
    if (!rootPath) return;
    const options: ScanOptions = {
      additionalIgnored: extraIgnored,
      includeFiles: showFiles,
    };
    if (hasMatchingScan(rootPath, options)) return;
    queueMicrotask(() => {
      void runScan(rootPath);
    });
    // Restore the last root only when no cached scan matches the current options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const expanded = useMemo(() => {
    if (!result) return new Set<string>();
    if (expandedState?.root === result.root) return expandedState.paths;
    return new Set([result.root]);
  }, [expandedState, result]);

  const selectedEntry = useMemo(() => {
    if (!result) return undefined;
    if (selectedPath) {
      const selected = findEntry(result.tree, selectedPath);
      if (selected) return selected;
    }
    return findEntry(result.tree, result.tree.path);
  }, [result, selectedPath]);

  const chooseFolder = useCallback(async () => {
    try {
      const selected = await pickDirectory(rootPath ?? undefined);
      if (selected) await runScan(selected);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [rootPath, runScan]);

  const rescan = useCallback(() => {
    if (rootPath) void runScan(rootPath);
  }, [rootPath, runScan]);

  const selectHistory = useCallback(
    (path: string) => {
      void runScan(path);
    },
    [runScan],
  );

  const addIgnored = useCallback(
    (name: string): boolean => {
      const value = name.trim();
      if (!value) return false;
      if (/[\\/]/.test(value) || value === "." || value === "..") {
        toast.error("Enter a single folder name without path separators.");
        return false;
      }
      const alreadyIgnored = [...defaultIgnored, ...extraIgnored].some(
        (entry) => entry.toLowerCase() === value.toLowerCase(),
      );
      if (alreadyIgnored) {
        toast.error(`"${value}" is already ignored.`);
        return false;
      }
      setExtraIgnored((current) => [...current, value]);
      toast.success(`"${value}" will be ignored on the next scan.`);
      return true;
    },
    [defaultIgnored, extraIgnored, setExtraIgnored],
  );

  const removeIgnored = useCallback(
    (name: string) => {
      setExtraIgnored((current) => current.filter((entry) => entry !== name));
    },
    [setExtraIgnored],
  );

  const rootKey = result?.root ?? null;
  const toggleExpand = useCallback(
    (path: string) => {
      if (!rootKey) return;
      setExpandedState((current) => {
        const base =
          current?.root === rootKey ? current.paths : new Set([rootKey]);
        const next = new Set(base);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return { root: rootKey, paths: next };
      });
    },
    [rootKey],
  );

  const selectEntry = useCallback((path: string) => {
    setSelectedPath(path);
    setDetailsOpen(true);
  }, []);

  const closeDetails = useCallback(() => setDetailsOpen(false), []);

  const cancelInit = useCallback(() => {
    if (!initializing) setInitTarget(null);
  }, [initializing]);

  const confirmInit = useCallback(async () => {
    if (!initTarget) return;
    setInitializing(true);
    try {
      await initGit(initTarget.path);
      publishInvalidation({
        type: "workspace-mutated",
        root: initTarget.path,
        paths: [initTarget.path],
        reason: "git-init",
      });
      toast.success(`Initialized a Git repository in ${initTarget.name}`);
      setInitTarget(null);
      setSelectedPath(initTarget.path);
      if (rootPath) await runScan(rootPath);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setInitializing(false);
    }
  }, [initTarget, rootPath, runScan]);

  const sidebar = (
    <Sidebar
      rootPath={rootPath}
      onChooseFolder={() => void chooseFolder()}
      showFiles={showFiles}
      onShowFilesChange={setShowFiles}
      defaultIgnored={defaultIgnored}
      extraIgnored={extraIgnored}
      onAddIgnored={addIgnored}
      onRemoveIgnored={removeIgnored}
      history={history}
      onSelectHistory={selectHistory}
    />
  );

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-72 shrink-0 border-r bg-muted/20 lg:block">
        {sidebar}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <Dashboard
          result={result}
          scanning={scanning}
          error={error}
          progress={progress}
          rootPath={rootPath}
          onRescan={rescan}
          onCancel={cancel}
          onRetry={rescan}
        />
        <TreePanel
          result={result}
          scanning={scanning}
          error={error}
          rootPath={rootPath}
          filter={filter}
          search={search}
          sort={sort}
          expanded={expanded}
          selectedPath={selectedEntry?.path ?? null}
          onFilterChange={setFilter}
          onSearchChange={setSearch}
          onSortChange={setSort}
          onToggleExpand={toggleExpand}
          onSelect={selectEntry}
          onChooseFolder={() => void chooseFolder()}
          onRetry={rescan}
        />
      </main>

      <aside className="hidden w-96 shrink-0 border-l bg-muted/20 xl:block">
        <DetailsPanel
          entry={selectedEntry}
          onRequestInit={setInitTarget}
          onOpenStorage={onOpenStorage}
        />
      </aside>

      {sidebarOpen && (
        <SlideOver side="left" title="GitTracker" onClose={onCloseSidebar}>
          {sidebar}
        </SlideOver>
      )}

      {detailsOpen && selectedEntry && (
        <SlideOver side="right" title="Details" onClose={closeDetails}>
          <DetailsPanel
            entry={selectedEntry}
            onRequestInit={setInitTarget}
            onOpenStorage={onOpenStorage}
            hideHeader
          />
        </SlideOver>
      )}

      <InitRepoDialog
        target={initTarget}
        busy={initializing}
        onCancel={cancelInit}
        onConfirm={() => void confirmInit()}
      />
    </div>
  );
}
