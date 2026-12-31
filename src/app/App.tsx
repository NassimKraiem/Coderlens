import { useCallback, useState } from "react";
import { Toaster } from "sonner";
import { AppHeader } from "@/app/AppHeader";
import { GitExplorerPage } from "@/features/git-explorer";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { useTheme } from "@/shared/hooks/useTheme";

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col bg-background text-foreground">
        <AppHeader
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenSidebar={openSidebar}
        />
        <GitExplorerPage
          sidebarOpen={sidebarOpen}
          onCloseSidebar={closeSidebar}
        />
        <Toaster theme={theme} position="bottom-right" richColors closeButton />
      </div>
    </TooltipProvider>
  );
}
