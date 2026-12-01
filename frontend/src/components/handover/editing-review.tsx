"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  Link2,
  List,
  Pause,
  Play,
  PlusCircle,
  Search,
  Send,
  Upload,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import {
  createReviewLinkApi,
  getTaskVersion,
  taskEditedApi,
  uploadTaskPdf,
  type TaskEditedFile,
} from "@/lib/uploads";
import { Textarea, toast } from "@/components/ui";
import { cn, dShort } from "@/lib/format";
import { TimestampPlayer } from "@/components/review/timestamp-player";
import { fmtTs, STATUS_LABEL } from "@/lib/review";
import { ReviewFeedback } from "@/components/review/review-feedback";
import { StudioFolderGlyph } from "@/components/layout/production-nav";
import { OmniPrismMark, OmniTargetIcon } from "@/components/omni-icons";
import type { ProofComment, Task } from "@/lib/types";

type Group = "review" | "client" | "fix" | "approved" | "progress";
type KindFilter = "all" | "video" | "album";

const hasFile = (t: Task) =>
  !!(t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean) || t.outputLink);
const lastOutcome = (t: Task) => t.reviews?.[t.reviews.length - 1]?.outcome;
const groupOf = (t: Task): Group =>
  t.status === "done"
    ? "approved"
    : t.status === "ready" && t.sentToClientAt
      ? "client"
      : t.status === "ready"
        ? "review"
        : t.status === "changes" ||
            (t.status === "editing" &&
              (!!t.internalNote || lastOutcome(t) === "correction_required"))
          ? "fix"
          : hasFile(t) && t.version === 1
            ? "review"
            : "progress";

const GROUPS: { id: Group | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "review", label: "Pending Admin Review" },
  { id: "client", label: "Waiting for Client Review" },
  { id: "fix", label: "Corrections" },
  { id: "approved", label: "Completed" },
  { id: "progress", label: "In progress" },
];
const TONE: Record<Group, string> = {
  review: "omni-tag-amber",
  client: "omni-tag-violet",
  fix: "omni-tag-orchid",
  approved: "omni-tag-mint",
  progress: "omni-tag-slate",
};
const LABEL: Record<Group, string> = {
  review: "Pending Admin Review",
  client: "Waiting for Client Review",
  fix: "Corrections",
  approved: "Completed",
  progress: "In progress",
};

export function useFiles(task: Task) {
  const [files, setFiles] = React.useState<TaskEditedFile[] | null>(null);
  const [err, setErr] = React.useState("");
  const sig = `${task.id}|${task.pdfKey ?? ""}|${task.videoKey ?? ""}|${(task.videoKeys ?? []).length}|${(task.unitKeys ?? []).filter(Boolean).length}|${task.outputLink ?? ""}`;
  const load = React.useCallback(async () => {
    try {
      const r = await taskEditedApi(task.id);
      setFiles(r.files);
      setErr("");
      return r.files;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load the files");
      return null;
    }
  }, [task.id]);
  React.useEffect(() => {
    if (hasFile(task)) void load();
    else setFiles(null);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return { files, err, load };
}

const saveAll = (list: TaskEditedFile[]) =>
  list.forEach((f, i) => {
    if (!f.downloadUrl) return;
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = f.downloadUrl!;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 700);
  });

function versionFilesFromDto(r: {
  videoUrls?: string[];
  videoUrl?: string;
  unitUrls?: string[];
  pdfUrl?: string;
}): TaskEditedFile[] {
  const vids = r.videoUrls?.length
    ? r.videoUrls
    : r.videoUrl
      ? [r.videoUrl]
      : [];
  return [
    ...(r.pdfUrl
      ? [
          {
            label: "Wedding Album PDF",
            type: "pdf" as const,
            viewUrl: r.pdfUrl,
            downloadUrl: r.pdfUrl,
          },
        ]
      : []),
    ...vids.map((u, i) => ({
      label: `Video ${i + 1}`,
      type: "video" as const,
      viewUrl: u,
      downloadUrl: u,
    })),
    ...(r.unitUrls ?? []).map((u, i) => ({
      label: `Sheet / Photo ${i + 1}`,
      type: "image" as const,
      viewUrl: u,
      downloadUrl: u,
    })),
  ];
}

/** Small lazy video playlist card — the first frame loads only when scrolled into view, so hundreds of videos stay light. */
function VThumb({
  f,
  n,
  active,
  onPick,
}: {
  f: TaskEditedFile;
  n: number;
  active: boolean;
  onPick: () => void;
}) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (e) => {
        if (e[0].isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "150px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onPick}
      title={f.label}
      className={cn(
        "group flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition-all",
        active
          ? "border-[#C48A5A]/50 bg-white/[0.07] backdrop-blur-sm shadow-[0_10px_24px_-10px_rgba(0,0,0,0.55)]"
          : "border-[#DCD2C4]/15 bg-white/[0.03] hover:border-[#C48A5A]/40 hover:bg-white/[0.06]"
      )}
    >
      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl bg-black">
        {seen && f.viewUrl && (
          <video
            src={`${f.viewUrl}#t=0.6`}
            preload="metadata"
            muted
            playsInline
            className="h-full w-full object-cover"
          />
        )}
        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
          #{n}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-extrabold text-white">
          {f.label}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#E7D6C1]">
          {active ? (
            <span className="inline-flex items-center gap-1 font-bold text-[#C48A5A]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C48A5A] animate-pulse" />
              Now Playing
            </span>
          ) : (
            <span>Click to play</span>
          )}
        </div>
      </div>
      <span
        className={cn(
          "grid h-7 w-7 shrink-0 place-items-center rounded-full transition",
          active
            ? "bg-[#C48A5A] text-[#1C0D06]"
            : "bg-white/[0.08] text-white/50 group-hover:bg-[#C48A5A] group-hover:text-[#1C0D06]"
        )}
      >
        <Play size={12} className="ml-0.5 fill-current" />
      </span>
    </button>
  );
}

/** Gallery: every uploaded video / photo / PDF of the task in one clear Studio Cinema modal — portaled to document.body so zero parent margin/clipping ever bleeds at the top. */
const GALLERY_WAVE = [
  32, 58, 42, 78, 92, 60, 48, 84, 68, 36, 74, 96, 64, 52, 86, 44, 70, 90, 56,
  38, 76, 88, 62, 46,
];

function fmtVoiceSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Warm Cream / Dark-adaptable scrubbable waveform voice player for Gallery sidebar */
function GalleryVoicePlayer({
  src,
  fallbackSec,
}: {
  src: string;
  fallbackSec?: number;
}) {
  const ref = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [cur, setCur] = React.useState(0);
  const [dur, setDur] = React.useState(fallbackSec ?? 0);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = ref.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const seek = (ratio: number) => {
    const el = ref.current;
    if (!el || !dur) return;
    el.currentTime = Math.max(0, Math.min(dur, ratio * dur));
    setCur(el.currentTime);
  };

  const pct = dur > 0 ? cur / dur : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex w-full items-center gap-2 rounded-xl bg-[var(--mint-card)] px-2.5 py-1.5 ring-1 ring-[var(--mint-line)]"
    >
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
            setDur(e.currentTarget.duration);
          }
        }}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime || 0)}
        onEnded={() => {
          setPlaying(false);
          setCur(0);
        }}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6B4A3A] text-[#FAF6F0] transition hover:bg-[#5B3E30]"
      >
        {playing ? (
          <Pause size={11} fill="currentColor" />
        ) : (
          <Play size={11} fill="currentColor" className="translate-x-[1px]" />
        )}
      </button>

      <div
        role="slider"
        aria-label="Audio progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(cur)}
        tabIndex={0}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          seek((e.clientX - rect.left) / Math.max(1, rect.width));
        }}
        className="flex h-5 flex-1 cursor-pointer items-center gap-[2px] px-0.5"
      >
        {GALLERY_WAVE.map((h, i) => {
          const filled = i / GALLERY_WAVE.length <= pct;
          return (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={cn(
                "flex-1 rounded-full transition-colors duration-150",
                filled ? "bg-[#6B4A3A]" : "bg-[#E7D6C1]"
              )}
            />
          );
        })}
      </div>

      <span className="shrink-0 font-mono text-[10px] font-bold text-[var(--mint-muted)] tabular">
        {fmtVoiceSec(cur)} / {fmtVoiceSec(dur)}
      </span>
    </div>
  );
}

