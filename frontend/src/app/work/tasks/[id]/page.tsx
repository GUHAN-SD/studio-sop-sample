"use client";
import { ReviewFeedback } from "@/components/review/review-feedback";
import { PreviewVideos, UploadHistory } from "@/components/handover/editing-review";
import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Layers,
  MessageCircle,
  MessageSquareWarning,
  Mic,
  Pause,
  Play,
  PlayCircle,
  Send,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { useStore } from "@/lib/store";
import type { TaskStatus } from "@/lib/types";
import {
  editingKindTitle,
  editingTaskStatusLabel,
  editingSelectableOptions,
} from "@/lib/crew-status";
import { TODAY, addDays, cn, dShort, ago, waLink } from "@/lib/format";
import { Badge, Button, Card, InfoBar, Progress, toast } from "@/components/ui";
import { consolidate } from "@/lib/post";
import {
  uploadTaskVideo,
  uploadTaskPdf,
  taskMediaFolderApi,
  taskAlbumsApi,
  openAlbumTemplatePdf,
  type TaskFolderKey,
  type TaskAlbumDto,
} from "@/lib/uploads";
import { TaskClientSelectionModal } from "@/components/work/task-client-selection-modal";

const FOLDER_LABEL: Record<TaskFolderKey, string> = {
  photosOriginal: "Original Photos",
  clientSelected: "Client Selected Originals",
  videosOriginal: "Original Video Footage",
};

const mb = (n: number) =>
  n > 0 ? `${(n / 1048576).toFixed(n > 104857600 ? 0 : 1)} MB` : "";

