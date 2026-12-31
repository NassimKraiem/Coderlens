import { useCallback, useState } from "react";
import { Toaster } from "sonner";
import { AppHeader, type FeatureId } from "@/app/AppHeader";
import { CleanupManagerPage } from "@/features/cleanup-manager";
import { GitExplorerPage } from "@/features/git-explorer";
import {
  StorageAnalyzerPage,
  StorageWorkspaceProvider,
  useStorageWorkspace,
} from "@/features/storage-analyzer";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { useLocalStorageState } from "@/shared/hooks/useLocalStorageState";
import { useTheme } from "@/shared/hooks/useTheme";

const FEATURE_IDS: FeatureId[] = ["git", "storage", "cleanup"];

function isFeatureId(value: string): value is FeatureId {
  return (FEATURE_IDS as string[]).includes(value);
}

function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const [storedFeature, setStoredFeature] = useLocalStorageState<FeatureId>(
    "gittracker.feature",
    "git",
  );
  const activeFeature = isFeatureId(storedFeature) ? storedFeature : "git";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { scanRoot } = useStorageWorkspace();

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const selectFeature = useCallback(
    (feature: FeatureId) => {
      setStoredFeature(feature);
      setSidebarOpen(false);
    },
    [setStoredFeature],
  );

  const openStorageAnalyzer = useCallback(
    (root: string) => {
      setStoredFeature("storage");
      setSidebarOpen(false);
      void scanRoot(root);
    },
    [scanRoot, setStoredFeature],
  );

  const openCleanupManager = useCallback(() => {
    setStoredFeature("cleanup");
    setSidebarOpen(false);
  }, [setStoredFeature]);

  const openStorageFromCleanup = useCallback(() => {
    setStoredFeature("storage");
    setSidebarOpen(false);
  }, [setStoredFeature]);

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col bg-background text-foreground">
        <AppHeader
          theme={theme}
          activeFeature={activeFeature}
          onSelectFeature={selectFeature}
          onToggleTheme={toggleTheme}
          onOpenSidebar={openSidebar}
          showSidebarToggle={activeFeature !== "cleanup"}
        />
        {activeFeature === "git" && (
          <GitExplorerPage
            sidebarOpen={sidebarOpen}
            onCloseSidebar={closeSidebar}
            onOpenStorage={openStorageAnalyzer}
          />
        )}
        {activeFeature === "storage" && (
          <StorageAnalyzerPage
            sidebarOpen={sidebarOpen}
            onCloseSidebar={closeSidebar}
            onOpenCleanup={openCleanupManager}
          />
        )}
        {activeFeature === "cleanup" && (
          <CleanupManagerPage onNavigateAnalyzer={openStorageFromCleanup} />
        )}
        <Toaster theme={theme} position="bottom-right" richColors closeButton />
      </div>
    </TooltipProvider>
  );
}

export default function App() {
  return (
    <StorageWorkspaceProvider>
      <AppShell />
    </StorageWorkspaceProvider>
  );
}
