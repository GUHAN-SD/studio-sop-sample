"use client";
import * as React from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/format";
import {
  fetchPublicAlbumPagesApi,
  savePublicAlbumChoicesApi,
  type AlbumChoiceDto,
  type PublicAlbumTemplate,
  type PublicGalleryMediaItem,
} from "@/lib/uploads";

/** Client side: choose album design(s) and pick which photos go into each album (Omni Frosted-Glass Design). */
export function ClientAlbumsPanel({
  token,
  password,
  albums,
  initialChoices,
  photos,
  locked,
  submitMode = false,
  onChoicesChange,
}: {
  token: string;
  password?: string;
  albums: PublicAlbumTemplate[];
  initialChoices: AlbumChoiceDto[];
  photos: PublicGalleryMediaItem[];
  locked: boolean;
  submitMode?: boolean;
  onChoicesChange?: (choices: AlbumChoiceDto[]) => void;
}) {
  const [picked, setPicked] = React.useState<Record<string, Set<string>>>(() =>
    Object.fromEntries(
      initialChoices.map((c) => [c.templateId, new Set(c.photoIds)])
    )
  );
  const [active, setActive] = React.useState<string | null>(
    initialChoices[0]?.templateId ?? null
  );
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [view, setView] = React.useState<{
    name: string;
    pages: string[];
    i: number;
  } | null>(null);
  const [viewLoading, setViewLoading] = React.useState<string | null>(null);

  // Photos the client already selected come first; if nothing selected yet, show all
  const selected = photos.filter((p) => p.selected);
  const pool = selected.length > 0 ? selected : photos;

  const persistChoices = React.useCallback(
    async (nextMap: Record<string, Set<string>>, showSavedBanner = true) => {
      setSaving(true);
      try {
        const res = await savePublicAlbumChoicesApi(
          token,
          Object.entries(nextMap).map(([templateId, set]) => ({
            templateId,
            photoIds: [...set],
          })),
          password
        );
        onChoicesChange?.(res.albumChoices);
        if (showSavedBanner) {
          setMsg({
            ok: true,
            text:
              res.albumChoices.length > 0
                ? submitMode
                  ? `Album design submitted (${res.albumChoices.length}) ✓ — Studio-ku send aagiduchu!`
                  : `Album template choice saved (${res.albumChoices.length}) ✓`
                : "Album choice cleared ✓",
          });
        }
      } catch (e) {
        setMsg({
          ok: false,
          text: e instanceof Error ? e.message : "Save aagala",
        });
      } finally {
        setSaving(false);
      }
    },
    [token, password, onChoicesChange, submitMode]
  );

  const toggleAlbum = (id: string) => {
    if (locked) return;
    setPicked((prev) => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
        if (active === id) setActive(Object.keys(next)[0] ?? null);
      } else {
        // Pre-fill with client's already-selected photos so 1 click chooses the Album Template + their selected photos!
        next[id] = new Set(selected.map((p) => p.id));
        setActive(id);
      }
      if (!submitMode) void persistChoices(next, true);
      return next;
    });
  };

  const togglePhoto = (albumId: string, photoId: string) => {
    if (locked) return;
    setPicked((prev) => {
      const set = new Set(prev[albumId] ?? []);
      if (set.has(photoId)) set.delete(photoId);
      else set.add(photoId);
      const next = { ...prev, [albumId]: set };
      if (!submitMode) void persistChoices(next, false);
      return next;
    });
  };

  const openPreview = async (a: PublicAlbumTemplate) => {
    setViewLoading(a.id);
    try {
      const r = await fetchPublicAlbumPagesApi(token, a.id, password);
      setView({
        name: a.name,
        pages: r.pages.length ? r.pages : a.preview ? [a.preview] : [],
        i: 0,
      });
    } catch {
      setView({ name: a.name, pages: a.preview ? [a.preview] : [], i: 0 });
    } finally {
      setViewLoading(null);
    }
  };

  const save = async () => {
    if (submitMode && Object.keys(picked).length === 0) {
      setMsg({ ok: false, text: "First oru album template-a choose pannunga." });
      return;
    }
    await persistChoices(picked, true);
  };

  if (albums.length === 0) {
    return (
      <div className="omni-well rounded-[24px] border border-dashed border-[var(--line)] p-12 text-center text-sm font-semibold text-[var(--muted)]">
        Albums innum add aagala.
      </div>
    );
  }

  const activeAlbum = active ? albums.find((a) => a.id === active) : undefined;

  return (
    <div className="space-y-6">
      {/* Omni Album Banner */}
      <div className="omni-card-dark rounded-[26px] p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-base font-bold text-white">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-violet-400/30 bg-violet-500/20 text-violet-200">
              <BookOpen size={18} />
            </span>
            <div>
              <div>Choose Your Album Design &amp; Assign Photos</div>
              <p className="mt-0.5 text-xs font-medium text-white/70">
                {submitMode
                  ? "Photos already submitted. Ippo album template choose panni Submit Album Design click pannunga."
                  : "Album template choose panni, adhula varanum nu nenaikkira photos-a tick pannunga."}
              </p>
            </div>
          </div>
          {submitMode && !locked && (
            <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/30">
              Unlocked for Album Selection
            </span>
          )}
        </div>
      </div>

      {/* Album Templates Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {albums.map((a) => {
          const on = !!picked[a.id];
          return (
            <div
              key={a.id}
              className={cn(
                "omni-card group overflow-hidden rounded-[24px] p-2.5 transition-all duration-200 hover:-translate-y-0.5",
                on ? "ring-2 ring-violet-500 shadow-[0_18px_38px_-14px_rgba(124,58,237,0.3)]" : ""
              )}
            >
              <button
                type="button"
                onClick={() => void openPreview(a)}
                className="relative block aspect-[4/3] w-full overflow-hidden rounded-[18px] bg-[#111318]"
              >
                {a.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.preview}
                    alt={a.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <span className="grid h-full w-full place-items-center text-white/50">
                    <BookOpen size={28} />
                  </span>
                )}
                <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#111318]/85 px-3 py-1 text-[10.5px] font-bold text-white backdrop-blur-md">
                  {viewLoading === a.id ? (
                    <Loader2 size={11} className="animate-spin text-violet-300" />
                  ) : (
                    <Eye size={11} className="text-violet-300" />
                  )}
                  {a.pageCount} pages
                </span>
                {on && (
                  <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-xs">
                    <Sparkles size={10} className="fill-current" /> Chosen
                  </span>
                )}
              </button>

              <div className="space-y-3 p-2.5">
                <div>
                  <div className="truncate text-sm font-bold text-[var(--ink)]">
                    {a.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] font-medium text-[var(--muted)]">
                    {a.code}
                    {a.tags.length ? ` · ${a.tags.join(", ")}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => toggleAlbum(a.id)}
                  className={cn(
                    "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition disabled:opacity-50",
                    on
                      ? "bg-violet-600 text-white shadow-[0_8px_18px_-6px_rgba(124,58,237,0.5)] hover:bg-violet-700"
                      : "omni-btn-dark"
                  )}
                >
                  <Check size={13} />
                  {on
                    ? `Chosen (${picked[a.id]?.size ?? 0} photos)`
                    : "Choose Album"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Chosen Album Photo Picker */}
      {Object.keys(picked).length > 0 && (
        <div className="omni-card overflow-hidden rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#111318] px-5 py-3.5 text-white">
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.keys(picked).map((id) => {
                const a = albums.find((x) => x.id === id);
                if (!a) return null;
                const isOn = active === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActive(id)}
                    className={cn(
                      "inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-xs transition-all",
                      isOn
                        ? "bg-white font-bold text-[#111318]"
                        : "bg-white/10 font-semibold text-white/75 hover:text-white"
                    )}
                  >
                    {isOn && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#111318] text-white">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    <span>{a.name}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                        isOn
                          ? "bg-[#111318]/12 text-[#111318]"
                          : "bg-white/15 text-white"
                      )}
                    >
                      {picked[id]?.size ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeAlbum && !locked && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setPicked((p) => {
                      const next = {
                        ...p,
                        [activeAlbum.id]: new Set(pool.map((x) => x.id)),
                      };
                      if (!submitMode) void persistChoices(next, true);
                      return next;
                    })
                  }
                  className="rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 font-bold text-white transition hover:bg-white hover:text-[#111318]"
                >
                  Select All ({pool.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPicked((p) => {
                      const next = { ...p, [activeAlbum.id]: new Set<string>() };
                      if (!submitMode) void persistChoices(next, true);
                      return next;
                    })
                  }
                  className="rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 font-bold text-white transition hover:bg-white hover:text-[#111318]"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {activeAlbum && (
            <div className="space-y-3 p-5">
              <div className="text-xs font-medium text-[var(--muted)]">
                Tick photos for{" "}
                <b className="font-bold text-[var(--ink)]">{activeAlbum.name}</b>{" "}
                ({selected.length > 0 ? "your selected photos" : "all shared photos"}):
              </div>

              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {pool.map((p) => {
                  const on = picked[activeAlbum.id]?.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePhoto(activeAlbum.id, p.id)}
                      className={cn(
                        "relative aspect-square overflow-hidden rounded-[18px] bg-[#111318] transition",
                        on
                          ? "ring-3 ring-violet-500 shadow-[0_10px_24px_-6px_rgba(124,58,237,0.45)]"
                          : "opacity-85 ring-1 ring-[var(--line)] hover:opacity-100"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.thumbUrl || p.previewUrl}
                        alt={p.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#111318]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        #{p.number}
                      </span>
                      {on && (
                        <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-violet-600 text-white shadow-xs">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Submit / Save Album Choice CTA */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving || locked || Object.keys(picked).length === 0}
          onClick={() => void save()}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-violet-600 px-6 text-sm font-bold text-white shadow-[0_12px_28px_-6px_rgba(124,58,237,0.5)] transition hover:bg-violet-700 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Check size={15} />
          )}
          {submitMode ? "Submit Album Design to Studio" : "Save Album Choice"}
        </button>
        {locked && (
          <span className="omni-tag-slate rounded-full px-3.5 py-1.5 text-xs font-bold">
            Album selection submitted &amp; locked.
          </span>
        )}
        {msg && (
          <span
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-bold",
              msg.ok ? "omni-tag-mint" : "omni-tag-orchid"
            )}
          >
            {msg.text}
          </span>
        )}
      </div>

      {/* Fullscreen Album Page Lightbox */}
      {view && (
        <div
          className="fixed inset-0 z-[135] flex flex-col bg-[#0B0D12]/95 text-white backdrop-blur-xl"
          onClick={() => setView(null)}
        >
          <div
            className="flex items-center justify-between border-b border-white/10 bg-[#111318] px-5 py-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-sm font-bold text-white">
              {view.name} · Page {view.i + 1} / {Math.max(1, view.pages.length)}
            </span>
            <button
              type="button"
              onClick={() => setView(null)}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 hover:bg-white hover:text-[#111318]"
            >
              <X size={16} />
            </button>
          </div>
          <div
            className="flex flex-1 items-center justify-center gap-3 px-4 py-6"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={view.i === 0}
              onClick={() => setView({ ...view, i: view.i - 1 })}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 bg-[#151925]/90 hover:bg-white hover:text-[#111318] disabled:opacity-30"
            >
              <ChevronLeft size={22} />
            </button>
            {view.pages[view.i] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={view.pages[view.i]}
                alt={view.name}
                className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl"
              />
            )}
            <button
              type="button"
              disabled={view.i >= view.pages.length - 1}
              onClick={() => setView({ ...view, i: view.i + 1 })}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 bg-[#151925]/90 hover:bg-white hover:text-[#111318] disabled:opacity-30"
            >
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
