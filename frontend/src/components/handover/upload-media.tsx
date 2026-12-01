"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Video,
  X,
} from "lucide-react";
import type { Handover } from "@/lib/types";
import {
  getHandoverFileUrls,
  type HandoverViewFile,
  type HandoverViewScreenshot,
} from "@/lib/uploads";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";

export const fmtSize = (b = 0) =>
  b >= 1024 ** 3
    ? `${(b / 1024 ** 3).toFixed(2)} GB`
    : b >= 1024 ** 2
      ? `${(b / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(0, Math.round(b / 1024))} KB`;

export const whenLabel = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(+d)
    ? iso.slice(0, 10)
    : d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
};

export const uploadLabel = (n: number) =>
  n === 1
    ? "1st upload"
    : n === 2
      ? "2nd upload"
      : n === 3
        ? "3rd upload"
        : `${n}th upload`;

export interface UploadSessionInfo {
  n: number;
  at?: string;
  by?: string;
  photos: number;
  videos: number;
  bytes: number;
  reason?: string;
}

/** One "upload" = the Nth time the crew member uploaded for this event (file.batchNumber). Built from the handover record alone. */
export function uploadSessionsOf(
  files: {
    type: string;
    batchNumber?: number;
    uploadedAt?: string;
    uploadedBy?: string;
    sizeBytes?: number;
    status?: string;
    uploadReason?: string;
  }[],
  fallbackBy?: string
): UploadSessionInfo[] {
  const media = files.filter(
    (f) => (f.type === "photo" || f.type === "video") && f.status !== "deleted"
  );
  const nums = [...new Set(media.map((f) => f.batchNumber ?? 1))].sort(
    (a, b) => a - b
  );
  return nums.map((n) => {
    const fs = media.filter((f) => (f.batchNumber ?? 1) === n);
    const first = [...fs].sort((a, b) =>
      (a.uploadedAt ?? "").localeCompare(b.uploadedAt ?? "")
    )[0];
    return {
      n,
      at: first?.uploadedAt,
      by: first?.uploadedBy || fallbackBy,
      reason: fs.map((f) => f.uploadReason).find(Boolean),
      photos: fs.filter((f) => f.type === "photo").length,
      videos: fs.filter((f) => f.type === "video").length,
      bytes: fs.reduce((a, f) => a + (f.sizeBytes ?? 0), 0),
    };
  });
}

type Loaded = {
  files: HandoverViewFile[];
  screenshots: HandoverViewScreenshot[];
  proof?: {
    key?: string;
    name: string;
    url: string;
    downloadUrl?: string;
    driveUrl?: string;
  };
  folder?: string;
};

const cache = new Map<string, { at: number; p: Promise<Loaded> }>();

export function invalidateHandoverMediaCache(handoverId?: string) {
  if (handoverId) cache.delete(handoverId);
  else cache.clear();
}

function loadAll(h: Handover): Promise<Loaded> {
  const hit = cache.get(h.id);
  if (hit && Date.now() - hit.at < 15_000) return hit.p;
  const p = (async () => {
    const role = useStore.getState().session.role;
    if (role !== "crew") {
      await api.ensureAdminSession().catch(() => false);
    }
    const all: HandoverViewFile[] = [];
    let screenshots: HandoverViewScreenshot[] = [];
    let proof: Loaded["proof"];
    let total = Infinity;
    let folder: string | undefined;
    while (all.length < total && all.length < 5000) {
      const r = await getHandoverFileUrls(
        h.id,
        false,
        { offset: all.length, limit: 200 },
        { memberId: h.memberId, projectId: h.projectId, eventId: h.eventId }
      );
      folder = r.driveFolderUrl || folder;
      if (r.screenshots?.length) screenshots = r.screenshots;
      if (r.proof) proof = r.proof;
      total = r.total;
      if (r.files.length === 0) break;
      all.push(...r.files);
    }
    const seen = new Set<string>();
    return {
      files: all.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true))),
      screenshots,
      proof,
      folder,
    };
  })();
  cache.set(h.id, { at: Date.now(), p });
  p.catch(() => cache.delete(h.id));
  return p;
}

