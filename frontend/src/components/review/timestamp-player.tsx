"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { fmtTs } from "@/lib/review";

/** Opens one video and jumps to a saved correction time, then pauses (timestamp is the navigation key). */
export function TimestampPlayer({
  url,
  at,
  title,
  onClose,
}: {
  url: string;
  at: number;
  title: string;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const seek = React.useCallback(() => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = at;
    v.pause();
  }, [at]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] grid place-items-center bg-[#140905]/88 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl overflow-hidden rounded-[28px] border border-[#E7D6C1] bg-[#FAF6F0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5 text-[#FAF6F0]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3 text-xs font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            <ArrowLeft size={13} /> Back
          </button>
          <div className="min-w-0 flex-1 truncate text-sm font-extrabold">
            {title} ·{" "}
            <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 font-mono text-xs text-white">
              {fmtTs(at)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-4">
          <video
            ref={ref}
            src={url}
            controls
            playsInline
            preload="auto"
            onLoadedMetadata={seek}
            onCanPlay={seek}
            className="aspect-video w-full rounded-[20px] bg-black"
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
