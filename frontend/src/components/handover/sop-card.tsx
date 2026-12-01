"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FolderOpen,
  Loader2,
  MessageSquare,
  PlusCircle,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Unlock,
  User,
  X,
} from "lucide-react";
import type { Handover } from "@/lib/types";
import { cn, dShort } from "@/lib/format";
import { toast } from "@/components/ui";
import { api } from "@/lib/api";
import {
  adminManageClientSelectionApi,
  getHandoverFileUrls,
  getHandoverFolderZipUrl,
  getLowResGalleryDetailApi,
  resetHandoverApi,
  sendGalleryToClientApi,
  startLowResConversionApi,
  type LowResFileDto,
  type LowResGalleryDto,
} from "@/lib/uploads";
import { useStore } from "@/lib/store";
import {
  fmtSize,
  uploadSessionsOf,
  whenLabel,
  invalidateHandoverMediaCache,
} from "@/components/handover/upload-media";
import { SculptedStudioFolder } from "@/components/handover/sculpted-media-folder";
import { SelectedOriginalsModal } from "@/components/handover/selected-originals";

type Cat = "photo" | "video";
type ReviewCat = "photo" | "video" | "screenshot" | "all";
type ViewTab = "photo" | "video" | "screenshot";

export interface SOPClientCardProps {
  project:
    | {
        id: string;
        clientName?: string;
        number?: string;
        events?: {
          id: string;
          name: string;
          date?: string;
          venue?: string;
          slots?: { memberId?: string }[];
        }[];
      }
    | undefined;
  handovers: Handover[];
  members: { id: string; name: string; roleLabel?: string }[];
  onApprove: (h: Handover, cat: ReviewCat) => void;
  onReject: (h: Handover, cat: ReviewCat) => void;
  onGrantCustom: (h: Handover, cat: Cat) => void;
  onQuickGrant: (h: Handover, cat: Cat) => void;
  onUnlock: (h: Handover) => void;
}

function statusMeta(status?: string) {
  if (status === "approved")
    return {
      t: "Approved",
      pct: 100,
      badge: "omni-tag-mint",
    };
  if (status === "rejected")
    return {
      t: "Rejected",
      pct: 35,
      badge: "omni-tag-orchid",
    };
  if (status === "uploaded" || status === "received")
    return {
      t: "Needs Review",
      pct: 75,
      badge: "omni-tag-amber",
    };
  return {
    t: "Pending",
    pct: 20,
    badge: "omni-tag-slate",
  };
}

