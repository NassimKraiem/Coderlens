import type { ReactNode } from "react";
import {
  CircleCheck,
  Code2,
  Copy,
  ExternalLink,
  File,
  FolderGit2,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  HardDrive,
  Info,
  Loader2,
  SquareTerminal,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  SAFETY_META,
  useRepositoryStorage,
} from "@/features/storage-analyzer/public";
import { DirectoryIcon } from "@/features/git-explorer/components/DirectoryIcon";
import { KindBadge } from "@/features/git-explorer/components/KindBadge";
import { TraitBadges } from "@/features/git-explorer/components/TraitBadges";
import {
  openInExplorer,
  openInVscode,
  openTerminal,
  openUrl,
} from "@/shared/api/system";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { copyText } from "@/shared/lib/clipboard";
import { formatBytes, formatDateTime } from "@/shared/lib/format";
import { cn, errorMessage } from "@/shared/lib/utils";
import { remoteWebLink } from "@/features/git-explorer/lib/git-remote";
import { countDescendantRepositories } from "@/features/git-explorer/lib/tree";
import type {
  CommitInfo,
  DirectoryNode,
  FileNode,
  RemoteInfo,
  RepoHead,
  RepoInfo,
  TreeEntry,
} from "@/features/git-explorer/types";

function runAction(action: () => Promise<void>, successMessage?: string) {
  void action()
    .then(() => {
      if (successMessage) toast.success(successMessage);
    })
    .catch((error: unknown) => toast.error(errorMessage(error)));
}

interface DetailsPanelProps {
  entry: TreeEntry | undefined;
  onRequestInit: (node: DirectoryNode) => void;
  onOpenStorage?: (path: string) => void;
  hideHeader?: boolean;
}

export function DetailsPanel({
  entry,
  onRequestInit,
  onOpenStorage,
  hideHeader = false,
}: DetailsPanelProps) {
  return (
    <div className="flex h-full flex-col">
      {!hideHeader && (
        <div className="flex h-12 shrink-0 items-center border-b px-4">
          <h2 className="text-sm font-semibold">Details</h2>
        </div>
      )}
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        {!entry ? (
          <EmptyDetails />
        ) : entry.type === "file" ? (
          <FileDetails file={entry} />
        ) : entry.kind === "repository" && entry.repo ? (
          <RepositoryDetails node={entry} onOpenStorage={onOpenStorage} />
        ) : (
          <DirectoryDetails node={entry} onRequestInit={onRequestInit} />
        )}
      </div>
    </div>
  );
}

function EmptyDetails() {
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center p-6">
      <p className="max-w-[16rem] text-center text-xs leading-relaxed text-muted-foreground">
        Select a directory or file in the tree to inspect its Git details and
        available actions.
      </p>
    </div>
  );
}

function EntryHeader({
  icon,
  iconClassName,
  name,
  kind,
  nested,
  flags,
}: {
  icon: ReactNode;
  iconClassName?: string;
  name: string;
  kind: DirectoryNode["kind"];
  nested?: boolean;
  flags?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={cn(
          "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card",
          iconClassName,
        )}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold break-all">{name}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <KindBadge kind={kind} nested={nested} />
          {flags}
        </div>
      </div>
    </div>
  );
}

function PathBlock({ path }: { path: string }) {
  return (
    <div className="flex items-start gap-1.5 rounded-lg border bg-card p-2.5">
      <p className="min-w-0 flex-1 font-mono text-xs leading-relaxed break-all text-foreground/90">
        {path}
      </p>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1 shrink-0"
            aria-label="Copy path"
            onClick={() =>
              runAction(() => copyText(path), "Path copied to clipboard")
            }
          >
            <Copy />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy path</TooltipContent>
      </Tooltip>
    </div>
  );
}

function ActionGrid({ path, isDir }: { path: string; isDir: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button
        variant="outline"
        size="sm"
        className="justify-start"
        onClick={() => runAction(() => openInExplorer(path))}
      >
        <FolderOpen />
        {isDir ? "Explorer" : "Reveal"}
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="justify-start"
        onClick={() => runAction(() => openInVscode(path))}
      >
        <Code2 />
        VS Code
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="justify-start"
        onClick={() => runAction(() => openTerminal(path))}
      >
        <SquareTerminal />
        Terminal
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="justify-start"
        onClick={() =>
          runAction(() => copyText(path), "Path copied to clipboard")
        }
      >
        <Copy />
        Copy path
      </Button>
    </div>
  );
}

