"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Film,
  Maximize2,
  MessageSquarePlus,
  Mic,
  Minimize2,
  Play,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui";
import { cn } from "@/lib/format";
import { fmtTs, submitReviewApi, type CorrectionDraft } from "@/lib/review";
import { CorrectionForm } from "@/components/review/correction-form";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";

interface View {
  title: string;
  kind: string;
  version: number;
  round?: number;
  status: string;
  open: boolean;
  outputLink?: string;
  videoUrls?: string[];
  pdfUrl?: string;
  unitUrls?: (string | undefined)[];
  unitLabel?: string;
  superseded?: boolean;
  clientName: string;
  eventName?: string;
  eventDate?: string;
  clientComment?: string;
  roundLimitReached?: boolean;
  studio?: { name?: string; logo?: string; phone?: string };
}

const dFmt = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(+d)
    ? iso
    : d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
};

const PAGE = 24;
type Outcome = "no_correction" | "correction_required";

/** Lazy Cloudboard video tile: first frame loads only when scrolled into view so even 500 videos stay light. */
function Tile({
  url,
  n,
  count,
  onOpen,
}: {
  url: string;
  n: number;
  count: number;
  onOpen: () => void;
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
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      className={cn(
        "group overflow-hidden rounded-[20px] bg-[#FAF6F0] p-1.5 text-left transition duration-200 hover:-translate-y-0.5 hover:bg-white",
        count > 0
          ? "ring-2 ring-[#C48A5A] shadow-[0_14px_30px_-12px_rgba(196,138,90,0.3)]"
          : "border border-[#E7D6C1] hover:border-[#C48A5A]"
      )}
    >
      <div className="relative aspect-video overflow-hidden rounded-[14px] bg-[#1C0D06]">
        {seen && (
          <video
            src={`${url}#t=0.6`}
            preload="metadata"
            muted
            playsInline
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        )}
        <span className="absolute inset-0 grid place-items-center bg-[#140905]/20 transition group-hover:bg-[#140905]/35">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-[#6B4A3A] text-white shadow-md">
            <Play size={15} className="ml-0.5 fill-current" />
          </span>
        </span>
        <span className="absolute left-2 top-2 rounded-full bg-[#1C0D06]/88 px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
          Video {n}
        </span>
        {count > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-[#6B4A3A] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
            {count} note{count === 1 ? "" : "s"}
          </span>
        )}
      </div>
    </button>
  );
}

/** Frame-accurate Cloudboard video review modal: Pause → "Add Correction" captures exact timestamp + frame number. */
function ReviewPlayer({
  urls,
  index,
  setIndex,
  corrections,
  onAdd,
  onRemove,
  onClose,
}: {
  urls: string[];
  index: number;
  setIndex: (i: number) => void;
  corrections: CorrectionDraft[];
  onAdd: (c: CorrectionDraft) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const vref = React.useRef<HTMLVideoElement>(null);
  const fps = React.useRef(30);
  const [big, setBig] = React.useState(false);
  const [draft, setDraft] = React.useState<{ t: number; f: number } | null>(
    null
  );
  const mine = corrections.filter((k) => k.videoNo === index + 1);

  const trackFps = React.useCallback(() => {
    const v = vref.current as
      | (HTMLVideoElement & {
        requestVideoFrameCallback?: (
          cb: (
            n: number,
            m: { mediaTime: number; presentedFrames: number }
          ) => void
        ) => void;
      })
      | null;
    if (!v?.requestVideoFrameCallback) return;
    const deltas: number[] = [];
    let last: number | null = null;
    const COMMON = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60];
    const step = (
      _n: number,
      m: { mediaTime: number; presentedFrames: number }
    ) => {
      if (last !== null && m.mediaTime > last) deltas.push(m.mediaTime - last);
      last = m.mediaTime;
      if (deltas.length >= 12) {
        const d = [...deltas].sort((a, b) => a - b)[
          Math.floor(deltas.length / 2)
        ];
        const r = 1 / d;
        const snap = COMMON.reduce(
          (b, x) => (Math.abs(x - r) < Math.abs(b - r) ? x : b),
          COMMON[0]
        );
        if (Math.abs(snap - r) / snap < 0.06) fps.current = snap;
        return;
      }
      v.requestVideoFrameCallback!(step);
    };
    v.requestVideoFrameCallback(step);
  }, []);

  const capture = () => {
    const v = vref.current;
    if (!v) return;
    v.pause();
    setDraft({
      t: v.currentTime,
      f: Math.round(v.currentTime * fps.current),
    });
  };
  const jump = (t: number) => {
    const v = vref.current;
    if (!v) return;
    v.currentTime = t;
    v.pause();
  };
  React.useEffect(() => {
    setDraft(null);
  }, [index]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-[130] overflow-y-auto bg-[#140905]/88 backdrop-blur-sm",
        big ? "p-0" : "p-3 sm:p-6"
      )}
      onClick={onClose}
    >
      <div
        className={cn(
          "mx-auto overflow-hidden border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] shadow-2xl",
          big ? "min-h-full max-w-none rounded-none" : "max-w-4xl rounded-[30px]"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Player Header */}
        <div className="flex items-center gap-2 border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5 text-[#FAF6F0]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3 text-xs font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
            className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A] disabled:opacity-40"
            aria-label="Previous video"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="min-w-0 flex-1 text-center text-sm font-extrabold text-white">
            Video {index + 1}{" "}
            <span className="font-medium text-[#E7D6C1]">of {urls.length}</span>
          </div>
          <button
            type="button"
            disabled={index >= urls.length - 1}
            onClick={() => setIndex(index + 1)}
            className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A] disabled:opacity-40"
            aria-label="Next video"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            onClick={() => setBig((b) => !b)}
            className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A]"
            aria-label={big ? "Smaller" : "Bigger"}
          >
            {big ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          <video
            key={urls[index]}
            ref={vref}
            src={urls[index]}
            controls
            controlsList="nodownload"
            autoPlay
            playsInline
            onPlay={trackFps}
            className={cn(
              "w-full rounded-[22px] bg-black shadow-lg",
              big ? "max-h-[76vh]" : "aspect-video"
            )}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7D6C1] bg-white px-4 py-3">
            <span className="text-xs font-semibold text-[#6E5340]">
              Pause at the exact scene that needs a change, then click{" "}
              <b className="text-[#1C0D06]">Add Correction</b>.
            </span>
            <button
              type="button"
              onClick={capture}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white shadow-[0_8px_18px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30]"
            >
              <MessageSquarePlus size={14} /> Add Correction at This Moment
            </button>
          </div>

          {draft && (
            <CorrectionForm
              stamp={
                <>
                  Timestamp {fmtTs(draft.t)} · Frame {draft.f}
                </>
              }
              onCancel={() => setDraft(null)}
              onSave={(c) => {
                onAdd({
                  id: `c_${Date.now()}_${Math.random()
                    .toString(36)
                    .slice(2, 6)}`,
                  videoNo: index + 1,
                  timestamp: draft.t,
                  frame: draft.f,
                  ...c,
                });
                setDraft(null);
                toast("Correction added ✓", "ok");
              }}
            />
          )}

          {mine.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#E7D6C1] bg-white p-4">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                Your Corrections on Video {index + 1} ({mine.length})
              </div>
              {mine.map((k) => (
                <div
                  key={k.id}
                  className="flex items-start gap-2.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-2 text-xs text-[#1C0D06]"
                >
                  <button
                    type="button"
                    onClick={() => jump(k.timestamp ?? 0)}
                    className="shrink-0 rounded-full bg-[#1C0D06] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#FAF6F0]"
                  >
                    {fmtTs(k.timestamp)}
                  </button>
                  <span className="shrink-0 py-0.5 text-[11px] font-semibold text-[#6E5340]">
                    Frame {k.frame}
                  </span>
                  <span className="min-w-0 flex-1 font-semibold">
                    {k.text}
                    {k.audio && (
                      <audio
                        src={k.audio}
                        controls
                        className="mt-1 h-8 w-full max-w-[240px]"
                      />
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(k.id)}
                    className="grid h-6 w-6 place-items-center rounded-full text-[#6E5340] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                    aria-label="Remove"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Public Client Edited Video / Album Review Portal (Cloudboard 3-Color Studio Design). */
function ReviewInner() {
  const { token } = useParams<{ token: string }>();
  const [v, setV] = React.useState<View | null>(null);
  const [state, setState] = React.useState<"loading" | "ok" | "bad">("loading");
  const [page, setPage] = React.useState(0);
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<number | null>(null);
  const [fullPdf, setFullPdf] = React.useState(false);
  const [openSheet, setOpenSheet] = React.useState<number | null>(null);
  const [sheetNoInput, setSheetNoInput] = React.useState("");
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const [corr, setCorr] = React.useState<CorrectionDraft[]>([]);
  const [general, setGeneral] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{
    outcome: Outcome;
    at: string;
    n: number;
  } | null>(null);

  const load = React.useCallback(async () => {
    try {
      setV(await apiFetch<View>(`/public/review/${token}`));
      setState("ok");
    } catch {
      setState("bad");
    }
  }, [token]);
  React.useEffect(() => {
    void load();
  }, [load]);
  React.useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.appendChild(m);
    return () => {
      m.remove();
    };
  }, []);

  if (state === "loading")
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <div className="grid h-14 w-14 animate-pulse place-items-center rounded-2xl bg-[#1C0D06] text-[#C48A5A] shadow-lg">
          <Film size={24} />
        </div>
        <p className="mt-3 text-sm font-extrabold text-[#1C0D06]">
          Loading studio deliverable review…
        </p>
      </div>
    );

  if (state === "bad" || !v)
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-[30px] border border-[#E7D6C1] bg-white p-8 text-center shadow-[0_20px_50px_-18px_rgba(28,13,6,0.14)]">
          <div className="text-lg font-extrabold text-[#1C0D06]">
            Review Link Unavailable
          </div>
          <p className="mt-1.5 text-sm font-medium text-[#6E5340]">
            This review link is invalid or was replaced by a newer version.
            Please ask the studio for the latest link.
          </p>
        </div>
      </div>
    );

  const videos = v.videoUrls ?? [];
  const photos = (v.unitUrls ?? []).filter(Boolean) as string[];
  const hasVideos = videos.length > 0;
  const isAlbum = v.kind === "album" || !!v.pdfUrl;
  const pdfEmbedUrl = v.pdfUrl
    ? `${v.pdfUrl}${v.pdfUrl.includes("#") ? "&" : "#"}toolbar=0&navpanes=0&scrollbar=1`
    : undefined;
  const nums = videos
    .map((_, i) => i + 1)
    .filter((n) => !q.trim() || String(n).includes(q.trim()));
  const pages = Math.max(1, Math.ceil(nums.length / PAGE));
  const shown = nums.slice(page * PAGE, page * PAGE + PAGE);
  const countOf = (n: number) => corr.filter((k) => k.videoNo === n).length;
  const canSubmit =
    outcome === "no_correction" ||
    (outcome === "correction_required" && corr.length > 0);

  const submit = async () => {
    if (!outcome) return;
    setBusy(true);
    try {
      await submitReviewApi(
        token,
        outcome,
        outcome === "correction_required" ? corr : []
      );
      setDone({
        outcome,
        at: new Date().toISOString(),
        n: outcome === "correction_required" ? corr.length : 0,
      });
      setConfirm(false);
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not submit — please try again",
        "bad"
      );
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  const masthead = (
    <header className="border-b border-[#5C453A] bg-[#1C0D06] text-[#FAF6F0] shadow-[0_14px_34px_-18px_rgba(28,13,6,0.35)]">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <div className="flex items-center gap-3.5">
          {v.studio?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.studio.logo}
              alt=""
              className="h-11 w-11 rounded-2xl object-cover ring-2 ring-[#C48A5A]/50"
            />
          ) : (
            <span className="grid h-11 w-11 place-items-center rounded-2xl border border-[#C48A5A]/40 bg-[#6B4A3A]/18 text-[#C48A5A]">
              <Sparkles size={19} />
            </span>
          )}
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#C48A5A]">
              {isAlbum ? <BookOpen size={12} /> : <Film size={12} />}
              {v.studio?.name || "Studio Client Review"} ·{" "}
              {isAlbum ? "Wedding Album Proof" : "Deliverable Review"}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              {v.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <ThemeModeToggle variant="pill" onDarkHeader />
          <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-[#FAF6F0]">
            <User size={13} className="text-[#C48A5A]" /> {v.clientName}
          </span>
          {v.eventName && (
            <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-[#FAF6F0]">
              <CalendarDays size={13} className="text-[#C48A5A]" /> {v.eventName}
              {v.eventDate ? ` · ${dFmt(v.eventDate)}` : ""}
            </span>
          )}
          <span className="inline-flex h-8.5 items-center rounded-full bg-[#6B4A3A] px-3.5 font-extrabold text-white">
            Version {v.version}
            {(v.round ?? 1) > 1 ? ` · Round ${v.round}` : ""}
          </span>
        </div>
      </div>
    </header>
  );

  const statusCard = (
    icon: React.ReactNode,
    title: string,
    body: string
  ) => (
    <div className="min-h-screen">
      {masthead}
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="rounded-[30px] border border-[#E7D6C1] bg-white p-8 text-center shadow-[0_20px_50px_-18px_rgba(28,13,6,0.12)]">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#1C0D06] text-[#C48A5A]">
            {icon}
          </div>
          <div className="mt-4 text-lg font-extrabold text-[#1C0D06]">
            {title}
          </div>
          <p className="mt-1.5 text-sm font-medium text-[#6E5340]">{body}</p>
        </div>
      </div>
    </div>
  );

  if (v.superseded)
    return statusCard(
      <Clock size={26} />,
      "This review link has been replaced",
      "The studio shared a newer review link for the revised deliverable. Please open the latest link."
    );

  if (done || v.status === "done") {
    const nc = done ? done.outcome === "no_correction" : true;
    return statusCard(
      <CheckCircle2 size={28} />,
      nc ? "Thank you — Approved with No Corrections!" : "Corrections Submitted ✓",
      nc
        ? "The studio has been notified that your deliverable is approved. Final master files will be shared shortly."
        : `We received ${done?.n} correction(s) on ${dFmt(done?.at)}. Our editor will apply them and share a revised review link.`
    );
  }

  if (v.status === "changes" || v.status === "editing") {
    return statusCard(
      <Clock size={26} />,
      "Our Editor Is Working on Your Changes",
      "You will receive a fresh review link as soon as the revised version is ready."
    );
  }

  if (!v.open)
    return statusCard(
      <Clock size={26} />,
      "Not Open for Review Yet",
      "This deliverable version is currently being prepared by the studio."
    );

  const optBtn = (o: Outcome, title: string, sub: string) => {
    const active = outcome === o;
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={active}
        onClick={() => setOutcome(o)}
        className={cn(
          "flex items-start gap-3.5 rounded-[22px] border p-4.5 text-left transition-all",
          active
            ? "border-[#1C0D06] bg-[#1C0D06] text-[#FAF6F0] shadow-[0_14px_32px_-14px_rgba(28,13,6,0.4)]"
            : "border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] hover:border-[#C48A5A] hover:bg-white"
        )}
      >
        <span
          className={cn(
            "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border",
            active
              ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
              : "border-[#C8C2B4] bg-white"
          )}
        >
          {active && <Check size={13} strokeWidth={3} />}
        </span>
        <span>
          <span className="block text-sm font-extrabold">{title}</span>
          <span
            className={cn(
              "mt-0.5 block text-xs font-medium",
              active ? "text-[#E7D6C1]" : "text-[#6E5340]"
            )}
          >
            {sub}
          </span>
        </span>
      </button>
    );
  };

  return (
    <div className="min-h-screen pb-14">
      {masthead}

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-8">
        {hasVideos && (
          <section className="rounded-[30px] border border-[#E7D6C1] bg-white p-5 shadow-[0_18px_46px_-18px_rgba(28,13,6,0.1)] sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#1C0D06]">
                  {videos.length} Edited Video{videos.length === 1 ? "" : "s"}
                </h2>
                <p className="text-xs font-medium text-[#6E5340]">
                  Tap any video to watch full screen and add timestamped
                  corrections.
                </p>
              </div>
              {videos.length > PAGE && (
                <label className="relative">
                  <Search
                    size={13}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
                  />
                  <input
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Go to video #"
                    className="h-9 w-44 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] pl-9 pr-3.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A] focus:bg-white"
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {shown.map((n) => (
                <Tile
                  key={n}
                  url={videos[n - 1]}
                  n={n}
                  count={countOf(n)}
                  onOpen={() => setOpen(n - 1)}
                />
              ))}
            </div>

            {pages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3 text-xs font-bold">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                  className="rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-1.5 text-[#1C0D06] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[#6E5340]">
                  Page {page + 1} of {pages}
                </span>
                <button
                  type="button"
                  disabled={page >= pages - 1}
                  onClick={() => setPage(page + 1)}
                  className="rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-1.5 text-[#1C0D06] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}

        {pdfEmbedUrl && (
          <section className="rounded-[30px] border border-[#E7D6C1] bg-white p-5 shadow-[0_18px_46px_-18px_rgba(28,13,6,0.1)] sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-extrabold text-[#1C0D06]">
                <BookOpen size={16} className="text-[#C48A5A]" /> Wedding Album
                Proof PDF
              </span>
              <button
                type="button"
                onClick={() => setFullPdf(true)}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[#1C0D06] px-4 text-xs font-extrabold text-[#FAF6F0] transition hover:bg-[#2C180E]"
              >
                <Maximize2 size={13} /> Open Full Screen
              </button>
            </div>
            <iframe
              src={pdfEmbedUrl}
              title="Wedding Album PDF"
              className="h-[72vh] w-full rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0]"
            />
          </section>
        )}

        {photos.length > 0 && (
          <section className="rounded-[30px] border border-[#E7D6C1] bg-white p-5 shadow-[0_18px_46px_-18px_rgba(28,13,6,0.1)] sm:p-6">
            <div className="mb-3 text-sm font-extrabold text-[#1C0D06]">
              {photos.length} {(v.unitLabel ?? "sheet").toLowerCase()}
              {photos.length === 1 ? "" : "s"} — tap any to inspect full size
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {photos.map((u, idx) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setOpenSheet(idx)}
                  onContextMenu={(e) => e.preventDefault()}
                  className="group relative overflow-hidden rounded-[20px] border border-[#E7D6C1] bg-[#FAF6F0] p-1.5 text-left transition hover:border-[#C48A5A]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={u}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="aspect-square w-full select-none rounded-[14px] object-cover"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-[#1C0D06]/88 px-2 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                    {v.unitLabel ?? "Sheet"} {idx + 1}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {!hasVideos && !photos.length && !v.pdfUrl && v.outputLink && (
          <a
            href={v.outputLink}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 rounded-[26px] bg-[#1C0D06] px-6 py-5 text-sm font-extrabold text-[#FAF6F0] shadow-md transition hover:bg-[#2C180E]"
          >
            <ExternalLink size={16} className="text-[#C48A5A]" /> Open Your{" "}
            {v.title}
          </a>
        )}

        {/* Review Decision & Corrections Card */}
        <section className="space-y-4 rounded-[30px] border border-[#E7D6C1] bg-white p-5 shadow-[0_20px_50px_-18px_rgba(28,13,6,0.12)] sm:p-7">
          <div>
            <h2 className="text-lg font-extrabold text-[#1C0D06]">
              Submit Your Review Decision
            </h2>
            <p className="text-xs font-medium text-[#6E5340]">
              Select an option below, then click &ldquo;Submit Review&rdquo;.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            {optBtn(
              "no_correction",
              "Approve — No Correction Needed",
              "Everything looks great and is ready for final delivery."
            )}
            {optBtn(
              "correction_required",
              "Correction Required",
              hasVideos
                ? "I need edits — I will add timestamped text or voice notes."
                : "I need edits — I will add my correction notes below."
            )}
          </div>

          {outcome === "correction_required" && (
            <div className="space-y-3 pt-1">
              {!hasVideos && !general && (
                <button
                  type="button"
                  onClick={() => setGeneral(true)}
                  className="inline-flex h-9.5 items-center gap-1.5 rounded-full bg-[#1C0D06] px-4 text-xs font-extrabold text-[#FAF6F0]"
                >
                  <MessageSquarePlus size={14} className="text-[#C48A5A]" />{" "}
                  {isAlbum ? "Add Page / Album Correction" : "Add Correction Note"}
                </button>
              )}
              {general && (
                <div className="space-y-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
                  {isAlbum && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs font-extrabold text-[#1C0D06]">
                        Page / Sheet # (optional):
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={sheetNoInput}
                        onChange={(e) => setSheetNoInput(e.target.value)}
                        placeholder="e.g. 4 (leave blank for general)"
                        className="h-9 w-56 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                      />
                    </div>
                  )}
                  <CorrectionForm
                    stamp={
                      isAlbum && Number(sheetNoInput) > 0
                        ? `Page / Sheet ${Math.floor(Number(sheetNoInput))}`
                        : undefined
                    }
                    onCancel={() => {
                      setGeneral(false);
                      setSheetNoInput("");
                    }}
                    onSave={(c) => {
                      const pageNum =
                        isAlbum && Number(sheetNoInput) > 0
                          ? Math.floor(Number(sheetNoInput))
                          : 0;
                      setCorr((l) => [
                        ...l,
                        { id: `c_${Date.now()}`, videoNo: pageNum, ...c },
                      ]);
                      setGeneral(false);
                      setSheetNoInput("");
                    }}
                  />
                </div>
              )}
              {hasVideos && corr.length === 0 && (
                <p className="rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-semibold text-[#1C0D06]">
                  Open any video above, pause at the exact scene that needs a
                  change, and click <b>&ldquo;Add Correction at This Moment&rdquo;</b>.
                </p>
              )}
              {corr.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-4">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                    Corrections Ready to Submit ({corr.length})
                  </div>
                  {[...corr]
                    .sort(
                      (a, b) =>
                        a.videoNo - b.videoNo ||
                        (a.timestamp ?? 0) - (b.timestamp ?? 0)
                    )
                    .map((k) => (
                      <div
                        key={k.id}
                        className="flex items-start gap-2.5 rounded-xl border border-[#E7D6C1] bg-white px-3.5 py-2.5 text-xs text-[#1C0D06]"
                      >
                        {hasVideos && k.videoNo > 0 ? (
                          <button
                            type="button"
                            onClick={() => setOpen(k.videoNo - 1)}
                            className="shrink-0 rounded-full bg-[#1C0D06] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#FAF6F0]"
                          >
                            Video {k.videoNo} · {fmtTs(k.timestamp)}
                          </button>
                        ) : k.videoNo > 0 ? (
                          <span className="shrink-0 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-extrabold text-[#FAF6F0]">
                            Page / Sheet {k.videoNo}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-extrabold text-[#FAF6F0]">
                            {isAlbum ? "Album Note" : "General"}
                          </span>
                        )}
                        {k.frame !== undefined && (
                          <span className="shrink-0 py-0.5 text-[11px] font-semibold text-[#6E5340]">
                            Frame {k.frame}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 font-semibold">
                          {k.text}
                          {k.audio && (
                            <span className="mt-1 flex items-center gap-1.5 text-xs text-[#6E5340]">
                              <Mic size={12} className="text-[#C48A5A]" /> Voice
                              note{" "}
                              <audio src={k.audio} controls className="h-8" />
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCorr((l) => l.filter((x) => x.id !== k.id))
                          }
                          className="grid h-6 w-6 place-items-center rounded-full text-[#6E5340] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                          aria-label="Remove"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {outcome === "no_correction" && corr.length > 0 && (
            <p className="rounded-xl border border-[#C48A5A] bg-[#E7D6C1] px-3.5 py-2 text-xs font-bold text-[#1C0D06]">
              Note: Your {corr.length} added correction(s) will not be sent when
              &ldquo;Approve — No Correction Needed&rdquo; is selected.
            </p>
          )}

          <button
            type="button"
            disabled={!canSubmit || busy}
            onClick={() => setConfirm(true)}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#6B4A3A] px-6 text-sm font-extrabold text-white shadow-[0_12px_28px_-6px_rgba(196,138,90,0.55)] transition hover:bg-[#5B3E30] disabled:opacity-45"
          >
            <CheckCircle2 size={16} /> Submit Review to Studio
          </button>

          {outcome === "correction_required" && corr.length === 0 && (
            <p className="text-center text-xs font-medium text-[#6E5340]">
              Add at least one correction note to submit.
            </p>
          )}
        </section>
      </main>

      {open !== null && (
        <ReviewPlayer
          urls={videos}
          index={open}
          setIndex={setOpen}
          corrections={corr}
          onAdd={(c) => setCorr((l) => [...l, c])}
          onRemove={(id) => setCorr((l) => l.filter((x) => x.id !== id))}
          onClose={() => setOpen(null)}
        />
      )}

      {fullPdf && pdfEmbedUrl && (
        <div className="fixed inset-0 z-[135] flex flex-col bg-[#140905] text-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5C453A] bg-[#1C0D06] px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => setFullPdf(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <div className="min-w-0 flex-1 truncate text-center text-sm font-extrabold text-white">
              {v.title} · Wedding Album Proof
            </div>
            <button
              type="button"
              onClick={() => {
                setFullPdf(false);
                setOutcome("correction_required");
                setGeneral(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white shadow-xs hover:brightness-110"
            >
              <MessageSquarePlus size={14} /> Add Page Correction
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2 sm:p-4">
            <iframe
              src={pdfEmbedUrl}
              title="Wedding Album Full Screen"
              className="h-full w-full rounded-2xl bg-white"
            />
          </div>
        </div>
      )}

      {openSheet !== null && photos[openSheet] && (
        <div
          className="fixed inset-0 z-[135] flex flex-col bg-[#140905]/92 p-3 text-white backdrop-blur-sm sm:p-6"
          onClick={() => setOpenSheet(null)}
        >
          <div
            className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-[#5C453A] bg-[#1C0D06] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[#5C453A] px-4 py-3 sm:px-6">
              <button
                type="button"
                onClick={() => setOpenSheet(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                disabled={openSheet === 0}
                onClick={() => setOpenSheet(openSheet - 1)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A] disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="min-w-0 flex-1 text-center text-sm font-extrabold text-white">
                {v.unitLabel ?? "Sheet"} {openSheet + 1} of {photos.length}
              </div>
              <button
                type="button"
                disabled={openSheet >= photos.length - 1}
                onClick={() => setOpenSheet(openSheet + 1)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A] disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const num = openSheet + 1;
                  setOpenSheet(null);
                  setOutcome("correction_required");
                  setSheetNoInput(String(num));
                  setGeneral(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-3.5 text-xs font-extrabold text-white hover:brightness-110"
              >
                <MessageSquarePlus size={14} /> Add Note
              </button>
            </div>
            <div
              className="grid min-h-0 flex-1 place-items-center bg-black p-3"
              onContextMenu={(e) => e.preventDefault()}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photos[openSheet]}
                alt=""
                draggable={false}
                className="max-h-full max-w-full select-none object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {confirm && (
        <div
          className="fixed inset-0 z-[140] grid place-items-center bg-[#140905]/80 p-4 backdrop-blur-sm"
          onClick={() => !busy && setConfirm(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-[28px] border border-[#E7D6C1] bg-[#FAF6F0] text-center text-[#1C0D06] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1C0D06] px-6 py-4 text-base font-extrabold text-[#FAF6F0]">
              Submit Your Review?
            </div>
            <div className="space-y-4 p-6">
              <p className="text-xs font-semibold text-[#6E5340]">
                {outcome === "no_correction"
                  ? "You are confirming that this deliverable is approved with no corrections."
                  : `You are sending ${corr.length} correction(s) to the studio editor.`}{" "}
                This locks the current review round.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                  className="h-10 flex-1 rounded-full border border-[#E7D6C1] bg-white text-xs font-bold text-[#1C0D06]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submit()}
                  className="h-10 flex-1 rounded-full bg-[#6B4A3A] text-xs font-extrabold text-white shadow-md hover:bg-[#5B3E30] disabled:opacity-50"
                >
                  {busy ? "Submitting…" : "Yes, Submit"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReviewPage() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#1C0D06]">
      <ReviewInner />
    </div>
  );
}