export function Gallery({
  task,
  files,
  title,
  onClose,
  corrections,
  viewVersion,
}: {
  task: Task;
  files: TaskEditedFile[];
  title: string;
  onClose: () => void;
  corrections?: ProofComment[];
  viewVersion?: number;
}) {
  const [mounted, setMounted] = React.useState(false);
  const isAlbum = task.kind === "album";
  const videos = files.filter((f) => f.type === "video");
  const pdfs = files.filter((f) => f.type === "pdf");
  const imgs = files.filter((f) => f.type === "image");
  const first = videos[0] ?? pdfs[0] ?? imgs[0];
  const [sel, setSel] = React.useState<TaskEditedFile | undefined>(first);
  const vref = React.useRef<HTMLVideoElement>(null);
  const seekTo = React.useRef<number | null>(null);
  const [activeCorrId, setActiveCorrId] = React.useState<string | null>(null);
  const [frameHud, setFrameHud] = React.useState<{
    time: string;
    frame?: number;
    videoNo: number;
  } | null>(null);
  const [old, setOld] = React.useState<{
    url: string;
    at: number;
    title: string;
  } | null>(null);

  // Multi-video management state
  const [sideTab, setSideTab] = React.useState<"corrections" | "videos">(
    (corrections?.length ?? 0) > 0 ? "corrections" : "videos"
  );
  const [videoSearch, setVideoSearch] = React.useState("");
  const [videoLayout, setVideoLayout] = React.useState<"list" | "grid">("list");
  const [corrScope, setCorrScope] = React.useState<"all" | "current">("all");

  const curVideoIdx =
    sel?.type === "video"
      ? videos.findIndex((v) => v.label === sel.label)
      : -1;
  const curNo = curVideoIdx >= 0 ? curVideoIdx + 1 : 0;

  const selectVideoByIdx = React.useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= videos.length) return;
      setFrameHud(null);
      setActiveCorrId(null);
      seekTo.current = null;
      setSel(videos[idx]);
    },
    [videos]
  );

  React.useEffect(() => {
    setMounted(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (
        videos.length > 1 &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        if (e.key === "ArrowRight" && curVideoIdx < videos.length - 1) {
          selectVideoByIdx(curVideoIdx + 1);
        } else if (e.key === "ArrowLeft" && curVideoIdx > 0) {
          selectVideoByIdx(curVideoIdx - 1);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, videos.length, curVideoIdx, selectVideoByIdx]);

  /** Apply exact seek and pause right on the client's frame */
  const applyExactSeek = (el: HTMLVideoElement, sec: number) => {
    const safeSec =
      Number.isFinite(el.duration) && el.duration > 0
        ? Math.max(0, Math.min(el.duration - 0.01, sec))
        : Math.max(0, sec);
    el.pause();
    el.currentTime = safeSec;
    window.setTimeout(() => {
      if (vref.current === el) el.pause();
    }, 60);
  };

  const goto = async (c: ProofComment, oldVersion = false) => {
    setActiveCorrId(c.id);
    if (isAlbum && videos.length === 0) {
      if (c.videoNo && imgs[c.videoNo - 1]) {
        setSel(imgs[c.videoNo - 1]);
      } else if (pdfs[0]) {
        setSel(pdfs[0]);
      }
      return;
    }
    const n = Math.max(1, c.videoNo ?? 1);
    const targetSec =
      typeof c.timestamp === "number" && c.timestamp >= 0
        ? c.timestamp
        : typeof c.frame === "number" && c.frame > 0
        ? c.frame / 30
        : 0;

    if (oldVersion && (c.version ?? task.version) !== task.version) {
      try {
        const r = await getTaskVersion(task.id, c.version!);
        const url = r.videoUrls?.[n - 1] ?? r.videoUrl;
        if (!url) throw new Error("That version is not available");
        setOld({
          url,
          at: targetSec,
          title: `Video ${n} · reviewed version ${c.version}`,
        });
      } catch (e) {
        toast(
          e instanceof Error ? e.message : "Could not open that version",
          "bad"
        );
      }
      return;
    }
    const f = videos[n - 1];
    if (!f) return toast("That video is not available", "bad");

    setFrameHud({
      time: fmtTs(targetSec),
      frame: c.frame,
      videoNo: n,
    });
    seekTo.current = targetSec;

    if (sel?.label === f.label && vref.current) {
      if (vref.current.readyState >= 1) {
        applyExactSeek(vref.current, targetSec);
        seekTo.current = null;
      } else {
        vref.current.pause();
      }
    } else {
      setSel(f);
    }
  };

  const upAt = task.uploadedAt ? Date.parse(task.uploadedAt) : NaN;
  const relevant = (corrections ?? []).filter((c) => {
    if (viewVersion !== undefined) return (c.version ?? 1) === viewVersion;
    const at = Date.parse(
      task.reviews?.find((r) => r.id === c.reviewId)?.at ?? c.createdAt ?? ""
    );
    return Number.isNaN(upAt) || Number.isNaN(at) || at >= upAt;
  });
  const sorted = [...relevant].sort(
    (a, b) =>
      (a.videoNo ?? 1) - (b.videoNo ?? 1) ||
      (a.timestamp ?? 0) - (b.timestamp ?? 0)
  );
  const visibleCorrections =
    corrScope === "current" && curNo > 0
      ? sorted.filter((c) => (c.videoNo ?? 1) === curNo)
      : sorted;

  // Per-video pending correction counts
  const pendingByVideoNo = React.useMemo(() => {
    const map = new Map<number, number>();
    for (const c of sorted) {
      const st = c.status ?? (c.resolved ? "completed" : "pending");
      if (st !== "completed") {
        const vn = c.videoNo ?? 1;
        map.set(vn, (map.get(vn) ?? 0) + 1);
      }
    }
    return map;
  }, [sorted]);

  const filteredVideos = React.useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    return videos
      .map((f, idx) => ({ f, n: idx + 1, idx }))
      .filter(
        ({ f, n }) =>
          !q ||
          f.label.toLowerCase().includes(q) ||
          `video ${n}`.includes(q) ||
          `#${n}`.includes(q)
      );
  }, [videos, videoSearch]);

  const chip = (f: TaskEditedFile, icon: React.ReactNode) => (
    <button
      key={f.label}
      type="button"
      onClick={() => setSel(f)}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-bold transition",
        sel?.label === f.label
          ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
          : "mint-well text-[var(--mint-ink)] hover:border-[#C48A5A]"
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{f.label}</span>
    </button>
  );

  if (!mounted) return null;

  const shownVer = viewVersion ?? task.version;

  return createPortal(
    <div
      className="mint-surface fixed inset-0 z-[220] m-0 flex flex-col text-[var(--mint-ink)]"
      role="dialog"
      aria-modal="true"
    >
      {/* ==================== 1. MODERN WARM CREAM STUDIO TOP BAR ==================== */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mint-line)] bg-[var(--mint-card)]/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="mint-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
          >
            <ArrowLeft size={14} /> Back
          </button>

          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#EDD0A4] text-[#1C0D06] sm:grid">
            {isAlbum ? <BookOpen size={17} /> : <Film size={17} />}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[15px] font-extrabold tracking-tight text-[var(--mint-ink)] sm:text-base">
                {task.title}
              </span>
              <span className="pastel-pill-honey rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold">
                {isAlbum ? "Album" : "Video"} · v{shownVer}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 truncate text-[11.5px] font-medium text-[var(--mint-muted)]">
              <span>{title || "Studio Deliverable"}</span>
              <span>·</span>
              <span>
                {files.length} deliverable{files.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>

        {/* Center/Right: Multi-Video Quick Prev/Next Switcher + Download All + Close */}
        <div className="flex flex-wrap items-center gap-2">
          {videos.length > 1 && (
            <div className="mint-well inline-flex items-center gap-1 rounded-full p-1">
              <button
                type="button"
                disabled={curVideoIdx <= 0}
                onClick={() => selectVideoByIdx(curVideoIdx - 1)}
                aria-label="Previous video"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--mint-ink)] transition hover:bg-[var(--mint-card)] disabled:opacity-35"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="px-2 font-mono text-[11px] font-extrabold text-[var(--mint-ink)] tabular">
                {curNo}/{videos.length}
              </span>
              <button
                type="button"
                disabled={curVideoIdx >= videos.length - 1}
                onClick={() => selectVideoByIdx(curVideoIdx + 1)}
                aria-label="Next video"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--mint-ink)] transition hover:bg-[var(--mint-card)] disabled:opacity-35"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => saveAll(files)}
            className="mint-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
          >
            <Download size={13} /> Download all
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="mint-pill grid h-9 w-9 place-items-center rounded-full text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* ==================== 2. MAIN STUDIO WORKSPACE (CINEMA STAGE + MULTI-VIDEO INSPECTOR) ==================== */}
      <div className="grid min-h-0 flex-1 gap-4 p-3 sm:p-5 lg:grid-cols-[1fr_390px]">
        {/* Left: Cinema Stage + Multi-Video Filmstrip + File Action Bar */}
        <div className="mint-card flex min-h-0 flex-col gap-3 rounded-[26px] p-3 sm:p-4">
          {/* Dark Cinema Frame for True Color Viewing */}
          <div className="relative grid min-h-0 flex-1 place-items-center overflow-hidden rounded-[20px] bg-[#0C0806] ring-1 ring-black/10">
            {frameHud && sel?.type === "video" && (
              <div className="absolute left-3.5 top-3.5 z-20 flex flex-wrap items-center gap-2 rounded-full border border-[#EDD0A4]/45 bg-[#1C0D06]/92 px-3.5 py-1.5 text-xs backdrop-blur-md shadow-lg">
                <span className="h-2 w-2 rounded-full bg-[#EDD0A4]" />
                <span className="font-mono font-extrabold text-[#EDD0A4]">
                  Paused · {frameHud.time}
                </span>
                {frameHud.frame !== undefined && (
                  <span className="rounded-full bg-white/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#FAF6F0]">
                    Frame {frameHud.frame}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (vref.current) {
                      void vref.current.play().catch(() => {});
                    }
                    setFrameHud(null);
                  }}
                  className="ml-1 inline-flex items-center gap-1 rounded-full bg-[#EDD0A4] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#1C0D06] transition hover:brightness-105"
                >
                  <Play size={10} fill="currentColor" /> Play
                </button>
              </div>
            )}

            {sel?.type === "video" && (
              <video
                ref={vref}
                key={sel.viewUrl}
                src={sel.viewUrl}
                controls
                autoPlay={false}
                playsInline
                preload="auto"
                className="max-h-full w-full"
                onLoadedMetadata={(e) => {
                  if (seekTo.current !== null) {
                    applyExactSeek(e.currentTarget, seekTo.current);
                    seekTo.current = null;
                  }
                }}
                onCanPlay={(e) => {
                  if (seekTo.current !== null) {
                    applyExactSeek(e.currentTarget, seekTo.current);
                    seekTo.current = null;
                  }
                }}
              />
            )}
            {sel?.type === "pdf" && (
              <iframe
                key={sel.viewUrl}
                src={sel.viewUrl}
                title={sel.label}
                className="h-full w-full bg-white"
              />
            )}
            {sel?.type === "image" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sel.viewUrl}
                alt={sel.label}
                className="max-h-full max-w-full object-contain"
              />
            )}
            {!sel && (
              <span className="text-sm font-semibold text-[#E7D6C1]">
                Nothing uploaded yet
              </span>
            )}
          </div>

          {/* Horizontal Quick Video Filmstrip (Auto-shown when there are multiple videos!) */}
          {videos.length > 1 && (
            <div className="scrollbar-thin flex items-center gap-2 overflow-x-auto pb-0.5">
              {videos.map((f, idx) => {
                const n = idx + 1;
                const active = sel?.label === f.label;
                const pend = pendingByVideoNo.get(n) ?? 0;
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => selectVideoByIdx(idx)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition",
                      active
                        ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                        : "mint-well text-[var(--mint-ink)] hover:border-[#C48A5A]"
                    )}
                  >
                    <span
                      className={cn(
                        "font-mono text-[10.5px] font-extrabold",
                        active ? "text-[#EDD0A4]" : "text-[var(--mint-muted)]"
                      )}
                    >
                      #{n}
                    </span>
                    <span className="max-w-[140px] truncate">{f.label}</span>
                    {pend > 0 && (
                      <span className="rounded-full bg-[#EEA3BA] px-1.5 py-0.2 font-mono text-[10px] font-extrabold text-[#1C0D06]">
                        {pend}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Now Playing Bottom Bar */}
          {sel && (
            <div className="mint-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#6B4A3A]" />
                <span className="truncate text-xs font-extrabold text-[var(--mint-ink)] sm:text-sm">
                  {sel.label}
                </span>
                <span className="pastel-pill-sky rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  {sel.type === "pdf"
                    ? "PDF Proof"
                    : sel.type === "video"
                      ? `Video #${curNo || 1}`
                      : "Sheet"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {sel.downloadUrl && (
                  <a
                    href={sel.downloadUrl}
                    className="mint-btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                  >
                    <Download size={12} /> Download
                  </a>
                )}
                {sel.driveUrl && (
                  <a
                    href={sel.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mint-pill inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                  >
                    <HardDrive size={12} /> Open in Drive
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Clean Modern Inspector & Multi-Video Manager */}
        <aside className="mint-card flex min-h-0 flex-col gap-3 rounded-[26px] p-4">
          {/* Segmented Inspector Tabs: Corrections | Videos/Files */}
          <div className="mint-well grid grid-cols-2 gap-1 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => setSideTab("corrections")}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
                sideTab === "corrections"
                  ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                  : "text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
              )}
            >
              <span>Corrections</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 font-mono text-[10px] font-extrabold",
                  sideTab === "corrections"
                    ? "bg-[#EDD0A4] text-[#1C0D06]"
                    : "bg-[var(--mint-card)] text-[var(--mint-ink)]"
                )}
              >
                {sorted.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab("videos")}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition",
                sideTab === "videos"
                  ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                  : "text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
              )}
            >
              <span>{isAlbum ? "Files" : "Videos"}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 font-mono text-[10px] font-extrabold",
                  sideTab === "videos"
                    ? "bg-[#EDD0A4] text-[#1C0D06]"
                    : "bg-[var(--mint-card)] text-[var(--mint-ink)]"
                )}
              >
                {files.length}
              </span>
            </button>
          </div>

          {/* Scrollable Tab Body */}
          <div className="scrollbar-thin min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
            {/* TAB A: CLIENT CORRECTIONS (TAP TO JUMP & PAUSE) */}
            {sideTab === "corrections" && (
              <>
                {videos.length > 1 && sorted.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => setCorrScope("all")}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                          corrScope === "all"
                            ? "bg-[#6B4A3A] text-[#FAF6F0]"
                            : "mint-well text-[var(--mint-muted)]"
                        )}
                      >
                        All ({sorted.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCorrScope("current")}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                          corrScope === "current"
                            ? "bg-[#6B4A3A] text-[#FAF6F0]"
                            : "mint-well text-[var(--mint-muted)]"
                        )}
                      >
                        Video #{curNo || 1} (
                        {sorted.filter((c) => (c.videoNo ?? 1) === curNo).length}
                        )
                      </button>
                    </div>
                    <span className="text-[10.5px] font-semibold text-[var(--mint-muted)]">
                      Tap to pause
                    </span>
                  </div>
                )}

                {visibleCorrections.length > 0 ? (
                  <div className="space-y-2.5">
                    {visibleCorrections.map((c, idx) => {
                      const st =
                        c.status ?? (c.resolved ? "completed" : "pending");
                      const isActive = activeCorrId === c.id;
                      const badgeLabel = isAlbum
                        ? c.videoNo
                          ? `Page ${c.videoNo}`
                          : "Album"
                        : c.videoNo
                          ? `V${c.videoNo} · ${fmtTs(c.timestamp ?? 0)}`
                          : "General";
                      const pillCls = [
                        "pastel-pill-honey",
                        "pastel-pill-sky",
                        "pastel-pill-lavender",
                        "pastel-pill-peach",
                      ][idx % 4];

                      return (
                        <div
                          key={c.id}
                          onClick={(e) => {
                            if (
                              !(e.target as HTMLElement).closest(
                                "button,audio,a,[role='slider']"
                              )
                            )
                              void goto(c);
                          }}
                          className={cn(
                            "cursor-pointer space-y-2 rounded-2xl p-3 text-xs transition-all",
                            isActive
                              ? "border-2 border-[#6B4A3A] bg-[#EDD0A4]/25 shadow-sm"
                              : "mint-well hover:border-[#C48A5A]"
                          )}
                        >
                          {/* Row 1: Timecode Pill + Frame + Status */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void goto(c)}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold transition hover:opacity-90",
                                  pillCls
                                )}
                              >
                                <Play size={9} fill="currentColor" />
                                <span>{badgeLabel}</span>
                              </button>

                              {!isAlbum && c.frame !== undefined && (
                                <button
                                  type="button"
                                  onClick={() => void goto(c)}
                                  className="rounded-full bg-[var(--mint-card)] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--mint-muted)] ring-1 ring-[var(--mint-line)]"
                                >
                                  Frame {c.frame}
                                </button>
                              )}
                            </div>

                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                                st === "completed"
                                  ? "pastel-pill-sky"
                                  : st === "in_progress"
                                    ? "pastel-pill-lavender"
                                    : "pastel-pill-rose"
                              )}
                            >
                              {STATUS_LABEL[st]}
                            </span>
                          </div>

                          {/* Row 2: Full-width Waveform Voice Player */}
                          {c.audio && (
                            <GalleryVoicePlayer
                              src={c.audio}
                              fallbackSec={c.voiceSeconds}
                            />
                          )}

                          {c.text && (
                            <p className="text-xs font-medium leading-snug text-[var(--mint-ink)]">
                              {c.text}
                            </p>
                          )}

                          {!isAlbum &&
                            (c.version ?? task.version) !== task.version && (
                              <div className="flex items-center justify-between gap-2 border-t border-[var(--mint-line)] pt-2 text-[10.5px] text-[var(--mint-muted)]">
                                <span>Reviewed on v{c.version}</span>
                                <button
                                  type="button"
                                  onClick={() => void goto(c, true)}
                                  className="mint-pill rounded-full px-2.5 py-0.5 font-bold text-[var(--mint-ink)] hover:border-[#C48A5A]"
                                >
                                  Open v{c.version}
                                </button>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mint-well rounded-2xl p-5 text-center">
                    <div className="text-xs font-extrabold text-[var(--mint-ink)]">
                      No pending corrections
                    </div>
                    <p className="mt-1 text-[11.5px] text-[var(--mint-muted)]">
                      {corrScope === "current"
                        ? `Video #${curNo || 1} has no corrections.`
                        : `Version v${shownVer} is clean and ready.`}
                    </p>
                  </div>
                )}
              </>
            )}

            {/* TAB B: MULTI-VIDEO & DELIVERABLES MANAGER */}
            {sideTab === "videos" && (
              <div className="space-y-3">
                {/* Search + List/Grid Toggle (Perfect for 5-50+ videos!) */}
                {videos.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={13}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
                      />
                      <input
                        type="text"
                        value={videoSearch}
                        onChange={(e) => setVideoSearch(e.target.value)}
                        placeholder={`Search ${videos.length} video${
                          videos.length === 1 ? "" : "s"
                        }…`}
                        className="h-8.5 w-full rounded-xl pl-8 pr-3 text-xs font-medium outline-none"
                      />
                    </div>
                    <div className="mint-well inline-flex rounded-xl p-0.5">
                      <button
                        type="button"
                        onClick={() => setVideoLayout("list")}
                        aria-label="List view"
                        className={cn(
                          "rounded-lg p-1.5 transition",
                          videoLayout === "list"
                            ? "bg-[#6B4A3A] text-[#FAF6F0]"
                            : "text-[var(--mint-muted)]"
                        )}
                      >
                        <List size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setVideoLayout("grid")}
                        aria-label="Grid view"
                        className={cn(
                          "rounded-lg p-1.5 transition",
                          videoLayout === "grid"
                            ? "bg-[#6B4A3A] text-[#FAF6F0]"
                            : "text-[var(--mint-muted)]"
                        )}
                      >
                        <LayoutGrid size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Deliverable Videos List or 2-Col Grid */}
                {videos.length > 0 && (
                  <div
                    className={cn(
                      videoLayout === "grid"
                        ? "grid grid-cols-2 gap-2"
                        : "space-y-2"
                    )}
                  >
                    {filteredVideos.map(({ f, n, idx }) => {
                      const active = sel?.label === f.label;
                      const pend = pendingByVideoNo.get(n) ?? 0;
                      return (
                        <div
                          key={f.label}
                          onClick={() => selectVideoByIdx(idx)}
                          className={cn(
                            "group cursor-pointer rounded-2xl p-2.5 transition",
                            active
                              ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-sm"
                              : "mint-well text-[var(--mint-ink)] hover:border-[#C48A5A]"
                          )}
                        >
                          <div
                            className={cn(
                              "flex gap-2.5",
                              videoLayout === "grid"
                                ? "flex-col"
                                : "items-center"
                            )}
                          >
                            {/* Mini Video Index Tile */}
                            <div
                              className={cn(
                                "relative flex shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold",
                                videoLayout === "grid"
                                  ? "h-16 w-full"
                                  : "h-11 w-14",
                                active
                                  ? "bg-[#FAF6F0] text-[#1C0D06]"
                                  : "bg-[#1C0D06] text-[#EDD0A4]"
                              )}
                            >
                              <span>#{n}</span>
                              {active && (
                                <span className="absolute bottom-1 right-1 h-2 w-2 rounded-full bg-[#6B4A3A]" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-extrabold">
                                {f.label}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {active ? (
                                  <span className="rounded-full bg-white/20 px-2 py-0.2 text-[10px] font-bold text-[#FAF6F0]">
                                    Now Playing
                                  </span>
                                ) : pend > 0 ? (
                                  <span className="pastel-pill-rose rounded-full px-2 py-0.2 font-mono text-[10px] font-extrabold">
                                    {pend} pending
                                  </span>
                                ) : (
                                  <span className="pastel-pill-sky rounded-full px-2 py-0.2 text-[10px] font-bold">
                                    Ready
                                  </span>
                                )}
                              </div>
                            </div>

                            {f.downloadUrl && videoLayout === "list" && (
                              <a
                                href={f.downloadUrl}
                                onClick={(e) => e.stopPropagation()}
                                title={`Download ${f.label}`}
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition",
                                  active
                                    ? "bg-white/15 text-[#FAF6F0] hover:bg-white/25"
                                    : "bg-[var(--mint-card)] text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                                )}
                              >
                                <Download size={13} />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {filteredVideos.length === 0 && (
                      <div className="mint-well col-span-2 rounded-2xl p-5 text-center text-xs text-[var(--mint-muted)]">
                        No videos match &ldquo;{videoSearch}&rdquo;.
                      </div>
                    )}
                  </div>
                )}

                {pdfs.length > 0 && (
                  <div className="space-y-2">
                    <div className="px-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                      Wedding Album PDF ({pdfs.length})
                    </div>
                    <div className="space-y-1.5">
                      {pdfs.map((f) =>
                        chip(f, <FileText size={14} className="text-[#C48A5A]" />)
                      )}
                    </div>
                  </div>
                )}

                {imgs.length > 0 && (
                  <div className="space-y-2">
                    <div className="px-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                      Photos / Sheets ({imgs.length})
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {imgs.map((f) => (
                        <button
                          key={f.label}
                          type="button"
                          onClick={() => setSel(f)}
                          className={cn(
                            "overflow-hidden rounded-xl ring-2 transition",
                            sel?.label === f.label
                              ? "ring-[#6B4A3A]"
                              : "ring-transparent hover:ring-[#C48A5A]/50"
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={f.viewUrl}
                            alt={f.label}
                            loading="lazy"
                            className="aspect-square w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {old && (
        <TimestampPlayer
          url={old.url}
          at={old.at}
          title={old.title}
          onClose={() => setOld(null)}
        />
      )}
    </div>,
    document.body
  );
}

/** Editor / crew side: watch the uploaded videos / album PDF and jump to the exact moment each client correction points at. */
export function PreviewVideos({ task }: { task: Task }) {
  const s = useStore();
  const { files, err, load } = useFiles(task);
  const [open, setOpen] = React.useState(false);
  const p = s.projects.find((x) => x.id === task.projectId);
  const isAlbum = task.kind === "album";
  const nv = files?.filter((f) => f.type === "video").length ?? 0;
  const corr = s.proofComments.filter(
    (c) => c.taskId === task.id && c.reviewId
  );
  const pending = corr.filter((c) => c.status !== "completed").length;
  if (!hasFile(task)) return null;
  return (
    <div className="mint-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EDD0A4] text-[#1C0D06]">
          {isAlbum ? <BookOpen size={14} /> : <Play size={14} fill="currentColor" />}
        </span>
        <span className="truncate text-xs font-extrabold text-[var(--mint-ink)]">
          {isAlbum
            ? "Uploaded Album PDF"
            : `Screening Cut${nv ? ` (${nv})` : ""}`}
        </span>
        {corr.length > 0 && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold",
              pending > 0 ? "pastel-pill-rose" : "pastel-pill-sky"
            )}
          >
            {pending > 0 ? `${pending} pending` : "All resolved ✓"}
          </span>
        )}
        {err && <span className="text-[11px] text-rose-600">{err}</span>}
      </div>

      <button
        type="button"
        onClick={async () => {
          const f = files ?? (await load());
          if (f && f.length) setOpen(true);
          else if (task.outputLink) window.open(task.outputLink, "_blank");
        }}
        className="mint-btn-primary inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-bold"
      >
        {isAlbum ? <BookOpen size={12} /> : <Play size={12} fill="currentColor" />}
        <span>{isAlbum ? "Open PDF" : "Watch Preview"}</span>
      </button>

      {open && files && (
        <Gallery
          task={task}
          corrections={corr}
          files={files}
          title={p?.clientName ?? ""}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** Editor / crew side: "Editor upload history" — sleek version pill switcher + quick Open. */
export function UploadHistory({ task }: { task: Task }) {
  const s = useStore();
  const p = s.projects.find((x) => x.id === task.projectId);
  const { files, load } = useFiles(task);
  const [selV, setSelV] = React.useState<number | null>(null);
  const [gal, setGal] = React.useState<{
    files: TaskEditedFile[];
    title: string;
    v: number;
  } | null>(null);
  if (!hasFile(task) || !(task.version > 1 || (task.versions?.length ?? 0) > 0))
    return null;
  const cur = selV ?? task.version;
  const allVersions = Array.from(
    new Set([task.version, ...(task.versions ?? []).map((v) => v.v)])
  ).sort((x, y) => y - x);
  const curRec = task.versions?.find((x) => x.v === cur);
  const curAt =
    curRec?.at ?? (cur === task.version ? task.uploadedAt : undefined);

  const open = async () => {
    try {
      if (cur === task.version) {
        const f = files ?? (await load());
        if (f && f.length) {
          setGal({ files: f, title: p?.clientName ?? "", v: -1 });
          return;
        }
        if (task.outputLink) {
          window.open(task.outputLink, "_blank");
          return;
        }
      }
      const r = await getTaskVersion(task.id, cur);
      const list = versionFilesFromDto(r);
      if (!list.length) {
        if (r.link) {
          window.open(r.link, "_blank");
          return;
        }
        return toast(`Version ${cur} has no uploaded files on record`, "bad");
      }
      setGal({
        files: list,
        v: cur,
        title: `${p?.clientName ?? ""} · Version ${cur} · uploaded ${dtime(r.at)}`,
      });
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not open that version",
        "bad"
      );
    }
  };
  const hasVersionReview = (task.reviews ?? []).some((r) => r.version === cur);
  return (
    <div className="mint-well space-y-2 rounded-2xl px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
            Versions
          </span>
          {allVersions.map((v) => {
            const active = v === cur;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setSelV(v)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold transition",
                  active
                    ? "bg-[#6B4A3A] text-[#FAF6F0]"
                    : "bg-[var(--mint-card)] text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                )}
              >
                <span>v{v}</span>
                {v === task.version && (
                  <span
                    className={cn(
                      "rounded-full px-1 text-[9px] font-bold uppercase",
                      active
                        ? "bg-[#EDD0A4] text-[#1C0D06]"
                        : "bg-[#E7D6C1]/70 text-[#6B4A3A]"
                    )}
                  >
                    Latest
                  </span>
                )}
              </button>
            );
          })}
          {curAt && (
            <span className="hidden text-[11px] text-[var(--mint-muted)] sm:inline">
              · {dtime(curAt)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void open()}
          className="mint-pill inline-flex h-7.5 items-center gap-1 rounded-full px-3 text-[11px] font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
        >
          <FolderOpen size={12} className="text-[#C48A5A]" />
          <span>Open v{cur}</span>
        </button>
      </div>

      {hasVersionReview && (
        <div className="pt-1">
          <ReviewFeedback task={task} canEdit version={cur} />
        </div>
      )}
      {gal && (
        <Gallery
          task={task}
          viewVersion={gal.v === -1 ? undefined : gal.v}
          corrections={s.proofComments.filter(
            (c) => c.taskId === task.id && c.reviewId
          )}
          files={gal.files}
          title={gal.title}
          onClose={() => setGal(null)}
        />
      )}
    </div>
  );
}

function buildWhatsappShareHref(
  phone: string | undefined,
  clientName: string | undefined,
  title: string,
  link: string,
  isAlbum: boolean
) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const cleanPhone =
    digits.length === 10
      ? `91${digits}`
      : digits.length > 10
        ? digits
        : "";
  const msg = `Hi ${clientName || "there"}, your ${isAlbum ? `Wedding Album (${title})` : title} is ready for review:\n${link}\n\nPlease open the link to review and click Approve or Request Corrections.`;
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

function LinkBox({
  link,
  label,
  closed,
  whatsappHref,
  onWhatsappLog,
}: {
  link: string;
  label: string;
  closed?: boolean;
  whatsappHref?: string;
  onWhatsappLog?: () => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast("Client review link copied ✓", "ok");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Copy failed — select the link and copy it", "bad");
    }
  };
  return (
    <div
      className={cn(
        "omni-well rounded-2xl px-3.5 py-2.5",
        closed && "opacity-70"
      )}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
        <span className="text-[var(--omni-ink)]">{label}</span>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
            closed ? "omni-tag-slate" : "omni-tag-mint"
          )}
        >
          {closed ? "Closed" : "Active"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="h-8 min-w-[180px] flex-1 rounded-full border px-3 text-xs font-medium outline-none"
        />
        <button
          type="button"
          onClick={() => void copy()}
          className="omni-btn-dark inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}{" "}
          {copied ? "Copied" : "Copy"}
        </button>
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="omni-btn-ghost inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold"
        >
          <ExternalLink size={12} /> Preview
        </a>
        {!closed && whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noreferrer"
            onClick={onWhatsappLog}
            className="omni-tag-mint inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold transition hover:brightness-95"
          >
            <Send size={12} /> WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}

const dtime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

export function Card({
  t,
  compact,
  fromSource = "handover-client",
}: {
  t: Task;
  compact?: boolean;
  fromSource?: string;
}) {
  const s = useStore();
  const p = s.projects.find((x) => x.id === t.projectId);
  const ev =
    p?.events.find((e) => e.id === t.eventId) ??
    p?.events.find((e) => !e.cancelled);
  const ed = s.members.find((m) => m.id === t.editorId);
  const isAlbum = t.kind === "album";
  const g = groupOf(t);
  const [rej, setRej] = React.useState(false);
  const [note, setNote] = React.useState("");
  const { files, err, load } = useFiles(t);
  const [gal, setGal] = React.useState(false);
  const [selV, setSelV] = React.useState<number | null>(null);
  const [verGal, setVerGal] = React.useState<{
    files: TaskEditedFile[];
    title: string;
    v: number;
  } | null>(null);
  const [uploadingPdf, setUploadingPdf] = React.useState<number | null>(null);
  const pdfInputRef = React.useRef<HTMLInputElement>(null);

  const openVersion = async (v: number) => {
    if (v === t.version) {
      const f = files ?? (await load());
      if (f && f.length) {
        setGal(true);
        return;
      }
      if (t.outputLink) {
        window.open(t.outputLink, "_blank");
        return;
      }
      return toast("No previewable files uploaded yet", "bad");
    }
    try {
      const r = await getTaskVersion(t.id, v);
      const list = versionFilesFromDto(r);
      if (!list.length) {
        if (r.link) {
          window.open(r.link, "_blank");
          return;
        }
        return toast(`Version ${v} has no uploaded files on record`, "bad");
      }
      setVerGal({
        v,
        files: list,
        title: `${p?.clientName ?? ""} · Version ${v} · uploaded ${dtime(r.at)}`,
      });
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not open that version",
        "bad"
      );
    }
  };

  const [busy, setBusy] = React.useState(false);
  const origin = typeof location !== "undefined" ? location.origin : "";
  const [link, setLink] = React.useState("");

  const lastRev = t.reviews?.[t.reviews.length - 1];
  const reuploaded =
    !!lastRev &&
    !!t.uploadedAt &&
    Date.parse(t.uploadedAt) > Date.parse(lastRev.at) &&
    t.status !== "done" &&
    !(t.status === "ready" && !!t.sentToClientAt);
  const canApprove =
    hasFile(t) &&
    (t.status === "to_edit" ||
      t.status === "upcoming" ||
      t.status === "editing" ||
      (t.status === "ready" && !t.sentToClientAt) ||
      reuploaded);
  const waiting = t.status === "ready" && !!t.sentToClientAt;
  const nv = files?.filter((f) => f.type === "video").length ?? 0;
  const np = files?.filter((f) => f.type === "pdf").length ?? 0;
  const ni = files?.filter((f) => f.type === "image").length ?? 0;

  const approve = async (andCopy = true) => {
    setBusy(true);
    try {
      const r = await createReviewLinkApi(t.id);
      setLink(r.link);
      await s.syncFromBackend();
      if (andCopy) {
        try {
          await navigator.clipboard.writeText(r.link);
          toast(
            isAlbum
              ? "Wedding Album client review link created & copied ✓"
              : "Approved — client review link created & copied ✓"
          );
        } catch {
          toast("Approved — client review link is ready");
        }
      }
      return r.link;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not create client link", "bad");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const approveAndSendWhatsapp = async () => {
    let targetLink =
      t.reviewToken && waiting ? `${origin}/review/${t.reviewToken}` : "";
    if (!targetLink) {
      const created = await approve(false);
      if (!created) return;
      targetLink = created;
    }
    const e = s.sendToClient(t.id);
    if (e) toast(e, "bad");
    const wa = buildWhatsappShareHref(
      p?.clientPhone,
      p?.clientName,
      t.title,
      targetLink,
      isAlbum
    );
    window.open(wa, "_blank", "noopener,noreferrer");
  };

  const handleUploadAlbumPdf = async (file: File) => {
    if (!file) return;
    setUploadingPdf(0);
    try {
      await uploadTaskPdf(t.id, file, (pct) => setUploadingPdf(pct));
      await s.syncFromBackend();
      await load();
      toast("Wedding Album PDF uploaded ✓ Ready to create client link!");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not upload Album PDF",
        "bad"
      );
    } finally {
      setUploadingPdf(null);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const setGroup = async (to: Group) => {
    if (to === g) return;
    setBusy(true);
    try {
      if (to === "client") await createReviewLinkApi(t.id);
      else
        await apiFetch(`/tasks/${t.id}/status`, {
          method: "PUT",
          body: JSON.stringify({
            status:
              to === "review"
                ? "ready"
                : to === "fix"
                  ? "changes"
                  : to === "approved"
                    ? "done"
                    : "editing",
          }),
        });
      await s.syncFromBackend();
      toast(`Status: ${LABEL[to]}`);
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not change the status",
        "bad"
      );
    } finally {
      setBusy(false);
    }
  };

  const reject = () => {
    const e = s.sendBack(t.id, note);
    if (e) return toast(e, "bad");
    setRej(false);
    setNote("");
    toast("Sent back to the editor with your note");
  };

  const Info = ({ l, v }: { l: string; v: React.ReactNode }) => (
    <div className="min-w-0">
      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--omni-muted)]">
        {l}
      </div>
      <div className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)]">{v}</div>
    </div>
  );

  const pillSecondary =
    "omni-btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45";
  const pillPrimary =
    "omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45";

  const openCorrectionsCount = s.proofComments.filter(
    (c) => c.taskId === t.id && c.reviewId && c.status !== "completed"
  ).length;
  const attemptsCount = t.reviews?.length ?? 0;
  const needsCorrection =
    lastOutcome(t) === "correction_required" && t.status !== "done";

  return (
    <div className="omni-card space-y-4 rounded-[24px] p-5 text-[var(--omni-ink)] transition hover:-translate-y-0.5 sm:p-6">
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadAlbumPdf(f);
        }}
      />

      {/* Header: Category Chip + Deliverable Title + Status Pill Dropdown */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                isAlbum ? "omni-tag-orchid" : "omni-tag-violet"
              )}
            >
              {isAlbum ? <BookOpen size={11} /> : <Film size={11} />}
              {isAlbum ? "Wedding Album" : "Edited Video"}
            </span>
            <span className="omni-pill rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--omni-ink)]">
              v{t.version}
            </span>
          </div>
          <div className="truncate text-[16px] font-semibold tracking-tight text-[var(--omni-ink)] sm:text-[17px]">
            {t.title}
          </div>
        </div>
        <select
          value={g}
          disabled={busy || !hasFile(t)}
          onChange={(e) => void setGroup(e.target.value as Group)}
          className={cn(
            "h-9 min-w-[195px] cursor-pointer rounded-full border px-3.5 text-xs font-semibold outline-none",
            TONE[g]
          )}
        >
          {(["review", "client", "fix", "approved", "progress"] as Group[]).map(
            (x) => (
              <option key={x} value={x}>
                {LABEL[x]}
              </option>
            )
          )}
        </select>
      </div>

      {/* Essential Details Strip */}
      <div className="omni-well grid grid-cols-2 gap-x-5 gap-y-2.5 rounded-2xl p-3.5 sm:grid-cols-3">
        <Info l="Client" v={p?.clientName ?? "—"} />
        <Info l="Event" v={ev?.name || p?.occasion || "—"} />
        <Info l="Editor" v={ed?.name ?? "Unassigned"} />
        {!compact && (
          <>
            <Info l="Event date" v={ev ? dShort(ev.date) : "—"} />
            <Info l="Deadline" v={t.due ? dShort(t.due) : "—"} />
            <Info
              l="Uploaded"
              v={dtime(
                t.uploadedAt ??
                  t.versions?.[t.versions.length - 1]?.at ??
                  t.reviewLinks?.[0]?.at
              )}
            />
          </>
        )}
      </div>

      {/* Compact Inline Media & Correction Chips (replaces noisy 4-box stats grid) */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {!hasFile(t) ? (
          <span className="omni-tag-slate rounded-full px-3 py-1 font-semibold">
            Not uploaded yet
          </span>
        ) : !files ? (
          <span className="omni-pill rounded-full px-3 py-1 font-medium text-[var(--omni-muted)]">
            Loading…
          </span>
        ) : (
          <>
            {nv > 0 && (
              <span className="omni-tag-violet rounded-full px-3 py-1 font-semibold">
                {nv} video{nv === 1 ? "" : "s"}
              </span>
            )}
            {ni > 0 && (
              <span className="omni-tag-amber rounded-full px-3 py-1 font-semibold">
                {ni} sheet{ni === 1 ? "" : "s"}
              </span>
            )}
            {np > 0 && (
              <span className="omni-tag-orchid rounded-full px-3 py-1 font-semibold">
                {np} Album PDF
              </span>
            )}
            {nv === 0 && ni === 0 && np === 0 && t.outputLink && (
              <span className="omni-tag-slate rounded-full px-3 py-1 font-semibold">
                Drive Link
              </span>
            )}
          </>
        )}

        {needsCorrection ? (
          <span className="omni-tag-orchid rounded-full px-3 py-1 font-semibold">
            Correction Required ({openCorrectionsCount})
          </span>
        ) : openCorrectionsCount > 0 ? (
          <span className="omni-tag-amber rounded-full px-3 py-1 font-semibold">
            {openCorrectionsCount} open correction{openCorrectionsCount === 1 ? "" : "s"}
          </span>
        ) : attemptsCount > 0 ? (
          <span className="omni-tag-mint rounded-full px-3 py-1 font-semibold">
            {attemptsCount} round{attemptsCount === 1 ? "" : "s"} · 0 open
          </span>
        ) : null}

        {err && <span className="text-xs font-medium text-rose-600">{err}</span>}
      </div>

      {/* Version Selector (Full View Only — No Unwanted Helper Paragraph) */}
      {!compact && (t.version > 1 || (t.versions?.length ?? 0) > 0) && (
        <div className="omni-well rounded-2xl p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selV ?? t.version}
              onChange={(e) => setSelV(Number(e.target.value))}
              className="h-9 min-w-[220px] flex-1 cursor-pointer rounded-full border px-3.5 text-xs font-semibold outline-none"
            >
              {Array.from(new Set([t.version, ...taskVersions(t)]))
                .sort((x, y) => y - x)
                .map((v) => {
                  const rec = t.versions?.find((x) => x.v === v);
                  const at =
                    rec?.at ??
                    (v === t.version
                      ? (t.uploadedAt ?? t.reviewLinks?.[0]?.at)
                      : undefined);
                  return (
                    <option key={v} value={v}>
                      {`Version ${v}${v === t.version ? " (latest)" : ""}${at ? ` · ${dtime(at)}` : ""}`}
                    </option>
                  );
                })}
            </select>
            <button
              type="button"
              onClick={() => void openVersion(selV ?? t.version)}
              className={pillPrimary}
            >
              <FolderOpen size={14} /> Open
            </button>
          </div>
          {(t.reviews ?? []).some(
            (r) => r.version === (selV ?? t.version)
          ) && (
            <div className="mt-3">
              <ReviewFeedback
                task={t}
                canManage
                version={selV ?? t.version}
              />
            </div>
          )}
        </div>
      )}
      {!compact && !(t.version > 1 || (t.versions?.length ?? 0) > 0) && (
        <ReviewFeedback task={t} canManage />
      )}

      {t.internalNote && t.status === "editing" && (
        <div className="omni-tag-amber rounded-2xl px-3.5 py-2.5 text-xs font-medium">
          <b>Note:</b> {t.internalNote}
        </div>
      )}

      {rej && (
        <div className="omni-well space-y-2.5 rounded-2xl p-3.5">
          <div className="text-xs font-semibold text-[var(--omni-ink)]">
            Note for editor
          </div>
          <Textarea
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              isAlbum
                ? "e.g. Sheet 4 — replace portrait photo"
                : "e.g. 00:45 — trim shaky clip"
            }
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRej(false)}
              className={pillSecondary}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!note.trim()}
              onClick={reject}
              className={pillPrimary}
            >
              Return to editor
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {compact && (
          <Link
            href={`/handover/review/${t.id}?from=${encodeURIComponent(fromSource)}`}
            className="omni-btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            <ExternalLink size={13} /> Details
          </Link>
        )}

        {isAlbum && (
          <button
            type="button"
            disabled={uploadingPdf !== null}
            onClick={() => pdfInputRef.current?.click()}
            className={hasFile(t) ? pillSecondary : pillPrimary}
          >
            <Upload size={14} />
            {uploadingPdf !== null
              ? `Uploading (${uploadingPdf}%)…`
              : hasFile(t)
                ? "Replace PDF"
                : "Upload Album PDF"}
          </button>
        )}

        {hasFile(t) && (
          <>
            <button
              type="button"
              onClick={() => void openVersion(t.version)}
              className={pillPrimary}
            >
              <FolderOpen size={14} />{" "}
              {isAlbum ? "Open PDF" : "Open"}
            </button>

            <button
              type="button"
              onClick={async () => {
                const f = files ?? (await load());
                if (f && f.length) saveAll(f);
                else if (t.outputLink) window.open(t.outputLink, "_blank");
              }}
              className={pillSecondary}
            >
              <Download size={14} /> Download
            </button>

            {canApprove && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void approve()}
                className={pillPrimary}
              >
                <CheckCircle2 size={14} /> Approve &amp; Link
              </button>
            )}

            {canApprove && !rej && (
              <button
                type="button"
                onClick={() => setRej(true)}
                className={pillSecondary}
              >
                <X size={14} /> Reject
              </button>
            )}

            {t.status !== "done" &&
              !canApprove &&
              !link &&
              t.status !== "changes" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void approve()}
                  className={pillSecondary}
                >
                  <Link2 size={14} /> Create Link
                </button>
              )}

            {t.status !== "done" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void approveAndSendWhatsapp()}
                className="omni-tag-mint inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition hover:brightness-95 disabled:opacity-45"
              >
                <Send size={13} /> WhatsApp
              </button>
            )}
          </>
        )}
      </div>

      {/* Active & Past Client Review Links (No Verbose Helper Text) */}
      {(t.reviewToken || link) &&
        (() => {
          const links = [...(t.reviewLinks ?? [])];
          const activeToken =
            t.reviewToken ||
            (link ? link.split("/review/")[1]?.split("?")[0] : undefined);
          if (activeToken && !links.some((l) => l.token === activeToken)) {
            links.push({
              token: activeToken,
              round: links.length + 1,
              at: t.sentToClientAt ?? "",
              version: t.version,
            });
          }
          const ordered = [...links]
            .sort((x, y) => y.round - x.round)
            .slice(0, compact ? 1 : 99);
          return (
            <div className="space-y-2">
              {ordered.map((l) => {
                const fullUrl = `${origin}/review/${l.token}`;
                const closed =
                  (!!t.reviewToken && l.token !== t.reviewToken) ||
                  (t.reviews ?? []).some(
                    (r) => !r.token || r.token === l.token
                  );
                return (
                  <LinkBox
                    key={l.token}
                    link={fullUrl}
                    label={`Round ${l.round}`}
                    closed={closed}
                    whatsappHref={buildWhatsappShareHref(
                      p?.clientPhone,
                      p?.clientName,
                      t.title,
                      fullUrl,
                      isAlbum
                    )}
                    onWhatsappLog={() => {
                      s.sendToClient(t.id);
                    }}
                  />
                );
              })}
            </div>
          );
        })()}

      {verGal && (
        <Gallery
          task={t}
          viewVersion={verGal.v}
          corrections={s.proofComments.filter(
            (c) => c.taskId === t.id && c.reviewId
          )}
          files={verGal.files}
          title={verGal.title}
          onClose={() => setVerGal(null)}
        />
      )}
      {gal && files && (
        <Gallery
          task={t}
          corrections={s.proofComments.filter(
            (c) => c.taskId === t.id && c.reviewId
          )}
          files={files}
          title={`${p?.clientName ?? ""}${ev ? ` · ${ev.name}` : ""}`}
          onClose={() => setGal(false)}
        />
      )}
    </div>
  );
}

