"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  PlusCircle,
  Send,
  Star,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { API_BASE } from "@/lib/api";
import { cn } from "@/lib/format";
import {
  adminFileActionApi,
  adminManageClientSelectionApi,
  getClientSelectionReportApi,
  getLowResGalleryDetailApi,
  listLowResGalleriesApi,
  sendAlbumToEditingApi,
  updateLowResApprovalApi,
  type LowResFileDto,
  type LowResGalleryDto,
} from "@/lib/uploads";
import { toast } from "@/components/ui";
import { fmtBytes } from "./media-viewer";
import { SelectionAssign } from "./selection-assign";
import {
  SelectedOriginalsModal,
  downloadIdsCsv,
  pickedPhotos,
} from "./selected-originals";
import { SculptedStudioFolder } from "./sculpted-media-folder";

export type GalleryMediaFilter =
  | "all"
  | "selected"
  | "important"
  | "commented"
  | "videos"
  | "not_selected";

const headerOutlinePill =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-4 text-xs font-bold text-[#FAF6F0] transition hover:border-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06] disabled:opacity-40";
const headerMintPill =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white shadow-[0_8px_18px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] disabled:opacity-40";

/** Where an event stands in the client-selection step (shown on the list and inside). */
export const STATUS_OPTIONS = [
  {
    value: "waiting",
    label: "Waiting for client approval",
    tone: "border-[#6B4A3A] bg-[#6B4A3A] text-[#FAF6F0]",
  },
  {
    value: "choosing",
    label: "Client choosing…",
    tone: "border-[#C48A5A] bg-[#6B4A3A] text-white",
  },
  {
    value: "client_selected",
    label: "Client finished selecting",
    tone: "border-[#C48A5A] bg-[#6B4A3A] text-white",
  },
  {
    value: "admin_ok",
    label: "Selection approved",
    tone: "border-[#FAF6F0] bg-[#FAF6F0] text-[#1C0D06]",
  },
  {
    value: "editing",
    label: "Sent to editing",
    tone: "border-[#C48A5A] bg-[#2C180E] text-white",
  },
] as const;

export function selectionStatus(
  g: Pick<
    LowResGalleryDto,
    | "sentToClientAt"
    | "clientGalleryUrl"
    | "submittedAt"
    | "adminReviewStatus"
    | "clientAccessStatus"
    | "editingTasks"
    | "selectionStatus"
  >
) {
  const mk = (key: string) => {
    const o = STATUS_OPTIONS.find((x) => x.value === key)!;
    return { key, label: o.label, tone: o.tone };
  };
  if (
    g.selectionStatus &&
    STATUS_OPTIONS.some((o) => o.value === g.selectionStatus)
  )
    return mk(g.selectionStatus);
  if ((g.editingTasks?.length ?? 0) > 0) return mk("editing");
  if (g.adminReviewStatus === "approved") return mk("admin_ok");
  if (g.submittedAt) return mk("client_selected");
  if (
    g.clientAccessStatus === "opened" ||
    g.clientAccessStatus === "selected"
  )
    return mk("choosing");
  if (g.sentToClientAt || g.clientGalleryUrl) return mk("waiting");
  return {
    key: "notsent",
    label: "Link not sent",
    tone: "border-[#5C453A] bg-[#2C180E] text-[#E7D6C1]",
  };
}

export const TASK_STATUS_LABEL: Record<string, string> = {
  upcoming: "Upcoming",
  to_edit: "To edit",
  editing: "Editing",
  ready: "Ready for review",
  changes: "Changes",
  done: "Done",
};

/**
 * Reusable Cloudboard Deliverables + Client Album Picks + Studio Media Review Grid + Portaled Lightbox
 */
export function ClientSelectionWorkspacePanel({
  gallery,
  files,
  filter,
  onFilterChange,
  onMutated,
}: {
  gallery: LowResGalleryDto;
  files: LowResFileDto[];
  filter: GalleryMediaFilter;
  onFilterChange: (f: GalleryMediaFilter) => void;
  onMutated: (next?: {
    gallery: LowResGalleryDto;
    files: LowResFileDto[];
  }) => void;
  onExportCsv?: () => void;
}) {
  const s = useStore();
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [editorFor, setEditorFor] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const done = files.filter((f) => f.status === "completed");
  const shared = done.filter((f) => f.approved);
  const isVid = (f: LowResFileDto) =>
    f.mediaType === "video" || f.sourceType === "video";
  const photos = shared.filter((f) => !isVid(f));
  const videos = shared.filter(isVid);
  const selected = photos.filter((f) => f.clientSelected);
  const important = photos.filter((f) => f.clientFavorite);
  const commented = shared.filter(
    (f) => f.clientComment || (f.videoComments?.length ?? 0) > 0
  );

  const shown = shared.filter((f) => {
    if (filter === "selected") return f.clientSelected;
    if (filter === "important") return f.clientFavorite;
    if (filter === "commented")
      return !!f.clientComment || (f.videoComments?.length ?? 0) > 0;
    if (filter === "videos") return isVid(f);
    if (filter === "not_selected") return !isVid(f) && !f.clientSelected;
    return true;
  });

  React.useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight")
        setOpen((i) => (i === null ? i : Math.min(shown.length - 1, i + 1)));
      if (e.key === "ArrowLeft")
        setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, shown.length]);

  const editors = s.members.filter(
    (m) => m.isEditor && m.status !== "inactive"
  );
  const albumChoices = gallery.albumChoices ?? [];
  const proj = s.projects.find((p) => p.id === gallery.projectId);
  const hasDeliverables = (proj?.deliverables?.length ?? 0) > 0;
  const showAlbumsCard = true;
  const lb = open !== null ? shown[open] : null;

  const act = async (
    key: string,
    fn: () => Promise<{ gallery: LowResGalleryDto; files: LowResFileDto[] } | void>,
    okMsg: string
  ) => {
    setBusy(key);
    try {
      const r = await fn();
      if (r) onMutated(r);
      else onMutated();
      toast(okMsg, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Action fail aachu", "bad");
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = (f: LowResFileDto) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `"${f.originalFileName}" ah CRM + client gallery-la irundhu remove pannanuma? (Drive-la irukkura copy delete aagaadhu)`
      )
    )
      return;
    void act(
      "del:" + f.id,
      () => adminFileActionApi(gallery.id, [f.id], "delete"),
      "Removed ✓"
    );
  };

  const filterChip = (id: GalleryMediaFilter, label: string, count: number) => {
    const active = filter === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onFilterChange(id)}
        className={cn(
          "inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs transition-all",
          active
            ? "bg-white font-extrabold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.1)]"
            : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
        )}
      >
        {active && (
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-[#FAF6F0]">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
        <span>{label}</span>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none tabular-nums",
            active
              ? "bg-[#6B4A3A]/20 text-[#1C0D06]"
              : "bg-white/80 text-[#6E5340]"
          )}
        >
          {count}
        </span>
      </button>
    );
  };

  const lightbox =
    mounted && lb
      ? createPortal(
          <div
            className="fixed inset-0 z-[140] flex flex-col bg-[#140905]/95 text-[#FAF6F0] backdrop-blur-md"
            onClick={() => setOpen(null)}
          >
            <div
              className="flex items-center justify-between border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="truncate text-sm font-extrabold text-white">
                {lb.originalFileName}{" "}
                <span className="font-medium text-[#E7D6C1]">
                  · {lb.width ? `${lb.width}×${lb.height} · ` : ""}
                  {fmtBytes(lb.convertedSizeBytes || lb.originalSizeBytes || 0)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#5C453A] bg-[#2C180E] text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <X size={16} />
              </button>
            </div>
            <div
              className="relative flex flex-1 items-center justify-center gap-3 px-4 py-6"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={(open ?? 0) === 0}
                onClick={() => setOpen((o) => (o ?? 1) - 1)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06]/90 text-[#FAF6F0] transition hover:bg-[#6B4A3A] disabled:opacity-30"
              >
                <ChevronLeft size={22} />
              </button>
              {isVid(lb) && lb.previewUrl ? (
                <video
                  src={lb.previewUrl}
                  controls
                  autoPlay
                  className="max-h-[78vh] max-w-full rounded-2xl bg-black shadow-2xl"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={lb.previewUrl || lb.thumbUrl}
                  alt={lb.originalFileName}
                  className="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl"
                />
              )}
              <button
                type="button"
                disabled={(open ?? 0) >= shown.length - 1}
                onClick={() => setOpen((o) => (o ?? 0) + 1)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06]/90 text-[#FAF6F0] transition hover:bg-[#6B4A3A] disabled:opacity-30"
              >
                <ChevronRight size={22} />
              </button>
            </div>
            {(lb.clientComment || lb.clientSelected || lb.clientFavorite) && (
              <div
                className="border-t border-[#5C453A] bg-[#1C0D06] px-6 py-3 text-center text-xs font-bold text-[#FAF6F0]"
                onClick={(e) => e.stopPropagation()}
              >
                {lb.clientSelected ? "✓ Client Selected   " : ""}
                {lb.clientFavorite ? "★ Priority   " : ""}
                {lb.clientComment ? `💬 ${lb.clientComment}` : ""}
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-6">
      {/* ---------- STEP 1: DELIVERABLE EDITOR ASSIGNMENT & CLIENT ALBUMS ---------- */}
      {(hasDeliverables || showAlbumsCard) && (
        <div
          id="selection-assign-section"
          className={cn(
            "grid gap-5",
            hasDeliverables && showAlbumsCard ? "xl:grid-cols-12" : "grid-cols-1"
          )}
        >
          {hasDeliverables && (
            <div
              className={cn(
                "rounded-[26px] border border-[#5C453A] bg-[#1C0D06] p-5 text-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.3)] sm:p-6",
                showAlbumsCard ? "xl:col-span-7" : ""
              )}
            >
              <SelectionAssign g={gallery} dark onDone={() => onMutated()} />
            </div>
          )}

          {showAlbumsCard && (
            <div
              className={cn(
                "rounded-[26px] border border-[#E7D6C1] bg-white p-5 text-[#1C0D06] shadow-[0_14px_34px_-16px_rgba(28,13,6,0.1)] sm:p-6",
                hasDeliverables ? "xl:col-span-5" : ""
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-[15px] font-extrabold text-[#1C0D06]">
                  <span className="grid h-9 w-9 place-items-center rounded-2xl bg-[#1C0D06] text-[#C48A5A]">
                    <BookOpen size={16} />
                  </span>
                  <span>Albums Chosen by Client</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-[#FAF6F0] px-3 py-1 text-[11px] font-extrabold text-[#1C0D06]">
                    {albumChoices.length} chosen
                  </span>
                  <button
                    type="button"
                    disabled={busy === "grant_attempt"}
                    onClick={() =>
                      void act(
                        "grant_attempt",
                        () =>
                          adminManageClientSelectionApi(gallery.id, {
                            action: "grant_attempt",
                          }),
                        "Granted +1 Attempt for Photos & Album Templates ✓"
                      )
                    }
                    className="inline-flex h-7.5 items-center gap-1 rounded-full bg-[#1C0D06] px-3 text-[11px] font-extrabold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white disabled:opacity-40"
                  >
                    <PlusCircle size={12} /> Attempt
                  </button>
                </div>
              </div>

              {albumChoices.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-[#C8C2B4] bg-[#FAF6F0] p-6 text-center text-xs font-semibold text-[#6E5340]">
                  Client innum album template choose pannala.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {albumChoices.map((ch) => {
                    const tp = s.albumTemplates.find(
                      (t) => t.id === ch.templateId
                    );
                    const chosen = ch.photoIds
                      .map((id) => files.find((f) => f.id === id))
                      .filter((f): f is LowResFileDto => !!f);
                    return (
                      <div
                        key={ch.templateId}
                        className="rounded-[20px] border border-[#E7D6C1] bg-[#FAF6F0] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            {tp?.preview ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={tp.preview}
                                alt={ch.name}
                                className="h-16 w-24 shrink-0 rounded-xl object-cover"
                              />
                            ) : (
                              <span className="grid h-14 w-16 shrink-0 place-items-center rounded-xl bg-[#1C0D06] text-[#C48A5A]">
                                <BookOpen size={20} />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-extrabold text-[#1C0D06]">
                                {ch.name}
                              </div>
                              <div className="mt-0.5 text-xs font-semibold text-[#6E5340]">
                                {ch.code} · {chosen.length} photos picked
                              </div>
                              {ch.taskId && (
                                <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                                  <Check size={11} /> Sent to editing
                                </div>
                              )}
                            </div>
                          </div>
                          <a
                            href={`${API_BASE}/album-templates/${encodeURIComponent(
                              ch.templateId
                            )}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-full bg-[#1C0D06] px-3 text-[10.5px] font-extrabold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white"
                          >
                            <ExternalLink size={11} /> PDF
                          </a>
                        </div>

                        {chosen.length > 0 && (
                          <div className="mt-3 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                            {chosen.map((f) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={f.id}
                                src={f.thumbUrl || f.previewUrl}
                                alt={f.originalFileName}
                                title={f.originalFileName}
                                className="h-11 w-11 rounded-lg object-cover ring-1 ring-[#E7D6C1]"
                              />
                            ))}
                          </div>
                        )}

                        {!ch.taskId && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <select
                              value={editorFor[ch.templateId] ?? ""}
                              onChange={(e) =>
                                setEditorFor((p) => ({
                                  ...p,
                                  [ch.templateId]: e.target.value,
                                }))
                              }
                              className="h-9 flex-1 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                            >
                              <option value="">Editor (later assign)</option>
                              {editors.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busy === "alb:" + ch.templateId}
                              onClick={() =>
                                void act(
                                  "alb:" + ch.templateId,
                                  async () => {
                                    await sendAlbumToEditingApi(gallery.id, {
                                      templateId: ch.templateId,
                                      editorId:
                                        editorFor[ch.templateId] || undefined,
                                    });
                                    return await getLowResGalleryDetailApi(
                                      gallery.id
                                    );
                                  },
                                  "Editing board-la task create aachu ✓"
                                )
                              }
                              className={headerMintPill}
                            >
                              {busy === "alb:" + ch.templateId ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Send size={12} />
                              )}
                              <span>Send to editing</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------- STEP 2: CLIENT GALLERY MEDIA GRID (CRISP LIGHT CLOUDBOARD CANVAS + WHITE CARDS) ---------- */}
      <div
        id="selection-media-grid"
        className="rounded-[28px] border border-[#E7D6C1] bg-white p-5 text-[#1C0D06] shadow-[0_16px_42px_-18px_rgba(28,13,6,0.1)] sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[16px] font-extrabold tracking-[-0.015em] text-[#1C0D06]">
              Shared Client Gallery Media
            </div>
            <p className="text-xs font-medium text-[#6E5340]">
              Live view of photos &amp; videos shared with the client link
            </p>
          </div>

          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-[#E7D6C1] p-1.5 scrollbar-thin">
            {filterChip("all", "All", shared.length)}
            {filterChip("selected", "✓ Selected", selected.length)}
            {filterChip("important", "★ Priority", important.length)}
            {filterChip("commented", "Notes", commented.length)}
            {videos.length > 0 && filterChip("videos", "Videos", videos.length)}
            {filterChip(
              "not_selected",
              "Not Selected",
              Math.max(0, photos.length - selected.length)
            )}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-[#C8C2B4] bg-[#FAF6F0] py-14 text-center">
            <div className="text-sm font-extrabold text-[#1C0D06]">
              No media matches this filter yet
            </div>
            <p className="mt-1 text-xs font-medium text-[#6E5340]">
              Switch to &ldquo;All&rdquo; or share converted Low-Res
              photos/videos from the Project Workspace.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            {shown.map((f, i) => (
              <div
                key={f.id}
                className={cn(
                  "group overflow-hidden rounded-[22px] bg-[#FAF6F0] p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white",
                  f.clientFavorite
                    ? "ring-2 ring-[#1C0D06] shadow-[0_16px_36px_-14px_rgba(28,13,6,0.25)]"
                    : f.clientSelected
                    ? "ring-2 ring-[#C48A5A] shadow-[0_16px_36px_-14px_rgba(196,138,90,0.28)]"
                    : "border border-[#E7D6C1]"
                )}
              >
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  className="relative block aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-[#1C0D06]"
                >
                  {isVid(f) && f.previewUrl ? (
                    <>
                      <video
                        src={`${f.previewUrl}#t=0.5`}
                        preload="metadata"
                        muted
                        playsInline
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      />
                      <span className="absolute inset-0 grid place-items-center bg-[#140905]/25">
                        <span className="grid h-11 w-11 place-items-center rounded-full bg-[#6B4A3A] text-white shadow-md">
                          <Play size={16} className="ml-0.5 fill-current" />
                        </span>
                      </span>
                    </>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={f.thumbUrl || f.previewUrl}
                      alt={f.originalFileName}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                  <span className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                    {f.clientSelected && (
                      <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                        ✓ Selected
                      </span>
                    )}
                    {f.clientFavorite && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0] shadow-xs">
                        <Star size={10} className="fill-current text-[#C48A5A]" />{" "}
                        Priority
                      </span>
                    )}
                  </span>
                  {isVid(f) &&
                    f.videoReviewStatus === "correction_requested" && (
                      <span className="absolute right-2.5 top-2.5 rounded-full border border-[#C48A5A] bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-bold text-[#FAF6F0]">
                        Correction
                      </span>
                    )}
                </button>

                <div className="space-y-2 px-1.5 pb-1 pt-2.5">
                  <div
                    className="truncate text-xs font-extrabold text-[#1C0D06]"
                    title={f.originalFileName}
                  >
                    {f.originalFileName}
                  </div>
                  <div className="text-[10.5px] font-semibold text-[#6E5340]">
                    {f.width && f.height ? `${f.width}×${f.height} · ` : ""}
                    {fmtBytes(
                      f.convertedSizeBytes || f.originalSizeBytes || 0
                    )}
                  </div>
                  {f.clientComment && (
                    <div className="rounded-xl border border-[#E7D6C1] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1C0D06]">
                      <MessageSquare
                        size={10}
                        className="mr-1 inline text-[#C48A5A]"
                      />
                      {f.clientComment}
                    </div>
                  )}
                  {(f.videoComments ?? []).map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#E7D6C1] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1C0D06]"
                    >
                      [{c.timestampLabel}] {c.text}
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      title="Client gallery-la irundhu edukka (Drive file irukkum)"
                      disabled={busy === "un:" + f.id}
                      onClick={() =>
                        void act(
                          "un:" + f.id,
                          () => updateLowResApprovalApi(gallery.id, [f.id], false),
                          "Client gallery-la irundhu edukkapattadhu ✓"
                        )
                      }
                      className="rounded-full border border-[#E7D6C1] bg-white px-2.5 py-1 text-[10px] font-bold text-[#1C0D06] transition hover:border-[#1C0D06] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                    >
                      Unshare
                    </button>
                    {(f.clientSelected ||
                      f.clientFavorite ||
                      f.clientComment) && (
                      <button
                        type="button"
                        title="Client choice / comment clear"
                        disabled={busy === "cl:" + f.id}
                        onClick={() =>
                          void act(
                            "cl:" + f.id,
                            () =>
                              adminFileActionApi(
                                gallery.id,
                                [f.id],
                                "clear_client"
                              ),
                            "Client choice cleared ✓"
                          )
                        }
                        className="rounded-full border border-[#E7D6C1] bg-white px-2.5 py-1 text-[10px] font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white"
                      >
                        Clear pick
                      </button>
                    )}
                    <button
                      type="button"
                      title="Remove from gallery"
                      onClick={() => confirmDelete(f)}
                      className="ml-auto grid h-7 w-7 place-items-center rounded-full text-[#6E5340] transition hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {lightbox}
    </div>
  );
}

/** Standalone Cloudboard ClientGalleryReview (Admin view of Client-Sent Gallery). */
export function ClientGalleryReview({
  projectId,
  galleryId: forcedId,
  onBack,
}: {
  projectId?: string;
  galleryId?: string;
  onBack?: () => void;
}) {
  const s = useStore();
  const [galleries, setGalleries] = React.useState<LowResGalleryDto[]>([]);
  const [galleryId, setGalleryId] = React.useState<string>(forcedId ?? "");
  const [files, setFiles] = React.useState<LowResFileDto[]>([]);
  const [gallery, setGallery] = React.useState<LowResGalleryDto | null>(null);
  const [originalsOpen, setOriginalsOpen] = React.useState(false);
  const [converted, setConverted] = React.useState(false);
  React.useEffect(() => {
    try {
      setConverted(!!localStorage.getItem(`orig_converted_${galleryId}`));
    } catch {
      setConverted(false);
    }
  }, [galleryId]);
  const [loading, setLoading] = React.useState(true);
  const [filter, setFilter] = React.useState<GalleryMediaFilter>("all");
  const [busy, setBusy] = React.useState<string | null>(null);

  const loadList = React.useCallback(async () => {
    try {
      const all = await listLowResGalleriesApi(projectId);
      setGalleries(all);
      setGalleryId((cur) => cur || all[0]?.id || "");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Galleries load aagala", "bad");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  React.useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadDetail = React.useCallback(async (id: string) => {
    if (!id) return;
    try {
      const r = await getLowResGalleryDetailApi(id);
      setGallery(r.gallery);
      setFiles(r.files);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Gallery load aagala", "bad");
    }
  }, []);

  React.useEffect(() => {
    if (!galleryId) return;
    void loadDetail(galleryId);
    const t = window.setInterval(() => void loadDetail(galleryId), 15000);
    return () => window.clearInterval(t);
  }, [galleryId, loadDetail]);

  const done = files.filter((f) => f.status === "completed");
  const shared = done.filter((f) => f.approved);
  const isVid = (f: LowResFileDto) =>
    f.mediaType === "video" || f.sourceType === "video";
  const photos = shared.filter((f) => !isVid(f));
  const videos = shared.filter(isVid);
  const selected = photos.filter((f) => f.clientSelected);
  const important = photos.filter((f) => f.clientFavorite);
  const commented = shared.filter(
    (f) => f.clientComment || (f.videoComments?.length ?? 0) > 0
  );
  const prefVideos = videos.filter((f) => f.clientSelected);

  const link =
    gallery?.clientGalleryUrl && typeof window !== "undefined"
      ? `${window.location.origin}${gallery.clientGalleryUrl}`
      : "";
  const status = gallery?.clientAccessStatus;
  const project = s.projects.find((p) => p.id === gallery?.projectId);

  const act = async (
    key: string,
    fn: () => Promise<{ gallery: LowResGalleryDto; files: LowResFileDto[] } | void>,
    okMsg: string
  ) => {
    setBusy(key);
    try {
      const r = await fn();
      if (r) {
        setGallery(r.gallery);
        setFiles(r.files);
      }
      toast(okMsg, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Action fail aachu", "bad");
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    if (!gallery) return;
    try {
      const rep = await getClientSelectionReportApi(gallery.id);
      const url = URL.createObjectURL(
        new Blob([rep.csv], { type: "text/csv;charset=utf-8;" })
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `${gallery.clientName
        .trim()
        .replace(/\s+/g, "_")}_Client_Selection.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export aagala", "bad");
    }
  };

  if (loading)
    return (
      <div className="grid place-items-center rounded-[28px] border border-[#E7D6C1] bg-white py-24 text-[#1C0D06]">
        <Loader2 className="animate-spin text-[#C48A5A]" />
      </div>
    );

  if (galleries.length === 0 || !gallery) {
    return (
      <div className="rounded-[28px] border border-[#E7D6C1] bg-white p-10 text-center text-[#1C0D06] shadow-[0_18px_48px_-20px_rgba(28,13,6,0.12)]">
        <div className="text-lg font-extrabold text-[#1C0D06]">
          Client gallery innum illa
        </div>
        <p className="mt-1 text-sm text-[#6E5340]">
          Data Handover → Workspace-la photos/videos-a Low-Res convert panni,
          &ldquo;Create client link&rdquo; click pannunga.
        </p>
      </div>
    );
  }

  const totalSharedBytes = done.reduce(
    (n, f) =>
      n +
      ((gallery.shareSource === "original"
        ? f.originalSizeBytes
        : f.convertedSizeBytes) || 0),
    0
  );

  return (
    <div className="mx-auto mt-2 max-w-[1440px] overflow-hidden rounded-[30px] border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] shadow-[0_22px_58px_-20px_rgba(28,13,6,0.16)]">
      {/* Studio Masthead (#1C0D06 Dark Place) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#5C453A] bg-[#1C0D06] px-5 py-4 text-white sm:px-7">
        {forcedId ? (
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className={headerOutlinePill}
              >
                <ArrowLeft size={14} /> All events
              </button>
            )}
            <div>
              <div className="text-lg font-extrabold tracking-[-0.02em] text-[#FAF6F0] sm:text-xl">
                {gallery.clientName.trim()} —{" "}
                {gallery.eventName || gallery.functionName || "Event"}
              </div>
              {gallery.functionName && (
                <div className="text-xs font-semibold text-[#E7D6C1]">
                  Function: {gallery.functionName}
                </div>
              )}
            </div>
          </div>
        ) : (
          <select
            value={galleryId}
            onChange={(e) => {
              setGalleryId(e.target.value);
              setGallery(null);
              setFiles([]);
            }}
            className="h-10 rounded-full border border-[#5C453A] bg-[#2C180E] px-4 text-sm font-bold text-[#FAF6F0] outline-none"
          >
            {galleries.map((g) => (
              <option key={g.id} value={g.id}>
                {g.clientName.trim()} —{" "}
                {g.eventName || g.functionName || "Event"}
              </option>
            ))}
          </select>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectionStatus(gallery).key}
            title="Status maathalaam"
            onChange={(e) =>
              void act(
                "status",
                () =>
                  adminManageClientSelectionApi(gallery.id, {
                    action: "set_status",
                    status: e.target
                      .value as (typeof STATUS_OPTIONS)[number]["value"],
                  }),
                "Status update aachu ✓"
              )
            }
            className={cn(
              "h-9 cursor-pointer rounded-full border px-4 text-xs font-bold outline-none",
              selectionStatus(gallery).tone
            )}
          >
            {selectionStatus(gallery).key === "notsent" && (
              <option value="notsent" className="bg-[#2C180E] text-white">
                Link not sent yet
              </option>
            )}
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} className="bg-[#2C180E] text-white">
                {o.label}
              </option>
            ))}
          </select>
          <Link
            href={`/handover/project/${gallery.projectId}`}
            className={headerOutlinePill}
          >
            <ExternalLink size={13} /> Workspace
          </Link>
          <button
            type="button"
            onClick={() => void exportCsv()}
            className={headerOutlinePill}
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => downloadIdsCsv(gallery, files)}
            className={headerOutlinePill}
            title="Client pick panna photos-oda file name + ID mattum"
          >
            <Download size={13} /> IDs CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const n = pickedPhotos(files).length;
              if (n === 0) {
                toast("Client innum entha photo-vum select pannala", "info");
                return;
              }
              try {
                localStorage.setItem(
                  `orig_converted_${gallery.id}`,
                  new Date().toISOString()
                );
              } catch {
                /* optional */
              }
              setConverted(true);
              setOriginalsOpen(true);
              toast(
                `${n} client-selected photos → Original-ku convert aachu ✓`,
                "ok"
              );
            }}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold transition",
              converted
                ? "bg-[#FAF6F0] text-[#1C0D06]"
                : "bg-[#6B4A3A] text-white shadow-[0_8px_18px_-6px_rgba(196,138,90,0.5)] hover:bg-[#5B3E30]"
            )}
          >
            {converted ? <Check size={13} /> : <ImageIcon size={13} />}{" "}
            {converted
              ? "Converted to Original ✓"
              : "Match Selected → Original"}
          </button>
          {converted ? (
            <button
              type="button"
              onClick={() => setOriginalsOpen(true)}
              className={headerOutlinePill}
            >
              <ImageIcon size={13} /> Originals ({pickedPhotos(files).length})
            </button>
          ) : null}
        </div>
      </div>

      {/* Body (#FAF6F0 Light Colour) */}
      <div className="space-y-6 p-5 sm:p-7">
        {/* 3 Sculpted Studio Folders: Shared Media · Client Link · Client Picks */}
        <div className="grid gap-6 lg:grid-cols-3">
          <SculptedStudioFolder
            variant="dark"
            title={`Shared Media (${shared.length})`}
            subtitle={`${photos.length} photos${
              videos.length > 0 ? `, ${videos.length} videos` : ""
            } · ${fmtBytes(totalSharedBytes)}`}
            avatarNames={[
              project?.clientName || gallery.clientName,
              "Studio",
            ]}
            totalFilesCount={shared.length}
            badge={
              <span className="rounded-full bg-[#FAF6F0]/14 px-2.5 py-0.5 text-[10.5px] font-bold text-[#FAF6F0]">
                {gallery.shareSource === "original" ? "Original" : "Low-Res"}
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-2.5 border-t border-[#FAF6F0]/14 pt-3.5">
              <div className="rounded-2xl bg-[#2C180E] px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E7D6C1]">
                  Photos Shared
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-white tabular-nums">
                  {photos.length}
                </div>
              </div>
              <div className="rounded-2xl bg-[#2C180E] px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E7D6C1]">
                  Videos Shared
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-white tabular-nums">
                  {videos.length}
                </div>
              </div>
            </div>
          </SculptedStudioFolder>

          <SculptedStudioFolder
            variant="light"
            title="Client Gallery Link"
            subtitle={`Opened ${gallery.openCount ?? 0}x${
              gallery.submittedAt
                ? ` · Submitted ${new Date(gallery.submittedAt).toLocaleDateString("en-IN")}`
                : ""
            }`}
            avatarNames={[gallery.clientName || "Client"]}
            totalFilesCount={selected.length}
            badge={
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#1C0D06] tabular-nums">
                  {gallery.selectionAttemptsUsed ?? (gallery.galleryLocked ? 1 : 0)}/
                  {Math.max(1, gallery.selectionMaxAttempts ?? 1)} att
                </span>
                <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10.5px] font-extrabold text-white">
                  {status === "submitted"
                    ? "Submitted ✓"
                    : status === "selected"
                    ? "Choosing"
                    : status === "opened"
                    ? "Opened"
                    : link
                    ? "Sent"
                    : "Draft"}
                </span>
              </div>
            }
          >
            <div className="space-y-2.5 border-t border-[#E6E2D6] pt-3.5">
              {link ? (
                <div className="flex items-center gap-1.5">
                  <input
                    readOnly
                    value={link}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-9 min-w-0 flex-1 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-[11px] font-semibold text-[#1C0D06] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(link)
                        .then(() => toast("Link copied ✓", "ok"))
                        .catch(() => toast(link, "info"))
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-[#1C0D06] px-3.5 text-xs font-extrabold text-[#FAF6F0]"
                  >
                    <Copy size={12} />
                  </button>
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    title="Open Client Gallery"
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-[#6B4A3A] px-3 text-xs font-extrabold text-white"
                  >
                    <ExternalLink size={12} />
                  </a>
                </div>
              ) : (
                <p className="text-xs font-medium text-[#6E5340]">
                  Workspace-la &ldquo;Create client link&rdquo; click pannunga.
                </p>
              )}

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy === "grant_attempt"}
                  onClick={() =>
                    void act(
                      "grant_attempt",
                      () =>
                        adminManageClientSelectionApi(gallery.id, {
                          action: "grant_attempt",
                        }),
                      "Granted +1 Attempt (Photos & Album Templates unlocked) ✓"
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1C0D06] px-3.5 text-[11px] font-extrabold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white disabled:opacity-40"
                >
                  <PlusCircle size={12} /> + Attempt
                </button>
                {gallery.galleryLocked ? (
                  <button
                    type="button"
                    disabled={busy === "unlock"}
                    onClick={() =>
                      void act(
                        "unlock",
                        () =>
                          adminManageClientSelectionApi(gallery.id, {
                            action: "unlock",
                          }),
                        "Unlocked ✓"
                      )
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-[11px] font-bold text-[#1C0D06] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                  >
                    <Unlock size={12} /> Unlock for changes
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy === "lock"}
                    onClick={() =>
                      void act(
                        "lock",
                        () =>
                          adminManageClientSelectionApi(gallery.id, {
                            action: "lock",
                          }),
                        "Locked ✓"
                      )
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-[11px] font-bold text-[#1C0D06] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                  >
                    <Lock size={12} /> Lock gallery
                  </button>
                )}
                {status === "submitted" && (
                  <button
                    type="button"
                    onClick={() =>
                      void act(
                        "approve",
                        () =>
                          adminManageClientSelectionApi(gallery.id, {
                            action: "approve_selection",
                          }),
                        "Selection approved ✓"
                      )
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-3.5 text-[11px] font-extrabold text-white"
                  >
                    <Check size={12} /> Approve selection
                  </button>
                )}
              </div>
            </div>
          </SculptedStudioFolder>

          <SculptedStudioFolder
            variant="light"
            title={`Client Picks (${selected.length})`}
            subtitle={`${important.length} priority ★ · ${commented.length} notes`}
            avatarNames={[gallery.clientName || "Client", "Editor"]}
            totalFilesCount={selected.length}
            badge={
              gallery.selectionLimit ? (
                <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#1C0D06]">
                  Limit {gallery.selectionLimit}
                </span>
              ) : undefined
            }
          >
            <div className="grid grid-cols-2 gap-2 border-t border-[#E6E2D6] pt-3.5">
              <div className="rounded-2xl bg-[#FAF6F0] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E5340]">
                  Selected
                </div>
                <div className="mt-0.5 text-base font-extrabold text-[#1C0D06] tabular-nums">
                  {selected.length}
                  {gallery.selectionLimit ? ` / ${gallery.selectionLimit}` : ""}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAF6F0] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E5340]">
                  Priority ★
                </div>
                <div className="mt-0.5 text-base font-extrabold text-[#1C0D06] tabular-nums">
                  {important.length}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAF6F0] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E5340]">
                  Videos Picked
                </div>
                <div className="mt-0.5 text-base font-extrabold text-[#1C0D06] tabular-nums">
                  {prefVideos.length}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAF6F0] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E5340]">
                  Notes
                </div>
                <div className="mt-0.5 text-base font-extrabold text-[#1C0D06] tabular-nums">
                  {commented.length}
                </div>
              </div>
            </div>
          </SculptedStudioFolder>
        </div>

        <ClientSelectionWorkspacePanel
          gallery={gallery}
          files={files}
          filter={filter}
          onFilterChange={setFilter}
          onMutated={(next) => {
            if (next) {
              setGallery(next.gallery);
              setFiles(next.files);
            } else {
              void loadDetail(gallery.id);
            }
          }}
          onExportCsv={() => void exportCsv()}
        />
      </div>

      {originalsOpen && gallery ? (
        <SelectedOriginalsModal
          gallery={gallery}
          files={files}
          onClose={() => setOriginalsOpen(false)}
        />
      ) : null}
    </div>
  );
}
