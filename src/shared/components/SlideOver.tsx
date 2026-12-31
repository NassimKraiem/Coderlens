import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

interface SlideOverProps {
  side: "left" | "right";
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function SlideOver({ side, title, onClose, children }: SlideOverProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-40 flex",
        side === "left" ? "justify-start lg:hidden" : "justify-end xl:hidden",
      )}
    >
      <button
        type="button"
        aria-label="Close panel"
        className="absolute inset-0 cursor-default bg-black/50"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative z-10 flex h-full max-w-[92vw] flex-col border-border bg-background shadow-xl",
          side === "left" ? "w-80 border-r" : "w-[26rem] border-l",
        )}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b px-4">
          <h2 className="text-sm font-semibold">{title}</h2>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
