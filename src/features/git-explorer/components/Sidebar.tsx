import { useState, type FormEvent, type ReactNode } from "react";
import { FolderOpen, History, Plus, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Switch } from "@/shared/components/ui/switch";
import { baseName, formatRelative } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { KIND_META, LEGEND_ITEMS } from "@/features/git-explorer/lib/kinds";
import type { HistoryEntry } from "@/features/git-explorer/types";

interface SidebarProps {
  rootPath: string | null;
  onChooseFolder: () => void;
  showFiles: boolean;
  onShowFilesChange: (value: boolean) => void;
  defaultIgnored: string[];
  extraIgnored: string[];
  onAddIgnored: (name: string) => boolean;
  onRemoveIgnored: (name: string) => void;
  history: HistoryEntry[];
  onSelectHistory: (root: string) => void;
}

export function Sidebar({
  rootPath,
  onChooseFolder,
  showFiles,
  onShowFilesChange,
  defaultIgnored,
  extraIgnored,
  onAddIgnored,
  onRemoveIgnored,
  history,
  onSelectHistory,
}: SidebarProps) {
  const [draft, setDraft] = useState("");

  const handleAddIgnored = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (onAddIgnored(draft)) setDraft("");
  };

  return (
    <div className="scrollbar-thin h-full space-y-6 overflow-y-auto p-4">
      <SidebarSection title="Root directory">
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
          <Button className="w-full" onClick={onChooseFolder}>
            <FolderOpen />
            {rootPath ? "Change folder…" : "Choose folder…"}
          </Button>
        </div>
      </SidebarSection>

      <SidebarSection title="Scan settings">
        <div className="space-y-4 rounded-lg border bg-card p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="show-files"
                className="text-sm leading-none font-medium"
              >
                List files in tree
              </label>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Show files next to directories. Applies on the next scan.
              </p>
            </div>
            <Switch
              id="show-files"
              checked={showFiles}
              onCheckedChange={onShowFilesChange}
            />
          </div>

          <div className="space-y-2">
            <p className="text-sm leading-none font-medium">Ignored directories</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Built-in rules are always applied. Extra names apply on the next
              scan.
            </p>
            {defaultIgnored.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {defaultIgnored.map((name) => (
                  <span
                    key={name}
                    className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
            {extraIgnored.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {extraIgnored.map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[11px]"
                  >
                    {name}
                    <button
                      type="button"
                      onClick={() => onRemoveIgnored(name)}
                      aria-label={`Remove ignored directory ${name}`}
                      className="rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <form onSubmit={handleAddIgnored} className="flex gap-1.5 pt-1">
              <Input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Add folder name…"
                className="h-8 text-xs"
                aria-label="Additional ignored directory name"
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
        </div>
      </SidebarSection>

      <SidebarSection title="Scan history">
        {history.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            Folders you scan will appear here.
          </p>
        ) : (
          <ul className="space-y-1">
            {history.map((entry) => {
              const active = entry.path === rootPath;
              return (
                <li key={entry.path}>
                  <button
                    type="button"
                    onClick={() => onSelectHistory(entry.path)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-md border border-transparent px-2 py-2 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60",
                      active && "border-border bg-accent/60",
                    )}
                  >
                    <History
                      className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {baseName(entry.path)}
                      </span>
                      <span
                        className="block truncate font-mono text-[11px] text-muted-foreground"
                        title={entry.path}
                      >
                        {entry.path}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {entry.repositories.toLocaleString()}{" "}
                        {entry.repositories === 1 ? "repository" : "repositories"}{" "}
                        · {formatRelative(entry.scannedAt)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SidebarSection>

      <SidebarSection title="Legend">
        <ul className="space-y-2 rounded-lg border bg-card p-3 text-xs">
          {LEGEND_ITEMS.map((item) => {
            const meta = KIND_META[item.kind];
            return (
              <li key={item.kind} className="flex items-center gap-2">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    meta.dotClass,
                    item.kind === "ignored" &&
                      "border border-dashed border-zinc-400 bg-transparent",
                  )}
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">{item.label}</span>
              </li>
            );
          })}
        </ul>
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