function RepositoryDetails({
  node,
  onOpenStorage,
}: {
  node: DirectoryNode;
  onOpenStorage?: (path: string) => void;
}) {
  const repo = node.repo;
  if (!repo) return null;

  return (
    <div className="space-y-5 p-4">
      <EntryHeader
        icon={<FolderGit2 className="size-4 text-emerald-600 dark:text-emerald-400" />}
        iconClassName="border-emerald-500/20 bg-emerald-500/10"
        name={node.name}
        kind={node.kind}
        nested={node.nested}
        flags={<TraitBadges node={node} />}
      />
      {node.error && <WarningBox>{node.error}</WarningBox>}
      <PathBlock path={node.path} />
      <ActionGrid path={node.path} isDir />

      <DetailSection title="Branch & HEAD">
        <HeadDisplay head={repo.head} />
      </DetailSection>

      <DetailSection title="Working tree">
        <StatusDisplay repo={repo} />
      </DetailSection>

      <DetailSection title="Last commit">
        <CommitDisplay commit={repo.lastCommit} />
      </DetailSection>

      <DetailSection title="Remotes">
        <RemotesList remotes={repo.remotes} />
      </DetailSection>

      <DetailSection title="Storage">
        <RepositoryStorageSection
          path={node.path}
          onOpenStorage={onOpenStorage}
        />
      </DetailSection>
    </div>
  );
}

function RepositoryStorageSection({
  path,
  onOpenStorage,
}: {
  path: string;
  onOpenStorage?: (path: string) => void;
}) {
  const { result, loading, error } = useRepositoryStorage(path);

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Analyzing development artifacts…
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        Storage analysis failed: {error}
      </div>
    );
  }
  if (!result) return null;

  const artifacts = result.artifacts;
  if (artifacts.length === 0) {
    return (
      <p className="rounded-md border bg-card px-2.5 py-2 text-xs text-muted-foreground">
        No regenerable development artifacts detected in this repository.
      </p>
    );
  }

  const top = artifacts.slice(0, 3);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-2 text-xs">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <HardDrive className="size-3.5" aria-hidden="true" />
          {artifacts.length.toLocaleString()}{" "}
          {artifacts.length === 1 ? "artifact" : "artifacts"}
        </span>
        <span className="font-semibold tabular-nums">
          {formatBytes(result.stats.totalArtifactBytes)}
        </span>
      </div>
      <ul className="space-y-1">
        {top.map((artifact) => (
          <li
            key={artifact.path}
            className="flex items-center justify-between gap-2 rounded-md border bg-card/60 px-2.5 py-1.5 text-[11px]"
            title={artifact.detectionReason}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  SAFETY_META[artifact.safety].dotClass,
                )}
                aria-hidden="true"
              />
              <span className="truncate">{artifact.name}</span>
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {formatBytes(artifact.sizeBytes)}
            </span>
          </li>
        ))}
      </ul>
      {artifacts.length > top.length && (
        <p className="text-[11px] text-muted-foreground">
          + {(artifacts.length - top.length).toLocaleString()} more artifacts
        </p>
      )}
      {onOpenStorage && (
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start"
          onClick={() => onOpenStorage(path)}
        >
          <HardDrive />
          Open in Storage Analyzer
        </Button>
      )}
    </div>
  );
}

interface DirectoryDetailsProps {
  node: DirectoryNode;
  onRequestInit: (node: DirectoryNode) => void;
}