/** Loads every file + proof screenshots (with signed view/download links) of a handover once; photos + videos + proof panels share it. */
export function useHandoverMedia(h: Handover | null | undefined) {
  const [state, set] = React.useState<{
    files: HandoverViewFile[];
    screenshots: HandoverViewScreenshot[];
    proof?: Loaded["proof"];
    folder?: string;
    loading: boolean;
    err: string;
  }>({ files: [], screenshots: [], loading: false, err: "" });
  const id = h?.id;
  const count =
    (h?.files?.length ?? 0) +
    (h?.screenshots?.length ?? 0) +
    (h?.proofKey ? 1 : 0);
  const resetAt = h?.resetAt ?? "";
  const hRef = React.useRef(h);
  hRef.current = h;
  React.useEffect(() => {
    const cur = hRef.current;
    if (!cur) {
      set({ files: [], screenshots: [], loading: false, err: "" });
      return;
    }
    if (
      resetAt &&
      count === 0 &&
      (cur.photos ?? 0) === 0 &&
      (cur.videos ?? 0) === 0
    ) {
      cache.delete(cur.id);
      set({
        files: [],
        screenshots: [],
        proof: undefined,
        folder: cur.driveFolderUrl,
        loading: false,
        err: "",
      });
      return;
    }
    let dead = false;
    set((s) => ({ ...s, loading: true, err: "" }));
    loadAll(cur)
      .then((r) => {
        if (!dead)
          set({
            files: r.files,
            screenshots: r.screenshots,
            proof: r.proof,
            folder: r.folder,
            loading: false,
            err: "",
          });
      })
      .catch((e) => {
        if (!dead) {
          set({
            files: [],
            screenshots: [],
            loading: false,
            err:
              e instanceof Error
                ? /not yours|forbidden|401|403/i.test(e.message)
                  ? "Owner / Admin session sync aagudhu — page refresh panni try pannunga."
                  : e.message
                : "Could not load files",
          });
        }
      });
    return () => {
      dead = true;
    };
  }, [id, count, resetAt]);
  return state;
}

