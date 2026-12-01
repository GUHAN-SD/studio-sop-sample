"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Grid,
  LayoutGrid,
  Lock,
  Maximize2,
  MessageSquare,
  Pencil,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  ThumbsUp,
  Trash2,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  fetchPublicClientGalleryApi,
  reviewPublicGalleryVideoApi,
  selectPublicGalleryPhotoApi,
  submitPublicClientGalleryApi,
  type PublicClientGalleryResponse,
  type PublicClientGalleryVideo,
} from "@/lib/uploads";
import { ClientAlbumsPanel } from "@/components/client-gallery/albums-panel";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { cn, dShort } from "@/lib/format";

const QUICK_PHOTO_NOTES = [
  "Album Cover",
  "Highlight Spread",
  "Brighten slightly",
  "Black & White edit",
  "Close-up crop",
  "Frame / Print",
] as const;

function fmtFileSize(b?: number): string {
  if (!b || b <= 0) return "";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fileInfo(p: {
  fileName?: string;
  title: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}): string {
  return [
    p.width && p.height ? `${p.width}×${p.height}` : "",
    fmtFileSize(p.sizeBytes),
  ]
    .filter(Boolean)
    .join(" · ");
}

function fmtVideoTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function ClientGalleryView({ token }: { token: string }) {
  const [data, setData] = React.useState<PublicClientGalleryResponse | null>(
    null
  );
  const [loading, setLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [passwordInput, setPasswordInput] = React.useState<string>("");
  const [unlockedPassword, setUnlockedPassword] = React.useState<
    string | undefined
  >(undefined);
  const [unlocking, setUnlocking] = React.useState<boolean>(false);

  // Function-wise & Media-type tabs
  const [activeFunction, setActiveFunction] = React.useState<string>("all");
  const [mediaTab, setMediaTab] = React.useState<
    "photos" | "videos" | "albums"
  >("photos");

  // Photo Gallery UI states
  const [filter, setFilter] = React.useState<
    "all" | "selected" | "important" | "commented" | "not_selected"
  >("all");
  const [search, setSearch] = React.useState<string>("");
  const [denseGrid, setDenseGrid] = React.useState<boolean>(false);
  const [lightboxIdx, setLightboxIdx] = React.useState<number | null>(null);
  const [zoom, setZoom] = React.useState<number>(1);
  const [commentModalPhotoId, setCommentModalPhotoId] = React.useState<
    string | null
  >(null);
  const [commentDraft, setCommentDraft] = React.useState<string>("");
  const [submittedBanner, setSubmittedBanner] = React.useState<boolean>(false);
  const [submittingLock, setSubmittingLock] = React.useState<boolean>(false);

  // Video Review UI states
  const [videoCommentDrafts, setVideoCommentDrafts] = React.useState<
    Record<string, string>
  >({});
  const [videoTimestamps, setVideoTimestamps] = React.useState<
    Record<string, number>
  >({});
  const [savingVideoId, setSavingVideoId] = React.useState<string | null>(null);

  const loadGallery = React.useCallback(
    async (pwd?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPublicClientGalleryApi(token, pwd);
        setData(res);
        if (!res.requiresPassword && pwd) {
          setUnlockedPassword(pwd);
        }
        if (res.gallery?.functionName && activeFunction === "all") {
          setActiveFunction(res.gallery.functionName);
        }
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not load this client gallery."
        );
      } finally {
        setLoading(false);
      }
    },
    [token, activeFunction]
  );

  React.useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  // Prevent search engine indexing of private client gallery links
  React.useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) return;
    setUnlocking(true);
    try {
      await loadGallery(passwordInput.trim());
    } finally {
      setUnlocking(false);
    }
  };

  const isGalleryLocked = !!(
    data?.gallery?.galleryLocked || data?.gallery?.locked
  );
  const isAlbumsLocked =
    isGalleryLocked && (data?.albumChoices?.length ?? 0) > 0;
  const albumPendingAfterLock =
    isGalleryLocked &&
    (data?.albums?.length ?? 0) > 0 &&
    (data?.albumChoices?.length ?? 0) === 0;

  // Toggle Selected or Priority (Important automatically sets Selected = true)
  const handleToggleSelect = React.useCallback(
    async (photoId: string, field: "selected" | "important") => {
      if (
        !data?.gallery?.allowSelection ||
        isGalleryLocked ||
        !data.photos
      )
        return;
      const target = data.photos.find((p) => p.id === photoId);
      if (!target) return;

      const currentImportant = !!(target.important || target.favorite);
      let nextSelected = target.selected;
      let nextImportant = currentImportant;

      if (field === "important") {
        nextImportant = !currentImportant;
        if (nextImportant) {
          nextSelected = true;
        }
      } else {
        nextSelected = !target.selected;
        if (!nextSelected) {
          nextImportant = false;
        }
      }

      // Optimistic update
      setData((prev) => {
        if (!prev || !prev.photos || !prev.gallery) return prev;
        const updatedPhotos = prev.photos.map((p) =>
          p.id === photoId
            ? {
              ...p,
              selected: nextSelected,
              important: nextImportant,
              favorite: nextImportant,
            }
            : p
        );
        const selCount = updatedPhotos.filter((p) => p.selected).length;
        const impCount = updatedPhotos.filter(
          (p) => p.important || p.favorite
        ).length;
        return {
          ...prev,
          photos: updatedPhotos,
          gallery: {
            ...prev.gallery,
            selectedCount: selCount,
            favoriteCount: impCount,
            importantCount: impCount,
          },
        };
      });

      try {
        await selectPublicGalleryPhotoApi(token, {
          fileId: photoId,
          selected: nextSelected,
          important: nextImportant,
          favorite: nextImportant,
          password: unlockedPassword,
        });
      } catch {
        void loadGallery(unlockedPassword);
      }
    },
    [data, isGalleryLocked, token, unlockedPassword, loadGallery]
  );

  const saveCommentText = async (pid: string, rawText: string) => {
    if (!data?.photos || isGalleryLocked) return;
    const text = rawText.trim();
    setData((prev) => {
      if (!prev || !prev.photos) return prev;
      return {
        ...prev,
        photos: prev.photos.map((p) =>
          p.id === pid ? { ...p, comment: text || undefined } : p
        ),
      };
    });
    setCommentModalPhotoId(null);
    try {
      await selectPublicGalleryPhotoApi(token, {
        fileId: pid,
        comment: text,
        password: unlockedPassword,
      });
    } catch {
      void loadGallery(unlockedPassword);
    }
  };

  const handleSaveComment = async () => {
    if (!commentModalPhotoId) return;
    await saveCommentText(commentModalPhotoId, commentDraft);
  };

  // Final Submit & Lock Gallery
  const handleSubmitFinalSelection = async () => {
    if (!data?.gallery || isGalleryLocked) return;
    setSubmittingLock(true);
    try {
      const res = await submitPublicClientGalleryApi(token, unlockedPassword);
      setData((prev) =>
        prev && prev.gallery
          ? {
            ...prev,
            gallery: {
              ...prev.gallery,
              galleryLocked: true,
              locked: true,
              submittedAt: new Date().toISOString(),
              selectionAttemptsUsed:
                (res as { selectionAttemptsUsed?: number })?.selectionAttemptsUsed ??
                (prev.gallery.selectionAttemptsUsed ?? 0) + 1,
            },
          }
          : prev
      );
      setSubmittedBanner(true);
    } catch {
      setSubmittedBanner(true);
    } finally {
      setSubmittingLock(false);
    }
  };

  // Client Video Review & Timestamped Comments
  const handleVideoReviewUpdate = async (
    video: PublicClientGalleryVideo,
    opts: {
      reviewStatus?: "pending" | "approved" | "correction_requested";
      preferred?: boolean;
      important?: boolean;
      addTimestampComment?: boolean;
    }
  ) => {
    if (isGalleryLocked) return;
    setSavingVideoId(video.id);
    const draftText = (videoCommentDrafts[video.id] || "").trim();
    const currentSec = videoTimestamps[video.id] ?? 0;
    const tsFormatted = fmtVideoTimestamp(currentSec);

    let nextPreferred = opts.preferred;
    let nextImportant = opts.important;
    if (nextImportant === true) {
      nextPreferred = true;
    }
    if (nextPreferred === false) {
      nextImportant = false;
    }

    try {
      const res = await reviewPublicGalleryVideoApi(token, {
        fileId: video.id,
        videoReviewStatus: opts.reviewStatus,
        preferred: nextPreferred,
        important: nextImportant,
        commentText: opts.addTimestampComment ? draftText : undefined,
        timestampSec: opts.addTimestampComment ? currentSec : undefined,
        timestampLabel: opts.addTimestampComment ? tsFormatted : undefined,
        password: unlockedPassword,
      });

      setData((prev) => {
        if (!prev || !prev.videos) return prev;
        return {
          ...prev,
          videos: prev.videos.map((v) =>
            v.id === video.id
              ? {
                ...v,
                videoReviewStatus: opts.reviewStatus ?? v.videoReviewStatus,
                selected:
                  nextPreferred !== undefined ? nextPreferred : v.selected,
                preferred:
                  nextPreferred !== undefined ? nextPreferred : v.preferred,
                important:
                  nextImportant !== undefined ? nextImportant : v.important,
                favorite:
                  nextImportant !== undefined ? nextImportant : v.favorite,
                videoComments: res.videoComments ?? v.videoComments,
              }
              : v
          ),
        };
      });

      if (opts.addTimestampComment) {
        setVideoCommentDrafts((prev) => ({ ...prev, [video.id]: "" }));
      }
    } catch {
      void loadGallery(unlockedPassword);
    } finally {
      setSavingVideoId(null);
    }
  };

  const photos = data?.photos ?? [];
  const videos = data?.videos ?? [];

  // Derive distinct Function tabs
  const functionNames = React.useMemo(() => {
    const set = new Set<string>();
    if (data?.gallery?.functionName) set.add(data.gallery.functionName);
    if (data?.gallery?.eventName) set.add(data.gallery.eventName);
    for (const p of photos) {
      if (p.functionName) set.add(p.functionName);
    }
    for (const v of videos) {
      if (v.functionName) set.add(v.functionName);
    }
    if (set.size === 0) set.add("Reception");
    return Array.from(set);
  }, [data?.gallery?.functionName, data?.gallery?.eventName, photos, videos]);

  const functionScopedPhotos = React.useMemo(() => {
    if (activeFunction === "all" || functionNames.length <= 1) return photos;
    return photos.filter(
      (p) =>
        (p.functionName ||
          data?.gallery?.functionName ||
          data?.gallery?.eventName ||
          "Reception") === activeFunction
    );
  }, [
    photos,
    activeFunction,
    functionNames.length,
    data?.gallery?.functionName,
    data?.gallery?.eventName,
  ]);

  const functionScopedVideos = React.useMemo(() => {
    if (activeFunction === "all" || functionNames.length <= 1) return videos;
    return videos.filter(
      (v) =>
        (v.functionName ||
          data?.gallery?.functionName ||
          data?.gallery?.eventName ||
          "Reception") === activeFunction
    );
  }, [
    videos,
    activeFunction,
    functionNames.length,
    data?.gallery?.functionName,
    data?.gallery?.eventName,
  ]);

  const filteredPhotos = React.useMemo(() => {
    return functionScopedPhotos.filter((p) => {
      const isImp = !!(p.important || p.favorite);
      if (filter === "selected" && !p.selected) return false;
      if (filter === "important" && !isImp) return false;
      if (filter === "commented" && !p.comment?.trim()) return false;
      if (filter === "not_selected" && p.selected) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !p.title.toLowerCase().includes(q) &&
          !(p.originalFileName || "").toLowerCase().includes(q) &&
          !String(p.number).includes(q) &&
          !(p.comment || "").toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [functionScopedPhotos, filter, search]);

  // Keyboard navigation & shortcuts for Full-Screen Photo Viewer (S = Select, I = Priority, Left/Right, Esc)
  React.useEffect(() => {
    if (lightboxIdx === null) return;
    const currentPhoto = filteredPhotos[lightboxIdx];
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key === "Escape") {
        setLightboxIdx(null);
      } else if (e.key === "ArrowRight") {
        setZoom(1);
        setLightboxIdx((prev) =>
          prev === null ? null : (prev + 1) % Math.max(1, filteredPhotos.length)
        );
      } else if (e.key === "ArrowLeft") {
        setZoom(1);
        setLightboxIdx((prev) =>
          prev === null
            ? null
            : (prev - 1 + Math.max(1, filteredPhotos.length)) %
            Math.max(1, filteredPhotos.length)
        );
      } else if ((e.key === "s" || e.key === "S") && currentPhoto) {
        e.preventDefault();
        void handleToggleSelect(currentPhoto.id, "selected");
      } else if ((e.key === "i" || e.key === "I") && currentPhoto) {
        e.preventDefault();
        void handleToggleSelect(currentPhoto.id, "important");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, filteredPhotos, handleToggleSelect]);

  // Auto-switch initial tab when Photos count is 0
  React.useEffect(() => {
    if (!data) return;
    if ((data.photos?.length ?? 0) === 0 && mediaTab === "photos") {
      if ((data.videos?.length ?? 0) > 0) setMediaTab("videos");
      else if ((data.albums?.length ?? 0) > 0) setMediaTab("albums");
    }
  }, [data, mediaTab]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6F0] px-4 text-[#1C0D06]">
        <div className="flex h-15 w-15 animate-pulse items-center justify-center rounded-[22px] bg-[#1C0D06] text-[#C48A5A] shadow-[0_16px_36px_-10px_rgba(28,13,6,0.35)]">
          <Camera size={26} />
        </div>
        <p className="mt-3.5 text-sm font-extrabold text-[#1C0D06]">
          Loading your private studio gallery…
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6F0] px-4 text-[#1C0D06]">
        <div className="max-w-md rounded-[30px] border border-[#E7D6C1] bg-white p-8 text-center shadow-[0_24px_60px_-18px_rgba(28,13,6,0.14)]">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#1C0D06] text-[#C48A5A]">
            <ShieldAlert size={26} />
          </span>
          <h1 className="mt-4 text-lg font-extrabold text-[#1C0D06]">
            Gallery Unavailable
          </h1>
          <p className="mt-2 text-sm font-medium text-[#6E5340]">
            {error ||
              "This gallery link is invalid, expired, or has been disabled by the studio."}
          </p>
        </div>
      </div>
    );
  }

  // Password Gate
  if (data.requiresPassword) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6F0] px-4 text-[#1C0D06]">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-md overflow-hidden rounded-[32px] border border-[#E7D6C1] bg-white shadow-[0_28px_70px_-18px_rgba(28,13,6,0.18)]"
        >
          <div className="flex items-center gap-3.5 bg-[#1C0D06] px-7 py-6 text-[#FAF6F0]">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#C48A5A]/40 bg-[#6B4A3A]/20 text-[#C48A5A]">
              <Lock size={20} />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#C48A5A]">
                {data.studio.name}
              </div>
              <h1 className="text-lg font-extrabold text-[#FAF6F0]">
                {data.projectName || "Private Client Gallery"}
              </h1>
            </div>
          </div>

          <div className="space-y-5 p-7">
            <p className="text-xs font-medium text-[#6E5340]">
              This studio gallery is privately shared for{" "}
              <b className="font-extrabold text-[#1C0D06]">{data.clientName}</b>
              . Enter the access password provided by the studio.
            </p>

            <div>
              <input
                type="password"
                autoFocus
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter gallery password…"
                className="h-11 w-full rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-5 text-sm font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A] focus:bg-white"
              />
              {data.passwordInvalid && (
                <p className="mt-2 rounded-xl border border-[#C48A5A] bg-[#E7D6C1] px-3 py-1.5 text-xs font-bold text-[#1C0D06]">
                  Incorrect password. Please try again.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={unlocking || !passwordInput.trim()}
              className="h-11 w-full rounded-full bg-[#6B4A3A] text-sm font-extrabold text-white shadow-[0_12px_26px_-6px_rgba(196,138,90,0.55)] transition hover:bg-[#5B3E30] disabled:opacity-50"
            >
              {unlocking ? "Unlocking…" : "Open Studio Gallery"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const g = data.gallery!;
  const activePhoto = lightboxIdx !== null ? filteredPhotos[lightboxIdx] : null;
  const commentPhoto = commentModalPhotoId
    ? photos.find((p) => p.id === commentModalPhotoId) ?? null
    : null;
  const totalPhotosCount = functionScopedPhotos.length;
  const selectedPhotosCount = functionScopedPhotos.filter(
    (p) => p.selected
  ).length;
  const importantPhotosCount = functionScopedPhotos.filter(
    (p) => p.important || p.favorite
  ).length;
  const commentedPhotosCount = functionScopedPhotos.filter((p) =>
    Boolean(p.comment?.trim())
  ).length;
  const notSelectedPhotosCount = Math.max(
    0,
    totalPhotosCount - selectedPhotosCount
  );
  const limitPct = g.selectionLimit
    ? Math.min(100, Math.round((selectedPhotosCount / g.selectionLimit) * 100))
    : totalPhotosCount > 0
      ? Math.min(100, Math.round((selectedPhotosCount / totalPhotosCount) * 100))
      : 0;

  const openNoteModalFor = (p: { id: string; comment?: string }) => {
    if (isGalleryLocked) return;
    setCommentModalPhotoId(p.id);
    setCommentDraft(p.comment || "");
  };

  return (
    <div className="omni-surface min-h-screen text-[var(--ink)]">
      {/* ==================== TOP OMNI OBSIDIAN MASTHEAD ==================== */}
      <header className="sticky top-0 z-30 shadow-[0_14px_34px_-18px_rgba(17,19,24,0.35)]">
        <div className="border-b border-white/10 bg-[#111318] text-white">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-7">
            <div className="flex items-center gap-3.5">
              {data.studio.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.studio.logo}
                  alt={data.studio.name}
                  className="h-11 w-11 rounded-2xl object-cover ring-2 ring-violet-400/50"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/30 bg-violet-500/20 text-violet-200">
                  <Camera size={19} />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-violet-300">
                  <span>{data.studio.name}</span>
                  <span className="text-white/40">•</span>
                  <span>Client Selection Gallery</span>
                </div>
                <h1 className="text-base font-bold leading-tight tracking-tight text-white sm:text-lg">
                  {g.projectName}
                </h1>
              </div>
            </div>

            {/* Selection Counter Pills & Primary CTA */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <ThemeModeToggle variant="pill" onDarkHeader />
              <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 font-semibold text-white/80">
                Photos:{" "}
                <b className="font-bold text-white">{totalPhotosCount}</b>
              </span>
              <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-3.5 font-bold text-emerald-100">
                ✓ Selected:{" "}
                <b className="font-bold text-white">{selectedPhotosCount}</b>
                {g.selectionLimit ? (
                  <b className="text-emerald-200"> / {g.selectionLimit}</b>
                ) : null}
              </span>
              <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-white px-3.5 font-bold text-[#111318]">
                <Star size={11} className="fill-current text-amber-500" />{" "}
                Priority: <b>{importantPhotosCount}</b>
              </span>

              <span className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-[11px] font-semibold text-white/80">
                Attempt{" "}
                <b className="font-mono font-bold text-white">
                  {g.selectionAttemptsUsed ?? (isGalleryLocked ? 1 : 0)}/
                  {Math.max(1, g.selectionMaxAttempts ?? 1)}
                </b>
              </span>

              {g.expiryDate && (
                <span className="inline-flex h-8.5 items-center rounded-full border border-white/15 bg-white/10 px-3 text-[11px] font-semibold text-white/80">
                  Valid till {dShort(g.expiryDate)}
                </span>
              )}

              {isGalleryLocked ? (
                albumPendingAfterLock ? (
                  <button
                    type="button"
                    onClick={() => setMediaTab("albums")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-violet-600 px-4 text-xs font-bold text-white shadow-[0_8px_20px_-6px_rgba(124,58,237,0.6)] transition hover:bg-violet-500"
                  >
                    <Sparkles size={13} /> Choose Album ({data.albums?.length ?? 0}) →
                  </button>
                ) : (
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-4 text-xs font-bold text-emerald-100">
                    <Lock size={13} className="text-emerald-300" /> Submitted ✓
                  </span>
                )
              ) : (
                g.allowSelection && (
                  <button
                    type="button"
                    disabled={submittingLock}
                    onClick={() => void handleSubmitFinalSelection()}
                    className="inline-flex h-9.5 items-center gap-1.5 rounded-full bg-violet-600 px-4.5 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgba(124,58,237,0.55)] transition hover:bg-violet-500 disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    {submittingLock
                      ? "Submitting…"
                      : `Submit Selection (${selectedPhotosCount})`}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* Sub-Bar: Omni Frosted Pill Trays for Function & Media Tabs */}
        <div className="border-b border-[var(--line)] bg-white/75 backdrop-blur-xl dark:bg-[#151925]/85">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-7">
            {/* Function Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Event:
              </span>
              <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1">
                {functionNames.map((fnName) => {
                  const active =
                    activeFunction === fnName ||
                    (activeFunction === "all" && functionNames[0] === fnName);
                  return (
                    <button
                      key={fnName}
                      type="button"
                      onClick={() => setActiveFunction(fnName)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs transition-all",
                        active
                          ? "bg-[#111318] font-bold text-white shadow-xs"
                          : "font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                      )}
                    >
                      {active ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      ) : (
                        <Calendar size={12} />
                      )}
                      <span>{fnName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Photos / Videos / Albums Switcher */}
            <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1">
              <button
                type="button"
                onClick={() => setMediaTab("photos")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs transition-all",
                  mediaTab === "photos"
                    ? "bg-[#111318] font-bold text-white shadow-xs"
                    : "font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                )}
              >
                <Camera size={13} />
                <span>Photos</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                    mediaTab === "photos"
                      ? "bg-white/20 text-white"
                      : "omni-tag-violet"
                  )}
                >
                  {functionScopedPhotos.length}
                </span>
              </button>

              {functionScopedVideos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMediaTab("videos")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs transition-all",
                    mediaTab === "videos"
                      ? "bg-[#111318] font-bold text-white shadow-xs"
                      : "font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                  )}
                >
                  <Video size={13} />
                  <span>Videos</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                      mediaTab === "videos"
                        ? "bg-white/20 text-white"
                        : "omni-tag-orchid"
                    )}
                  >
                    {functionScopedVideos.length}
                  </span>
                </button>
              )}

              {(data.albums?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setMediaTab("albums")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs transition-all",
                    mediaTab === "albums"
                      ? "bg-violet-600 font-bold text-white shadow-xs"
                      : albumPendingAfterLock
                        ? "bg-violet-100 font-bold text-violet-800 hover:bg-violet-200 dark:bg-violet-500/20 dark:text-violet-200"
                        : "font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                  )}
                >
                  <Sparkles size={13} />
                  <span>Album Templates</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                      mediaTab === "albums"
                        ? "bg-white/20 text-white"
                        : (data.albumChoices?.length ?? 0) > 0
                          ? "omni-tag-mint"
                          : "omni-tag-amber"
                    )}
                  >
                    {(data.albumChoices?.length ?? 0) > 0
                      ? `✓ ${data.albumChoices?.length}/${data.albums?.length ?? 0}`
                      : data.albums?.length ?? 0}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MAIN OMNI GALLERY CONTENT ==================== */}
      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-7">
        {(submittedBanner || isGalleryLocked) && (
          <div className="omni-card-dark flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-4 text-xs text-white">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
                <CheckCircle2 size={18} />
              </span>
              <span>
                <b className="text-white">Photo Selection Submitted!</b>{" "}
                {selectedPhotosCount} Selected &amp; {importantPhotosCount} Priority
                photo(s) sent to <b>{data.studio.name}</b>.
                {albumPendingAfterLock
                  ? " Album design innum choose pannala — ippo choose panni submit pannalam."
                  : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {albumPendingAfterLock && mediaTab !== "albums" && (
                <button
                  type="button"
                  onClick={() => setMediaTab("albums")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-violet-600 px-4 font-bold text-white transition hover:bg-violet-500"
                >
                  <Sparkles size={13} /> Choose Album Templates →
                </button>
              )}
              {submittedBanner && (
                <button
                  type="button"
                  onClick={() => setSubmittedBanner(false)}
                  className="rounded-full bg-white px-3.5 py-1.5 font-bold text-[#111318] transition hover:bg-white/90"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {/* Omni Client Overview & Selection Progress Card */}
        {mediaTab === "photos" && (
          <div className="omni-card grid grid-cols-1 gap-5 rounded-[28px] p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-2 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#111318] px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-white">
                  {activeFunction === "all" ? functionNames[0] : activeFunction}
                </span>
                {g.selectionLimit ? (
                  <span className="omni-tag-amber rounded-full px-3 py-1 text-[11px] font-bold">
                    Limit: {g.selectionLimit} photos
                  </span>
                ) : null}
                {(data.albums?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setMediaTab("albums")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-3.5 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-violet-500"
                  >
                    <Sparkles size={12} />
                    <span>
                      Choose Album Templates ({data.albums?.length ?? 0}) →
                    </span>
                  </button>
                )}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
                Welcome, {data.clientName || g.projectName}
              </h2>
              {g.allowSelection && (
                <div className="pt-1">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[var(--muted)]">
                    <span>Selection Progress</span>
                    <span className="font-mono font-bold text-[var(--ink)]">
                      {selectedPhotosCount}
                      {g.selectionLimit
                        ? ` / ${g.selectionLimit} chosen`
                        : ` of ${totalPhotosCount} chosen`}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                    <div
                      className="omni-gradient-bar h-full rounded-full transition-all duration-300"
                      style={{ width: `${limitPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-5">
              <div className="omni-well rounded-[22px] p-3.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Total
                </div>
                <div className="mt-1 text-xl font-bold text-[var(--ink)] tabular-nums">
                  {totalPhotosCount}
                </div>
                <div className="text-[10px] font-medium text-[var(--muted)]">
                  Shared photos
                </div>
              </div>
              <div className="omni-card-lavender rounded-[22px] p-3.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                  Selected
                </div>
                <div className="mt-1 text-xl font-bold text-[var(--ink)] tabular-nums">
                  {selectedPhotosCount}
                </div>
                <div className="text-[10px] font-medium text-[var(--muted)]">
                  {g.selectionLimit ? `Limit ${g.selectionLimit}` : "Picked"}
                </div>
              </div>
              <div className="omni-card-dark rounded-[22px] p-3.5 text-white">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
                  Priority ★
                </div>
                <div className="mt-1 text-xl font-bold text-white tabular-nums">
                  {importantPhotosCount}
                </div>
                <div className="text-[10px] font-medium text-white/65">
                  Highlights
                </div>
              </div>
              <div className="omni-well rounded-[22px] p-3.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Notes
                </div>
                <div className="mt-1 text-xl font-bold text-[var(--ink)] tabular-nums">
                  {commentedPhotosCount}
                </div>
                <div className="text-[10px] font-medium text-[var(--muted)]">
                  Comments
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== ALBUMS TAB ==================== */}
        {mediaTab === "albums" && (
          <div className="omni-card rounded-[30px] p-5 sm:p-7">
            <ClientAlbumsPanel
              token={token}
              password={unlockedPassword}
              albums={data.albums ?? []}
              initialChoices={data.albumChoices ?? []}
              photos={data.photos ?? []}
              locked={isAlbumsLocked}
              submitMode={albumPendingAfterLock}
              onChoicesChange={(albumChoices) =>
                setData((prev) => (prev ? { ...prev, albumChoices } : prev))
              }
            />
          </div>
        )}

        {/* ==================== PHOTOS TAB ==================== */}
        {mediaTab === "photos" && (
          <div className="omni-card space-y-5 rounded-[30px] p-4 sm:p-6">
            {/* Filter, Search & Grid Toolbar */}
            <div className="omni-well flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-3">
              <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full bg-white/70 p-1 dark:bg-white/5">
                {[
                  { id: "all", label: "All Photos", count: totalPhotosCount },
                  ...(g.allowSelection
                    ? [
                        {
                          id: "selected",
                          label: "✓ Selected",
                          count: selectedPhotosCount,
                        },
                        {
                          id: "important",
                          label: "★ Priority",
                          count: importantPhotosCount,
                        },
                        {
                          id: "commented",
                          label: "💬 Notes",
                          count: commentedPhotosCount,
                        },
                        {
                          id: "not_selected",
                          label: "Not Selected",
                          count: notSelectedPhotosCount,
                        },
                      ]
                    : []),
                ].map((tabItem) => {
                  const active = filter === tabItem.id;
                  return (
                    <button
                      key={tabItem.id}
                      type="button"
                      onClick={() => setFilter(tabItem.id as typeof filter)}
                      className={cn(
                        "inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3.5 text-xs transition-all",
                        active
                          ? "bg-white font-extrabold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.08)]"
                          : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
                      )}
                    >
                      {active && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-[#FAF6F0]">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                      <span>{tabItem.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none tabular-nums",
                          active
                            ? "bg-[#6B4A3A]/20 text-[#1C0D06]"
                            : "bg-white/80 text-[#6E5340]"
                        )}
                      >
                        {tabItem.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <span className="hidden items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#6E5340] lg:inline-flex">
                  Keys:{" "}
                  <kbd className="rounded-md bg-[#6B4A3A] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    S
                  </kbd>{" "}
                  Select ·{" "}
                  <kbd className="rounded-md bg-[#1C0D06] px-1.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                    I
                  </kbd>{" "}
                  Priority
                </span>
                <div className="relative flex-1 sm:w-64">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search photo #, filename or note…"
                    className="h-9 w-full rounded-full border border-[#E7D6C1] bg-white pl-9 pr-4 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setDenseGrid((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-extrabold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                  title="Toggle Grid Size"
                >
                  {denseGrid ? <Grid size={14} /> : <LayoutGrid size={14} />}
                  <span className="hidden sm:inline">
                    {denseGrid ? "Compact" : "Large"}
                  </span>
                </button>
              </div>
            </div>

            {/* Photo Grid */}
            {filteredPhotos.length === 0 ? (
              <div className="rounded-[26px] border border-dashed border-[#C8C2B4] bg-[#FAF6F0] p-14 text-center text-sm font-bold text-[#6E5340]">
                No photos match the current filter in this event.
              </div>
            ) : (
              <div
                className={cn(
                  "grid gap-4",
                  denseGrid
                    ? "grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
                    : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
                )}
              >
                {filteredPhotos.map((p, idx) => {
                  const isImportant = !!(p.important || p.favorite);
                  const hasNote = Boolean(p.comment?.trim());
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "group relative flex flex-col justify-between overflow-hidden rounded-[24px] bg-[#FAF6F0] p-2 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white",
                        isImportant
                          ? "ring-2 ring-[#1C0D06] shadow-[0_18px_38px_-14px_rgba(28,13,6,0.28)]"
                          : p.selected
                          ? "ring-2 ring-[#C48A5A] shadow-[0_18px_38px_-14px_rgba(196,138,90,0.3)]"
                          : hasNote
                          ? "ring-2 ring-[#C48A5A]/60 shadow-[0_14px_30px_-14px_rgba(28,13,6,0.14)]"
                          : "border border-[#E7D6C1] hover:border-[#C48A5A] hover:shadow-[0_14px_30px_-14px_rgba(28,13,6,0.12)]"
                      )}
                    >
                      <div>
                        {/* Photo Stage (No download button; right-click protected) */}
                        <div
                          className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-[18px] bg-[#1C0D06]"
                          onContextMenu={(e) => e.preventDefault()}
                          onClick={() => {
                            setZoom(1);
                            setLightboxIdx(idx);
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.thumbUrl || p.previewUrl}
                            alt={p.title}
                            loading="lazy"
                            draggable={false}
                            className="h-full w-full select-none object-cover transition duration-300 group-hover:scale-105"
                          />
                          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#1C0D06]/88 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#FAF6F0] backdrop-blur-xs">
                            #{p.number}
                          </span>
                          {isImportant ? (
                            <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-[#C48A5A] bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0] shadow-xs">
                              <Star
                                size={10}
                                className="fill-current text-[#C48A5A]"
                              />{" "}
                              Priority
                            </span>
                          ) : p.selected ? (
                            <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                              <Check size={10} strokeWidth={3} /> Selected
                            </span>
                          ) : p.sourceType === "pdf_page" ? (
                            <span className="absolute right-2.5 top-2.5 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-bold text-white">
                              Page {p.pageNumber}/{p.pageCount}
                            </span>
                          ) : null}

                          {/* Comment Indicator Pill directly on the commented photo */}
                          {hasNote && (
                            <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full border border-[#C48A5A] bg-[#1C0D06]/92 px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0] shadow-sm backdrop-blur-xs">
                              <MessageSquare
                                size={10}
                                className="text-[#C48A5A]"
                              />{" "}
                              Note Added
                            </span>
                          )}

                          <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#6B4A3A] px-2.5 py-1 text-[10px] font-extrabold text-white opacity-0 shadow-md transition group-hover:opacity-100">
                            <Maximize2 size={10} /> Inspect
                          </span>
                        </div>

                        {/* File Metadata + Tailored Photo Note Card */}
                        <div className="space-y-2 px-1.5 pt-2.5">
                          <div className="min-w-0">
                            <span
                              className="block truncate text-xs font-extrabold text-[#1C0D06]"
                              title={p.originalFileName || p.title}
                            >
                              {p.originalFileName || p.title}
                            </span>
                            <span className="block truncate text-[10.5px] font-semibold text-[#6E5340]">
                              {fileInfo(p)}
                            </span>
                          </div>

                          {hasNote && (
                            <button
                              type="button"
                              disabled={isGalleryLocked}
                              onClick={() => openNoteModalFor(p)}
                              title="Click to edit note on this photo"
                              className="group/note flex w-full items-start justify-between gap-2 rounded-2xl border border-[#C48A5A]/50 bg-white px-3 py-2 text-left shadow-2xs transition hover:border-[#1C0D06] disabled:cursor-default"
                            >
                              <div className="flex min-w-0 items-start gap-2">
                                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#1C0D06] text-[#C48A5A]">
                                  <MessageSquare size={10} />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#C48A5A]">
                                    Photo #{p.number} Note
                                  </div>
                                  <div className="line-clamp-2 text-[11px] font-bold leading-snug text-[#1C0D06]">
                                    “{p.comment}”
                                  </div>
                                </div>
                              </div>
                              {!isGalleryLocked && (
                                <span className="shrink-0 rounded-full bg-[#FAF6F0] p-1 text-[#1C0D06] transition group-hover/note:bg-[#6B4A3A] group-hover/note:text-white">
                                  <Pencil size={10} />
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Selection & Note Action Bar (No Download Button) */}
                      {g.allowSelection && (
                        <div className="mt-2.5 flex items-center gap-1.5 px-1.5 pb-1">
                          <button
                            type="button"
                            disabled={isGalleryLocked}
                            onClick={() =>
                              void handleToggleSelect(p.id, "selected")
                            }
                            className={cn(
                              "inline-flex h-8.5 flex-1 items-center justify-center gap-1 rounded-full text-xs font-extrabold transition disabled:opacity-50",
                              p.selected
                                ? "bg-[#6B4A3A] text-white shadow-[0_8px_18px_-6px_rgba(196,138,90,0.5)]"
                                : "border border-[#E7D6C1] bg-white text-[#1C0D06] hover:border-[#C48A5A] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                            )}
                          >
                            <Check size={13} strokeWidth={2.5} />{" "}
                            {p.selected ? "Selected" : "Select"}
                          </button>

                          <button
                            type="button"
                            disabled={isGalleryLocked}
                            onClick={() =>
                              void handleToggleSelect(p.id, "important")
                            }
                            className={cn(
                              "inline-flex h-8.5 items-center justify-center gap-1 rounded-full px-3 text-xs font-extrabold transition disabled:opacity-50",
                              isImportant
                                ? "bg-[#1C0D06] text-[#FAF6F0]"
                                : "border border-[#E7D6C1] bg-white text-[#6E5340] hover:border-[#1C0D06] hover:text-[#1C0D06]"
                            )}
                            title="Mark as Priority / Cover Highlight (Auto-Selects Photo)"
                          >
                            <Star
                              size={12}
                              className={
                                isImportant
                                  ? "fill-current text-[#C48A5A]"
                                  : ""
                              }
                            />
                            <span className="hidden sm:inline">Priority</span>
                          </button>

                          <button
                            type="button"
                            disabled={isGalleryLocked}
                            onClick={() => openNoteModalFor(p)}
                            className={cn(
                              "inline-flex h-8.5 shrink-0 items-center justify-center gap-1 rounded-full border px-2.5 text-[11px] font-extrabold transition disabled:opacity-50",
                              hasNote
                                ? "border-[#C48A5A] bg-[#1C0D06] text-[#FAF6F0]"
                                : "border-[#E7D6C1] bg-white text-[#6E5340] hover:border-[#1C0D06] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                            )}
                            title="Add or Edit Note for This Photo"
                          >
                            <MessageSquare
                              size={12}
                              className={hasNote ? "text-[#C48A5A]" : ""}
                            />
                            {!denseGrid && (
                              <span>{hasNote ? "Edit" : "Note"}</span>
                            )}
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

        {/* ==================== VIDEOS TAB (NO DOWNLOAD CONTROLS) ==================== */}
        {mediaTab === "videos" && (
          <div className="space-y-5">
            {functionScopedVideos.length === 0 ? (
              <div className="rounded-[30px] border border-[#E7D6C1] bg-white p-12 text-center text-sm font-bold text-[#6E5340]">
                No low-resolution review videos have been shared for this event
                yet.
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                {functionScopedVideos.map((v) => {
                  const vStatus = v.videoReviewStatus || "pending";
                  const statusBadge =
                    vStatus === "approved"
                      ? {
                        label: "Approved ✓",
                        cls: "border-[#C48A5A] bg-[#6B4A3A] text-white",
                      }
                      : vStatus === "correction_requested"
                        ? {
                          label: "Correction Requested",
                          cls: "border-[#1C0D06] bg-[#1C0D06] text-[#FAF6F0]",
                        }
                        : {
                          label: "Pending Review",
                          cls: "border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340]",
                        };
                  const currentTs = videoTimestamps[v.id] ?? 0;

                  return (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between space-y-4 overflow-hidden rounded-[28px] border border-[#E7D6C1] bg-white p-5 shadow-[0_18px_44px_-16px_rgba(28,13,6,0.1)]"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C48A5A]">
                              {v.functionName ||
                                g.functionName ||
                                "Event Video"}{" "}
                              · #{v.number}
                            </span>
                            <h3 className="text-base font-extrabold text-[#1C0D06]">
                              {v.originalFileName || v.title}
                            </h3>
                            {fileInfo(v) && (
                              <div className="text-xs font-medium text-[#6E5340]">
                                {fileInfo(v)}
                              </div>
                            )}
                          </div>
                          <span
                            className={cn(
                              "rounded-full border px-3 py-1 text-xs font-extrabold",
                              statusBadge.cls
                            )}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <div
                          className="overflow-hidden rounded-[20px] bg-[#1C0D06]"
                          onContextMenu={(e) => e.preventDefault()}
                        >
                          <video
                            src={v.previewUrl}
                            controls
                            controlsList="nodownload"
                            disablePictureInPicture
                            playsInline
                            preload="metadata"
                            onTimeUpdate={(e) => {
                              const sec = e.currentTarget.currentTime;
                              setVideoTimestamps((prev) => ({
                                ...prev,
                                [v.id]: sec,
                              }));
                            }}
                            className="aspect-video w-full bg-black object-contain"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isGalleryLocked || savingVideoId === v.id}
                            onClick={() =>
                              void handleVideoReviewUpdate(v, {
                                preferred: !(v.selected || v.preferred),
                              })
                            }
                            className={cn(
                              "inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-full px-3.5 text-xs font-extrabold transition disabled:opacity-50",
                              v.selected || v.preferred
                                ? "bg-[#6B4A3A] text-white"
                                : "border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                            )}
                          >
                            <Check size={14} />{" "}
                            {v.selected || v.preferred
                              ? "✓ Selected Video"
                              : "Select Video"}
                          </button>

                          <button
                            type="button"
                            disabled={isGalleryLocked || savingVideoId === v.id}
                            onClick={() =>
                              void handleVideoReviewUpdate(v, {
                                important: !(v.important || v.favorite),
                              })
                            }
                            className={cn(
                              "inline-flex h-9 items-center justify-center gap-1 rounded-full px-3.5 text-xs font-extrabold transition disabled:opacity-50",
                              v.important || v.favorite
                                ? "bg-[#1C0D06] text-[#FAF6F0]"
                                : "border border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340]"
                            )}
                          >
                            <Star
                              size={14}
                              className={
                                v.important || v.favorite
                                  ? "fill-current text-[#C48A5A]"
                                  : ""
                              }
                            />
                            Priority
                          </button>

                          <button
                            type="button"
                            disabled={isGalleryLocked || savingVideoId === v.id}
                            onClick={() =>
                              void handleVideoReviewUpdate(v, {
                                reviewStatus: "approved",
                              })
                            }
                            className={cn(
                              "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold transition disabled:opacity-50",
                              vStatus === "approved"
                                ? "bg-[#6B4A3A] text-white"
                                : "border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06]"
                            )}
                          >
                            <ThumbsUp size={14} /> Approve
                          </button>

                          <button
                            type="button"
                            disabled={isGalleryLocked || savingVideoId === v.id}
                            onClick={() =>
                              void handleVideoReviewUpdate(v, {
                                reviewStatus: "correction_requested",
                              })
                            }
                            className={cn(
                              "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold transition disabled:opacity-50",
                              vStatus === "correction_requested"
                                ? "bg-[#1C0D06] text-[#FAF6F0]"
                                : "border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06]"
                            )}
                          >
                            <AlertTriangle size={14} /> Correction
                          </button>
                        </div>

                        <div className="space-y-2.5 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#1C0D06]">
                              <Clock size={13} className="text-[#C48A5A]" />
                              Timestamp Note{" "}
                              <span className="rounded-full bg-[#1C0D06] px-2 py-0.5 font-mono text-[11px] text-[#FAF6F0]">
                                {fmtVideoTimestamp(currentTs)}
                              </span>
                            </span>
                            <span className="text-[11px] font-medium text-[#6E5340]">
                              Pause video to tag moment
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={videoCommentDrafts[v.id] || ""}
                              disabled={isGalleryLocked}
                              onChange={(e) =>
                                setVideoCommentDrafts((prev) => ({
                                  ...prev,
                                  [v.id]: e.target.value,
                                }))
                              }
                              placeholder={`e.g. ${fmtVideoTimestamp(
                                currentTs
                              )} — Trim pause here or change music…`}
                              className="h-9 flex-1 rounded-full border border-[#E7D6C1] bg-white px-4 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                            />
                            <button
                              type="button"
                              disabled={
                                isGalleryLocked ||
                                savingVideoId === v.id ||
                                !(videoCommentDrafts[v.id] || "").trim()
                              }
                              onClick={() =>
                                void handleVideoReviewUpdate(v, {
                                  addTimestampComment: true,
                                  reviewStatus:
                                    vStatus === "pending"
                                      ? "correction_requested"
                                      : vStatus,
                                })
                              }
                              className="rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white transition hover:bg-[#5B3E30] disabled:opacity-50"
                            >
                              Add Note
                            </button>
                          </div>

                          {v.videoComments && v.videoComments.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {v.videoComments.map((c) => (
                                <div
                                  key={c.id}
                                  className="flex items-start gap-2 rounded-xl border border-[#E7D6C1] bg-white px-3 py-2 text-xs"
                                >
                                  <span className="shrink-0 rounded-full bg-[#1C0D06] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FAF6F0]">
                                    {c.timestampLabel ||
                                      fmtVideoTimestamp(c.timestampSec)}
                                  </span>
                                  <span className="font-medium text-[#1C0D06]">
                                    {c.text}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ==================== STICKY BOTTOM OMNI SUBMIT BAR ==================== */}
      {g.allowSelection && !isGalleryLocked && (
        <div className="sticky bottom-0 z-30 border-t border-white/10 bg-[#111318]/95 px-4 py-3 text-white shadow-[0_-16px_40px_-12px_rgba(17,19,24,0.4)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 sm:px-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-white/80">Your Selection:</span>
              <span className="rounded-full bg-emerald-500/20 px-3 py-1 font-bold text-emerald-100 ring-1 ring-emerald-400/30">
                ✓ {selectedPhotosCount} Photos
              </span>
              <span className="rounded-full bg-white px-3 py-1 font-bold text-[#111318]">
                ★ {importantPhotosCount} Priority
              </span>
              {commentedPhotosCount > 0 && (
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 font-bold text-white">
                  💬 {commentedPhotosCount} Notes
                </span>
              )}
              {(data.albums?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setMediaTab("albums")}
                  className="rounded-full border border-violet-400/40 bg-violet-500/20 px-3 py-1 font-bold text-violet-100 transition hover:bg-violet-600 hover:text-white"
                >
                  📖 {data.albums?.length ?? 0} Album Designs
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={submittingLock}
              onClick={() => void handleSubmitFinalSelection()}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-violet-600 px-5 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgba(124,58,237,0.55)] transition hover:bg-violet-500 disabled:opacity-50"
            >
              <CheckCircle2 size={15} />
              {submittingLock
                ? "Submitting…"
                : "Submit Final Selection to Studio"}
            </button>
          </div>
        </div>
      )}

      {/* ==================== FULL-SCREEN PHOTO VIEWER LIGHTBOX (NO DOWNLOAD BUTTON) ==================== */}
      {activePhoto && lightboxIdx !== null && (
        <div className="fixed inset-0 z-[130] flex flex-col bg-[#140905]/95 text-[#FAF6F0] backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#5C453A] bg-[#1C0D06] px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-full bg-[#6B4A3A] px-3 py-1 font-mono text-xs font-extrabold text-white">
                #{activePhoto.number} · {lightboxIdx + 1}/{filteredPhotos.length}
              </span>
              <span className="min-w-0 max-w-[220px] sm:max-w-md">
                <span className="block truncate text-sm font-extrabold text-white">
                  {activePhoto.originalFileName || activePhoto.title}
                </span>
                <span className="block truncate text-[11px] font-medium text-[#E7D6C1]">
                  {fileInfo(activePhoto)}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {g.allowSelection && (
                <>
                  <button
                    type="button"
                    disabled={isGalleryLocked}
                    onClick={() =>
                      void handleToggleSelect(activePhoto.id, "selected")
                    }
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold transition disabled:opacity-50",
                      activePhoto.selected
                        ? "bg-[#6B4A3A] text-white"
                        : "border border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] hover:bg-[#6B4A3A]"
                    )}
                    title="Shortcut: S"
                  >
                    <Check size={14} />{" "}
                    {activePhoto.selected ? "Selected (S)" : "Select (S)"}
                  </button>
                  <button
                    type="button"
                    disabled={isGalleryLocked}
                    onClick={() =>
                      void handleToggleSelect(activePhoto.id, "important")
                    }
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold transition disabled:opacity-50",
                      activePhoto.important || activePhoto.favorite
                        ? "bg-[#FAF6F0] text-[#1C0D06]"
                        : "border border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                    )}
                    title="Shortcut: I (Auto-selects photo)"
                  >
                    <Star
                      size={14}
                      className={
                        activePhoto.important || activePhoto.favorite
                          ? "fill-current text-[#C48A5A]"
                          : ""
                      }
                    />
                    {activePhoto.important || activePhoto.favorite
                      ? "Priority (I)"
                      : "Mark Priority (I)"}
                  </button>
                  <button
                    type="button"
                    disabled={isGalleryLocked}
                    onClick={() => openNoteModalFor(activePhoto)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold transition disabled:opacity-50",
                      activePhoto.comment
                        ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
                        : "border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                    )}
                  >
                    <MessageSquare size={13} />{" "}
                    {activePhoto.comment ? "Edit Note" : "Add Note"}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                }
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A]"
                title="Zoom Out"
              >
                <ZoomOut size={15} />
              </button>
              <span className="w-11 text-center font-mono text-xs font-bold">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                }
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A]"
                title="Zoom In"
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#6B4A3A]"
                title="Reset Zoom"
              >
                <RotateCcw size={15} />
              </button>

              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                title="Close (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div
            className="relative flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8"
            onContextMenu={(e) => e.preventDefault()}
          >
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxIdx(
                  (lightboxIdx - 1 + filteredPhotos.length) %
                  filteredPhotos.length
                );
              }}
              className="absolute left-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06]/90 text-[#FAF6F0] transition hover:bg-[#6B4A3A] sm:left-6"
              title="Previous Photo (←)"
            >
              <ChevronLeft size={24} />
            </button>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activePhoto.previewUrl}
              alt={activePhoto.title}
              draggable={false}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "center center",
              }}
              className="max-h-[78vh] max-w-[88vw] select-none rounded-2xl object-contain shadow-2xl transition-transform duration-150"
            />

            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxIdx((lightboxIdx + 1) % filteredPhotos.length);
              }}
              className="absolute right-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-[#6B4A3A] bg-[#1C0D06]/90 text-[#FAF6F0] transition hover:bg-[#6B4A3A] sm:right-6"
              title="Next Photo (→)"
            >
              <ChevronRight size={24} />
            </button>
          </div>

          {activePhoto.comment && (
            <div className="flex items-center justify-center gap-3 border-t border-[#5C453A] bg-[#1C0D06] px-5 py-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[#C48A5A]">
                <MessageSquare size={13} /> Photo #{activePhoto.number} Note:
              </span>
              <span className="truncate font-semibold text-[#FAF6F0]">
                “{activePhoto.comment}”
              </span>
              {!isGalleryLocked && (
                <button
                  type="button"
                  onClick={() => openNoteModalFor(activePhoto)}
                  className="rounded-full bg-[#FAF6F0] px-3 py-1 text-[11px] font-extrabold text-[#1C0D06] hover:bg-white"
                >
                  Edit
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== PHOTO-SPECIFIC COMMENT / NOTE MODAL ==================== */}
      {commentModalPhotoId && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-[#140905]/82 p-4 backdrop-blur-sm"
          onClick={() => setCommentModalPhotoId(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-[30px] border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Dark Studio Modal Masthead */}
            <div className="flex items-center justify-between bg-[#1C0D06] px-6 py-4 text-[#FAF6F0]">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-2xl border border-[#C48A5A]/40 bg-[#6B4A3A]/18 text-[#C48A5A]">
                  <MessageSquare size={16} />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-white sm:text-base">
                    Note for Photo{" "}
                    {commentPhoto ? `#${commentPhoto.number}` : ""}
                  </h3>
                  <p className="text-[11px] font-medium text-[#E7D6C1]">
                    Your comment stays attached to this exact photo for the
                    studio editor
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommentModalPhotoId(null)}
                className="grid h-8 w-8 place-items-center rounded-full border border-[#6B4A3A] bg-[#2C180E] text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              {/* Exact Photo Preview Card inside Comment Modal */}
              {commentPhoto && (
                <div className="flex items-center gap-3.5 rounded-[22px] border border-[#E7D6C1] bg-white p-2.5 shadow-2xs">
                  <div
                    className="relative h-20 w-28 shrink-0 overflow-hidden rounded-[14px] bg-[#1C0D06]"
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={commentPhoto.thumbUrl || commentPhoto.previewUrl}
                      alt={commentPhoto.title}
                      draggable={false}
                      className="h-full w-full select-none object-cover"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-[#1C0D06]/90 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#FAF6F0]">
                      #{commentPhoto.number}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="truncate text-xs font-extrabold text-[#1C0D06] sm:text-sm">
                      {commentPhoto.originalFileName || commentPhoto.title}
                    </div>
                    {fileInfo(commentPhoto) && (
                      <div className="text-[11px] font-semibold text-[#6E5340]">
                        {fileInfo(commentPhoto)}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {commentPhoto.selected && (
                        <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                          ✓ Selected
                        </span>
                      )}
                      {(commentPhoto.important || commentPhoto.favorite) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FAF6F0]">
                          <Star
                            size={9}
                            className="fill-current text-[#C48A5A]"
                          />{" "}
                          Priority
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Quick 1-Tap Suggestion Chips */}
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                  Quick Suggestions (Tap to add)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PHOTO_NOTES.map((preset) => {
                    const active = commentDraft
                      .toLowerCase()
                      .includes(preset.toLowerCase());
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setCommentDraft((cur) => {
                            const trimmed = cur.trim();
                            if (!trimmed) return preset;
                            if (
                              trimmed
                                .toLowerCase()
                                .includes(preset.toLowerCase())
                            )
                              return trimmed;
                            return `${trimmed}, ${preset}`;
                          });
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1 text-[11px] font-bold transition",
                          active
                            ? "border-[#1C0D06] bg-[#1C0D06] text-[#FAF6F0]"
                            : "border-[#E7D6C1] bg-white text-[#1C0D06] hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                        )}
                      >
                        + {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <textarea
                autoFocus
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Write your instructions for this photo (e.g. Use as album cover, brighten face, crop slightly)…"
                className="min-h-[100px] w-full rounded-2xl border border-[#E7D6C1] bg-white p-3.5 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                {commentPhoto?.comment ? (
                  <button
                    type="button"
                    onClick={() =>
                      void saveCommentText(commentModalPhotoId, "")
                    }
                    className="inline-flex h-9.5 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-bold text-[#1C0D06] transition hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
                  >
                    <Trash2 size={13} /> Remove Note
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCommentModalPhotoId(null)}
                    className="h-9.5 rounded-full border border-[#E7D6C1] bg-white px-4 text-xs font-bold text-[#1C0D06] hover:bg-[#E7D6C1]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveComment()}
                    className="h-9.5 rounded-full bg-[#6B4A3A] px-5 text-xs font-extrabold text-white shadow-md transition hover:bg-[#5B3E30]"
                  >
                    Save Note on Photo{" "}
                    {commentPhoto ? `#${commentPhoto.number}` : ""}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClientGalleryPage() {
  const params = useParams<{ token?: string; id?: string }>();
  return <ClientGalleryView token={params.token || params.id || ""} />;
}