function DirectoryDetails({ node, onRequestInit }: DirectoryDetailsProps) {
  const canInit =
    node.kind === "notRepository" || node.kind === "insideRepository";
  const isError = node.kind === "error";
  const descendantRepos = isError
    ? 0
    : (countDescendantRepositories(node).get(node.path) ?? 0);

  const description =
    node.kind === "notRepository"
      ? "This directory is not a Git repository and is not inside one."
      : node.kind === "insideRepository"
        ? "This directory is inside a surrounding Git repository but is not an independent repository."
        : node.kind === "ignored"
          ? (node.note ?? "This directory was skipped by the scanner.")
          : (node.error ?? "The scanner could not inspect this directory.");

  return (
    <div className="space-y-5 p-4">
      <EntryHeader
        icon={<DirectoryIcon kind={node.kind} />}
        iconClassName={directoryIconBoxClass(node.kind)}
        name={node.name}
        kind={node.kind}
      />

      <div
        className={cn(
          "flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed",
          isError
            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            : "bg-muted/40 text-muted-foreground",
        )}
      >
        {isError ? (
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0 break-words whitespace-pre-wrap">
          {description}
        </span>
      </div>

      {descendantRepos > 0 && (
        <div className="flex items-center gap-2 rounded-lg border bg-card p-3 text-xs">
          <FolderGit2
            className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span>
            Contains{" "}
            <span className="font-semibold tabular-nums">
              {descendantRepos.toLocaleString()}
            </span>{" "}
            {descendantRepos === 1 ? "repository" : "repositories"} in
            subfolders.
          </span>
        </div>
      )}

      <PathBlock path={node.path} />
      <ActionGrid path={node.path} isDir />

      {canInit && (
        <Button className="w-full" onClick={() => onRequestInit(node)}>
          <GitBranch />
          Initialize Git repository…
        </Button>
      )}
    </div>
  );
}

function FileDetails({ file }: { file: FileNode }) {
  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card">
          <File className="size-4 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold break-all">{file.name}</h3>
          <span className="mt-1.5 inline-flex items-center rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] leading-4 font-medium text-muted-foreground">
            File
          </span>
        </div>
      </div>
      <PathBlock path={file.path} />
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() => runAction(() => openInExplorer(file.path))}
        >
          <FolderOpen />
          Reveal
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() => runAction(() => openInVscode(file.path))}
        >
          <Code2 />
          VS Code
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="justify-start"
          onClick={() =>
            runAction(() => copyText(file.path), "Path copied to clipboard")
          }
        >
          <Copy />
          Copy path
        </Button>
      </div>
    </div>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function HeadDisplay({ head }: { head: RepoHead }) {
  switch (head.state) {
    case "branch":
      return (
        <div className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-2">
          <GitBranch
            className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span className="font-mono text-xs break-all">{head.name}</span>
        </div>
      );
    case "detached":
      return (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
          <GitCommitHorizontal
            className="mt-px size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="break-all">
            Detached HEAD
            {head.commit && (
              <>
                {" at "}
                <span className="font-mono font-medium">{head.commit}</span>
              </>
            )}
          </span>
        </div>
      );
    case "unborn":
      return (
        <div className="rounded-md border bg-card px-2.5 py-2 text-xs text-muted-foreground">
          <span className="font-mono text-foreground/90">
            {head.branch ?? "(unknown branch)"}
          </span>{" "}
          · no commits yet
        </div>
      );
  }
}

function StatusDisplay({ repo }: { repo: RepoInfo }) {
  if (repo.isBare) {
    return (
      <p className="rounded-md border bg-card px-2.5 py-2 text-xs text-muted-foreground">
        Bare repository — no working tree to inspect.
      </p>
    );
  }

  const status = repo.status;
  if (!status) {
    return (
      <p className="rounded-md border bg-card px-2.5 py-2 text-xs text-muted-foreground">
        Working tree status is unavailable.
      </p>
    );
  }

  if (status.clean) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CircleCheck className="size-3.5 shrink-0" aria-hidden="true" />
        Clean working tree
      </div>
    );
  }

  const items = [
    {
      label: "modified",
      count: status.modified,
      className:
        "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    },
    {
      label: "untracked",
      count: status.untracked,
      className:
        "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
    },
    {
      label: "conflicts",
      count: status.conflicts,
      className: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
    },
  ];

  return (
    <div className="flex flex-wrap gap-1.5">
      {items
        .filter((item) => item.count > 0)
        .map((item) => (
          <span
            key={item.label}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium",
              item.className,
            )}
          >
            {item.count.toLocaleString()} {item.label}
          </span>
        ))}
    </div>
  );
}

function CommitDisplay({ commit }: { commit?: CommitInfo }) {
  if (!commit) {
    return <p className="text-xs text-muted-foreground">No commits yet.</p>;
  }

  return (
    <div className="space-y-1.5 rounded-md border bg-card p-2.5">
      <p className="text-sm leading-snug break-words">{commit.message}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        <span className="rounded bg-muted px-1.5 py-px font-mono text-[11px]">
          {commit.hash}
        </span>
        <span title={commit.date}>{formatDateTime(commit.date)}</span>
      </div>
    </div>
  );
}

function RemotesList({ remotes }: { remotes: RemoteInfo[] }) {
  if (remotes.length === 0) {
    return (
      <p className="rounded-md border border-dashed px-2.5 py-3 text-center text-xs text-muted-foreground">
        No remotes configured.
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {remotes.map((remote) => (
        <RemoteRow key={remote.name} remote={remote} />
      ))}
    </ul>
  );
}

function RemoteRow({ remote }: { remote: RemoteInfo }) {
  const webLink = remoteWebLink(remote.url);
  const providerName =
    webLink?.provider === "github"
      ? "GitHub"
      : webLink?.provider === "gitlab"
        ? "GitLab"
        : null;
  const canOpen = webLink !== null && providerName !== null;

  return (
    <li className="rounded-md border bg-card p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">{remote.name}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7"
              aria-label={`Copy ${remote.name} URL`}
              onClick={() =>
                runAction(
                  () => copyText(remote.url),
                  "Remote URL copied to clipboard",
                )
              }
            >
              <Copy className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Copy remote URL</TooltipContent>
        </Tooltip>
      </div>
      <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-muted-foreground">
        {remote.url}
      </p>
      {remote.pushUrl && (
        <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-muted-foreground/80">
          push: {remote.pushUrl}
        </p>
      )}
      {canOpen && webLink && (
        <button
          type="button"
          onClick={() => runAction(() => openUrl(webLink.url))}
          className="mt-1.5 inline-flex items-center gap-1 rounded-sm text-[11px] font-medium text-emerald-700 transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none dark:text-emerald-400"
        >
          <ExternalLink className="size-3" aria-hidden="true" />
          Open on {providerName}
        </button>
      )}
    </li>
  );
}

function WarningBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words whitespace-pre-wrap">{children}</span>
    </div>
  );
}

function directoryIconBoxClass(kind: DirectoryNode["kind"]): string {
  switch (kind) {
    case "notRepository":
      return "border-red-500/20 bg-red-500/10";
    case "error":
      return "border-amber-500/30 bg-amber-500/10";
    default:
      return "border-border bg-muted/40";
  }
}