function usePortalMount() {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

/** Photos as a full-photo grid, videos as playable cards, proof screenshots as full cards. `batch` filters to one upload ("all" = everything). */
export function UploadMediaGrid({
  kind,
  files,
  screenshots = [],
  proof,
  batch,
  onResetBatch,
  loading,
  err,
  full,
}: {
  kind: "photo" | "video" | "screenshot";
  files: HandoverViewFile[];
  screenshots?: HandoverViewScreenshot[];
  proof?: {
    key?: string;
    name: string;
    url: string;
    downloadUrl?: string;
    driveUrl?: string;
  };
  batch: "all" | number;
  onResetBatch?: () => void;
  loading?: boolean;
  err?: string;
  full?: boolean;
}) {
  const mounted = usePortalMount();
  const proofItems: HandoverViewFile[] = React.useMemo(() => {
    if (kind !== "screenshot") return [];
    const list: HandoverViewFile[] = screenshots.map((sc) => ({
      key: sc.key,
      fileName: sc.fileName,
      type: "screenshot",
      sizeBytes: sc.sizeBytes,
      uploadedAt: sc.uploadedAt,
      uploadedBy: sc.uploadedBy,
      status:
        sc.status === "approved"
          ? "approved"
          : sc.status === "rejected"
            ? "rejected"
            : "active",
      rejectedReason: sc.rejectedReason,
      url: sc.url,
      downloadUrl: sc.downloadUrl,
      driveUrl: sc.driveUrl,
      batchNumber: 1,
    }));
    if (proof?.url && !list.some((x) => x.key === proof.key)) {
      list.push({
        key: proof.key || "proof",
        fileName: proof.name || "proof-screenshot.png",
        type: "screenshot",
        url: proof.url,
        downloadUrl: proof.downloadUrl,
        driveUrl: proof.driveUrl,
        batchNumber: 1,
      });
    }
    return list;
  }, [kind, screenshots, proof]);

  const totalOfKind =
    kind === "screenshot"
      ? proofItems.length
      : files.filter((f) => f.type === kind && f.status !== "deleted").length;

  const list =
    kind === "screenshot"
      ? proofItems
      : files.filter(
        (f) =>
          f.type === kind &&
          f.status !== "deleted" &&
          (batch === "all" || (f.batchNumber ?? 1) === batch)
      );

  const [open, setOpen] = React.useState<number | null>(null);
  React.useEffect(() => {
    setOpen(null);
  }, [kind, batch]);

  React.useEffect(() => {
    if (open === null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight")
        setOpen((i) => (i === null ? i : Math.min(list.length - 1, i + 1)));
      if (e.key === "ArrowLeft")
        setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, list.length]);

  const src = (f: HandoverViewFile) => f.url || f.downloadUrl || "";

  if (loading && list.length === 0) {
    return (
      <div className="omni-well flex items-center justify-center gap-2.5 rounded-[22px] p-10 text-xs font-semibold text-[var(--ink)]">
        <Loader2 size={16} className="animate-spin text-violet-600 dark:text-violet-400" />
        <span>
          Loading{" "}
          {kind === "screenshot" ? "proof screenshots" : `${kind}s`}…
        </span>
      </div>
    );
  }

  if (err && list.length === 0) {
    return (
      <div className="omni-card rounded-[22px] border border-rose-300/60 p-6 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:text-rose-300">
        {err}
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <div className="omni-well flex flex-col items-center justify-center gap-3 rounded-[24px] border border-dashed border-[var(--line)] px-6 py-14 text-center">
        <span className="omni-card grid h-12 w-12 place-items-center rounded-2xl text-[var(--ink)]">
          {kind === "video" ? <Video size={20} /> : <ImageIcon size={20} />}
        </span>
        <div className="space-y-1">
          <div className="text-sm font-bold text-[var(--ink)]">
            {kind === "screenshot"
              ? "No proof screenshot uploaded yet"
              : batch === "all"
                ? `No ${kind}s uploaded yet`
                : `No ${kind === "photo" ? "photos" : "videos"} in ${uploadLabel(batch)}`}
          </div>
          {batch !== "all" && totalOfKind > 0 && (
            <p className="text-xs font-medium text-[var(--muted)]">
              {totalOfKind} {kind}
              {totalOfKind === 1 ? "" : "s"} in other uploads.
            </p>
          )}
        </div>
        {batch !== "all" && onResetBatch && (
          <button
            type="button"
            onClick={onResetBatch}
            className="omni-btn-dark mt-1 inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition"
          >
            <RotateCcw size={13} /> Show All Uploads ({totalOfKind})
          </button>
        )}
      </div>
    );
  }

  const lightbox =
    mounted && open !== null && list[open]
      ? createPortal(
        <div
          className="fixed inset-0 z-[140] flex flex-col bg-[#0B0D12]/95 text-white backdrop-blur-xl"
          onClick={() => setOpen(null)}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#111318]/95 px-4 py-3.5 sm:px-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-full bg-violet-500/20 px-3 py-1 font-mono text-xs font-bold text-violet-200 ring-1 ring-violet-400/30">
                {open + 1} / {list.length}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-white">
                  {list[open].fileName}
                </div>
                <div className="truncate text-[11px] font-medium text-white/60">
                  {kind !== "screenshot"
                    ? `${uploadLabel(list[open].batchNumber ?? 1)} · `
                    : ""}
                  {list[open].sizeBytes
                    ? fmtSize(list[open].sizeBytes)
                    : "Google Drive"}
                  {list[open].uploadedAt
                    ? ` · ${whenLabel(list[open].uploadedAt)}`
                    : ""}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {list[open].driveUrl && (
                <a
                  href={list[open].driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white hover:text-[#111318]"
                >
                  <ExternalLink size={13} /> Drive
                </a>
              )}
              {list[open].downloadUrl && (
                <a
                  href={list[open].downloadUrl}
                  download={list[open].fileName}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#111318] transition hover:bg-white/90"
                >
                  <Download size={13} /> Download
                </a>
              )}
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white hover:text-[#111318]"
                onClick={() => setOpen(null)}
                aria-label="Close preview"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8">
            {open > 0 && (
              <button
                type="button"
                className="absolute left-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#151925]/90 text-white shadow-lg transition hover:bg-white hover:text-[#111318] sm:left-6"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(open - 1);
                }}
                aria-label="Previous file"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            <div
              className="max-h-full max-w-6xl"
              onClick={(e) => e.stopPropagation()}
            >
              {kind === "video" ? (
                <video
                  src={src(list[open])}
                  controls
                  autoPlay
                  className="max-h-[82vh] max-w-full rounded-2xl bg-black shadow-2xl"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={src(list[open])}
                  alt={list[open].fileName}
                  className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl"
                />
              )}
            </div>

            {open < list.length - 1 && (
              <button
                type="button"
                className="absolute right-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#151925]/90 text-white shadow-lg transition hover:bg-white hover:text-[#111318] sm:right-6"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(open + 1);
                }}
                aria-label="Next file"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>
        </div>,
        document.body
      )
      : null;

  return (
    <div className="space-y-4">
      {kind === "photo" || kind === "screenshot" ? (
        <div
          className={cn(
            "grid gap-4",
            kind === "screenshot"
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              : full
                ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
                : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
          )}
        >
          {list.map((f, i) => (
            <div
              key={`${f.key}-${i}`}
              className="omni-card group overflow-hidden rounded-[22px] p-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-18px_rgba(17,19,24,0.28)]"
            >
              <button
                type="button"
                onClick={() => setOpen(i)}
                title={`Full size — ${f.fileName}`}
                className="relative block w-full overflow-hidden rounded-[16px] bg-[#111318]"
              >
                <div
                  className={cn(
                    "flex w-full items-center justify-center",
                    kind === "screenshot"
                      ? "max-h-[320px] min-h-[210px]"
                      : "aspect-[4/3]"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src(f)}
                    alt={f.fileName}
                    loading="lazy"
                    onError={(e) => {
                      const el = e.currentTarget;
                      if (
                        !el.dataset.fb &&
                        f.downloadUrl &&
                        el.src !== f.downloadUrl
                      ) {
                        el.dataset.fb = "1";
                        el.src = f.downloadUrl;
                      }
                    }}
                    className={cn(
                      "h-full w-full transition duration-300 group-hover:scale-[1.03]",
                      kind === "screenshot" ? "object-contain" : "object-cover"
                    )}
                  />
                </div>
                <span className="absolute left-2.5 top-2.5 rounded-full bg-[#111318]/80 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                  {kind === "screenshot"
                    ? "Proof"
                    : uploadLabel(f.batchNumber ?? 1).replace(" upload", "")}
                </span>
                {f.status === "approved" && (
                  <span className="omni-tag-mint absolute right-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs">
                    ✓ Approved
                  </span>
                )}
                {f.status === "rejected" && (
                  <span className="omni-tag-orchid absolute right-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                    ✕ Rejected
                  </span>
                )}
                <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#111318]/90 px-3 py-1 text-[10px] font-bold text-white opacity-0 shadow-md backdrop-blur-md transition group-hover:opacity-100">
                  <Maximize2 size={11} /> View
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 px-1.5 pb-1 pt-2.5 text-xs">
                <div className="min-w-0">
                  <div
                    className="truncate font-bold text-[var(--ink)]"
                    title={f.fileName}
                  >
                    {f.fileName}
                  </div>
                  <div className="truncate text-[10.5px] font-medium text-[var(--muted)] tabular-nums">
                    {f.sizeBytes ? fmtSize(f.sizeBytes) : "Google Drive"}
                    {f.uploadedAt ? ` · ${whenLabel(f.uploadedAt)}` : ""}
                  </div>
                </div>
                {f.downloadUrl && (
                  <a
                    href={f.downloadUrl}
                    download={f.fileName}
                    onClick={(e) => e.stopPropagation()}
                    title={`Download ${f.fileName}`}
                    className="omni-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink)] transition hover:bg-[#111318] hover:text-white"
                  >
                    <Download size={13} />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
            full && "xl:grid-cols-4"
          )}
        >
          {list.map((f, i) => (
            <div
              key={`${f.key}-${i}`}
              className="omni-card group overflow-hidden rounded-[22px] p-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-18px_rgba(17,19,24,0.28)]"
            >
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="relative block aspect-video w-full overflow-hidden rounded-[16px] bg-[#111318] text-left"
              >
                <video
                  src={src(f) ? `${src(f)}#t=0.5` : undefined}
                  preload="metadata"
                  muted
                  playsInline
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute left-2.5 top-2.5 rounded-full bg-[#111318]/80 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                  {uploadLabel(f.batchNumber ?? 1).replace(" upload", "")}
                </span>
                <span className="absolute inset-0 grid place-items-center bg-[#0B0D12]/20 transition group-hover:bg-[#0B0D12]/35">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-[#111318]/85 text-white ring-1 ring-white/25 shadow-[0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-md transition duration-200 group-hover:scale-105 group-hover:bg-violet-600">
                    <Play size={18} className="ml-0.5 fill-current" />
                  </span>
                </span>
              </button>
              <div className="flex items-center justify-between gap-2 px-1.5 pb-1 pt-2.5">
                <div className="min-w-0">
                  <div
                    className="truncate text-xs font-bold text-[var(--ink)]"
                    title={f.fileName}
                  >
                    {f.fileName}
                  </div>
                  <div className="truncate text-[10.5px] font-medium text-[var(--muted)] tabular-nums">
                    {uploadLabel(f.batchNumber ?? 1)} · {fmtSize(f.sizeBytes)} ·{" "}
                    {whenLabel(f.uploadedAt)}
                  </div>
                </div>
                {f.downloadUrl && (
                  <a
                    href={f.downloadUrl}
                    download={f.fileName}
                    onClick={(e) => e.stopPropagation()}
                    title={`Download ${f.fileName}`}
                    className="omni-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink)] transition hover:bg-[#111318] hover:text-white"
                  >
                    <Download size={13} />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="omni-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-[11px] font-semibold text-[var(--ink)] tabular-nums">
        <span>
          {list.length}{" "}
          {kind === "photo"
            ? "photo(s)"
            : kind === "video"
              ? "video(s)"
              : "proof screenshot(s)"}
          {kind !== "screenshot"
            ? ` · ${fmtSize(list.reduce((a, f) => a + (f.sizeBytes ?? 0), 0))}`
            : ""}
        </span>
      </div>

      {lightbox}
    </div>
  );
}

/** Converted Low-Res files as a thumbnail grid (admin view): shows client ✓ selected and ★ priority marks. */
export function LowResThumbGrid({
  files,
  full,
}: {
  full?: boolean;
  files: {
    id: string;
    thumbUrl?: string;
    previewUrl?: string;
    convertedFileName?: string;
    originalFileName: string;
    mediaType?: "photo" | "video";
    clientSelected?: boolean;
    clientFavorite?: boolean;
    clientComment?: string;
  }[];
}) {
  const mounted = usePortalMount();
  const [open, setOpen] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight")
        setOpen((i) => (i === null ? i : Math.min(files.length - 1, i + 1)));
      if (e.key === "ArrowLeft")
        setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, files.length]);

  if (files.length === 0) {
    return (
      <div className="omni-well rounded-[24px] border border-dashed border-[var(--line)] p-10 text-center text-xs font-semibold text-[var(--muted)]">
        Low-Res files innum illa — “Convert Low-Res” click pannunga.
      </div>
    );
  }
  const f = open !== null ? files[open] : null;
  const lightbox =
    mounted && f
      ? createPortal(
        <div
          className="fixed inset-0 z-[140] flex flex-col bg-[#0B0D12]/95 text-white backdrop-blur-xl"
          onClick={() => setOpen(null)}
        >
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#111318]/95 px-5 py-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 font-mono text-xs font-bold text-violet-200 ring-1 ring-violet-400/30">
                {(open ?? 0) + 1} / {files.length}
              </span>
              <span className="truncate text-sm font-bold text-white">
                {f.convertedFileName || f.originalFileName}
              </span>
              {f.clientSelected && (
                <span className="omni-tag-mint rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                  ✓ Client Selected
                </span>
              )}
              {f.clientFavorite && (
                <span className="omni-tag-amber inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                  <Star size={10} className="fill-current" /> Priority
                </span>
              )}
            </div>
            <button
              type="button"
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white hover:text-[#111318]"
              onClick={() => setOpen(null)}
            >
              <X size={18} />
            </button>
          </div>

          <div
            className="relative flex flex-1 items-center justify-center p-4 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            {(open ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setOpen((i) => Math.max(0, (i ?? 1) - 1))}
                className="absolute left-4 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#151925]/90 text-white hover:bg-white hover:text-[#111318]"
              >
                <ChevronLeft size={24} />
              </button>
            )}
            {f.mediaType === "video" && f.previewUrl ? (
              <video
                src={f.previewUrl}
                controls
                autoPlay
                className="max-h-[82vh] max-w-full rounded-2xl bg-black shadow-2xl"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={f.previewUrl || f.thumbUrl}
                alt={f.originalFileName}
                className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl"
              />
            )}
            {(open ?? 0) < files.length - 1 && (
              <button
                type="button"
                onClick={() =>
                  setOpen((i) => Math.min(files.length - 1, (i ?? 0) + 1))
                }
                className="absolute right-4 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#151925]/90 text-white hover:bg-white hover:text-[#111318]"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          {f.clientComment && (
            <div
              className="border-t border-white/10 bg-[#111318] px-5 py-2.5 text-center text-xs font-semibold text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <MessageSquare size={12} className="mr-1.5 inline text-violet-400" />
              Client note: “{f.clientComment}”
            </div>
          )}
        </div>,
        document.body
      )
      : null;

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4",
          full ? "xl:grid-cols-5" : "max-h-[640px] overflow-y-auto"
        )}
      >
        {files.map((x, i) => (
          <div
            key={x.id}
            className={cn(
              "omni-card group overflow-hidden rounded-[22px] p-2.5 transition-all duration-200 hover:-translate-y-0.5",
              x.clientFavorite
                ? "ring-2 ring-amber-400"
                : x.clientSelected
                  ? "ring-2 ring-violet-500"
                  : ""
            )}
          >
            <button
              type="button"
              onClick={() => setOpen(i)}
              title={x.convertedFileName || x.originalFileName}
              className="relative block aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-[#111318]"
            >
              {x.mediaType === "video" && x.previewUrl ? (
                <>
                  <video
                    src={`${x.previewUrl}#t=0.5`}
                    preload="metadata"
                    muted
                    playsInline
                    className="h-full w-full bg-black object-cover"
                  />
                  <span className="absolute inset-0 grid place-items-center bg-[#0B0D12]/25">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-[#111318]/85 text-white ring-1 ring-white/25 shadow-lg backdrop-blur-md">
                      <Play size={17} className="ml-0.5 fill-current" />
                    </span>
                  </span>
                </>
              ) : x.thumbUrl || x.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={x.thumbUrl || x.previewUrl}
                  alt={x.originalFileName}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              ) : (
                <span className="grid h-full w-full place-items-center text-xs font-bold text-white/60">
                  {x.mediaType === "video" ? "Video" : "Photo"}
                </span>
              )}
              <span className="absolute left-2 top-2 flex flex-wrap gap-1">
                {x.clientSelected && (
                  <span className="omni-tag-mint rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs">
                    ✓ Selected
                  </span>
                )}
                {x.clientFavorite && (
                  <span className="omni-tag-amber inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs">
                    <Star size={9} className="fill-current" /> Priority
                  </span>
                )}
              </span>
            </button>
            <div className="px-1.5 pb-1 pt-2">
              <div
                className="truncate text-xs font-bold text-[var(--ink)]"
                title={x.originalFileName}
              >
                {x.originalFileName}
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10.5px] font-medium text-[var(--muted)]">
                <span>Low-Res Copy</span>
                {x.clientComment && (
                  <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400">
                    <MessageSquare size={10} /> Note
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {lightbox}
    </div>
  );
}

type GalleryLowRes = {
  id: string;
  thumbUrl?: string;
  previewUrl?: string;
  convertedFileName?: string;
  originalFileName: string;
  mediaType?: "photo" | "video";
  clientSelected?: boolean;
  clientFavorite?: boolean;
  clientComment?: string;
};

/** Full-screen Cloudboard Studio Gallery (Portaled to document.body so it never clips inside parent cards!). */
export function FullGalleryModal({
  open,
  kind,
  onKind,
  onClose,
  files,
  screenshots,
  proof,
  loading,
  err,
  batch,
  onBatch,
  title,
  onOpenDrive,
  onDownloadFolder,
  downloading,
  lowResPhotos = [],
  lowResVideos = [],
}: {
  lowResPhotos?: GalleryLowRes[];
  lowResVideos?: GalleryLowRes[];
  open: boolean;
  kind: "photo" | "video" | "screenshot" | "lowres_photo" | "lowres_video";
  onKind: (
    k: "photo" | "video" | "screenshot" | "lowres_photo" | "lowres_video"
  ) => void;
  onClose: () => void;
  files: HandoverViewFile[];
  screenshots?: HandoverViewScreenshot[];
  proof?: {
    key?: string;
    name: string;
    url: string;
    downloadUrl?: string;
    driveUrl?: string;
  };
  loading?: boolean;
  err?: string;
  batch: "all" | number;
  onBatch: (b: "all" | number) => void;
  title?: string;
  onOpenDrive?: () => void;
  onDownloadFolder?: (cat: "photo" | "video" | "screenshot") => void;
  downloading?: boolean;
}) {
  const mounted = usePortalMount();

  React.useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onEsc);
    };
  }, [open, onClose]);

  const live = React.useMemo(
    () => files.filter((f) => f.status !== "deleted"),
    [files]
  );

  // Auto-reset `batch` to "all" if switching to Photos/Videos when the selected upload batch has 0 items of that type
  React.useEffect(() => {
    if (!open) return;
    if ((kind === "photo" || kind === "video") && batch !== "all") {
      const totalKind = live.filter((f) => f.type === kind).length;
      const inBatchKind = live.filter(
        (f) => f.type === kind && (f.batchNumber ?? 1) === batch
      ).length;
      if (totalKind > 0 && inBatchKind === 0) {
        onBatch("all");
      }
    }
  }, [open, kind, batch, live, onBatch]);

  if (!open || !mounted) return null;

  const nP = live.filter((f) => f.type === "photo").length;
  const nV = live.filter((f) => f.type === "video").length;
  const nS = Math.max(screenshots?.length ?? 0, proof?.url ? 1 : 0);
  const sessions = uploadSessionsOf(live);
  const isLow = kind === "lowres_photo" || kind === "lowres_video";

  const handleSelectKind = (
    k: "photo" | "video" | "screenshot" | "lowres_photo" | "lowres_video"
  ) => {
    if ((k === "photo" || k === "video") && batch !== "all") {
      const totalK = live.filter((f) => f.type === k).length;
      const inBatchK = live.filter(
        (f) => f.type === k && (f.batchNumber ?? 1) === batch
      ).length;
      if (totalK > 0 && inBatchK === 0) {
        onBatch("all");
      }
    }
    onKind(k);
  };

  const tab = (
    k: "photo" | "video" | "screenshot" | "lowres_photo" | "lowres_video",
    label: string,
    n: number
  ) => {
    const active = kind === k;
    return (
      <button
        key={k}
        type="button"
        onClick={() => handleSelectKind(k)}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs transition-all",
          active
            ? "bg-white font-bold text-[#111318] shadow-xs"
            : "font-semibold text-white/70 hover:text-white"
        )}
      >
        {active && (
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#111318] text-white">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
        <span>{label}</span>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
            active
              ? "bg-[#111318]/12 text-[#111318]"
              : "bg-white/12 text-white"
          )}
        >
          {n}
        </span>
      </button>
    );
  };

  return createPortal(
    <div
      className="omni-surface fixed inset-0 z-[120] flex flex-col text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Omni Obsidian Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#111318] px-4 py-3.5 text-white shadow-[0_12px_30px_-14px_rgba(17,19,24,0.5)] sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5 pr-1">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-violet-400/30 bg-violet-500/20 text-violet-200">
              <Sparkles size={17} />
            </span>
            <div>
              <div className="text-base font-bold leading-tight tracking-tight text-white sm:text-lg">
                {title || "Studio Media Gallery"}
              </div>
              <div className="text-[11px] font-medium text-white/60">
                {nP} Photos · {nV} Videos
                {lowResPhotos.length > 0
                  ? ` · ${lowResPhotos.length} Low-Res Ready`
                  : ""}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/8 p-1">
            {tab("photo", "Photos", nP)}
            {tab("video", "Videos", nV)}
            {nS > 0 && tab("screenshot", "Proof", nS)}
            {lowResPhotos.length > 0 &&
              tab("lowres_photo", "Low-Res Photos", lowResPhotos.length)}
            {lowResVideos.length > 0 &&
              tab("lowres_video", "Low-Res Videos", lowResVideos.length)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ThemeModeToggle variant="pill" onDarkHeader />
          {kind !== "screenshot" && !isLow && sessions.length > 0 && (
            <select
              value={String(batch)}
              onChange={(e) =>
                onBatch(
                  e.target.value === "all" ? "all" : Number(e.target.value)
                )
              }
              className="h-9 cursor-pointer rounded-full border border-white/15 bg-white/10 px-4 text-xs font-bold text-white outline-none transition hover:border-white/30"
            >
              <option value="all" className="text-[#111318]">
                All Uploads ({nP}P · {nV}V)
              </option>
              {sessions.map((s) => (
                <option key={s.n} value={s.n} className="text-[#111318]">
                  {uploadLabel(s.n)} ({s.photos}P · {s.videos}V)
                </option>
              ))}
            </select>
          )}

          {onDownloadFolder && !isLow && (
            <button
              type="button"
              disabled={downloading}
              onClick={() =>
                onDownloadFolder(kind as "photo" | "video" | "screenshot")
              }
              className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-[#111318] transition hover:bg-white/90 disabled:opacity-50"
            >
              {downloading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Download{" "}
              {kind === "photo"
                ? "Photos"
                : kind === "video"
                  ? "Videos"
                  : "Proof"}{" "}
              (.zip)
            </button>
          )}

          {onOpenDrive && (
            <button
              type="button"
              onClick={onOpenDrive}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white hover:text-[#111318]"
            >
              <FolderOpen size={14} /> Drive
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white hover:text-[#111318]"
            aria-label="Close gallery"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Omni Frosted Gallery Canvas */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto max-w-[1480px]">
          {kind === "lowres_photo" ? (
            <LowResThumbGrid files={lowResPhotos} full />
          ) : kind === "lowres_video" ? (
            <LowResThumbGrid files={lowResVideos} full />
          ) : (
            <UploadMediaGrid
              kind={kind}
              files={files}
              screenshots={screenshots}
              proof={proof}
              batch={batch}
              onResetBatch={
                batch !== "all" ? () => onBatch("all") : undefined
              }
              loading={loading}
              err={err}
              full
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
