"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";
import { API_BASE } from "@/lib/api";
import { toast } from "@/components/ui";
import {
  openAlbumTemplatePdf,
  type AlbumChoiceDto,
  type LowResFileDto,
  type LowResGalleryDto,
} from "@/lib/uploads";

const isVid = (f: LowResFileDto) => f.mediaType === "video" || f.sourceType === "video";
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** Photos the client picked (selected / important / commented / assigned to an album template). */
export function pickedPhotos(files: LowResFileDto[], albumChoices: AlbumChoiceDto[] = []) {
  const albumPhotoSet = new Set(albumChoices.flatMap((c) => c.photoIds));
  return files.filter(
    (f) =>
      f.status === "completed" &&
      f.approved &&
      !isVid(f) &&
      (f.clientSelected || f.clientFavorite || !!f.clientComment || albumPhotoSet.has(f.id))
  );
}

export function downloadIdsCsv(
  g: Pick<LowResGalleryDto, "clientName" | "albumChoices">,
  files: LowResFileDto[]
) {
  const choices = g.albumChoices ?? [];
  const rows = pickedPhotos(files, choices);
  const head = [
    "No",
    "Original File Name",
    "Original File ID",
    "Low-Res File Name",
    "Selected",
    "Important",
    "Album Templates",
    "Client Comment",
  ];
  const body = rows.map((f, i) => {
    const inAlbums = choices
      .filter((c) => c.photoIds.includes(f.id))
      .map((c) => `${c.name} (${c.code})`)
      .join(" | ");
    return [
      i + 1,
      f.originalFileName,
      f.originalFileId,
      f.convertedFileName ?? "",
      f.clientSelected ? "Yes" : "",
      f.clientFavorite ? "Yes" : "",
      inAlbums,
      f.clientComment ?? "",
    ];
  });
  const csv = [head, ...body].map((r) => r.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${g.clientName.trim().replace(/\s+/g, "_")}_Selected_IDs.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Full-screen Cloudboard Studio Gallery of matched ORIGINAL photos & Chosen Album Templates (portaled to document.body). */
export function SelectedOriginalsModal({
  gallery,
  files,
  onClose,
  view = "original",
}: {
  gallery: LowResGalleryDto;
  files: LowResFileDto[];
  onClose: () => void;
  view?: "original" | "selected";
}) {
  const s = useStore();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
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
  }, [onClose]);

  const orig = view === "original";
  const albumChoices = gallery.albumChoices ?? [];
  const list = pickedPhotos(files, albumChoices);
  const [only, setOnly] = React.useState<
    "all" | "selected" | "important" | "commented" | "albums"
  >("all");

  const albumPhotoSet = React.useMemo(
    () => new Set(albumChoices.flatMap((c) => c.photoIds)),
    [albumChoices]
  );

  const shown = list.filter((f) => {
    if (only === "all") return true;
    if (only === "selected") return f.clientSelected;
    if (only === "important") return f.clientFavorite;
    if (only === "commented") return !!f.clientComment;
    if (only === "albums") return albumPhotoSet.has(f.id);
    return true;
  });

  const copyNames = () =>
    navigator.clipboard
      .writeText(shown.map((f) => f.originalFileName).join("\n"))
      .then(() => toast("File names copied ✓", "ok"))
      .catch(() => toast("Copy aagala", "bad"));

  if (!mounted) return null;

  const chip = (id: typeof only, label: string, n: number) => {
    const active = only === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setOnly(id)}
        className={cn(
          "inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3.5 text-xs transition",
          active
            ? "bg-[#FAF6F0] font-extrabold text-[#1C0D06] shadow-[0_4px_14px_rgba(0,0,0,0.3)]"
            : "font-semibold text-[#E7D6C1] hover:text-white"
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
              ? "bg-[#6B4A3A]/22 text-[#1C0D06]"
              : "bg-[#1C0D06]/60 text-[#FAF6F0]"
          )}
        >
          {n}
        </span>
      </button>
    );
  };

  return createPortal(
    <div
      className="omni-surface fixed inset-0 z-[130] flex flex-col text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#111318] px-5 py-3.5 text-white sm:px-8">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-violet-400/30 bg-violet-500/20 text-violet-200">
            <Sparkles size={17} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-base font-bold text-white">
              <span>
                {orig ? "Client Selected · ORIGINAL Photos" : "Client Selected Photos"} ·{" "}
                {gallery.clientName.trim()}
              </span>
              {albumChoices.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  <BookOpen size={11} /> {albumChoices.length} Album
                  {albumChoices.length > 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div className="text-xs font-medium text-white/60">
              {list.length} photos · {albumChoices.length} album
              {albumChoices.length === 1 ? "" : "s"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/8 p-1">
            {chip("all", "All", list.length)}
            {chip("selected", "Selected", list.filter((f) => f.clientSelected).length)}
            {chip("important", "Priority", list.filter((f) => f.clientFavorite).length)}
            {chip("commented", "Notes", list.filter((f) => !!f.clientComment).length)}
            {chip("albums", "Album Templates", albumChoices.length)}
          </div>
          <button
            type="button"
            onClick={copyNames}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white hover:text-[#111318]"
          >
            <Copy size={12} /> Copy Names
          </button>
          <button
            type="button"
            onClick={() => downloadIdsCsv(gallery, files)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-violet-600 px-4 text-xs font-bold text-white transition hover:bg-violet-500"
          >
            <Download size={12} /> Export CSV
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white hover:text-[#111318]"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto max-w-[1480px] space-y-6">
          {/* ==================== CHOSEN ALBUM TEMPLATES SECTION ==================== */}
          {(albumChoices.length > 0 || only === "albums") && (
            <div className="omni-card rounded-[26px] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-2xl bg-[#111318] text-violet-300">
                    <BookOpen size={17} />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--ink)] sm:text-base">
                      Client Selected Album Templates ({albumChoices.length})
                    </h3>
                    <p className="text-xs font-medium text-[var(--muted)]">
                      Chosen by <b className="text-[var(--ink)]">{gallery.clientName.trim()}</b>
                    </p>
                  </div>
                </div>
                <span className="omni-tag-violet rounded-full px-3 py-1 text-xs font-bold">
                  {albumChoices.length} chosen
                </span>
              </div>

              {albumChoices.length === 0 ? (
                <div className="omni-well mt-4 rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-xs font-semibold text-[var(--muted)]">
                  Client innum Album Template choose pannala.
                </div>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {albumChoices.map((ch) => {
                    const tp = s.albumTemplates.find((t) => t.id === ch.templateId);
                    const chosenFiles = ch.photoIds
                      .map((id) => files.find((f) => f.id === id))
                      .filter((f): f is LowResFileDto => !!f);

                    return (
                      <div
                        key={ch.templateId}
                        className="omni-well rounded-[22px] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            {tp?.preview ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={tp.preview}
                                alt={ch.name}
                                className="h-16 w-24 shrink-0 rounded-xl object-cover ring-1 ring-[var(--line)]"
                              />
                            ) : (
                              <span className="grid h-14 w-16 shrink-0 place-items-center rounded-xl bg-[#111318] text-violet-300">
                                <BookOpen size={20} />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-[var(--ink)]">
                                {ch.name}
                              </div>
                              <div className="mt-0.5 text-xs font-medium text-[var(--muted)]">
                                {ch.code} ·{" "}
                                <b className="text-[var(--ink)]">
                                  {chosenFiles.length} photo
                                  {chosenFiles.length === 1 ? "" : "s"}
                                </b>{" "}
                                assigned
                              </div>
                              {ch.chosenAt && (
                                <div className="mt-0.5 text-[11px] font-medium text-[var(--muted)]">
                                  Chosen{" "}
                                  {new Date(ch.chosenAt).toLocaleDateString(
                                    "en-IN",
                                    {
                                      day: "2-digit",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    }
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await openAlbumTemplatePdf(ch.templateId);
                              if (!ok) toast("Template PDF file is not available on disk yet", "info");
                            }}
                            className="omni-btn-dark inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition"
                          >
                            <ExternalLink size={11} /> Template PDF
                          </button>
                        </div>

                        {chosenFiles.length > 0 && (
                          <div className="mt-3 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
                            {chosenFiles.map((f) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={f.id}
                                src={f.thumbUrl || f.previewUrl}
                                alt={f.originalFileName}
                                title={f.originalFileName}
                                className="h-11 w-11 rounded-lg object-cover ring-1 ring-[var(--line)]"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== SELECTED PHOTOS GRID ==================== */}
          {shown.length === 0 ? (
            only !== "albums" && (
              <div className="omni-well rounded-[26px] border border-dashed border-[var(--line)] p-14 text-center text-sm font-semibold text-[var(--muted)]">
                Client innum entha photo-vum pick pannala.
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {shown.map((f) => {
                const matchedAlbums = albumChoices.filter((c) =>
                  c.photoIds.includes(f.id)
                );
                return (
                  <div
                    key={f.id}
                    className={cn(
                      "omni-card overflow-hidden rounded-[22px] p-2.5 transition-all hover:-translate-y-0.5",
                      f.clientFavorite ? "ring-2 ring-amber-400" : ""
                    )}
                  >
                    <div className="relative aspect-[4/3] overflow-hidden rounded-[16px] bg-[#111318]">
                      {f.originalUrl || f.previewUrl || f.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={
                            (orig ? f.originalUrl : undefined) ||
                            f.previewUrl ||
                            f.thumbUrl
                          }
                          alt={f.originalFileName}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                        {f.clientSelected && (
                          <span className="omni-tag-mint rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs">
                            ✓ Selected
                          </span>
                        )}
                        {f.clientFavorite ? (
                          <span className="omni-tag-amber inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                            <Star size={10} className="fill-current" /> Priority
                          </span>
                        ) : null}
                        {matchedAlbums.map((al) => (
                          <span
                            key={al.templateId}
                            className="omni-tag-violet inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                          >
                            <BookOpen size={10} /> {al.name}
                          </span>
                        ))}
                        {f.clientComment ? (
                          <span
                            title={f.clientComment}
                            className="inline-flex items-center rounded-full bg-white/90 px-2 py-0.5 text-[#111318]"
                          >
                            <MessageSquare size={10} />
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="space-y-1.5 px-1.5 pb-1 pt-2.5">
                      <div
                        className="truncate text-xs font-bold text-[var(--ink)]"
                        title={f.originalFileName}
                      >
                        {f.originalFileName}
                      </div>
                      <div
                        className="truncate font-mono text-[10px] font-medium text-[var(--muted)]"
                        title={f.originalFileId}
                      >
                        ID: {f.originalFileId}
                      </div>
                      {f.clientComment ? (
                        <div className="omni-well line-clamp-2 rounded-xl px-2.5 py-1 text-[11px] font-medium text-[var(--ink)]">
                          “{f.clientComment}”
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {f.originalDownloadUrl ? (
                          <a
                            href={f.originalDownloadUrl}
                            className="omni-btn-dark inline-flex h-7.5 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition"
                          >
                            <Download size={11} /> Download
                          </a>
                        ) : null}
                        <a
                          href={`https://drive.google.com/file/d/${encodeURIComponent(
                            f.originalFileId
                          )}/view`}
                          target="_blank"
                          rel="noreferrer"
                          className="omni-btn-ghost inline-flex h-7.5 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition"
                        >
                          <ExternalLink size={11} /> Drive File
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
