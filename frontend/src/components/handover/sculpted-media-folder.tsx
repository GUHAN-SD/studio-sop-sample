"use client";
import * as React from "react";
import { cn } from "@/lib/format";
import { OmniPrismMark } from "@/components/omni-icons";

/** Omni Prism Emblem */
export function SculptedFolderEmblem({ className }: { className?: string }) {
  return <OmniPrismMark size={20} className={className} />;
}

export interface SculptedStudioFolderProps {
  /** "dark" = Featured Omni Obsidian card, "light" = Omni Frosted Glass card */
  variant: "dark" | "light";
  title: React.ReactNode;
  subtitle: React.ReactNode;
  badge?: React.ReactNode;
  thumbs?: string[];
  avatarNames?: string[];
  totalFilesCount?: number;
  dragActive?: boolean;
  onDragOver?: React.DragEventHandler<HTMLDivElement>;
  onDragLeave?: React.DragEventHandler<HTMLDivElement>;
  onDrop?: React.DragEventHandler<HTMLDivElement>;
  onHeaderClick?: () => void;
  children?: React.ReactNode;
  className?: string;
}

/**
 * Uniform Equal-Height Omni Frosted Glass / Obsidian Media Card:
 * - Stretches `h-full` so side-by-side cards (e.g. Photos & Videos, or Client Selection Folders)
 *   have identical height and crisp frosted glass depth.
 */
export function SculptedStudioFolder({
  variant,
  title,
  subtitle,
  badge,
  dragActive = false,
  onDragOver,
  onDragLeave,
  onDrop,
  onHeaderClick,
  children,
  className,
}: SculptedStudioFolderProps) {
  const isDarkVariant = variant === "dark";

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        "group/folder relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] p-5 select-none transition-all duration-200 hover:-translate-y-0.5",
        isDarkVariant
          ? "omni-card-dark text-white"
          : "omni-card text-[var(--omni-ink)]",
        dragActive && "scale-[1.01] ring-2 ring-[#6D28D9]",
        className
      )}
    >
      {isDarkVariant && (
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#6D28D9]/30 blur-2xl" />
      )}

      <div className="relative z-10">
        <div className="flex items-start justify-between gap-2">
          <div
            onClick={onHeaderClick}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl",
              isDarkVariant ? "bg-white/12" : "omni-well",
              onHeaderClick && "cursor-pointer"
            )}
          >
            <OmniPrismMark size={19} />
          </div>

          {badge && <div className="min-w-0">{badge}</div>}
        </div>

        <div
          onClick={onHeaderClick}
          className={cn("mt-3.5 min-w-0", onHeaderClick && "cursor-pointer")}
        >
          <h3
            className={cn(
              "truncate text-[16.5px] font-semibold tracking-[-0.015em] sm:text-[17.5px]",
              isDarkVariant ? "text-white" : "text-[var(--omni-ink)]"
            )}
          >
            {title}
          </h3>
          <div
            className={cn(
              "mt-0.5 truncate text-xs font-medium tabular-nums",
              isDarkVariant ? "text-white/70" : "text-[var(--omni-muted)]"
            )}
          >
            {subtitle}
          </div>
        </div>
      </div>

      {children && <div className="relative z-10 mt-4 pt-1">{children}</div>}
    </div>
  );
}