/** Minimalist expandable Media Folders list */
function TaskMediaFolders({
  taskId,
  kind,
  access,
  onOpenClientSelection,
}: {
  taskId: string;
  kind?: string;
  access?: Partial<Record<TaskFolderKey, boolean>>;
  onOpenClientSelection?: () => void;
}) {
  const relevant: TaskFolderKey[] =
    kind === "video" || kind === "highlight"
      ? ["videosOriginal"]
      : ["photosOriginal", "clientSelected"];
  const keys = relevant.filter((k) => !access || access[k] === true);
  const [open, setOpen] = React.useState<TaskFolderKey | null>(null);
  const [files, setFiles] = React.useState<
    { name: string; sizeBytes: number; url: string }[] | null
  >(null);
  const [busy, setBusy] = React.useState(false);
  const [zipBusy, setZipBusy] = React.useState<TaskFolderKey | null>(null);

  const load = async (k: TaskFolderKey) => {
    setOpen(k);
    setFiles(null);
    setBusy(true);
    try {
      setFiles((await taskMediaFolderApi(taskId, k)).files);
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not open the folder",
        "bad"
      );
      setOpen(null);
    } finally {
      setBusy(false);
    }
  };

  const zip = async (k: TaskFolderKey) => {
    setZipBusy(k);
    try {
      const r = await taskMediaFolderApi(taskId, k);
      if (!r.zipUrl) {
        toast(
          r.files.length
            ? "ZIP create aagala — single files-a download pannunga"
            : "Indha folder-la innum files illa",
          "info"
        );
        return;
      }
      const a = document.createElement("a");
      a.href = r.zipUrl;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(`${FOLDER_LABEL[k]} — ${r.files.length} files ZIP started ✓`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Download aagala", "bad");
    } finally {
      setZipBusy(null);
    }
  };

  const all = () => {
    (files ?? []).forEach((f, i) =>
      window.setTimeout(() => {
        const a = document.createElement("a");
        a.href = f.url;
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 400)
    );
  };

  if (keys.length === 0) {
    return (
      <div className="mint-well rounded-2xl p-5 text-center text-xs font-medium text-[var(--mint-muted)]">
        No media folders shared by the studio yet.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {keys.map((k, idx) => {
        const isExpanded = open === k;
        return (
          <div key={k} className="mint-well overflow-hidden rounded-2xl p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (isExpanded ? setOpen(null) : void load(k))}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-[var(--mint-card)]"
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    idx === 0
                      ? "bg-[#EDD0A4] text-[#1C0D06]"
                      : "bg-[#A4C0EF] text-[#1C0D06]"
                  )}
                >
                  <FolderOpen size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold text-[var(--mint-ink)]">
                    {FOLDER_LABEL[k]}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--mint-muted)]">
                    {isExpanded && files
                      ? `${files.length} files ready`
                      : "Click to browse files"}
                  </div>
                </div>
              </button>

              {k === "clientSelected" && onOpenClientSelection && (
                <button
                  type="button"
                  onClick={onOpenClientSelection}
                  className="mint-pill inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                >
                  <Eye size={13} />
                  <span>Preview</span>
                </button>
              )}

              <Button
                size="sm"
                variant="secondary"
                icon={<Download size={13} />}
                disabled={zipBusy === k}
                onClick={() => void zip(k)}
              >
                {zipBusy === k ? "…" : "ZIP"}
              </Button>
            </div>

            {isExpanded && (
              <div className="mt-2.5 border-t border-[var(--mint-line)] pt-2.5">
                {busy && (
                  <p className="px-2 py-2 text-xs text-[var(--mint-muted)]">
                    Loading files…
                  </p>
                )}
                {files && files.length === 0 && (
                  <p className="px-2 py-2 text-xs text-[var(--mint-muted)]">
                    No files in this folder yet.
                  </p>
                )}
                {files && files.length > 0 && (
                  <>
                    <div className="mb-2 flex items-center justify-between gap-2 px-2">
                      <span className="text-[11px] text-[var(--mint-muted)]">
                        Secure download links (10 min)
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Download size={12} />}
                        onClick={all}
                      >
                        Download all
                      </Button>
                    </div>
                    <div className="max-h-56 space-y-1 overflow-y-auto px-1">
                      {files.map((f) => (
                        <a
                          key={f.url}
                          href={f.url}
                          download={f.name}
                          className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--mint-ink)] transition hover:bg-[var(--mint-card)]"
                        >
                          <Download
                            size={13}
                            className="shrink-0 text-[#C48A5A]"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {f.name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-[var(--mint-muted)] tabular">
                            {mb(f.sizeBytes)}
                          </span>
                        </a>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Compact Client Selected Photos & Album Choice panel */
function TaskClientSelectionStrip({
  taskId,
  memberId,
  onOpenModal,
}: {
  taskId: string;
  memberId?: string;
  onOpenModal: () => void;
}) {
  const [data, setData] = React.useState<{
    albums: TaskAlbumDto[];
    canDownload: boolean;
  } | null>(null);

  React.useEffect(() => {
    let on = true;
    taskAlbumsApi(taskId, memberId)
      .then((d) => on && setData(d))
      .catch(() => on && setData({ albums: [], canDownload: false }));
    return () => {
      on = false;
    };
  }, [taskId, memberId]);

  const dl = (list: TaskAlbumDto["photos"]) =>
    list.forEach((f, i) => {
      if (!f.url) return;
      window.setTimeout(() => {
        const a = document.createElement("a");
        a.href = f.url!;
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 400);
    });

  return (
    <div className="space-y-3 border-t border-[var(--mint-line)] pt-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen size={15} className="text-[#C48A5A]" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
            Client Album &amp; Photo Picks
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenModal}
          className="pastel-pill-honey inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold transition hover:opacity-90"
        >
          <Eye size={12} />
          <span>Open Gallery</span>
        </button>
      </div>

      {data && data.albums.length > 0 && (
        <div className="space-y-2">
          {data.albums.map((a) => (
            <div
              key={a.templateId}
              className="mint-well flex flex-wrap items-center gap-2.5 rounded-2xl p-3"
            >
              {a.preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={a.preview}
                  alt={a.name}
                  className="h-10 w-14 shrink-0 rounded-lg object-cover ring-1 ring-[var(--mint-line)]"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-[var(--mint-ink)]">
                  {a.name}
                </div>
                <div className="font-mono text-[11px] text-[var(--mint-muted)]">
                  {a.code} · {a.photos.length} selected
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await openAlbumTemplatePdf(a.templateId, memberId);
                  if (!ok) onOpenModal();
                }}
                className="mint-pill inline-flex h-7.5 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold text-[var(--mint-ink)]"
              >
                <ExternalLink size={11} />
                <span>PDF</span>
              </button>
              {data.canDownload && a.photos.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Download size={12} />}
                  onClick={() => dl(a.photos)}
                >
                  Save
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const WAVE_BARS = [
  32, 58, 42, 78, 92, 60, 48, 84, 68, 36, 74, 96, 64, 52, 86, 44, 70, 90, 56,
  38, 76, 88, 62, 46, 80, 54, 40, 64,
];

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Custom tactile Studio Waveform Audio Player (replaces raw browser <audio controls>) */
function StudioVoicePlayer({ src }: { src: string }) {
  const ref = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [cur, setCur] = React.useState(0);
  const [dur, setDur] = React.useState(0);

  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => { });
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
    <div className="flex flex-1 items-center gap-2.5 rounded-xl bg-[var(--mint-card)] px-2.5 py-1.5 ring-1 ring-[var(--mint-line)]">
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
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
          <Pause size={12} fill="currentColor" />
        ) : (
          <Play size={12} fill="currentColor" className="translate-x-[1px]" />
        )}
      </button>

      {/* Compact Interactive Scrubbable Waveform */}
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
        className="flex h-6 flex-1 cursor-pointer items-center gap-[2.5px] px-0.5"
      >
        {WAVE_BARS.map((h, i) => {
          const filled = i / WAVE_BARS.length <= pct;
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

      <span className="shrink-0 font-mono text-[10.5px] font-bold text-[var(--mint-muted)] tabular">
        {fmtSec(cur)} / {fmtSec(dur)}
      </span>
    </div>
  );
}

type DetailTab = "files" | "progress" | "reviews";

/** Simplified Advanced Studio Workspace for Crew & Editor Tasks */
export default function EditorTask() {
  const { id } = useParams<{ id: string }>();
  const isCrewRoute = usePathname()?.startsWith("/crew");
  const home = isCrewRoute ? "/crew?filter=editing" : "/work";
  const s = useStore();
  const t = s.tasks.find((x) => x.id === id);

  const [videoPct, setVideoPct] = React.useState<number | null>(null);
  const [pdfPct, setPdfPct] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [selectionModalOpen, setSelectionModalOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<DetailTab>("files");

  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!t) {
    return (
      <Card className="mx-auto max-w-[540px] p-10 text-center">
        <div className="text-base font-extrabold text-[var(--mint-ink)]">
          Task not found
        </div>
        <p className="mt-1 text-xs text-[var(--mint-muted)]">
          This task may have been removed or belongs to another project.
        </p>
        <div className="mt-4">
          <Link href={home}>
            <Button variant="secondary" icon={<ArrowLeft size={14} />}>
              Back to Tasks
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  const p = s.projects.find((x) => x.id === t.projectId);
  const ev = p?.events.find((e) => e.id === t.eventId);
  const comments = s.proofComments
    .filter((c) => c.taskId === t.id)
    .sort((a, b) => Number(a.resolved) - Number(b.resolved));
  // Standalone comments not already displayed inside ReviewFeedback rounds
  const standaloneComments = comments.filter((c) => !c.reviewId);
  const open = comments.filter((c) => !c.resolved);
  const units = Array.from({ length: t.unitsTotal }, (_, i) => i + 1);
  const footage = [
    ...(t.footageLinks ?? []),
    ...(t.sourceLink ? [t.sourceLink] : []),
  ];
  const locked =
    t.status === "done" || (t.status === "ready" && !!t.sentToClientAt);
  const overdue = Boolean(t.due && t.due < TODAY && t.status !== "done");

  const isAlbum = t.kind === "album";
  const isVideoTask = t.kind === "video" || t.kind === "highlight";
  const isPhotoSelectionTask =
    isAlbum || t.kind === "photo" || t.kind === "retouch" || t.kind === "frame";
  const hasOutput =
    !!t.outputLink ||
    !!t.pdfKey ||
    !!t.videoKey ||
    (t.unitKeys ?? []).some(Boolean);
  const footageReady =
    t.status !== "upcoming" || !!t.mediaAccess || footage.length > 0;
  const hasReviewsSection =
    comments.length > 0 ||
    (t.reviews?.length ?? 0) > 0 ||
    !!t.pdfKey ||
    !!t.videoKey;

  const step1Done = footageReady;
  const step2Done = hasOutput;
  const step3Done = t.status === "ready" || t.status === "done";

  const markReady = () => {
    if (!hasOutput) {
      return toast(
        isAlbum
          ? "Upload the edited album PDF first"
          : "Upload the edited video first",
        "bad"
      );
    }
    const e = s.setTaskStatus(t.id, "ready");
    if (e) return toast(e, "bad");
    toast("Submitted for studio review ✓", "ok");
  };

  const startIfNeeded = () => {
    if (t.status === "upcoming" || t.status === "to_edit") {
      s.setTaskStatus(t.id, "editing");
    }
  };

  const handlePdfFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      return toast("Choose a PDF file", "bad");
    }
    startIfNeeded();
    setPdfPct(0);
    try {
      await uploadTaskPdf(t.id, file, setPdfPct);
      await s.syncFromBackend();
      toast("Album PDF uploaded ✓", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "bad");
    } finally {
      setPdfPct(null);
    }
  };

  const handleVideoFile = async (file: File | undefined) => {
    if (!file) return;
    startIfNeeded();
    setVideoPct(0);
    try {
      await uploadTaskVideo(t.id, file, setVideoPct);
      await s.syncFromBackend();
      toast("Review video uploaded ✓", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "bad");
    } finally {
      setVideoPct(null);
    }
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (locked) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (isAlbum) void handlePdfFile(file);
    else if (isVideoTask) void handleVideoFile(file);
  };

  const handleStatusPill = (v: TaskStatus) => {
    if (v === "ready" && !hasOutput) {
      toast(
        isAlbum
          ? "Upload the edited Album PDF first"
          : "Upload the edited Video first",
        "bad"
      );
      return;
    }
    const err = s.setTaskStatus(t.id, v);
    if (err) toast(err, "bad");
    else
      toast(
        `Status → ${editingTaskStatusLabel({ ...t, status: v }, open.length)} ✓`,
        "ok"
      );
  };

  const statusOptions = editingSelectableOptions(t, open.length);

  return (
    <div className="mx-auto max-w-[1080px] space-y-5 text-[var(--mint-ink)]">
      {/* Minimal Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={home}
          className="mint-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
        >
          <ArrowLeft size={14} />
          <span>{isCrewRoute ? "Back to Shoots & Tasks" : "Back to Tasks"}</span>
        </Link>

        <a
          href={waLink(
            s.business.phone,
            `Hi, question about ${t.title} for ${p?.clientName}: `
          )}
          target="_blank"
          rel="noreferrer"
          className="mint-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
        >
          <MessageCircle size={14} className="text-[#C48A5A]" />
          <span>WhatsApp Studio</span>
        </a>
      </div>

      {/* ==================== 1. SLEEK DARK ESPRESSO STUDIO HERO ==================== */}
      <div className="relative overflow-hidden rounded-[28px] border border-[#E7D6C1]/20 bg-gradient-to-br from-[#2B180E] via-[#1F110A] to-[#140905] p-6 text-[#FAF6F0] shadow-[0_24px_54px_-18px_rgba(28,13,6,0.5)]">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#C48A5A]/22 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDD0A4] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1C0D06]">
                {isAlbum ? <FileText size={11} /> : <Film size={11} />}
                <span>{editingKindTitle(t.kind)}</span>
              </span>
              <span className="rounded-full bg-white/12 px-3 py-0.5 text-[11px] font-bold text-[#FAF6F0]">
                {editingTaskStatusLabel(t, open.length)}
              </span>
              {overdue && (
                <span className="rounded-full bg-[#EEA3BA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C0D06]">
                  Overdue
                </span>
              )}
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-[#FAF6F0] sm:text-[26px]">
              {t.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#E7D6C1]/85">
              <span className="font-bold text-[#FAF6F0]">
                {p?.clientName || "Studio Project"}
              </span>
              {ev && (
                <span>
                  · {ev.name} ({dShort(ev.date)})
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={12} />
                Due <b className="text-[#EDD0A4]">{dShort(t.due)}</b>
              </span>
              <span>
                · {t.unitsTotal} {t.unitLabel.toLowerCase()}
                {t.unitsTotal === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          {/* Right Quick Action */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isPhotoSelectionTask && (
              <button
                type="button"
                onClick={() => setSelectionModalOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-2xl bg-[#FAF6F0] px-4 text-xs font-extrabold text-[#1C0D06] shadow-md transition hover:bg-[#EDD0A4]"
              >
                <Eye size={14} />
                <span>Client Selection</span>
              </button>
            )}
            {(t.status === "to_edit" ||
              (t.status === "upcoming" && !!t.mediaAccess)) && (
                <button
                  type="button"
                  onClick={() => {
                    const e = s.setTaskStatus(t.id, "editing");
                    if (e) toast(e, "bad");
                    else toast("Started editing ✓", "ok");
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-2xl bg-[#6B4A3A] px-4 text-xs font-extrabold text-[#FAF6F0] shadow-md transition hover:bg-[#7D5846]"
                >
                  <Play size={14} />
                  <span>Start Editing</span>
                </button>
              )}
          </div>
        </div>

        {/* Sleek Inline 3-Step Visual Stepper */}
        <div className="relative z-10 mt-6 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-2.5 sm:gap-3">
          {[
            {
              step: 1,
              title: "Footage",
              sub: step1Done ? "Ready" : "Pending",
              done: step1Done,
              dot: "bg-[#EDD0A4] text-[#1C0D06]",
            },
            {
              step: 2,
              title: "Edit & Upload",
              sub: step2Done
                ? "Uploaded"
                : t.unitsTotal > 1
                  ? `${t.unitsDone.length}/${t.unitsTotal} done`
                  : "In progress",
              done: step2Done,
              dot: "bg-[#A4C0EF] text-[#1C0D06]",
            },
            {
              step: 3,
              title: "Review",
              sub:
                t.status === "done"
                  ? "Approved"
                  : t.status === "ready"
                    ? t.sentToClientAt
                      ? "With client"
                      : "In review"
                    : open.length > 0
                      ? `${open.length} edits`
                      : "Submit",
              done: step3Done,
              dot: "bg-[#C9A3F0] text-[#1C0D06]",
            },
          ].map((st) => (
            <div
              key={st.step}
              className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-2"
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold",
                  st.done ? st.dot : "bg-white/12 text-[#E7D6C1]"
                )}
              >
                {st.done ? <Check size={13} strokeWidth={3} /> : st.step}
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-[#FAF6F0]">
                  {st.title}
                </div>
                <div className="truncate text-[10.5px] font-medium text-[#E7D6C1]/75">
                  {st.sub}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Contextual Alerts (Only when present) */}
      {t.internalNote && t.status === "editing" && (
        <InfoBar tone="warn">
          <b>Studio note:</b> {t.internalNote}
        </InfoBar>
      )}
      {t.status === "changes" && (t.clientComment || open.length > 0) && (
        <InfoBar tone="bad" icon={<MessageSquareWarning size={15} />}>
          {t.clientComment ? (
            <>
              <b>Client requested changes:</b> “{t.clientComment}”
            </>
          ) : (
            <>{open.length} correction(s) waiting in Reviews tab.</>
          )}
        </InfoBar>
      )}

      {/* ==================== 2. FOCUSED 2-ZONE WORKSPACE ==================== */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT 7 COLS: Clean Segmented Panel (Files | Progress | Reviews) */}
        <div className="mint-card space-y-5 rounded-[26px] p-5 lg:col-span-7">
          {/* Segmented Pill Switcher */}
          <div className="mint-well inline-flex w-full flex-wrap items-center gap-1 rounded-2xl p-1.5">
            {(
              [
                {
                  id: "files" as DetailTab,
                  label: "Files & Footage",
                  icon: FolderOpen,
                  badge: footage.length || undefined,
                },
                ...(t.unitsTotal > 1
                  ? [
                    {
                      id: "progress" as DetailTab,
                      label: `${t.unitLabel}s`,
                      icon: Layers,
                      badge: `${t.unitsDone.length}/${t.unitsTotal}`,
                    },
                  ]
                  : []),
                {
                  id: "reviews" as DetailTab,
                  label: "Reviews & Notes",
                  icon: Sparkles,
                  badge: open.length > 0 ? open.length : undefined,
                },
              ] as {
                id: DetailTab;
                label: string;
                icon: React.ComponentType<{ size?: number }>;
                badge?: number | string;
              }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const on = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition",
                    on
                      ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                      : "text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                  )}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold",
                        on
                          ? "bg-[#FAF6F0] text-[#1C0D06]"
                          : "bg-[var(--mint-card)] text-[var(--mint-ink)]"
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: FILES & FOOTAGE */}
          {activeTab === "files" && (
            <div className="space-y-4">
              {t.status === "upcoming" && !t.mediaAccess ? (
                <div className="mint-well flex items-center gap-3 rounded-2xl p-4 text-xs font-medium text-[var(--mint-muted)]">
                  <Clock size={16} className="shrink-0 text-[#C48A5A]" />
                  <span>
                    Shoot {ev ? `on ${dShort(ev.date)}` : "not done yet"}. Footage
                    arrives{" "}
                    {ev ? `on ${dShort(addDays(ev.date, 1))}` : "the day after"} on
                    WhatsApp.
                  </span>
                </div>
              ) : (
                <>
                  {!t.mediaAccess && footage.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                        Direct Footage Links
                      </div>
                      {footage.map((l) => (
                        <a
                          key={l}
                          href={l.startsWith("http") ? l : undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="mint-well flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                        >
                          <PlayCircle
                            size={16}
                            className="shrink-0 text-[#C48A5A]"
                          />
                          <span className="min-w-0 flex-1 truncate">{l}</span>
                          <ExternalLink size={13} className="shrink-0 opacity-70" />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                      Shared Media Folders
                    </div>
                    <TaskMediaFolders
                      taskId={t.id}
                      kind={t.kind}
                      access={t.mediaAccess}
                      onOpenClientSelection={
                        isPhotoSelectionTask
                          ? () => setSelectionModalOpen(true)
                          : undefined
                      }
                    />
                  </div>
                </>
              )}

              {isPhotoSelectionTask && (
                <TaskClientSelectionStrip
                  taskId={t.id}
                  memberId={t.editorId}
                  onOpenModal={() => setSelectionModalOpen(true)}
                />
              )}
            </div>
          )}

          {/* TAB 2: SHEET / UNIT PROGRESS */}
          {activeTab === "progress" && t.unitsTotal > 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--mint-muted)]">
                  Tap completed {t.unitLabel.toLowerCase()}s to track progress
                </span>
                <span className="pastel-pill-lavender rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold tabular">
                  {t.unitsDone.length}/{t.unitsTotal}
                </span>
              </div>
              <Progress value={t.unitsDone.length / t.unitsTotal} />
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
                {units.map((u) => {
                  const isDone = t.unitsDone.includes(u);
                  const c = open.some((x) => x.unit === u);
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => s.toggleUnit(t.id, u)}
                      className={cn(
                        "relative flex aspect-square items-center justify-center rounded-xl text-xs font-extrabold transition",
                        isDone
                          ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                          : "mint-well text-[var(--mint-muted)] hover:border-[#C48A5A] hover:text-[var(--mint-ink)]"
                      )}
                    >
                      {isDone ? <Check size={14} strokeWidth={3} /> : u}
                      {c && (
                        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--mint-card)] bg-[#EEA3BA]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: REVIEWS & CORRECTIONS */}
          {activeTab === "reviews" && (
            <div className="space-y-3">
              {!hasReviewsSection ? (
                <div className="mint-well rounded-2xl p-6 text-center">
                  <div className="text-sm font-bold text-[var(--mint-ink)]">
                    No client feedback yet
                  </div>
                  <p className="mt-1 text-xs text-[var(--mint-muted)]">
                    Previews &amp; client corrections will appear here once submitted.
                  </p>
                </div>
              ) : (
                <>
                  {((t.reviews?.length ?? 0) > 0 || !!t.pdfKey || !!t.videoKey) && (
                    <div className="space-y-2">
                      <PreviewVideos task={t} />
                      <UploadHistory task={t} />
                      {!(t.version > 1 || (t.versions?.length ?? 0) > 0) && (
                        <ReviewFeedback task={t} canEdit />
                      )}
                    </div>
                  )}

                  {standaloneComments.length > 0 && (
                    <div className="mint-well overflow-hidden rounded-2xl">
                      {/* Compact Header + Inline Timecode Chips */}
                      {(() => {
                        const list = consolidate(
                          standaloneComments,
                          t.unitLabel,
                          t.kind === "video" || t.kind === "highlight"
                        );
                        const cueTones = [
                          "pastel-pill-peach",
                          "pastel-pill-lavender",
                          "pastel-pill-sky",
                          "pastel-pill-honey",
                        ];
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mint-line)] px-3.5 py-2.5">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                              Client Corrections ({open.length} open)
                              Client Notes ({standaloneComments.filter((x) => !x.resolved).length} open)
                            </span>
                            {list.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                {list.map((x, idx) => (
                                  <span
                                    key={x.n}
                                    className={cn(
                                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold",
                                      cueTones[idx % cueTones.length]
                                    )}
                                  >
                                    {x.ref}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Compact Single-Container List */}
                      <div className="divide-y divide-[var(--mint-line)]">
                        {standaloneComments.map((c, idx) => {
                          const nodeTone = [
                            "bg-[#EDD0A4] text-[#1C0D06]",
                            "bg-[#A4C0EF] text-[#1C0D06]",
                            "bg-[#C9A3F0] text-[#1C0D06]",
                            "bg-[#EEA3BA] text-[#1C0D06]",
                          ][idx % 4];
                          return (
                            <div
                              key={c.id}
                              className={cn(
                                "space-y-2 px-3.5 py-2.5 transition",
                                c.resolved && "opacity-55"
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs">
                                  <span
                                    className={cn(
                                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-extrabold",
                                      c.resolved
                                        ? "bg-[#6B4A3A] text-[#FAF6F0]"
                                        : nodeTone
                                    )}
                                  >
                                    {c.resolved ? <Check size={10} strokeWidth={3} /> : idx + 1}
                                  </span>
                                  <span className="font-bold text-[var(--mint-ink)]">
                                    {t.unitLabel} {c.unit}
                                  </span>
                                  <span className="text-[11px] text-[var(--mint-muted)]">
                                    · {ago(c.createdAt)}
                                  </span>
                                </div>

                                {c.resolved ? (
                                  <Badge tone="ok">Resolved ✓</Badge>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      s.resolveComment(c.id);
                                      toast("Marked resolved ✓", "ok");
                                    }}
                                    className="mint-pill inline-flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-bold text-[var(--mint-ink)] transition hover:border-[#6B4A3A] hover:bg-[#6B4A3A] hover:text-[#FAF6F0]"
                                  >
                                    <Check size={11} />
                                    <span>Resolve</span>
                                  </button>
                                )}
                              </div>

                              {c.audio && <StudioVoicePlayer src={c.audio} />}

                              {c.voiceSeconds && !c.audio && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    toast(
                                      "Audio was not stored for this older note",
                                      "info"
                                    )
                                  }
                                  className="pastel-pill-honey inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                                >
                                  <Play size={10} fill="currentColor" />
                                  <Mic size={10} />
                                  0:{String(c.voiceSeconds).padStart(2, "0")}
                                </button>
                              )}

                              {c.text && (
                                <p className="text-xs font-medium leading-snug text-[var(--mint-ink)]">
                                  {c.text}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* RIGHT 5 COLS: Sticky Deliverable Upload & Submit Dock */}
        <aside className="mint-card space-y-4 rounded-[26px] p-5 lg:sticky lg:top-20 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[var(--mint-ink)]">
                Deliverable &amp; Submit
              </h2>
              <p className="text-[11.5px] font-medium text-[var(--mint-muted)]">
                Upload your finished cut &amp; send for review
              </p>
            </div>
            {hasOutput && (
              <span className="pastel-pill-sky inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                <CheckCircle2 size={12} />
                <span>Ready</span>
              </span>
            )}
          </div>

          {/* Quick Status Pill Selector (Replaces native dropdown) */}
          {!locked && t.status !== "done" && (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--mint-muted)]">
                Current Stage
              </div>
              <div className="flex flex-wrap gap-1.5">
                {statusOptions.map((opt) => {
                  const active = t.status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => handleStatusPill(opt.value)}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-[11.5px] font-bold transition disabled:opacity-40",
                        active
                          ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                          : "mint-well text-[var(--mint-muted)] hover:border-[#C48A5A] hover:text-[var(--mint-ink)]"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Drag-and-Drop Upload Zone */}
          {(t.status !== "upcoming" || !!t.mediaAccess) &&
            (isAlbum || isVideoTask) && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!locked) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDropFile}
              >
                {pdfPct !== null || videoPct !== null ? (
                  <div className="mint-well space-y-2 rounded-2xl p-4">
                    <div className="flex justify-between text-xs font-bold">
                      <span>
                        Uploading {isAlbum ? "Album PDF" : "Edited Video"}…
                      </span>
                      <span className="font-mono">
                        {isAlbum ? pdfPct : videoPct}%
                      </span>
                    </div>
                    <Progress value={(isAlbum ? pdfPct ?? 0 : videoPct ?? 0) / 100} />
                  </div>
                ) : (
                  <label
                    className={cn(
                      "mint-well flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition",
                      dragging
                        ? "border-[#6B4A3A] bg-[#EDD0A4]/30"
                        : "border-[#C48A5A]/45 hover:border-[#6B4A3A]",
                      locked && "pointer-events-none opacity-60"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-11 w-11 items-center justify-center rounded-2xl shadow-2xs",
                        isAlbum
                          ? "bg-[#EDD0A4] text-[#1C0D06]"
                          : "bg-[#A4C0EF] text-[#1C0D06]"
                      )}
                    >
                      <UploadCloud size={20} />
                    </span>
                    <span className="text-sm font-extrabold text-[var(--mint-ink)]">
                      {hasOutput
                        ? isAlbum
                          ? "Drop or click to replace PDF"
                          : "Drop or click to replace Video"
                        : isAlbum
                          ? "Drop Album PDF here"
                          : "Drop Edited Video here"}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--mint-muted)]">
                      {isAlbum
                        ? "PDF format · opens directly for studio review"
                        : "MP4 / MOV · auto-named for client review"}
                    </span>
                    <input
                      type="file"
                      accept={isAlbum ? "application/pdf,.pdf" : "video/*"}
                      className="hidden"
                      disabled={locked}
                      onChange={(e) =>
                        isAlbum
                          ? handlePdfFile(e.target.files?.[0])
                          : handleVideoFile(e.target.files?.[0])
                      }
                    />
                  </label>
                )}
              </div>
            )}

          {/* Primary Submit CTA */}
          {(t.status !== "upcoming" || !!t.mediaAccess) && (
            <div className="space-y-2.5 pt-1">
              {!locked && (
                <Button
                  block
                  size="lg"
                  icon={<Send size={15} />}
                  disabled={!hasOutput || open.length > 0}
                  onClick={markReady}
                >
                  {open.length
                    ? `Resolve ${open.length} correction(s) first`
                    : t.status === "changes"
                      ? "Changes Done — Ready for Review"
                      : "Mark Ready for Review"}
                </Button>
              )}

              {t.status === "ready" && !t.sentToClientAt && (
                <div className="pastel-card-lavender rounded-2xl px-4 py-3 text-center text-xs font-bold">
                  Submitted! Waiting for the studio to share with client.
                </div>
              )}
              {t.status === "ready" && t.sentToClientAt && (
                <div className="pastel-card-sky rounded-2xl px-4 py-3 text-center text-xs font-bold">
                  Client is reviewing since {ago(t.sentToClientAt)}.
                </div>
              )}
              {t.status === "done" && (
                <div className="pastel-card-orchid rounded-2xl px-4 py-3 text-center text-xs font-extrabold">
                  Approved by client ✓
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {selectionModalOpen && (
        <TaskClientSelectionModal
          taskId={t.id}
          memberId={t.editorId}
          onClose={() => setSelectionModalOpen(false)}
        />
      )}
    </div>
  );
}
