"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  FolderOpen,
  HardDriveUpload,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { api, getToken } from "@/lib/api";
import { cn } from "@/lib/format";
import { toast } from "@/components/ui";
import {
  getHandoverFileUrls,
  getHandoverFolderZipUrl,
  getLowResGalleryDetailApi,
  startLowResConversionApi,
  type LowResFileDto,
} from "@/lib/uploads";
import {
  LowResThumbGrid,
  UploadMediaGrid,
  uploadLabel,
  uploadSessionsOf,
  useHandoverMedia,
} from "@/components/handover/upload-media";
import {
  CloudboardProductionHeader,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

type GalleryTab = "photo" | "video" | "screenshot" | "lowres_photo" | "lowres_video";

function HandoverGalleryInner() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const s = useStore();

  const initialTabParam = searchParams.get("tab");
  const initialBatchParam = searchParams.get("batch");

  const [tab, setTab] = React.useState<GalleryTab>(() =>
    initialTabParam === "video" ||
    initialTabParam === "screenshot" ||
    initialTabParam === "lowres_photo" ||
    initialTabParam === "lowres_video"
      ? initialTabParam
      : "photo"
  );
  const [batch, setBatch] = React.useState<"all" | number>(() =>
    initialBatchParam && initialBatchParam !== "all" && !Number.isNaN(Number(initialBatchParam))
      ? Number(initialBatchParam)
      : "all"
  );
  const [downloading, setDownloading] = React.useState(false);
  const [convertingLowRes, setConvertingLowRes] = React.useState(false);
  const [lowResFiles, setLowResFiles] = React.useState<LowResFileDto[]>([]);

  React.useEffect(() => {
    if (
      initialTabParam === "photo" ||
      initialTabParam === "video" ||
      initialTabParam === "screenshot" ||
      initialTabParam === "lowres_photo" ||
      initialTabParam === "lowres_video"
    ) {
      setTab(initialTabParam);
    }
  }, [initialTabParam]);

  React.useEffect(() => {
    let cancelled = false;
    async function sync() {
      await api.ensureAdminSession().catch(() => false);
      if (getToken() && !cancelled) {
        await s.syncFromBackend().catch(() => false);
      }
    }
    void sync();
    return () => {
      cancelled = true;
    };
  }, []);

  const decodedId = decodeURIComponent(id || "");
  const deduped = React.useMemo(
    () => dedupeHandoversClient(s.handovers),
    [s.handovers]
  );
  const h = React.useMemo(
    () =>
      deduped.find((x) => x.id === decodedId || x.id === id) ??
      s.handovers.find((x) => x.id === decodedId || x.id === id) ??
      deduped[0],
    [deduped, s.handovers, decodedId, id]
  );

  const p = React.useMemo(
    () =>
      s.projects.find((proj) => proj.id === h?.projectId) ?? s.projects[0],
    [s.projects, h?.projectId]
  );
  const ev = React.useMemo(
    () => p?.events.find((e) => e.id === h?.eventId),
    [p, h?.eventId]
  );
  const crewName = React.useMemo(
    () =>
      s.members.find((m) => m.id === h?.memberId)?.name ?? "Crew Member",
    [s.members, h?.memberId]
  );

  const media = useHandoverMedia(h);

  React.useEffect(() => {
    if (!h?.projectId) return;
    let dead = false;
    getLowResGalleryDetailApi(h.projectId, h.eventId)
      .then((res) => {
        if (!dead) setLowResFiles(res.files ?? []);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [h?.projectId, h?.eventId]);

  const live = React.useMemo(
    () => media.files.filter((f) => f.status !== "deleted"),
    [media.files]
  );
  const nP = live.filter((f) => f.type === "photo").length || (h?.photos ?? 0);
  const nV = live.filter((f) => f.type === "video").length || (h?.videos ?? 0);
  const nS = Math.max(
    media.screenshots.length,
    media.proof?.url ? 1 : 0,
    (h?.screenshots?.length ?? 0) || (h?.proofKey ? 1 : 0)
  );
  const sessions = React.useMemo(
    () => uploadSessionsOf(live, crewName),
    [live, crewName]
  );
  const lowResPhotos = React.useMemo(
    () =>
      lowResFiles.filter(
        (f) => (f.mediaType ?? "photo") === "photo" && f.status === "completed"
      ),
    [lowResFiles]
  );
  const lowResVideos = React.useMemo(
    () =>
      lowResFiles.filter(
        (f) => f.mediaType === "video" && f.status === "completed"
      ),
    [lowResFiles]
  );

  // Auto-reset `batch` to "all" if switching to Photos/Videos when the selected batch has 0 items of that type
  React.useEffect(() => {
    if ((tab === "photo" || tab === "video") && batch !== "all") {
      const totalKind = live.filter((f) => f.type === tab).length;
      const inBatchKind = live.filter(
        (f) => f.type === tab && (f.batchNumber ?? 1) === batch
      ).length;
      if (totalKind > 0 && inBatchKind === 0) {
        setBatch("all");
      }
    }
  }, [tab, batch, live]);

  if (!h) {
    return (
      <>
        <CloudboardProductionHeader
          title="Handover Media Gallery"
          subtitle="Record not found."
          breadcrumbLabel="Media Gallery"
          backHref="/handover"
          backLabel="Data Handover"
          icon={<HardDriveUpload size={15} />}
        />
        <div className="space-y-4 px-5 pb-12 pt-5 sm:px-8">
          <Link href="/handover" className={CLOUDBOARD_BTN_SECONDARY}>
            <ArrowLeft size={14} /> Back to Crew Handover
          </Link>
          <div className="omni-card rounded-[24px] p-6 text-sm text-[var(--muted)]">
            Handover record not found.
          </div>
        </div>
      </>
    );
  }

  const openDrive = async () => {
    const direct = media.folder || h.driveFolderUrl || h.link;
    if (direct) {
      window.open(direct, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      await api.ensureAdminSession().catch(() => false);
      const r = await getHandoverFileUrls(
        h.id,
        false,
        { offset: 0, limit: 1 },
        { memberId: h.memberId, projectId: h.projectId, eventId: h.eventId }
      );
      if (r.driveFolderUrl) {
        window.open(r.driveFolderUrl, "_blank", "noopener,noreferrer");
      } else {
        toast("Indha handover-ku Drive folder innum create aagala", "info");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Drive folder open aagala", "bad");
    }
  };

  const handleDownloadFolder = async (
    cat: "photo" | "video" | "screenshot"
  ) => {
    setDownloading(true);
    try {
      await api.ensureAdminSession().catch(() => false);
      const res = await getHandoverFolderZipUrl(h.id, {
        category: cat,
        batch: cat === "screenshot" ? "all" : batch,
        projectId: h.projectId,
        eventId: h.eventId,
        memberId: h.memberId,
        memberName: crewName,
        clientName: p?.clientName,
        eventName: ev?.name,
        eventDate: ev?.date,
      });
      toast(
        `Downloading folder "${res.folderName}" (${res.count} file${
          res.count === 1 ? "" : "s"
        })…`,
        "ok"
      );
      const a = document.createElement("a");
      a.href = res.url;
      a.download = res.zipName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Folder download failed", "bad");
    } finally {
      setDownloading(false);
    }
  };

  const handleConvertLowRes = async () => {
    setConvertingLowRes(true);
    try {
      await api.ensureAdminSession().catch(() => false);
      const res = await startLowResConversionApi({
        projectId: h.projectId,
        eventId: h.eventId,
        functionId: h.eventId,
        functionName: ev?.name || "Event",
        handoverId: h.id,
        clientName: p?.clientName,
        eventName: ev?.name,
        eventDate: ev?.date,
        useFunctionFolders: true,
        waitForCompletion: nP <= 40,
      });
      setLowResFiles(res.files ?? []);
      const done = (res.files ?? []).filter(
        (f) => (f.mediaType ?? "photo") === "photo" && f.status === "completed"
      ).length;
      if (done > 0) setTab("lowres_photo");
      toast(`Converted ${done} photo(s) to Low-Resolution ✓`, "ok");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Low-Resolution conversion failed",
        "bad"
      );
    } finally {
      setConvertingLowRes(false);
    }
  };

  const isLow = tab === "lowres_photo" || tab === "lowres_video";
  const tabPill = (
    idKey: GalleryTab,
    label: string,
    count: number,
    badgeTone: string
  ) => {
    const active = tab === idKey;
    return (
      <button
        key={idKey}
        type="button"
        onClick={() => {
          if ((idKey === "photo" || idKey === "video") && batch !== "all") {
            const totalK = live.filter((f) => f.type === idKey).length;
            const inBatchK = live.filter(
              (f) => f.type === idKey && (f.batchNumber ?? 1) === batch
            ).length;
            if (totalK > 0 && inBatchK === 0) setBatch("all");
          }
          setTab(idKey);
        }}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs transition-all",
          active
            ? "bg-[#111318] font-bold text-white shadow-[0_8px_20px_-8px_rgba(17,19,24,0.55)]"
            : "font-semibold text-[var(--muted)] hover:bg-white/60 hover:text-[var(--ink)]"
        )}
      >
        {active && (
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
        <span>{label}</span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
            active ? "bg-white/18 text-white" : badgeTone
          )}
        >
          {count}
        </span>
      </button>
    );
  };

  return (
    <>
      <CloudboardProductionHeader
        title={`${p?.clientName ?? "Client"} — ${ev?.name ?? "Event"}`}
        subtitle={`${crewName} · ${nP} Photos · ${nV} Videos`}
        breadcrumbLabel="Media Gallery"
        backHref="/handover"
        backLabel="Data Handover"
        icon={<HardDriveUpload size={15} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/handover" className={CLOUDBOARD_BTN_SECONDARY}>
              <ArrowLeft size={14} /> Back
            </Link>
            <Link
              href={`/handover/project/${h.projectId}?handoverId=${h.id}`}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Layers size={14} /> Workspace
            </Link>
            <button
              type="button"
              onClick={() => void openDrive()}
              className="omni-btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition"
            >
              <FolderOpen size={14} /> Drive <ExternalLink size={12} />
            </button>
          </div>
        }
      />

      <div className="px-5 pb-12 pt-5 sm:px-8">
        <div className="omni-card mx-auto max-w-[1440px] overflow-hidden rounded-[28px]">
          {/* Omni Frosted Gallery Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-white/45 px-5 py-3.5 backdrop-blur-md dark:bg-[#151925]/65 sm:px-6">
            <div className="omni-well flex flex-wrap items-center gap-1 rounded-full p-1">
              {tabPill("photo", "Photos", nP, "omni-tag-violet")}
              {tabPill("video", "Videos", nV, "omni-tag-orchid")}
              {tabPill("screenshot", "Proof", nS, "omni-tag-amber")}
              {lowResPhotos.length > 0 &&
                tabPill(
                  "lowres_photo",
                  "Low-Res Photos",
                  lowResPhotos.length,
                  "omni-tag-mint"
                )}
              {lowResVideos.length > 0 &&
                tabPill(
                  "lowres_video",
                  "Low-Res Videos",
                  lowResVideos.length,
                  "omni-tag-mint"
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {tab !== "screenshot" && !isLow && sessions.length > 0 && (
                <select
                  value={String(batch)}
                  onChange={(e) =>
                    setBatch(
                      e.target.value === "all" ? "all" : Number(e.target.value)
                    )
                  }
                  className="omni-pill h-9 cursor-pointer rounded-full px-3.5 text-xs font-bold text-[var(--ink)] outline-none"
                >
                  <option value="all">
                    All Uploads ({nP}P · {nV}V)
                  </option>
                  {sessions.map((sess) => (
                    <option key={sess.n} value={sess.n}>
                      {uploadLabel(sess.n)} ({sess.photos}P · {sess.videos}V)
                    </option>
                  ))}
                </select>
              )}

              {tab === "photo" && nP > 0 && (
                <button
                  type="button"
                  disabled={convertingLowRes}
                  onClick={() => void handleConvertLowRes()}
                  className="omni-btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition disabled:opacity-50"
                >
                  {convertingLowRes ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Sparkles size={13} className="text-violet-600 dark:text-violet-400" />
                  )}
                  {convertingLowRes ? "Converting…" : "Convert Low-Res"}
                </button>
              )}

              {!isLow && (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() =>
                    void handleDownloadFolder(
                      tab as "photo" | "video" | "screenshot"
                    )
                  }
                  className="omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition disabled:opacity-50"
                >
                  {downloading ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  Download{" "}
                  {tab === "photo"
                    ? "Photos"
                    : tab === "video"
                    ? "Videos"
                    : "Proof"}{" "}
                  (.zip)
                </button>
              )}
            </div>
          </div>

          {/* Omni Gallery Grid Body */}
          <div className="p-5 sm:p-6">
            {tab === "lowres_photo" ? (
              <LowResThumbGrid files={lowResPhotos} full />
            ) : tab === "lowres_video" ? (
              <LowResThumbGrid files={lowResVideos} full />
            ) : (
              <UploadMediaGrid
                kind={tab}
                files={media.files}
                screenshots={media.screenshots}
                proof={media.proof}
                batch={batch}
                onResetBatch={
                  batch !== "all" ? () => setBatch("all") : undefined
                }
                loading={media.loading}
                err={media.err}
                full
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function HandoverGalleryPage() {
  return (
    <React.Suspense fallback={null}>
      <HandoverGalleryInner />
    </React.Suspense>
  );
}
