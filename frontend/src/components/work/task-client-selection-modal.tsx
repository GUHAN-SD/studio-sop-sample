"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  ExternalLink,
  Loader2,
  MessageSquare,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";
import { toast } from "@/components/ui";
import {
  openAlbumTemplatePdf,
  taskClientSelectionApi,
  type TaskClientSelectionDto,
  type TaskClientSelectionPhotoDto,
} from "@/lib/uploads";

function fmtSize(b?: number) {
  if (!b || b <= 0) return "";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Full-screen Cloudboard viewer for the assigned Wedding Album / Photo Editor:
 * Opens the Client's Chosen Selected Photos + Chosen Album Templates (with Template Pages & PDF).
 */
export function TaskClientSelectionModal({
  taskId,
  memberId,
  onClose,
}: {
  taskId: string;
  memberId?: string;
  onClose: () => void;
}) {
  const s = useStore();
  const storeTask = s.tasks.find((x) => x.id === taskId);
  const effectiveMemberId = memberId || storeTask?.editorId;

  const [mounted, setMounted] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [err, setErr] = React.useState<string | null>(null);
  const [data, setData] = React.useState<TaskClientSelectionDto | null>(null);
  const [filter, setFilter] = React.useState<
    "all" | "selected" | "important" | "commented" | "albums"
  >("all");
  const [lightboxIdx, setLightboxIdx] = React.useState<number | null>(null);
  const [viewTpl, setViewTpl] = React.useState<{
    name: string;
    code: string;
    templateId: string;
    pages: string[];
    pageIdx: number;
  } | null>(null);

  React.useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (viewTpl !== null) setViewTpl(null);
        else if (lightboxIdx !== null) setLightboxIdx(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onEsc);
    };
  }, [onClose, lightboxIdx, viewTpl]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setErr(null);
    taskClientSelectionApi(taskId, effectiveMemberId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((e) => {
        if (active) {
          setErr(
            e instanceof Error
              ? e.message
              : "Could not load client selection for this task."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId, effectiveMemberId]);

  const photos = data?.photos ?? [];

  const albums = React.useMemo(() => {
    const apiAlbums = data?.albums ?? [];
    const merged = apiAlbums.map((al) => {
      const storeTp = s.albumTemplates.find((t) => t.id === al.templateId);
      const pages =
        al.pages && al.pages.length > 0
          ? al.pages
          : storeTp?.pages && storeTp.pages.length > 0
            ? storeTp.pages
            : al.preview || storeTp?.preview
              ? [al.preview || storeTp!.preview!]
              : [];
      return {
        ...al,
        preview: al.preview || storeTp?.preview || pages[0],
        pages,
        pageCount: al.pageCount || pages.length,
      };
    });

    // Also fallback to storeTask.albumTemplateId if present in local Zustand store
    if (
      storeTask?.albumTemplateId &&
      !merged.some((a) => a.templateId === storeTask.albumTemplateId)
    ) {
      const tp = s.albumTemplates.find(
        (t) => t.id === storeTask.albumTemplateId
      );
      if (tp) {
        const pages = tp.pages?.length
          ? tp.pages
          : tp.preview
            ? [tp.preview]
            : [];
        merged.push({
          templateId: tp.id,
          code: tp.code,
          name: tp.name,
          preview: tp.preview ?? pages[0],
          pages,
          pageCount: pages.length,
          photos: photos.filter((p) => p.selected),
        });
      }
    }
    return merged;
  }, [data?.albums, s.albumTemplates, storeTask?.albumTemplateId, photos]);

  const shown = React.useMemo(() => {
    return photos.filter((p) => {
      if (filter === "selected") return p.selected;
      if (filter === "important") return p.important;
      if (filter === "commented") return !!p.comment?.trim();
      if (filter === "albums") {
        if (p.albumNames.length > 0) return true;
        return albums.length > 0 && p.selected;
      }
      return true;
    });
  }, [photos, filter, albums.length]);

  const downloadBatch = (list: TaskClientSelectionPhotoDto[]) => {
    const withUrls = list.filter((f) => !!f.downloadUrl);
    if (withUrls.length === 0) {
      toast("No downloadable files available", "info");
      return;
    }
    withUrls.forEach((f, idx) => {
      window.setTimeout(() => {
        const a = document.createElement("a");
        a.href = f.downloadUrl!;
        a.download = f.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 350);
    });
    toast(`Downloading ${withUrls.length} photo(s)…`, "ok");
  };

  const handleOpenTemplatePdf = async (
    al: (typeof albums)[number]
  ) => {
    const ok = await openAlbumTemplatePdf(al.templateId, effectiveMemberId);
    if (!ok) {
      if (al.pages && al.pages.length > 0) {
        setViewTpl({
          name: al.name,
          code: al.code,
          templateId: al.templateId,
          pages: al.pages,
          pageIdx: 0,
        });
      } else {
        toast("Template PDF file is not available on disk yet", "info");
      }
    }
  };

  if (!mounted) return null;

  const chip = (id: typeof filter, label: string, count: number) => {
    const active = filter === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setFilter(id)}
        className={cn(
          "inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3.5 text-xs transition",
          active
            ? "bg-[#FAF6F0] font-extrabold text-[#1C0D06] shadow-xs"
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
          {count}
        </span>
      </button>
    );
  };

  const activePhoto = lightboxIdx !== null ? shown[lightboxIdx] : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] m-0 flex flex-col bg-[#FAF6F0] text-[#1C0D06]"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Cloudboard Dark Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5 text-white sm:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-[#C48A5A]/40 bg-[#6B4A3A]/18 text-[#C48A5A]">
            <Sparkles size={17} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-[#FAF6F0]">
              <span>
                Client Selected Photos &amp; Album Templates
                {data?.clientName ? ` · ${data.clientName}` : ""}
              </span>
              {albums.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  <BookOpen size={11} /> {albums.length} Album Template
                  {albums.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <div className="text-xs font-medium text-[#E7D6C1]">
              {data?.taskTitle
                ? `${data.taskTitle}${data.eventName ? ` · ${data.eventName}` : ""} · `
                : ""}
              {photos.length} selected photo{photos.length === 1 ? "" : "s"} ·{" "}
              {albums.length} chosen album template
              {albums.length === 1 ? "" : "s"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!loading && !err && (
            <>
              <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-[#5C453A] bg-[#2C180E] p-1">
                {chip("all", "All", photos.length)}
                {chip(
                  "selected",
                  "Selected",
                  photos.filter((p) => p.selected).length
                )}
                {chip(
                  "important",
                  "Priority ★",
                  photos.filter((p) => p.important).length
                )}
                {chip(
                  "commented",
                  "Notes",
                  photos.filter((p) => !!p.comment?.trim()).length
                )}
                {chip("albums", "Album Templates", albums.length)}
              </div>

              {photos.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(shown.map((f) => f.fileName).join("\n"))
                      .then(() => toast("File names copied ✓", "ok"))
                      .catch(() => toast("Could not copy", "bad"))
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                >
                  <Copy size={12} /> Copy Names
                </button>
              )}

              {data?.zipUrl && (
                <a
                  href={data.zipUrl}
                  download=""
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(196,138,90,0.45)] transition hover:bg-[#5B3E30]"
                >
                  <Download size={12} /> Download All (.zip)
                </a>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto max-w-[1480px] space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[26px] border border-[#E7D6C1] bg-white py-24">
              <Loader2 size={28} className="animate-spin text-[#C48A5A]" />
              <span className="text-sm font-bold text-[#1C0D06]">
                Loading Client Selected Photos &amp; Album Templates…
              </span>
            </div>
          ) : err ? (
            <div className="rounded-[26px] border border-[#E7D6C1] bg-white p-12 text-center text-sm font-bold text-[#1C0D06]">
              {err}
            </div>
          ) : (
            <>
              {/* ==================== CHOSEN ALBUM TEMPLATES SECTION ==================== */}
              <div className="rounded-[26px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_36px_-16px_rgba(28,13,6,0.10)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-2xl bg-[#1C0D06] text-[#C48A5A]">
                      <BookOpen size={17} />
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#1C0D06] sm:text-base">
                        Client Chosen Album Templates ({albums.length})
                      </h3>
                      <p className="text-xs font-medium text-[#6E5340]">
                        Template design &amp; photos picked by{" "}
                        <b className="text-[#1C0D06]">{data?.clientName}</b> for
                        this album task
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#6B4A3A] px-3 py-1 text-xs font-extrabold text-white">
                    {albums.length} chosen
                  </span>
                </div>

                {albums.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-[#C8C2B4] bg-[#FAF6F0] p-6 text-center text-xs font-bold text-[#6E5340]">
                    Client innum Album Template choose pannala.
                  </div>
                ) : (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {albums.map((al) => (
                      <div
                        key={al.templateId}
                        className="rounded-[22px] border border-[#C48A5A]/45 bg-[#FAF6F0] p-4 shadow-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            {al.preview ? (
                              <button
                                type="button"
                                onClick={() =>
                                  al.pages?.length
                                    ? setViewTpl({
                                        name: al.name,
                                        code: al.code,
                                        templateId: al.templateId,
                                        pages: al.pages,
                                        pageIdx: 0,
                                      })
                                    : void handleOpenTemplatePdf(al)
                                }
                                className="group relative h-20 w-28 shrink-0 overflow-hidden rounded-xl ring-2 ring-[#C48A5A]/50 transition hover:ring-[#1C0D06]"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={al.preview}
                                  alt={al.name}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ) : (
                              <span className="grid h-16 w-20 shrink-0 place-items-center rounded-xl bg-[#1C0D06] text-[#C48A5A]">
                                <BookOpen size={22} />
                              </span>
                            )}
                            <div className="min-w-0">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                                ✓ Chosen Template · {al.code}
                              </span>
                              <div className="mt-1 truncate text-base font-extrabold text-[#1C0D06]">
                                {al.name}
                              </div>
                              <div className="mt-0.5 text-xs font-semibold text-[#6E5340]">
                                {al.pageCount
                                  ? `${al.pageCount} template page${al.pageCount === 1 ? "" : "s"} · `
                                  : ""}
                                <b className="text-[#1C0D06]">
                                  {al.photos.length} photo
                                  {al.photos.length === 1 ? "" : "s"}
                                </b>{" "}
                                for layout
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {al.pages && al.pages.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setViewTpl({
                                    name: al.name,
                                    code: al.code,
                                    templateId: al.templateId,
                                    pages: al.pages!,
                                    pageIdx: 0,
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-full bg-[#6B4A3A] px-3 text-[11px] font-extrabold text-white transition hover:bg-[#5B3E30]"
                              >
                                <Eye size={11} /> View Pages ({al.pages.length})
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleOpenTemplatePdf(al)}
                              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1C0D06] px-3 text-[11px] font-extrabold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white"
                            >
                              <ExternalLink size={11} /> Template PDF
                            </button>
                            {data?.canDownload && al.photos.length > 0 && (
                              <button
                                type="button"
                                onClick={() => downloadBatch(al.photos)}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#1C0D06]/25 bg-white px-3 text-[11px] font-extrabold text-[#1C0D06] transition hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                              >
                                <Download size={11} /> Photos
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Template Page Strip Preview */}
                        {al.pages && al.pages.length > 1 && (
                          <div className="mt-3">
                            <div className="mb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                              Album Template Pages ({al.pages.length})
                            </div>
                            <div className="flex gap-2 overflow-x-auto pb-1">
                              {al.pages.slice(0, 12).map((pg, pIdx) => (
                                <button
                                  key={pIdx}
                                  type="button"
                                  onClick={() =>
                                    setViewTpl({
                                      name: al.name,
                                      code: al.code,
                                      templateId: al.templateId,
                                      pages: al.pages!,
                                      pageIdx: pIdx,
                                    })
                                  }
                                  className="relative shrink-0 overflow-hidden rounded-lg ring-1 ring-[#E7D6C1] transition hover:ring-2 hover:ring-[#C48A5A]"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={pg}
                                    alt={`Page ${pIdx + 1}`}
                                    className="h-14 w-20 object-cover"
                                  />
                                  <span className="absolute bottom-0.5 right-0.5 rounded bg-[#1C0D06]/85 px-1 text-[9px] font-bold text-[#FAF6F0]">
                                    P{pIdx + 1}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {al.photos.length > 0 && (
                          <div className="mt-3">
                            <div className="mb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                              Client Photos ({al.photos.length})
                            </div>
                            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
                              {al.photos.map((p) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  key={p.id}
                                  src={p.thumbUrl || p.previewUrl}
                                  alt={p.fileName}
                                  title={p.fileName}
                                  className="h-11 w-11 rounded-lg object-cover ring-1 ring-[#E7D6C1]"
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ==================== CLIENT SELECTED PHOTOS GRID ==================== */}
              {shown.length === 0 ? (
                filter !== "albums" && (
                  <div className="rounded-[26px] border border-dashed border-[#C8C2B4] bg-white p-14 text-center text-sm font-bold text-[#6E5340]">
                    Client innum entha photo-vum select pannala.
                  </div>
                )
              ) : (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {shown.map((f, idx) => (
                    <div
                      key={f.id}
                      className={cn(
                        "overflow-hidden rounded-[22px] bg-white p-2 shadow-[0_12px_28px_-14px_rgba(28,13,6,0.12)] transition-all hover:-translate-y-0.5",
                        f.important
                          ? "ring-2 ring-[#1C0D06]"
                          : "border border-[#E7D6C1] hover:border-[#C48A5A]"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxIdx(idx)}
                        className="relative block aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-[#1C0D06]"
                      >
                        {f.previewUrl || f.thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={f.previewUrl || f.thumbUrl}
                            alt={f.fileName}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                          {f.selected && (
                            <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                              ✓ Selected
                            </span>
                          )}
                          {f.important && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                              <Star
                                size={10}
                                className="fill-current text-[#C48A5A]"
                              />{" "}
                              Priority
                            </span>
                          )}
                          {f.albumNames.map((nm) => (
                            <span
                              key={nm}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1C0D06]"
                            >
                              <BookOpen size={10} className="text-[#C48A5A]" />{" "}
                              {nm}
                            </span>
                          ))}
                          {f.comment && (
                            <span
                              title={f.comment}
                              className="inline-flex items-center rounded-full bg-[#FAF6F0] px-2 py-0.5 text-[#1C0D06]"
                            >
                              <MessageSquare size={10} />
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="space-y-1.5 px-2 pb-1.5 pt-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="truncate text-xs font-extrabold text-[#1C0D06]"
                            title={f.fileName}
                          >
                            {f.fileName}
                          </span>
                          {f.sizeBytes > 0 && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#6E5340]">
                              {fmtSize(f.sizeBytes)}
                            </span>
                          )}
                        </div>

                        {f.comment && (
                          <div className="line-clamp-2 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#1C0D06]">
                            “{f.comment}”
                          </div>
                        )}

                        {f.downloadUrl && (
                          <div className="pt-1">
                            <a
                              href={f.downloadUrl}
                              download={f.fileName}
                              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#6B4A3A] px-3 text-[11px] font-extrabold text-white transition hover:bg-[#5B3E30]"
                            >
                              <Download size={11} /> Download Original
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Full-Screen Album Template Page Viewer */}
      {viewTpl && (
        <div
          className="fixed inset-0 z-[210] flex flex-col bg-[#140905]/95 text-[#FAF6F0] backdrop-blur-md"
          onClick={() => setViewTpl(null)}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewTpl(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <div>
                <div className="text-sm font-extrabold text-white">
                  {viewTpl.name} · {viewTpl.code}
                </div>
                <div className="text-xs text-[#E7D6C1]">
                  Template Page {viewTpl.pageIdx + 1} of {viewTpl.pages.length}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void openAlbumTemplatePdf(
                    viewTpl.templateId,
                    effectiveMemberId
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white"
              >
                <ExternalLink size={13} /> Open PDF
              </button>
              <button
                type="button"
                onClick={() => setViewTpl(null)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#5C453A] bg-[#2C180E] text-[#FAF6F0]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="flex flex-1 items-center justify-center gap-3 px-4 py-6"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={viewTpl.pageIdx === 0}
              onClick={() =>
                setViewTpl((v) =>
                  v ? { ...v, pageIdx: Math.max(0, v.pageIdx - 1) } : null
                )
              }
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06] text-[#FAF6F0] disabled:opacity-30"
            >
              <ChevronLeft size={22} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={viewTpl.pages[viewTpl.pageIdx]}
              alt={`Page ${viewTpl.pageIdx + 1}`}
              className="max-h-[80vh] max-w-full rounded-2xl bg-white object-contain shadow-2xl"
            />
            <button
              type="button"
              disabled={viewTpl.pageIdx >= viewTpl.pages.length - 1}
              onClick={() =>
                setViewTpl((v) =>
                  v
                    ? {
                        ...v,
                        pageIdx: Math.min(v.pages.length - 1, v.pageIdx + 1),
                      }
                    : null
                )
              }
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06] text-[#FAF6F0] disabled:opacity-30"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {activePhoto && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[210] flex flex-col bg-[#140905]/95 text-[#FAF6F0] backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="flex items-center justify-between border-b border-[#5C453A] bg-[#1C0D06] px-5 py-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#6B4A3A] bg-[#2C180E] px-3.5 text-xs font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold text-white">
                  {activePhoto.fileName}
                </div>
                {activePhoto.comment && (
                  <div className="truncate text-xs font-semibold text-[#C48A5A]">
                    Client note: “{activePhoto.comment}”
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activePhoto.downloadUrl && (
                <a
                  href={activePhoto.downloadUrl}
                  download={activePhoto.fileName}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white"
                >
                  <Download size={13} /> Download
                </a>
              )}
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#5C453A] bg-[#2C180E] text-[#FAF6F0]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="flex flex-1 items-center justify-center gap-3 px-4 py-6"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={lightboxIdx === 0}
              onClick={() => setLightboxIdx((i) => Math.max(0, (i ?? 1) - 1))}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06] text-[#FAF6F0] disabled:opacity-30"
            >
              <ChevronLeft size={22} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activePhoto.previewUrl || activePhoto.thumbUrl}
              alt={activePhoto.fileName}
              className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
            <button
              type="button"
              disabled={lightboxIdx >= shown.length - 1}
              onClick={() =>
                setLightboxIdx((i) => Math.min(shown.length - 1, (i ?? 0) + 1))
              }
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06] text-[#FAF6F0] disabled:opacity-30"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
