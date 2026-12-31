import {
  FolderMinus,
  GitBranch,
  HardDrive,
  Menu,
  Moon,
  SearchCode,
  Sun,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import type { Theme } from "@/shared/hooks/useTheme";
import { cn } from "@/shared/lib/utils";

export type FeatureId = "git" | "storage" | "cleanup";

const FEATURES: {
  id: FeatureId;
  label: string;
  icon: typeof GitBranch;
}[] = [
  { id: "git", label: "Git Explorer", icon: GitBranch },
  { id: "storage", label: "Storage Analyzer", icon: HardDrive },
  { id: "cleanup", label: "Cleanup Manager", icon: FolderMinus },
];

interface AppHeaderProps {
  theme: Theme;
  activeFeature: FeatureId;
  onSelectFeature: (feature: FeatureId) => void;
  onToggleTheme: () => void;
  onOpenSidebar?: () => void;
  showSidebarToggle?: boolean;
}

export function AppHeader({
  theme,
  activeFeature,
  onSelectFeature,
  onToggleTheme,
  onOpenSidebar,
  showSidebarToggle = true,
}: AppHeaderProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b bg-background px-3">
      <div className="flex min-w-0 items-center gap-2">
        {showSidebarToggle && onOpenSidebar && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={onOpenSidebar}
            aria-label="Open navigation"
          >
            <Menu />
          </Button>
        )}
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <SearchCode className="size-4" aria-hidden="true" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            Coderlens
          </span>
        </div>
        <nav
          className="ml-1 flex items-center gap-0.5"
          aria-label="Workspace features"
        >
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            const active = feature.id === activeFeature;
            return (
              <Button
                key={feature.id}
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 gap-1.5 px-2 text-xs",
                  active && "bg-accent text-accent-foreground",
                )}
                aria-current={active ? "page" : undefined}
                aria-label={feature.label}
                title={feature.label}
                onClick={() => onSelectFeature(feature.id)}
              >
                <Icon />
                <span className="hidden md:inline">{feature.label}</span>
              </Button>
            );
          })}
        </nav>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onToggleTheme}
        aria-label={
          theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
        }
        title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      >
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
    </header>
  );
}