export function SOPClientCard({
  project,
  handovers,
  members,
  onApprove,
  onReject,
  onGrantCustom,
  onQuickGrant,
  onUnlock,
}: SOPClientCardProps) {
  const router = useRouter();
  const eventIds = React.useMemo(
    () => [...new Set(handovers.map((h) => h.eventId))],
    [handovers]
  );
  const eventList = React.useMemo(() => {
    const base = (project?.events ?? []).map((e) => e.id);
    return [...base, ...eventIds.filter((id) => !base.includes(id))];
  }, [project, eventIds]);

  const [eventId, setEventId] = React.useState(eventIds[0] ?? "");
  const [hid, setHid] = React.useState<string>("");
  const [upload, setUpload] = React.useState<"all" | number>("all");
  const [msgOpen, setMsgOpen] = React.useState(false);
  const [dlCat, setDlCat] = React.useState<ViewTab | "all" | null>(null);
  const store = useStore();
  const [danger, setDanger] = React.useState<
    null | "reset" | "event" | "client"
  >(null);
  const [dangerBusy, setDangerBusy] = React.useState(false);
  const [dangerNote, setDangerNote] = React.useState("");

  React.useEffect(() => {
    if (!eventIds.includes(eventId)) setEventId(eventIds[0] ?? "");
  }, [eventIds, eventId]);

  const eventHandovers = handovers.filter((x) => x.eventId === eventId);
  const h = eventHandovers.find((x) => x.id === hid) ?? eventHandovers[0];

  React.useEffect(() => {
    setHid(eventHandovers[0]?.id ?? "");
    setUpload("all");
  }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  const memberObj = (id?: string) => members.find((m) => m.id === id);
  const memberName = (id?: string) => memberObj(id)?.name ?? "Crew";
  const memberRole = (id?: string) =>
    memberObj(id)?.roleLabel ?? "Lead Cameraman";
  const ev = (eid: string) => project?.events?.find((e) => e.id === eid);
  const sessions = React.useMemo(
    () => (h ? uploadSessionsOf(h.files ?? [], memberName(h.memberId)) : []),
    [h] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const latest = sessions.length ? sessions[sessions.length - 1].n : 0;

  if (!h) return null;

  const mediaFiles = (h.files ?? []).filter(
    (f) =>
      (f.type === "photo" || f.type === "video") && f.status !== "deleted"
  );
  const batchFiles = mediaFiles.filter(
    (f) => upload === "all" || (f.batchNumber ?? 1) === upload
  );
  const photoFiles = batchFiles.filter((f) => f.type === "photo");
  const videoFiles = batchFiles.filter((f) => f.type === "video");
  const photoCount =
    photoFiles.length || (upload === "all" ? h.photos ?? 0 : photoFiles.length);
  const videoCount =
    videoFiles.length || (upload === "all" ? h.videos ?? 0 : videoFiles.length);
  const photoBytes = photoFiles.reduce((a, f) => a + (f.sizeBytes ?? 0), 0);
  const videoBytes = videoFiles.reduce((a, f) => a + (f.sizeBytes ?? 0), 0);
  const proofCount = (h.screenshots?.length ?? 0) || (h.proofKey ? 1 : 0);
  const proofFileName = h.screenshots?.[0]?.fileName || h.proofName;
  const sel =
    upload === "all" ? undefined : sessions.find((x) => x.n === upload);

  const pendingAll = handovers.flatMap((x) =>
    (x.permissionRequests ?? [])
      .filter((r) => r.status === "pending")
      .map((r) => ({ x, r }))
  );
  const openHref = `/handover/project/${h.projectId}?handoverId=${h.id}`;

  const galleryHrefFor = (cat: ViewTab) => {
    const q = new URLSearchParams();
    q.set("tab", cat);
    if (cat !== "screenshot" && upload !== "all") {
      const inCurBatch = batchFiles.filter((f) => f.type === cat).length;
      if (inCurBatch > 0) q.set("batch", String(upload));
    }
    return `/handover/${encodeURIComponent(h.id)}/gallery?${q.toString()}`;
  };

  const openGalleryPage = (cat: ViewTab) => {
    router.push(galleryHrefFor(cat));
  };

  /** Downloads the full folder of Photos / Videos / Proof as a single .zip folder archive! */
  const downloadFolder = async (cat: ViewTab | "all") => {
    setDlCat(cat);
    try {
      await api.ensureAdminSession().catch(() => false);
      const res = await getHandoverFolderZipUrl(h.id, {
        category: cat,
        batch: cat === "screenshot" ? "all" : upload,
        projectId: h.projectId,
        eventId: h.eventId,
        memberId: h.memberId,
        memberName: memberName(h.memberId),
        clientName: project?.clientName,
        eventName: ev(eventId)?.name,
        eventDate: ev(eventId)?.date,
      });
      toast(
        `Downloading full folder "${res.folderName}" (${res.count} file${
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
      setDlCat(null);
    }
  };

  const [convertingLowRes, setConvertingLowRes] = React.useState(false);
  const [lowResDriveUrl, setLowResDriveUrl] = React.useState<string | null>(
    null
  );
  const [clientGallery, setClientGallery] = React.useState<LowResGalleryDto | null>(null);
  const [clientGalleryFiles, setClientGalleryFiles] = React.useState<LowResFileDto[]>([]);
  const [sendingClientLink, setSendingClientLink] = React.useState(false);
  const [managingSelection, setManagingSelection] = React.useState(false);
  const [selectedOriginalsOpen, setSelectedOriginalsOpen] = React.useState(false);

  const loadClientGallery = React.useCallback(async () => {
    if (!h?.projectId) return;
    try {
      const res = await getLowResGalleryDetailApi(h.projectId, eventId);
      setClientGallery(res.gallery ?? null);
      setClientGalleryFiles(res.files ?? []);
      const lrUrl = res.gallery?.photosLowresFolderUrl || res.gallery?.lowresFolderUrl;
      if (lrUrl) {
        setLowResDriveUrl(lrUrl);
      }
    } catch {
      // Gallery may not exist yet for this event
    }
  }, [h?.projectId, eventId]);

  React.useEffect(() => {
    void loadClientGallery();
  }, [loadClientGallery]);

  const handleSendOrCopyClientLink = async () => {
    setSendingClientLink(true);
    try {
      let targetGallery = clientGallery;
      if (!targetGallery) {
        const conv = await startLowResConversionApi({
          projectId: h.projectId,
          eventId,
          functionId: eventId,
          functionName: ev(eventId)?.name || "Event",
          handoverId: h.id,
          clientName: project?.clientName,
          eventName: ev(eventId)?.name,
          eventDate: ev(eventId)?.date,
          useFunctionFolders: true,
          waitForCompletion: photoCount <= 40,
        });
        targetGallery = conv.gallery;
        setClientGallery(conv.gallery);
        setClientGalleryFiles(conv.files ?? []);
      }
      if (!targetGallery?.id) {
        toast("Convert Low-Res first to generate Client Gallery link", "info");
        return;
      }
      const sent = await sendGalleryToClientApi(targetGallery.id, {
        galleryEnabled: true,
        allowDownload: false,
        allowSelection: true,
        shareAlbums: true,
        sharePhotos: true,
        shareVideos: false,
        shareSource: "lowres",
      });
      setClientGallery(sent.gallery);
      setClientGalleryFiles(sent.files ?? clientGalleryFiles);
      const url = sent.link || `${window.location.origin}/client-gallery/${sent.gallery.clientToken}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      toast("Client Gallery link ready & copied ✓", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not generate client link", "bad");
    } finally {
      setSendingClientLink(false);
    }
  };

  const handleClientSelectionAction = async (action: "approve_selection" | "unlock") => {
    if (!clientGallery?.id) return;
    setManagingSelection(true);
    try {
      const res = await adminManageClientSelectionApi(clientGallery.id, { action });
      setClientGallery(res.gallery);
      setClientGalleryFiles(res.files ?? clientGalleryFiles);
      toast(action === "approve_selection" ? "Client selection approved ✓" : "Client gallery unlocked ✓", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Action failed", "bad");
    } finally {
      setManagingSelection(false);
    }
  };
  const [lowResConvertedCount, setLowResConvertedCount] = React.useState<
    number | null
  >(null);

  const convertLowRes = async () => {
    setConvertingLowRes(true);
    try {
      await api.ensureAdminSession().catch(() => false);
      const evObj = ev(eventId);
      const res = await startLowResConversionApi({
        projectId: h.projectId,
        eventId: h.eventId,
        functionId: h.eventId,
        functionName: evObj?.name || "Event",
        handoverId: h.id,
        clientName: project?.clientName,
        eventName: evObj?.name,
        eventDate: evObj?.date,
        useFunctionFolders: true,
        waitForCompletion: (photoCount || 0) <= 40,
      });
      const done = res.files.filter(
        (f) =>
          (f.mediaType ?? "photo") === "photo" && f.status === "completed"
      ).length;
      const total = res.files.filter(
        (f) => (f.mediaType ?? "photo") === "photo"
      ).length;
      setLowResConvertedCount(done);
      setClientGallery(res.gallery);
      setClientGalleryFiles(res.files ?? []);
      if (res.gallery.photosLowresFolderUrl || res.gallery.lowresFolderUrl) {
        setLowResDriveUrl(
          res.gallery.photosLowresFolderUrl ||
            res.gallery.lowresFolderUrl ||
            null
        );
      }
      toast(
        total > 0 && done === total
          ? `All ${done}/${total} photos converted to Low-Resolution in Google Drive!`
          : `Converting ${total} photo(s) to Low-Resolution in Google Drive…`,
        "ok"
      );
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Low-Resolution conversion failed",
        "bad"
      );
    } finally {
      setConvertingLowRes(false);
    }
  };

  const openDrive = async () => {
    try {
      await api.ensureAdminSession().catch(() => false);
      const r = await getHandoverFileUrls(
        h.id,
        false,
        { offset: 0, limit: 1 },
        { memberId: h.memberId, projectId: h.projectId, eventId: h.eventId }
      );
      const url =
        r.driveFolderUrl ||
        (h as { driveFolderUrl?: string }).driveFolderUrl ||
        (h as { link?: string }).link;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      else
        toast("Indha handover-ku Drive folder innum create aagala", "info");
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Drive folder open aagala",
        "bad"
      );
    }
  };

  const photoUsed = h.photoAttemptsUsed ?? (photoCount > 0 ? 1 : 0);
  const photoMax = Math.max(1, h.photoMaxAttempts ?? 1);
  const videoUsed = h.videoAttemptsUsed ?? (videoCount > 0 ? 1 : 0);
  const videoMax = Math.max(1, h.videoMaxAttempts ?? 1);

  const eventDateLabel = dShort(ev(eventId)?.date) || "Shoot Date";

  const teamIds = [
    ...new Set([
      ...((project?.events?.find((e) => e.id === eventId)?.slots ?? [])
        .map((sl) => sl.memberId)
        .filter((m): m is string => !!m)),
      ...eventHandovers.map((x) => x.memberId),
    ]),
  ];

  // Compact uniform Omni pill buttons for Obsidian Dark Card vs Frosted Light Card
  const darkFolderBtn =
    "inline-flex h-8 w-full items-center justify-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 text-[11px] font-semibold text-white transition hover:bg-white hover:text-[#111318] disabled:opacity-40";
  const lightFolderBtn =
    "omni-pill inline-flex h-8 w-full items-center justify-center gap-1 rounded-full px-2 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40 disabled:opacity-40";
  const lightInlineBtn =
    "omni-pill inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40 disabled:opacity-40";

  const tiles = [
    {
      cat: "photo" as Cat,
      label: "Photos",
      count: photoCount,
      bytes: photoBytes,
      status: h.photoStatus ?? (photoCount > 0 ? "uploaded" : "pending"),
      rejectedReason: h.photoRejectedReason,
      used: photoUsed,
      max: photoMax,
      featured: true,
    },
    {
      cat: "video" as Cat,
      label: "Videos",
      count: videoCount,
      bytes: videoBytes,
      status: h.videoStatus ?? (videoCount > 0 ? "uploaded" : "pending"),
      rejectedReason: h.videoRejectedReason,
      used: videoUsed,
      max: videoMax,
      featured: false,
    },
  ];

  const proofEffectiveStatus =
    h.proofStatus ?? (proofCount > 0 ? "uploaded" : "pending");

  return (
    <div className="omni-card relative rounded-[26px] p-4 text-[var(--omni-ink)] sm:p-5">
      {/* ---------- Compact Omni Header: Client · Event Pill Tray · Status / Date / Open ---------- */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--omni-line)] px-0.5 pb-3">
        <div className="min-w-0">
          <Link
            href={openHref}
            className="block truncate text-base font-semibold tracking-tight text-[var(--omni-ink)] transition hover:text-[#6D28D9] sm:text-lg"
          >
            {(project?.clientName ?? "").trim() || project?.number || "Client"}
          </Link>
          <div className="text-[11.5px] font-medium text-[var(--omni-muted)]">
            {project?.number ? `${project.number} · ` : ""}
            {ev(eventId)?.name ?? "Event"} · {memberName(h.memberId)}
          </div>
        </div>

        {/* Event Switcher Pill Tray */}
        {eventList.length > 0 && (
          <div className="omni-well flex flex-wrap items-center gap-1 rounded-full p-1">
            {eventList.map((eid, i) => {
              const has = eventIds.includes(eid);
              const active = eventId === eid;
              return (
                <button
                  key={eid}
                  type="button"
                  disabled={!has}
                  title={
                    has ? undefined : "No crew upload for this event yet"
                  }
                  onClick={() => setEventId(eid)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-40",
                    active
                      ? "omni-btn-dark font-semibold"
                      : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                  )}
                >
                  {active ? (
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="grid h-3.5 min-w-3.5 place-items-center rounded-full bg-[#111318]/8 px-1 font-mono text-[9.5px] font-bold text-[var(--omni-ink)]">
                      {i + 1}
                    </span>
                  )}
                  <span>{ev(eid)?.name ?? "Event"}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex h-8 items-center rounded-full px-3 text-[11px] font-semibold",
              h.status === "approved"
                ? "omni-tag-mint"
                : h.status === "rejected"
                ? "omni-tag-orchid"
                : "omni-tag-amber"
            )}
          >
            {h.status === "approved"
              ? "Approved"
              : h.status === "rejected"
              ? "Rejected"
              : "Pending Review"}
          </span>
          <span className="omni-pill inline-flex h-8 items-center rounded-full px-3 text-[11px] font-semibold text-[var(--omni-ink)]">
            {eventDateLabel}
          </span>
          <span className="omni-tag-slate inline-flex h-8 items-center rounded-full px-3 font-mono text-[11px] font-bold tabular-nums">
            {fmtSize(photoBytes + videoBytes)}
          </span>
        </div>
      </div>

      {/* ---------- Compact Main 2-Column Body ---------- */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* ---------- Left Crew & Upload Sessions Panel ---------- */}
        <div className="omni-well rounded-[22px] p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#6D28D9] to-[#D97706] text-white shadow-xs">
                <User size={16} />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white",
                    h.locked ? "bg-rose-500" : "bg-[#16A34A]"
                  )}
                />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-[var(--omni-ink)]">
                  {memberName(h.memberId)}
                </div>
                <p className="truncate text-[11px] font-medium text-[var(--omni-muted)]">
                  {memberRole(h.memberId)} · {project?.number ?? "SOP"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMsgOpen(true)}
              title="Crew messages — re-upload requests"
              className={cn(
                "relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition",
                pendingAll.length > 0
                  ? "omni-btn-dark"
                  : "omni-pill text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
              )}
            >
              <MessageSquare size={14} />
              {pendingAll.length > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#E11D48] px-1 text-[9px] font-bold text-white ring-2 ring-white">
                  {pendingAll.length}
                </span>
              )}
            </button>
          </div>

          <div className="mt-3.5 space-y-1.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
              Upload Sessions
            </div>
            <div className="space-y-1.5">
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUpload("all")}
                  className={cn(
                    "flex w-full items-center justify-between rounded-full px-3.5 py-2 text-xs font-semibold transition-all",
                    upload === "all"
                      ? "omni-btn-dark"
                      : "omni-pill text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {upload === "all" && (
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white/20 text-white">
                        <Check size={9} strokeWidth={3} />
                      </span>
                    )}
                    <span>All Uploads</span>
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                      upload === "all"
                        ? "bg-white/20 text-white"
                        : "omni-tag-violet"
                    )}
                  >
                    {photoCount}P · {videoCount}V
                  </span>
                </button>
              )}
              {sessions.length === 0 && (
                <div className="omni-pill rounded-2xl px-3 py-2 text-xs font-medium text-[var(--omni-muted)]">
                  No upload yet
                </div>
              )}
              {sessions.map((u) => {
                const active = upload === u.n;
                return (
                  <button
                    key={u.n}
                    type="button"
                    onClick={() => setUpload(u.n)}
                    title={`${whenLabel(u.at)} · ${u.photos} photos · ${u.videos} videos`}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-all",
                      active
                        ? "omni-btn-dark"
                        : "omni-pill text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
                    )}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      {active && (
                        <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                          <Check size={9} strokeWidth={3} />
                        </span>
                      )}
                      <span className="truncate">
                        Upload {u.n}{" "}
                        <span
                          className={cn(
                            "ml-0.5 text-[10.5px] font-medium",
                            active ? "text-white/75" : "text-[var(--omni-muted)]"
                          )}
                        >
                          · {u.photos}P · {u.videos}V
                        </span>
                      </span>
                    </span>
                    {u.n === latest && (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold",
                          active
                            ? "bg-white/20 text-white"
                            : "omni-tag-mint"
                        )}
                      >
                        Latest
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {sel && (
              <div className="omni-pill rounded-2xl px-3 py-2 text-[11px] text-[var(--omni-ink)]">
                {sel.by ?? "Crew"} · {whenLabel(sel.at)} · {sel.photos}P ·{" "}
                {sel.videos}V · {fmtSize(sel.bytes)}
                {sel.reason && (
                  <div className="mt-0.5 font-semibold text-[#6D28D9]">
                    Reason: “{sel.reason}”
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ---------- Right Compact Omni Folders Panel ---------- */}
        <div className="omni-well space-y-3.5 rounded-[22px] p-4 text-[var(--omni-ink)] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Team Switcher Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                Team
              </span>
              {teamIds.length === 0 && (
                <span className="text-xs text-[var(--omni-muted)]">No team assigned</span>
              )}
              {teamIds.map((mid) => {
                const hx = eventHandovers.find((x) => x.memberId === mid);
                const on = !!hx && h.id === hx.id;
                return (
                  <button
                    key={mid}
                    type="button"
                    disabled={!hx}
                    title={hx ? undefined : "No upload from this member yet"}
                    onClick={() => {
                      if (hx) {
                        setHid(hx.id);
                        setUpload("all");
                      }
                    }}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45",
                      on
                        ? "omni-btn-dark"
                        : "omni-pill text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
                    )}
                  >
                    <User size={10} /> {memberName(mid)}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDangerNote("");
                  setDanger("reset");
                }}
                title="Clear this member's upload for the selected event so they can upload again"
                className="omni-pill inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40"
              >
                <RotateCcw size={11} /> Reset upload
              </button>
              <button
                type="button"
                onClick={() => setDanger("event")}
                title="Delete the selected event"
                className="omni-pill inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-rose-400 hover:text-rose-600"
              >
                <Trash2 size={11} /> Delete event
              </button>
              <button
                type="button"
                onClick={() => setDanger("client")}
                title="Delete this client and all its events"
                className="omni-pill inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-rose-400 hover:text-rose-600"
              >
                <Trash2 size={11} /> Delete client
              </button>
              <button
                type="button"
                onClick={() => onApprove(h, "all")}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-3.5 text-[11px] font-semibold transition",
                  h.status === "approved"
                    ? "omni-tag-mint"
                    : "omni-btn-dark"
                )}
              >
                <Check size={12} strokeWidth={2.5} />{" "}
                {h.status === "approved" ? "All Approved ✓" : "Approve all"}
              </button>
            </div>
          </div>

          {/* 3-Column Equal-Size Sculpted Folders: Photos | Videos | Client Gallery */}
          <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {tiles.map((t) => {
              const isDark = t.featured;
              const meta = statusMeta(t.status);
              const isApproved = t.status === "approved";
              const isRejected = t.status === "rejected";
              const btnCls = isDark ? darkFolderBtn : lightFolderBtn;

              return (
                <SculptedStudioFolder
                  key={t.cat}
                  variant={isDark ? "dark" : "light"}
                  className="h-full"
                  title={`${t.label} (${t.count})`}
                  subtitle={
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {t.count} {t.count === 1 ? "file" : "files"},{" "}
                        {fmtSize(t.bytes)}
                      </span>
                      {t.cat === "photo" && t.count > 0 && (
                        <span
                          className="inline-flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="Convert all original photos in folder to Low-Resolution"
                            disabled={convertingLowRes}
                            onClick={() => void convertLowRes()}
                            className="inline-flex h-6 items-center gap-1 rounded-full border border-[#C48A5A]/45 bg-[#6B4A3A]/20 px-2.5 text-[10px] font-extrabold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white disabled:opacity-50"
                          >
                            {convertingLowRes ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              <Sparkles size={10} />
                            )}
                            {convertingLowRes
                              ? "Converting…"
                              : lowResConvertedCount !== null
                              ? `Low-Res (${lowResConvertedCount})`
                              : "Convert Low-Res"}
                          </button>
                          {lowResDriveUrl && (
                            <button
                              type="button"
                              title="Open Photos/Low-Resolution folder in Google Drive"
                              onClick={() =>
                                window.open(
                                  lowResDriveUrl,
                                  "_blank",
                                  "noopener,noreferrer"
                                )
                              }
                              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#FAF6F0]/20 bg-[#FAF6F0]/12 px-2 text-[10px] font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                            >
                              <FolderOpen size={10} /> LR
                            </button>
                          )}
                        </span>
                      )}
                    </span>
                  }
                  onHeaderClick={() => openGalleryPage(t.cat)}
                  badge={
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold tabular-nums",
                          isDark
                            ? "bg-[#FAF6F0]/12 text-[#E7D6C1]"
                            : "bg-[#FAF6F0] text-[#6E5340]"
                        )}
                      >
                        {t.used}/{t.max} att
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[9.5px] font-bold",
                          isDark
                            ? meta.badge
                            : isApproved
                            ? "border-[#1C0D06] bg-[#1C0D06] text-[#FAF6F0]"
                            : isRejected
                            ? "border-[#C48A5A] bg-[#E7D6C1] text-[#1C0D06]"
                            : t.status === "uploaded"
                            ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
                            : "border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340]"
                        )}
                      >
                        {meta.t}
                      </span>
                    </div>
                  }
                >
                  <div
                    className={cn(
                      "space-y-2 border-t pt-2.5",
                      isDark ? "border-[#FAF6F0]/14" : "border-[#E6E2D6]"
                    )}
                  >
                    {isRejected && t.rejectedReason && (
                      <div
                        className={cn(
                          "truncate rounded-lg border px-2.5 py-1 text-[10.5px] font-medium",
                          isDark
                            ? "border-[#C48A5A] bg-[#2C180E] text-[#FAF6F0]"
                            : "border-[#C48A5A] bg-[#E7D6C1] text-[#1C0D06]"
                        )}
                        title={t.rejectedReason}
                      >
                        Rejected: “{t.rejectedReason}”
                      </div>
                    )}

                    {/* Uniform 3x2 Button Grid -> Identical Height on Photos & Videos */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        title={`Approve ${t.label}`}
                        onClick={() => onApprove(h, t.cat)}
                        className={cn(
                          btnCls,
                          isApproved &&
                            (isDark
                              ? "!border-[#FAF6F0] !bg-[#FAF6F0] !text-[#1C0D06]"
                              : "!border-[#1C0D06] !bg-[#1C0D06] !text-[#FAF6F0]")
                        )}
                      >
                        <Check size={12} /> {isApproved ? "Approved" : "Approve"}
                      </button>
                      <button
                        type="button"
                        title={`Reject ${t.label}`}
                        onClick={() => onReject(h, t.cat)}
                        className={cn(
                          btnCls,
                          isRejected &&
                            "!border-[#C48A5A] !bg-[#6B4A3A] !text-white"
                        )}
                      >
                        <X size={12} /> {isRejected ? "Rejected" : "Reject"}
                      </button>
                      <button
                        type="button"
                        title="Give crew +1 attempt to re-upload (unlock)"
                        onClick={() => onQuickGrant(h, t.cat)}
                        className={btnCls}
                      >
                        <PlusCircle size={12} /> Attempt
                      </button>
                      <button
                        type="button"
                        title={`Download full ${t.label} folder (.zip)`}
                        disabled={dlCat !== null}
                        onClick={() => void downloadFolder(t.cat)}
                        className={btnCls}
                      >
                        {dlCat === t.cat ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Download size={12} />
                        )}{" "}
                        Download
                      </button>
                      <button
                        type="button"
                        title="Open Google Drive folder"
                        onClick={() => void openDrive()}
                        className={btnCls}
                      >
                        <FolderOpen size={12} /> Drive
                      </button>
                      <Link
                        href={galleryHrefFor(t.cat)}
                        title={`Open ${t.label} Gallery Page`}
                        className={cn(
                          "inline-flex h-8 w-full items-center justify-center gap-1 rounded-full px-2 text-[11px] font-semibold transition",
                          isDark
                            ? "bg-white text-[#111318] hover:bg-[#F3F2F5]"
                            : "omni-btn-dark"
                        )}
                      >
                        <Eye size={12} /> View
                      </Link>
                    </div>
                  </div>
                </SculptedStudioFolder>
              );
            })}

            {/* 3rd Card: Client Gallery (brought directly from Workspace into SOP Card) */}
            {(() => {
              const g = clientGallery;
              const lrCount =
                clientGalleryFiles.filter((f) => (f.mediaType ?? "photo") === "photo" && f.status === "completed").length ||
                lowResConvertedCount ||
                photoCount;
              const selCount = clientGalleryFiles.filter((f) => f.clientSelected).length;
              const prioCount = clientGalleryFiles.filter((f) => f.clientFavorite).length;
              const isSubmitted = !!(g?.galleryLocked || g?.clientAccessStatus === "submitted");
              const isAdminApproved = g?.adminReviewStatus === "approved" || g?.selectionStatus === "admin_ok";
              const clientUrl = g?.clientToken
                ? `/client-gallery/${g.clientToken}`
                : null;

              return (
                <SculptedStudioFolder
                  variant="dark"
                  className="h-full"
                  title={`Client Gallery (${lrCount})`}
                  subtitle={
                    <span>
                      Selected {selCount} · Priority {prioCount}
                    </span>
                  }
                  badge={
                    <div className="flex items-center gap-1">
                      <span className="rounded-full bg-white/12 px-2 py-0.5 font-mono text-[9.5px] font-bold text-white/80 tabular-nums">
                        {g?.selectionAttemptsUsed ?? (isSubmitted ? 1 : 0)}/
                        {Math.max(1, g?.selectionMaxAttempts ?? 1)} att
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[9.5px] font-bold",
                          isAdminApproved
                            ? "bg-emerald-500/25 text-emerald-200"
                            : isSubmitted
                            ? "omni-btn-dark"
                            : "bg-white/15 text-white/90"
                        )}
                      >
                        {isAdminApproved
                          ? "Approved ✓"
                          : isSubmitted
                          ? "Submitted ✓"
                          : g?.clientToken
                          ? "Link Ready"
                          : "Not Sent"}
                      </span>
                    </div>
                  }
                >
                  <div className="space-y-2 border-t border-white/15 pt-2.5">
                    <button
                      type="button"
                      disabled={sendingClientLink}
                      onClick={() => void handleSendOrCopyClientLink()}
                      className="omni-btn-dark inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition disabled:opacity-50"
                    >
                      {sendingClientLink ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Share2 size={12} />
                      )}
                      {g?.clientToken ? "Send / Copy Client Link" : "Create & Copy Client Link"}
                    </button>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={!g || managingSelection}
                        onClick={() => void handleClientSelectionAction("approve_selection")}
                        className={cn(
                          darkFolderBtn,
                          isAdminApproved && "!bg-white !text-[#111318]"
                        )}
                        title="Approve Client Selection"
                      >
                        <Check size={12} /> {isAdminApproved ? "Approved" : "Approve"}
                      </button>

                      {isSubmitted ? (
                        <button
                          type="button"
                          disabled={!g || managingSelection}
                          onClick={() => void handleClientSelectionAction("unlock")}
                          className={darkFolderBtn}
                          title="Unlock gallery for client changes"
                        >
                          <Unlock size={12} /> Unlock
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!g}
                          onClick={() => setSelectedOriginalsOpen(true)}
                          className={darkFolderBtn}
                          title="View Client Selected Originals"
                        >
                          <Eye size={12} /> Picked ({selCount})
                        </button>
                      )}

                      {clientUrl ? (
                        <a
                          href={clientUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-full bg-white px-2 text-[11px] font-semibold text-[#111318] transition hover:bg-[#F3F2F5]"
                          title="Open Client Gallery"
                        >
                          <ExternalLink size={12} /> Open
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled={!g}
                          onClick={() => setSelectedOriginalsOpen(true)}
                          className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-full bg-white/20 px-2 text-[11px] font-semibold text-white/60 disabled:opacity-50"
                        >
                          <ExternalLink size={12} /> Open
                        </button>
                      )}
                    </div>

                    {isSubmitted && (
                      <button
                        type="button"
                        onClick={() => setSelectedOriginalsOpen(true)}
                        className="inline-flex h-7.5 w-full items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-[11px] font-semibold text-white transition hover:bg-white hover:text-[#111318]"
                      >
                        <Eye size={12} /> View Selected Originals ({selCount})
                      </button>
                    )}
                  </div>
                </SculptedStudioFolder>
              );
            })()}
          </div>

          {/* ---------- Compact Omni Proof Screenshot Bar ---------- */}
          <div className="omni-card flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-4 py-2.5 text-[var(--omni-ink)]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="omni-tag-violet grid h-8 w-8 shrink-0 place-items-center rounded-xl">
                <FileCheck size={15} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[var(--omni-ink)]">
                  Proof Screenshot ({proofCount})
                </div>
                <div className="truncate text-[11px] font-medium text-[var(--omni-muted)]">
                  {proofCount > 0
                    ? `Submitted${proofFileName ? ` · ${proofFileName}` : ""}`
                    : "Not submitted yet"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {proofCount > 0 && (
                <>
                  <button
                    type="button"
                    title="Approve Proof Screenshot"
                    onClick={() => onApprove(h, "screenshot")}
                    className={cn(
                      lightInlineBtn,
                      proofEffectiveStatus === "approved" &&
                        "!border-[#1C0D06] !bg-[#1C0D06] !text-[#FAF6F0]"
                    )}
                  >
                    <Check size={12} />{" "}
                    {proofEffectiveStatus === "approved"
                      ? "Approved"
                      : "Approve"}
                  </button>
                  <button
                    type="button"
                    title="Reject Proof Screenshot"
                    onClick={() => onReject(h, "screenshot")}
                    className={cn(
                      lightInlineBtn,
                      proofEffectiveStatus === "rejected" &&
                        "!border-[#C48A5A] !bg-[#6B4A3A] !text-white"
                    )}
                  >
                    <X size={12} />{" "}
                    {proofEffectiveStatus === "rejected"
                      ? "Rejected"
                      : "Reject"}
                  </button>
                  <button
                    type="button"
                    title="Download Proof Screenshot Folder (.zip)"
                    disabled={dlCat !== null}
                    onClick={() => void downloadFolder("screenshot")}
                    className={lightInlineBtn}
                  >
                    {dlCat === "screenshot" ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Download size={12} />
                    )}{" "}
                    Download
                  </button>
                  <Link
                    href={galleryHrefFor("screenshot")}
                    title="Open Proof Gallery Page"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-[#6B4A3A] px-3 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-[#5B3E30]"
                  >
                    <Eye size={12} /> View
                  </Link>
                </>
              )}
              <span
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
                  proofEffectiveStatus === "approved"
                    ? "border-[#1C0D06] bg-[#1C0D06] text-[#FAF6F0]"
                    : proofEffectiveStatus === "rejected"
                    ? "border-[#C48A5A] bg-[#E7D6C1] text-[#1C0D06]"
                    : proofCount > 0
                    ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
                    : "border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340]"
                )}
              >
                {statusMeta(proofEffectiveStatus).t}
              </span>
            </div>

            {proofEffectiveStatus === "rejected" && h.proofRejectedReason && (
              <div className="w-full rounded-lg border border-[#C48A5A] bg-[#E7D6C1] px-2.5 py-1 text-[10.5px] font-medium text-[#1C0D06]">
                Rejected: “{h.proofRejectedReason}”
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ---------- Danger Confirmation Modal (Reset / Delete Event / Delete Client) ---------- */}
      {danger &&
        (() => {
          const evName = ev(eventId)?.name ?? "this event";
          const client = project?.clientName ?? "this client";
          const cfg =
            danger === "reset"
              ? {
                  title: `Reset ${memberName(h.memberId)}'s upload?`,
                  body: `${evName}: ${h.photos ?? 0} photo(s), ${
                    h.videos ?? 0
                  } video(s) & ${proofCount} proof screenshot(s) ellam clear aagum. Crew member-ku 1 fresh upload kidaikkum. Drive-la irukkura andha files-um delete aagum (Drive Trash-ku pogum, 30 naal varai Drive-la restore pannalaam).`,
                  btn: "Reset upload",
                  tone: "bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] hover:brightness-110",
                }
              : danger === "event"
              ? {
                  title: `Delete event "${evName}"?`,
                  body: `${client} → ${evName} event, adhoda crew uploads & records remove aagum. Idhai thirumba paakka mudiyaadhu. Drive files apdiye irukkum.`,
                  btn: "Delete event",
                  tone: "bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] hover:brightness-110",
                }
              : {
                  title: `Delete client "${client}"?`,
                  body: `${client}-oda ella events, payments, tasks, uploads ellam permanent-ah delete aagum. Thirumba paakka mudiyaadhu. Drive files apdiye irukkum.`,
                  btn: "Delete client",
                  tone: "bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] hover:brightness-110",
                };
          const run = async () => {
            setDangerBusy(true);
            try {
              if (danger === "reset") {
                const r = await resetHandoverApi(
                  h.id,
                  dangerNote.trim() || undefined,
                  {
                    projectId: h.projectId,
                    eventId: h.eventId,
                    memberId: h.memberId,
                  }
                );
                invalidateHandoverMediaCache(h.id);
                invalidateHandoverMediaCache(r.id);
                setUpload("all");
                setHid(r.id);
                useStore.setState((st) => ({
                  handovers: [
                    r,
                    ...st.handovers.filter(
                      (x) =>
                        x.id !== h.id &&
                        x.id !== r.id &&
                        !(
                          x.projectId === r.projectId &&
                          x.eventId === r.eventId &&
                          x.memberId === r.memberId
                        )
                    ),
                  ],
                }));
                await store.syncFromBackend().catch(() => false);
                toast(
                  `${memberName(
                    h.memberId
                  )}-oda upload reset aachu — thirumba upload panna mudiyum`,
                  "ok"
                );
              } else if (danger === "event") {
                store.cancelShoot(project?.id ?? h.projectId, eventId);
                toast(`Event "${evName}" delete aachu`, "ok");
              } else {
                const pid = project?.id ?? h.projectId;
                if (
                  store.projects.find((x) => x.id === pid)?.state !== "archived"
                )
                  store.archiveProject(pid);
                store.deleteProject(pid);
                toast(`Client "${client}" delete aachu`, "ok");
              }
              setDanger(null);
            } catch (e) {
              toast(
                e instanceof Error ? e.message : "Action fail aachu",
                "bad"
              );
            } finally {
              setDangerBusy(false);
            }
          };
          return (
            <div
              className="fixed inset-0 z-[70] grid place-items-center bg-[#140905]/80 p-4 backdrop-blur-xs"
              onClick={() => !dangerBusy && setDanger(null)}
            >
              <div
                className="w-full max-w-md rounded-[28px] border border-[#5C453A] bg-[#1C0D06] p-6 text-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-lg font-extrabold text-white">
                  {cfg.title}
                </div>
                <p className="mt-2 text-sm text-[#E7D6C1]">{cfg.body}</p>
                {danger === "reset" && (
                  <input
                    value={dangerNote}
                    onChange={(e) => setDangerNote(e.target.value)}
                    placeholder="Reason (optional)"
                    className="mt-3 w-full rounded-full border border-[#5C453A] bg-[#140905] px-4 py-2.5 text-sm text-white placeholder:text-[#D4BFA8] outline-none focus:border-[#C48A5A]"
                  />
                )}
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={dangerBusy}
                    onClick={() => setDanger(null)}
                    className="h-10 rounded-full border border-[#5C453A] bg-[#2C180E] px-5 text-sm font-bold text-[#FAF6F0] hover:bg-[#5C453A]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={dangerBusy}
                    onClick={() => void run()}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold text-white shadow-md",
                      cfg.tone
                    )}
                  >
                    {dangerBusy && (
                      <Loader2 size={14} className="animate-spin" />
                    )}
                    {cfg.btn}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* ---------- Crew Request Message Modal ---------- */}
      {msgOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#140905]/80 p-4 backdrop-blur-xs"
          onClick={() => setMsgOpen(false)}
        >
          <div
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-[#5C453A] bg-[#1C0D06] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-extrabold text-white">
                Crew messages — {project?.clientName}
              </div>
              <button
                type="button"
                onClick={() => setMsgOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full bg-[#6B4A3A] text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
              >
                <X size={15} />
              </button>
            </div>
            {pendingAll.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#5C453A] bg-[#140905] p-6 text-center text-xs font-medium text-[#E7D6C1]">
                Crew-kitta irundhu pending request onnum illa
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingAll.map(({ x, r }) => {
                  const cat = r.category;
                  return (
                    <div
                      key={r.id}
                      className="space-y-2 rounded-2xl border border-[#5C453A] bg-[#140905] p-3.5"
                    >
                      <div className="text-xs font-extrabold text-white">
                        {ev(x.eventId)?.name ?? "Event"} ·{" "}
                        {memberName(x.memberId)} —{" "}
                        {cat === "photo"
                          ? "Photos re-upload"
                          : cat === "video"
                          ? "Videos re-upload"
                          : "Session unlock"}{" "}
                        request
                      </div>
                      <div className="text-xs text-[#FAF6F0]">“{r.reason}”</div>
                      <div className="text-[10px] text-[#E7D6C1]">
                        {r.by} · {whenLabel(r.at)}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] px-3.5 text-[11px] font-bold text-white shadow-xs hover:brightness-110"
                          onClick={() => {
                            if (cat === "unlock") onUnlock(x);
                            else onQuickGrant(x, cat);
                          }}
                        >
                          {cat === "unlock" ? (
                            <Unlock size={12} />
                          ) : (
                            <Check size={12} />
                          )}{" "}
                          {cat === "unlock"
                            ? "Unlock session"
                            : "Grant +1 & unlock"}
                        </button>
                        {cat !== "unlock" && (
                          <button
                            type="button"
                            className="h-8 rounded-full border border-[#6B4A3A] bg-[#6B4A3A] px-3.5 text-[11px] font-bold text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                            onClick={() => {
                              setMsgOpen(false);
                              onGrantCustom(x, cat);
                            }}
                          >
                            Custom…
                          </button>
                        )}
                        <button
                          type="button"
                          className="h-8 rounded-full border border-[#C48A5A] bg-[#2C180E] px-3.5 text-[11px] font-bold text-[#FAF6F0] hover:bg-[#6B4A3A]"
                          onClick={() => {
                            setMsgOpen(false);
                            onReject(x, cat === "unlock" ? "all" : cat);
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
      {selectedOriginalsOpen && clientGallery && (
        <SelectedOriginalsModal
          gallery={clientGallery}
          files={clientGalleryFiles}
          onClose={() => setSelectedOriginalsOpen(false)}
        />
      )}
    </div>
  );
}
