import { GitBranch, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import type { DirectoryNode } from "@/features/git-explorer/types";

interface InitRepoDialogProps {
  target: DirectoryNode | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function InitRepoDialog({
  target,
  busy,
  onCancel,
  onConfirm,
}: InitRepoDialogProps) {
  const isNested = target?.kind === "insideRepository";

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch
              className="size-4 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            Initialize Git repository?
          </DialogTitle>
          <DialogDescription>
            GitTracker will run <code className="font-mono">git init</code> in
            this directory. Existing files are left untouched and nothing is
            committed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="rounded-md border bg-muted/40 p-2.5 font-mono text-xs break-all">
            {target?.path}
          </div>
          {isNested && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              <TriangleAlert
                className="mt-px size-3.5 shrink-0"
                aria-hidden="true"
              />
              This directory is inside an existing Git repository. Initializing
              Git here creates a nested, independent repository.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <GitBranch />}
            Initialize Git
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