const taskVersions = (t: Task) => (t.versions ?? []).map((v) => v.v);

/** Admin → Data Handover → "Editing Video Review & Correction": watch what editors uploaded (Videos & Wedding Albums), approve or send corrections, and create/share the client review link. */
export function EditingReview() {
  const s = useStore();
  const [f, setF] = React.useState<Group | "all">("all");
  const [kindFilter, setKindFilter] = React.useState<KindFilter>("all");
  const [q, setQ] = React.useState("");
  const [creatingProjectId, setCreatingProjectId] = React.useState<string | null>(
    null
  );

  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeProjects = React.useMemo(
    () =>
      s.projects.filter(
        (p) => p.state !== "archived" && p.stage !== "cancelled"
      ),
    [s.projects]
  );

  // Include all active-project Wedding Album tasks (even before upload/editor assignment) + all active Video/Editing tasks
  const all = s.tasks.filter(
    (t) =>
      activeProjects.some((p) => p.id === t.projectId) &&
      (t.kind === "album" ||
        ((t.kind === "video" || t.kind === "highlight" || !!t.editorId) &&
          (hasFile(t) || t.status !== "upcoming")))
  );

  // Projects that have an Album deliverable in quotation/project but haven't generated Post-Production tasks yet
  const projectsMissingAlbumTask = activeProjects.filter(
    (p) =>
      p.deliverables.some((d) => d.kind === "album") &&
      !s.tasks.some((t) => t.projectId === p.id && t.kind === "album")
  );

  const handleCreateAlbumTask = async (projectId: string) => {
    setCreatingProjectId(projectId);
    try {
      const p = s.projects.find((x) => x.id === projectId);
      const albumDeliv = p?.deliverables.find((d) => d.kind === "album");
      s.allocateEditor({
        projectId,
        eventId: p?.events.find((e) => !e.cancelled)?.id,
        title: albumDeliv?.name || "Wedding Album",
        kind: "album",
        units: albumDeliv?.units || 30,
        unitLabel: albumDeliv?.unitLabel || "Sheet",
      });
      await s.syncFromBackend?.();
      toast("Wedding Album review task ready ✓");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not create Wedding Album task",
        "bad"
      );
    } finally {
      setCreatingProjectId(null);
    }
  };

  const byKind = all.filter((t) =>
    kindFilter === "all"
      ? true
      : kindFilter === "album"
        ? t.kind === "album"
        : t.kind !== "album"
  );

  const count = (g: Group) => byKind.filter((t) => groupOf(t) === g).length;
  const rank: Record<Group, number> = {
    review: 0,
    fix: 1,
    client: 2,
    progress: 3,
    approved: 4,
  };
  const list = byKind
    .filter(
      (t) =>
        (f === "all" || groupOf(t) === f) &&
        (!q ||
          `${t.title} ${s.projects.find((p) => p.id === t.projectId)?.clientName ?? ""}`
            .toLowerCase()
            .includes(q.toLowerCase()))
    )
    .sort(
      (a, b) =>
        rank[groupOf(a)] - rank[groupOf(b)] ||
        (a.due ?? "9").localeCompare(b.due ?? "9")
    );

  const albumCount = all.filter((t) => t.kind === "album").length;
  const videoCount = all.filter((t) => t.kind !== "album").length;

  const stat: { g: Group; sub: string }[] = [
    { g: "review", sub: "Approve or return to editor" },
    { g: "fix", sub: "Client timestamp / page fixes" },
    { g: "client", sub: "Active video & album links" },
    { g: "approved", sub: "Final approved deliverables" },
  ];

  return (
    <div className="omni-card mx-auto max-w-[1420px] space-y-6 rounded-[28px] p-4 text-[var(--omni-ink)] sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="omni-pill mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl">
            <OmniPrismMark size={20} />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--omni-ink)]">
              Editing Video &amp; Wedding Album Review
            </h2>
          </div>
        </div>

        {/* Deliverable Category Filter: All · Videos · Wedding Albums */}
        <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1.5">
          {(
            [
              { id: "all" as const, label: "All Deliverables", n: all.length, icon: null },
              { id: "video" as const, label: "Videos", n: videoCount, icon: <Film size={12} /> },
              { id: "album" as const, label: "Wedding Albums", n: albumCount, icon: <BookOpen size={12} /> },
            ]
          ).map((k) => {
            const active = kindFilter === k.id;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setKindFilter(k.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition",
                  active
                    ? "omni-btn-dark font-semibold"
                    : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                )}
              >
                {k.icon}
                <span>{k.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white/80 text-[var(--omni-ink)]"
                  )}
                >
                  {k.n}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick setup banner if any active project has an Album deliverable without a review task yet */}
      {(kindFilter === "all" || kindFilter === "album") &&
        projectsMissingAlbumTask.length > 0 && (
          <div className="omni-card-lavender rounded-[22px] p-4">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--omni-ink)]">
              <BookOpen size={14} className="text-[#6D28D9]" />
              Wedding Album Deliverables Ready for Client Link Setup
            </div>
            <div className="flex flex-wrap gap-2">
              {projectsMissingAlbumTask.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={creatingProjectId === p.id}
                  onClick={() => void handleCreateAlbumTask(p.id)}
                  className="omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
                >
                  <PlusCircle size={13} />
                  {creatingProjectId === p.id
                    ? "Creating…"
                    : `${p.clientName} — Add Wedding Album Review Card`}
                </button>
              ))}
            </div>
          </div>
        )}

      {/* 4 Omni Frosted Glass & Obsidian KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stat.map(({ g, sub }, idx) => {
          const isFeatured = f === g || (f === "all" && idx === 0);
          const cardVariant = [
            "omni-card-lavender",
            "omni-card-orchid",
            "omni-card-amber",
            "omni-card",
          ][idx % 4];
          const tagVariant = [
            "omni-tag-amber",
            "omni-tag-orchid",
            "omni-tag-violet",
            "omni-tag-mint",
          ][idx % 4];
          return (
            <button
              key={g}
              type="button"
              onClick={() => setF(f === g ? "all" : g)}
              className={cn(
                "relative flex w-full flex-col justify-between overflow-hidden rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1",
                isFeatured
                  ? "omni-card-dark text-white"
                  : cn(cardVariant, "text-[var(--omni-ink)]")
              )}
            >
              {isFeatured && (
                <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-[#6D28D9]/35 blur-2xl" />
              )}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold",
                    isFeatured ? "bg-white/15 text-white" : tagVariant
                  )}
                >
                  {LABEL[g]}
                </span>
                <span
                  className={cn(
                    "font-mono text-2xl font-semibold tabular-nums",
                    isFeatured ? "text-white" : "text-[var(--omni-ink)]"
                  )}
                >
                  {count(g)}
                </span>
              </div>
              <div className="relative z-10 mt-4">
                <div
                  className={cn(
                    "text-xs font-medium",
                    isFeatured ? "text-white/75" : "text-[var(--omni-muted)]"
                  )}
                >
                  {count(g)} deliverable{count(g) === 1 ? "" : "s"} · {sub}
                </div>
                <div className="mt-3 h-1.5 w-14 rounded-full omni-gradient-bar opacity-85" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Omni Frosted Pill Tabs + Search */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="omni-well flex flex-wrap items-center gap-1 rounded-full p-1.5">
          {GROUPS.map((x) => {
            const active = f === x.id;
            const c = x.id !== "all" ? count(x.id) : byKind.length;
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => setF(x.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition",
                  active
                    ? "omni-btn-dark font-semibold"
                    : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                )}
              >
                {active && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
                <span>{x.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white/80 text-[var(--omni-ink)]"
                  )}
                >
                  {c}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative ml-auto">
          <Search
            size={14}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search client / video / album"
            className="h-10 w-60 rounded-full border pl-9 pr-4 text-xs font-medium outline-none"
          />
        </label>
      </div>

      {list.length === 0 ? (
        <div className="omni-well grid place-items-center rounded-[24px] py-14 text-center text-sm text-[var(--omni-muted)]">
          <OmniTargetIcon size={28} className="mb-2 text-[#6D28D9]" />
          Nothing here yet. Uploaded Videos &amp; Wedding Albums show up here.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {list.map((t) => (
            <Card key={t.id} t={t} compact fromSource="handover-client" />
          ))}
        </div>
      )}
    </div>
  );
}
