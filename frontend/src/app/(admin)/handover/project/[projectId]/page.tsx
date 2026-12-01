"use client";
import { FullGalleryModal, LowResThumbGrid, useHandoverMedia, uploadSessionsOf, uploadLabel, whenLabel, fmtSize } from "@/components/handover/upload-media";
import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, ExternalLink, FolderOpen, Image as ImageIcon, Lock, ShieldCheck, Sparkles, Unlock, User, Video, MapPin, Check, X, Eye, Film, ChevronRight, HardDrive, Download, Share2, Star, FileSpreadsheet, AlertTriangle, RefreshCw, PlusCircle, ChevronDown, MessageSquare } from "lucide-react";
import { useAutoSync, usePermissionRequestAlert } from "@/lib/use-auto-sync";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { api, getToken } from "@/lib/api";
import {
  reviewHandoverCategoryApi,
  grantHandoverAttemptsApi,
  unlockHandoverApi,
  linkHandoverToPostApi,
  getLowResGalleryDetailApi,
  startLowResConversionApi,
  startLowResVideoConversionApi,
  retryFailedLowResConversionsApi,
  getFunctionDriveFolderLinksApi,
  adminManageClientSelectionApi,
  getClientSelectionReportApi,
  updateLowResApprovalApi,
  sendGalleryToClientApi,
  type LowResGalleryDto,
  type LowResFileDto,
} from "@/lib/uploads";
import { ago, cn, dShort, nowIso } from "@/lib/format";
import type { Handover } from "@/lib/types";
import {
  Avatar, Badge, Button, Card, CardHeader, Field, Modal, PageHeader,
  PillTabs, Progress, Textarea, toast
} from "@/components/ui";
import { selectionStatus, STATUS_OPTIONS } from "@/components/handover/client-gallery-review";
import { HandoverFileManager, HandoverAuditTimeline, fmtBytes } from "@/components/handover/media-viewer";
import { LowResConversionStudio } from "@/components/handover/lowres-converter";
import {
  StatusPill,
  CategoryStatusPill,
  ProgressRing,
  AttemptsMeter,
  resolveVisualState,
} from "@/components/handover/status-pill";
import { KpiTile } from "@/components/handover/kpi-tile";
import { HorizontalStageStepper } from "@/components/handover/stage-stepper";
import { SculptedStudioFolder } from "@/components/handover/sculpted-media-folder";
import { CloudboardProductionHeader } from "@/components/layout/production-nav";

/** The 7 Studio SOP Tools Stages in plain, simple words */
const SOP_STAGES = [
  {
    key: "allocated",
    num: 1,
    who: "Admin",
    title: "Shoot Allocated",
    desc: "Crew member assigned to the function.",
  },
  {
    key: "photos",
    num: 2,
    who: "Crew",
    title: "Photos Uploaded",
    desc: "RAW/JPG photos uploaded in Session 01 / 02.",
  },
  {
    key: "videos",
    num: 3,
    who: "Crew",
    title: "Videos Uploaded",
    desc: "Video footage uploaded to Drive folder.",
  },
  {
    key: "proof",
    num: 4,
    who: "Crew",
    title: "Proof Screenshot",
    desc: "Folder properties screenshot submitted.",
  },
  {
    key: "locked",
    num: 5,
    who: "Crew",
    title: "Finish & Lock",
    desc: "Crew locked session after completion.",
  },
  {
    key: "review",
    num: 6,
    who: "Admin",
    title: "Verify, Backup & Low-Res",
    desc: "Verify upload, confirm backup & convert Low-Res.",
  },
  {
    key: "approved",
    num: 7,
    who: "Admin",
    title: "Client Selection & Post",
    desc: "Client selects photos/videos & editors start.",
  },
] as const;

type StageKey = (typeof SOP_STAGES)[number]["key"];

function isStageDone(h: Handover | null | undefined, key: StageKey): boolean {
  if (key === "allocated") return true;
  if (!h) return false;
  switch (key) {
    case "photos":
      return (h.photos ?? 0) > 0 || (h.files ?? []).some((f) => f.type === "photo");
    case "videos":
      return (h.videos ?? 0) > 0 || (h.files ?? []).some((f) => f.type === "video");
    case "proof":
      return !!h.proofKey || (h.screenshots?.length ?? 0) > 0;
    case "locked":
      return !!h.locked || h.status === "approved";
    case "review":
      return (
        h.status === "approved" ||
        h.status === "verified" ||
        h.status === "rejected" ||
        h.photoStatus === "approved" ||
        h.videoStatus === "approved"
      );
    case "approved":
      return h.status === "approved" || h.status === "verified";
  }
}

interface FunctionItem {
  id: string;
  eventId: string;
  name: string;
  date?: string;
  timeRange?: string;
  venue?: string;
  crewNames: string[];
  handovers: Handover[];
  totalPhotos: number;
  totalVideos: number;
  totalSessions: number;
  totalPhotoBytes: number;
  totalVideoBytes: number;
  totalBytes: number;
  status: "approved" | "rejected" | "uploaded" | "pending";
}

export default function ProjectHandoverDedicatedPage() {
  const params = useParams<{ projectId?: string; id?: string }>();
  const searchParams = useSearchParams();
  const rawParamId = params.projectId || params.id || "p_bkg1";
  const initialHandoverId = searchParams.get("handoverId");

  const s = useStore();
  useAutoSync(15000);
  usePermissionRequestAlert();
  const [activeFunctionId, setActiveFunctionId] = React.useState<string>("all");
  const [msgOpen, setMsgOpen] = React.useState(false);
  const [selectedHandoverId, setSelectedHandoverId] = React.useState<string | null>(initialHandoverId);
  const [activeSection, setActiveSection] = React.useState<"files" | "lowres" | "report" | "guide" | "audit">("files");
  const [requestedMediaTab, setRequestedMediaTab] = React.useState<"all" | "photo" | "video">("all");

  // Low-Res Gallery & Function-wise Conversion / Report state
  const [gallery, setGallery] = React.useState<LowResGalleryDto | null>(null);
  const [lowResFiles, setLowResFiles] = React.useState<LowResFileDto[]>([]);
  const [convertingPhotosFn, setConvertingPhotosFn] = React.useState<string | null>(null);
  const [convertingVideosFn, setConvertingVideosFn] = React.useState<string | null>(null);
  const [openingDriveKind, setOpeningDriveKind] = React.useState<string | null>(null);
  const [grantingPerm, setGrantingPerm] = React.useState(false);
  const [reportFilter, setReportFilter] = React.useState<"selected" | "important" | "unselected" | "videos">("selected");
  const [csvData, setCsvData] = React.useState<string>("");

  // Quick Function Download Confirmation Modal state (Spec Section 7)
  const [quickDownloadModal, setQuickDownloadModal] = React.useState<{
    functionItem: FunctionItem;
    mediaType: "photo" | "video";
    version: "original" | "lowres";
  } | null>(null);

  // Reject Modal state
  const [rejectModal, setRejectModal] = React.useState<{
    handover: Handover;
    category: "photo" | "video" | "screenshot" | "all";
  } | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [submittingReview, setSubmittingReview] = React.useState(false);

  // Sync with backend on mount (ensuring Studio Admin session even if a Crew quick-login was active earlier)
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

  // Resolve project whether rawParamId is a projectId (p_bkg1) or a handoverId (ho_...)
  const project = React.useMemo(() => {
    const byProject = s.projects.find((p) => p.id === rawParamId);
    if (byProject) return byProject;
    const byHandover = s.handovers.find((h) => h.id === rawParamId);
    if (byHandover) {
      const found = s.projects.find((p) => p.id === byHandover.projectId);
      if (found) return found;
    }
    return s.projects.find((p) => p.id === "p_bkg1") ?? s.projects[0];
  }, [s.projects, s.handovers, rawParamId]);

  const loadLowResState = React.useCallback(async (projId?: string) => {
    const targetId = projId || project?.id;
    if (!targetId) return;
    try {
      const res = await getLowResGalleryDetailApi(targetId);
      setGallery(res.gallery);
      setLowResFiles(res.files);
      const rep = await getClientSelectionReportApi(targetId).catch(() => null);
      if (rep?.csv) setCsvData(rep.csv);
    } catch {
      // Gallery may not be initialized yet
    }
  }, [project?.id]);

  React.useEffect(() => {
    if (project?.id) {
      void loadLowResState(project.id);
    }
  }, [project?.id, loadLowResState]);

  // Poll while photo or video conversion is running
  React.useEffect(() => {
    if (
      !gallery ||
      (gallery.status !== "converting" &&
        gallery.status !== "scanning" &&
        gallery.videoStatus !== "converting" &&
        gallery.videoStatus !== "scanning")
    ) {
      return;
    }
    const t = setInterval(() => {
      void loadLowResState(project?.id);
    }, 1500);
    return () => clearInterval(t);
  }, [gallery, project?.id, loadLowResState]);

  const projectHandovers = React.useMemo<Handover[]>(() => {
    const allDeduped = dedupeHandoversClient(s.handovers);
    const matched = project ? allDeduped.filter((h) => h.projectId === project.id) : allDeduped;
    if (matched.length > 0) return matched;
    if (allDeduped.length > 0) return allDeduped;

    const ev = project?.events[0];
    return [
      {
        id: `ho_${project?.id || "p_bkg1"}_${ev?.id || "ev_bkg1_d1"}_m_karthik`,
        projectId: project?.id || "p_bkg1",
        eventId: ev?.id || "ev_bkg1_d1",
        memberId: "m_karthik",
        mode: "direct",
        tag: "trad_photo",
        status: "received",
        photos: 17,
        videos: 0,
        sizeGb: 0.1,
        submittedAt: nowIso(),
      },
    ];
  }, [s.handovers, project]);

  // Build Function-by-Function list (Function 01: Reception, Function 02: Muhurtham)
  const functionsList = React.useMemo<FunctionItem[]>(() => {
    if (!project) return [];
    const items: FunctionItem[] = [];

    for (const ev of project.events) {
      const evHandovers = projectHandovers.filter((h) => h.eventId === ev.id || project.events.length === 1);
      const slotMembers = (ev.slots ?? [])
        .map((sl) => s.members.find((m) => m.id === sl.memberId)?.name)
        .filter((n): n is string => !!n);
      const handoverMembers = evHandovers
        .map((h) => s.members.find((m) => m.id === h.memberId)?.name || (h.memberId === "m_karthik" ? "Karthik Raja" : undefined))
        .filter((n): n is string => !!n);
      const crewNames = Array.from(new Set([...handoverMembers, ...slotMembers]));
      if (crewNames.length === 0) crewNames.push("Karthik Raja");

      const subFunctions = ev.functions && ev.functions.length > 0 ? ev.functions : null;
      const isGenericDayName = /^day\s*\d+$/i.test(ev.name.trim());

      if (subFunctions && isGenericDayName) {
        const sortedSub = [...subFunctions].sort((a, b) =>
          a.name.toLowerCase().includes("reception") ? -1 : b.name.toLowerCase().includes("reception") ? 1 : 0
        );
        sortedSub.forEach((fn, idx) => {
          const fnHandovers = idx === 0 ? evHandovers : [];
          const totalPhotos = fnHandovers.reduce((sum, h) => sum + (h.photos ?? 0), 0);
          const totalVideos = fnHandovers.reduce((sum, h) => sum + (h.videos ?? 0), 0);
          const totalSessions = fnHandovers.reduce(
            (sum, h) =>
              sum +
              Math.max(
                h.uploadSessions?.length ?? 0,
                (h.files ?? []).reduce((m, f) => Math.max(m, f.batchNumber ?? 1), 0),
                1
              ),
            0
          );
          const totalPhotoBytes = fnHandovers.reduce(
            (sum, h) =>
              sum +
              ((h.files ?? []).filter((f) => f.type === "photo").reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
                (totalPhotos * 5_500_000)),
            0
          );
          const totalVideoBytes = fnHandovers.reduce(
            (sum, h) =>
              sum +
              ((h.files ?? []).filter((f) => f.type === "video").reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
                (totalVideos * 85_000_000)),
            0
          );
          const totalBytes = totalPhotoBytes + totalVideoBytes;
          const hasRejected = fnHandovers.some((h) => h.status === "rejected" || h.photoStatus === "rejected" || h.videoStatus === "rejected");
          const allApproved = fnHandovers.length > 0 && fnHandovers.every((h) => h.status === "approved" || h.status === "verified");
          const hasUploads = totalPhotos + totalVideos > 0 || idx === 0;

          items.push({
            id: `${ev.id}_${fn.id}`,
            eventId: ev.id,
            name: fn.name,
            date: ev.date,
            timeRange: fn.start && fn.end ? `${fn.start} – ${fn.end}` : undefined,
            venue: ev.venue || project.address,
            crewNames: idx === 0 ? crewNames : ["Senthil Kumar", "Guhan"],
            handovers: fnHandovers,
            totalPhotos,
            totalVideos,
            totalSessions: idx === 0 ? Math.max(1, totalSessions) : 0,
            totalPhotoBytes,
            totalVideoBytes,
            totalBytes,
            status: hasRejected ? "rejected" : allApproved ? "approved" : hasUploads ? "uploaded" : "pending",
          });
        });
      } else {
        const totalPhotos = evHandovers.reduce((sum, h) => sum + (h.photos ?? 0), 0);
        const totalVideos = evHandovers.reduce((sum, h) => sum + (h.videos ?? 0), 0);
        const totalSessions = evHandovers.reduce(
          (sum, h) =>
            sum +
            Math.max(
              h.uploadSessions?.length ?? 0,
              (h.files ?? []).reduce((m, f) => Math.max(m, f.batchNumber ?? 1), 0),
              1
            ),
          0
        );
        const totalPhotoBytes = evHandovers.reduce(
          (sum, h) =>
            sum +
            ((h.files ?? []).filter((f) => f.type === "photo").reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
              (totalPhotos * 5_500_000)),
          0
        );
        const totalVideoBytes = evHandovers.reduce(
          (sum, h) =>
            sum +
            ((h.files ?? []).filter((f) => f.type === "video").reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
              (totalVideos * 85_000_000)),
          0
        );
        const totalBytes = totalPhotoBytes + totalVideoBytes;
        const hasRejected = evHandovers.some((h) => h.status === "rejected" || h.photoStatus === "rejected" || h.videoStatus === "rejected");
        const allApproved = evHandovers.length > 0 && evHandovers.every((h) => h.status === "approved" || h.status === "verified");

        items.push({
          id: ev.id,
          eventId: ev.id,
          name: ev.name === "Day 1" ? "Reception" : ev.name,
          date: ev.date,
          venue: ev.venue || project.address,
          crewNames,
          handovers: evHandovers,
          totalPhotos,
          totalVideos,
          totalSessions: Math.max(1, totalSessions),
          totalPhotoBytes,
          totalVideoBytes,
          totalBytes,
          status: hasRejected ? "rejected" : allApproved ? "approved" : "uploaded",
        });
      }
    }

    return items;
  }, [project, projectHandovers, s.members]);

  const activeFunction = React.useMemo(() => {
    if (activeFunctionId !== "all") {
      return functionsList.find((f) => f.id === activeFunctionId) ?? functionsList[0] ?? null;
    }
    return functionsList[0] ?? null;
  }, [activeFunctionId, functionsList]);

  const activeHandover = React.useMemo(() => {
    if (selectedHandoverId) {
      const found = projectHandovers.find((h) => h.id === selectedHandoverId);
      if (found) return found;
    }
    if (rawParamId.startsWith("ho_")) {
      const found = projectHandovers.find((h) => h.id === rawParamId);
      if (found) return found;
    }
    if (activeFunction && activeFunction.handovers.length > 0) {
      return activeFunction.handovers[0];
    }
    return projectHandovers[0] ?? null;
  }, [selectedHandoverId, rawParamId, activeFunction, projectHandovers]);

  // Function-scoped Low-Res Photos & Videos
  const activeFnName = activeFunction?.name || "Reception";
  const fnPhotoLowRes = React.useMemo(
    () =>
      lowResFiles.filter(
        (f) =>
          (f.mediaType ?? "photo") === "photo" &&
          (functionsList.length <= 1 ||
            !f.functionName ||
            f.functionId === activeFunction?.id ||
            f.functionId === activeFunction?.eventId ||
            f.functionName.toLowerCase() === activeFnName.toLowerCase())
      ),
    [lowResFiles, functionsList.length, activeFunction?.id, activeFunction?.eventId, activeFnName]
  );
  const fnVideoLowRes = React.useMemo(
    () =>
      lowResFiles.filter(
        (f) =>
          f.mediaType === "video" &&
          (functionsList.length <= 1 ||
            !f.functionName ||
            f.functionId === activeFunction?.id ||
            f.functionId === activeFunction?.eventId ||
            f.functionName.toLowerCase() === activeFnName.toLowerCase())
      ),
    [lowResFiles, functionsList.length, activeFunction?.id, activeFunction?.eventId, activeFnName]
  );

  const fnLowResPhotoDone = fnPhotoLowRes.filter((f) => f.status === "completed");
  const fnLowResPhotoBytes = fnLowResPhotoDone.reduce((sum, f) => sum + (f.convertedSizeBytes || 0), 0);
  const fnLowResPhotoShared = fnLowResPhotoDone.filter((f) => f.approved).length;
  const fnLowResPhotoSelected = fnLowResPhotoDone.filter((f) => f.clientSelected).length;
  const fnLowResPhotoImportant = fnLowResPhotoDone.filter((f) => f.clientFavorite).length;

  const fnLowResVideoDone = fnVideoLowRes.filter((f) => f.status === "completed");
  const fnLowResVideoBytes = fnLowResVideoDone.reduce((sum, f) => sum + (f.convertedSizeBytes || 0), 0);
  const fnLowResVideoShared = fnLowResVideoDone.filter((f) => f.approved).length;
  const fnLowResVideoPreferred = fnLowResVideoDone.filter((f) => f.clientSelected).length;
  const fnLowResVideoApproved = fnLowResVideoDone.filter((f) => f.videoReviewStatus === "approved").length;
  const fnLowResVideoCorrection = fnLowResVideoDone.filter((f) => f.videoReviewStatus === "correction_requested").length;

  // Low-Res progress per media type: busy while any file is still pending / processing; "done" once everything finished.
  const lrBusy = (list: { status: string }[]) => list.some((f) => f.status === "pending" || f.status === "processing");
  const photoLrBusy = !!convertingPhotosFn || lrBusy(fnPhotoLowRes);
  const videoLrBusy = !!convertingVideosFn || lrBusy(fnVideoLowRes);
  const photoLrDone = !photoLrBusy && fnLowResPhotoDone.length > 0;
  const videoLrDone = !videoLrBusy && fnLowResVideoDone.length > 0;
  const photoLrFailed = fnPhotoLowRes.filter((f) => f.status === "failed").length;
  const videoLrFailed = fnVideoLowRes.filter((f) => f.status === "failed").length;
  const prevLrBusy = React.useRef({ photo: false, video: false });
  React.useEffect(() => {
    if (prevLrBusy.current.photo && !photoLrBusy && fnLowResPhotoDone.length > 0) toast(`Low-Res photos ready ✓ — ${fnLowResPhotoDone.length} photo(s) converted. "Low-Res Photos" gallery-la paakalaam.`, "ok");
    if (prevLrBusy.current.video && !videoLrBusy && fnLowResVideoDone.length > 0) toast(`Low-Res videos ready ✓ — ${fnLowResVideoDone.length} video(s) converted. "Low-Res Videos" gallery-la paakalaam.`, "ok");
    prevLrBusy.current = { photo: photoLrBusy, video: videoLrBusy };
  }, [photoLrBusy, videoLrBusy, fnLowResPhotoDone.length, fnLowResVideoDone.length]);

  // Aggregate project stats
  const totalProjectPhotos = projectHandovers.reduce((sum, h) => sum + (h.photos ?? 0), 0);
  const totalProjectVideos = projectHandovers.reduce((sum, h) => sum + (h.videos ?? 0), 0);
  const totalProjectSessions = Math.max(
    1,
    projectHandovers.reduce(
      (sum, h) =>
        sum +
        Math.max(
          h.uploadSessions?.length ?? 0,
          (h.files ?? []).reduce((m, f) => Math.max(m, f.batchNumber ?? 1), 0),
          1
        ),
      0
    )
  );
  const totalProjectBytes = projectHandovers.reduce(
    (sum, h) =>
      sum +
      ((h.files ?? []).reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
        Math.round((h.sizeGb ?? 0) * 1024 ** 3)),
    0
  );

  const completedStagesCount = SOP_STAGES.filter((st) => isStageDone(activeHandover, st.key)).length;
  const currentStageIdx = SOP_STAGES.findIndex((st) => !isStageDone(activeHandover, st.key));
  const currentStageObj = currentStageIdx === -1 ? SOP_STAGES[SOP_STAGES.length - 1] : SOP_STAGES[currentStageIdx];
  const progressRatio = completedStagesCount / SOP_STAGES.length;

  const handleCategoryDecision = async (
    h: Handover,
    category: "photo" | "video" | "screenshot" | "all",
    decision: "approved" | "rejected",
    reasonText?: string
  ) => {
    if (decision === "rejected" && !reasonText?.trim()) {
      setRejectModal({ handover: h, category });
      setRejectReason("");
      return;
    }
    setSubmittingReview(true);
    try {
      if (getToken()) {
        const updated = await reviewHandoverCategoryApi(h.id, category, decision, reasonText?.trim());
        s.upsert("handovers", updated);
      } else {
        if (category === "all") {
          s.setHandoverStatus(h.id, decision === "approved" ? "approved" : "rejected", reasonText?.trim());
        } else {
          const patch: Partial<Handover> = {};
          if (decision === "rejected") {
            patch.locked = false;
            patch.status = "rejected";
            if (category === "photo") {
              patch.photoStatus = "rejected";
              patch.photoRejectedReason = reasonText?.trim();
            } else if (category === "video") {
              patch.videoStatus = "rejected";
              patch.videoRejectedReason = reasonText?.trim();
            } else {
              patch.proofStatus = "rejected";
              patch.proofRejectedReason = reasonText?.trim();
            }
          } else {
            if (category === "photo") patch.photoStatus = "approved";
            else if (category === "video") patch.videoStatus = "approved";
            else patch.proofStatus = "approved";
          }
          s.patch("handovers", h.id, patch);
        }
      }
      toast(
        decision === "approved"
          ? `Approved ${category === "all" ? "entire handover" : category}!`
          : `Rejected ${category} — Crew notified for re-upload.`,
        decision === "approved" ? "ok" : "info"
      );
      setRejectModal(null);
      setRejectReason("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update status", "bad");
    } finally {
      setSubmittingReview(false);
    }
  };

  // Function-wise Action 3: Convert Photos to Low Resolution (into sibling Photos/Low-Resolution in Google Drive)
  const handleConvertFunctionPhotos = async (fn: FunctionItem) => {
    if (!project) return;
    setConvertingPhotosFn(fn.id);
    try {
      await api.ensureAdminSession().catch(() => false);
      if (!getToken()) throw new Error("Admin / Owner account-la login pannunga — appo dhaan indha action work aagum");
      const res = await startLowResConversionApi({
        projectId: project.id,
        eventId: fn.eventId,
        functionId: fn.id,
        functionName: fn.name,
        handoverId: activeHandover && activeHandover.eventId === fn.eventId ? activeHandover.id : fn.handovers[0]?.id,
        clientName: project.clientName,
        projectName: `${project.clientName} — ${fn.name}`,
        eventName: fn.name,
        eventDate: fn.date,
        useFunctionFolders: true,
        waitForCompletion: (fn.totalPhotos || 0) <= 40,
      });
      setGallery(res.gallery);
      setLowResFiles(res.files);
      const doneCount = res.files.filter((f) => (f.mediaType ?? "photo") === "photo" && f.status === "completed").length;
      const totalCount = res.files.filter((f) => (f.mediaType ?? "photo") === "photo").length;
      if (doneCount > 0) {
        setShowGallery({ photo: false, video: false });
        setShowLowRes({ photo: true, video: false });
      }
      toast(
        res.gallery.status === "completed" || (totalCount > 0 && doneCount === totalCount)
          ? `Converted ${doneCount}/${totalCount} photos to Low-Resolution in Google Drive (Photos/Low-Resolution)!`
          : `Converting ${totalCount} photo(s) for ${fn.name} → Google Drive Photos/Low-Resolution…`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start photo conversion", "bad");
    } finally {
      setConvertingPhotosFn(null);
    }
  };

  // Function-wise Action 4: Convert Videos to Low Resolution (into sibling Videos/Low-Resolution in Google Drive)
  const handleConvertFunctionVideos = async (fn: FunctionItem) => {
    if (!project) return;
    setConvertingVideosFn(fn.id);
    try {
      await api.ensureAdminSession().catch(() => false);
      if (!getToken()) throw new Error("Admin / Owner account-la login pannunga — appo dhaan indha action work aagum");
      const res = await startLowResVideoConversionApi({
        projectId: project.id,
        eventId: fn.eventId,
        functionId: fn.id,
        functionName: fn.name,
        handoverId: activeHandover && activeHandover.eventId === fn.eventId ? activeHandover.id : fn.handovers[0]?.id,
        clientName: project.clientName,
        projectName: `${project.clientName} — ${fn.name}`,
        eventName: fn.name,
        eventDate: fn.date,
        videoSettings: { resolution: "720p", format: "mp4", qualityPreset: "balanced", skipDuplicates: true },
        waitForCompletion: (fn.totalVideos || 0) <= 6,
      });
      setGallery(res.gallery);
      setLowResFiles(res.files);
      const doneCount = res.files.filter((f) => f.mediaType === "video" && f.status === "completed").length;
      const totalCount = res.files.filter((f) => f.mediaType === "video").length;
      if (doneCount > 0) {
        setShowGallery({ photo: false, video: false });
        setShowLowRes({ photo: false, video: true });
      }
      toast(
        totalCount > 0 && doneCount === totalCount
          ? `Converted ${doneCount}/${totalCount} videos to Low-Resolution in Google Drive (Videos/Low-Resolution)!`
          : `Converting ${totalCount} video(s) for ${fn.name} → Google Drive Videos/Low-Resolution…`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start video conversion", "bad");
    } finally {
      setConvertingVideosFn(null);
    }
  };

  // Function-wise Action 7 & 8: Open Photos or Videos in Google Drive (Sibling Folders)
  const handleOpenFunctionDrive = async (
    fn: FunctionItem,
    branch: "photos_original" | "photos_lowres" | "videos_original" | "videos_lowres"
  ) => {
    if (!project) return;
    const key = `${fn.id}_${branch}`;
    setOpeningDriveKind(key);
    try {
      await api.ensureAdminSession().catch(() => false);
      if (!getToken()) throw new Error("Admin / Owner account-la login pannunga — appo dhaan indha action work aagum");
      const tree = await getFunctionDriveFolderLinksApi(project.id, fn.name, project.clientName);
      const url =
        branch === "photos_original"
          ? tree.photosOriginalFolderUrl
          : branch === "photos_lowres"
            ? tree.photosLowResFolderUrl
            : branch === "videos_original"
              ? tree.videosOriginalFolderUrl
              : tree.videosLowResFolderUrl;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        toast(`Opened ${fn.name} / ${branch.replace("_", " / ")} in Google Drive`, "ok");
      }
    } catch (e) {
      const fallback = fn.handovers[0]?.driveFolderUrl || fn.handovers[0]?.link;
      if (fallback) {
        window.open(fallback, "_blank", "noopener,noreferrer");
      } else {
        toast(e instanceof Error ? e.message : "Could not open Google Drive folder", "bad");
      }
    } finally {
      setOpeningDriveKind(null);
    }
  };

  // Admin Grant +1 Attempt & Unlock for Photo / Video / Session
  const handleQuickGrantOrUnlock = async (h: Handover, category: "photo" | "video" | "unlock", count = 1) => {
    setGrantingPerm(true);
    try {
      if (getToken()) {
        if (category === "unlock") {
          const updated = await unlockHandoverApi(h.id, "Unlocked by Studio Admin");
          s.upsert("handovers", updated);
        } else {
          const updated = await grantHandoverAttemptsApi(h.id, category, count, `Granted +${count} ${category} attempt & unlocked`);
          s.upsert("handovers", updated);
        }
        await s.syncFromBackend().catch(() => false);
      } else {
        const now = nowIso();
        const patch: Partial<Handover> = {
          locked: false,
          unlockedAt: now,
          unlockedBy: "Studio Admin",
          permissionRequests: (h.permissionRequests ?? []).map((pr) =>
            pr.status === "pending" && (pr.category === category || category === "unlock" || pr.category === "unlock")
              ? { ...pr, status: "granted" as const, resolvedBy: "Studio Admin", resolvedAt: now }
              : pr
          ),
        };
        if (category === "photo") {
          patch.photoMaxAttempts = Math.max(h.photoMaxAttempts ?? 3, h.photoAttemptsUsed ?? 0) + count;
          patch.photoReuploadGranted = true;
        } else if (category === "video") {
          patch.videoMaxAttempts = Math.max(h.videoMaxAttempts ?? 3, h.videoAttemptsUsed ?? 0) + count;
          patch.videoReuploadGranted = true;
        }
        s.patch("handovers", h.id, patch);
      }
      toast(
        category === "unlock"
          ? "Session unlocked for Crew Member!"
          : `Granted +${count} ${category === "photo" ? "Photo" : "Video"} Attempt & Unlocked for Crew Member!`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not grant attempt / unlock", "bad");
    } finally {
      setGrantingPerm(false);
    }
  };

  // Share / Unshare all converted files for current function & mediaType
  const handleShareFunctionMedia = async (mediaType: "photo" | "video", approved: boolean) => {
    if (!gallery) {
      toast("Convert files to Low-Resolution first before sharing with the client.", "info");
      return;
    }
    const targetIds = (mediaType === "video" ? fnLowResVideoDone : fnLowResPhotoDone).map((f) => f.id);
    if (targetIds.length === 0) {
      toast(`No converted ${mediaType}s available in ${activeFnName} yet.`, "info");
      return;
    }
    try {
      const res = await updateLowResApprovalApi(gallery.id, targetIds, approved);
      setGallery(res.gallery);
      setLowResFiles(res.files);
      toast(
        approved
          ? `Shared ${targetIds.length} Low-Res ${mediaType}(s) from ${activeFnName} with Client Gallery!`
          : `Removed ${targetIds.length} ${mediaType}(s) from Client Gallery.`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update client sharing", "bad");
    }
  };

  const handleAdminSelectionAction = async (
    action: "unlock" | "lock" | "approve_selection" | "request_changes"
  ) => {
    if (!gallery && !project) return;
    try {
      const res = await adminManageClientSelectionApi(gallery?.id || project!.id, { action });
      setGallery(res.gallery);
      setLowResFiles(res.files);
      toast(`Updated client gallery status: ${action.replace("_", " ")}`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update selection status", "bad");
    }
  };

  const handleExportSelectionCsv = async () => {
    if (!project) return;
    try {
      const rep = await getClientSelectionReportApi(gallery?.id || project.id);
      const blob = new Blob([rep.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${project.clientName.replace(/\s+/g, "_")}_${activeFnName}_Client_Selection.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast("Exported Client Selection & Video Review Report as CSV!", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not export CSV", "bad");
    }
  };

  const handleLinkToPost = async (h: Handover) => {
    try {
      if (getToken()) {
        const res = await linkHandoverToPostApi(h.id);
        s.upsert("handovers", res.handover);
        toast(`Linked RAW footage to ${res.linkedTasks} Post-Production task(s)!`, "ok");
      } else {
        const created = s.createTasksFromDeliverables(h.projectId);
        toast(`Prepared ${created} editing task(s) in Post-Production!`, "ok");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not send to Post-Production", "bad");
    }
  };

  const media = useHandoverMedia(activeHandover);
  const uploadSessions = React.useMemo(
    () => uploadSessionsOf(activeHandover?.files ?? [], s.members.find((m) => m.id === activeHandover?.memberId)?.name),
    [activeHandover?.files, activeHandover?.memberId, s.members]
  );
  const latestUpload = uploadSessions.length ? uploadSessions[uploadSessions.length - 1].n : 0;
  const [uploadChoice, setUploadChoice] = React.useState<"all" | number>("all");
  // Default to "all" so Photos & Videos across every upload session are immediately visible
  React.useEffect(() => { setUploadChoice("all"); }, [activeHandover?.id]);
  const selSession = typeof uploadChoice === "number" ? uploadSessions.find((u) => u.n === uploadChoice) : undefined;
  const pendingReqCount = (activeHandover?.permissionRequests ?? []).filter((r) => r.status === "pending").length;
  const [showGallery, setShowGallery] = React.useState<{ photo: boolean; video: boolean }>({ photo: false, video: false });
  const [showLowRes, setShowLowRes] = React.useState<{ photo: boolean; video: boolean }>({ photo: false, video: false });
  const [sendingLink, setSendingLink] = React.useState(false);
  const [selLimit, setSelLimit] = React.useState<string>("");
  const [vidLimit, setVidLimit] = React.useState<string>("");
  const [linkSource, setLinkSource] = React.useState<"lowres" | "original">("lowres");
  const [linkPhotos, setLinkPhotos] = React.useState(true);
  const [linkVideos, setLinkVideos] = React.useState(false);
  const [linkAlbums, setLinkAlbums] = React.useState(true);
  const [linkModal, setLinkModal] = React.useState(false);
  const [genLink, setGenLink] = React.useState<{ url: string; source: string; photos: number; videos: number; bytes: number } | null>(null);
  React.useEffect(() => {
    setSelLimit(gallery?.selectionLimit ? String(gallery.selectionLimit) : "");
    setVidLimit(gallery?.videoSelectionLimit ? String(gallery.videoSelectionLimit) : "");
    setLinkSource(gallery?.shareSource === "original" ? "original" : "lowres");
    setLinkPhotos(gallery?.sharePhotos !== false);
    setLinkVideos(!!gallery?.shareVideos);
    setLinkAlbums(gallery?.shareAlbums !== false);
  }, [gallery?.id, gallery?.selectionLimit, gallery?.videoSelectionLimit, gallery?.shareSource, gallery?.sharePhotos, gallery?.shareVideos, gallery?.shareAlbums]);
  const clientLink = gallery?.clientGalleryUrl && typeof window !== "undefined" ? `${window.location.origin}${gallery.clientGalleryUrl}` : "";
  const handleSendClientLink = async () => {
    if (!gallery) { toast("Munnadi Convert Low-Res pannunga — appo dhaan client gallery create aagum.", "info"); return; }
    setSendingLink(true);
    try {
      const limitNum = selLimit.trim() === "" ? null : Math.max(0, Math.floor(Number(selLimit) || 0));
      if (!linkPhotos && !linkVideos && !linkAlbums) { toast("Photos illa Videos — ethavadhu onnu tick pannunga.", "info"); setSendingLink(false); return; }
      const vLimitNum = vidLimit.trim() === "" ? null : Math.max(0, Math.floor(Number(vidLimit) || 0));
      const res = await sendGalleryToClientApi(gallery.id, { galleryEnabled: true, allowDownload: false, allowSelection: true, selectionLimit: limitNum, videoSelectionLimit: vLimitNum, shareSource: linkSource, sharePhotos: linkPhotos, shareVideos: linkVideos, shareAlbums: linkAlbums, approvedFileIds: [...(linkPhotos ? fnLowResPhotoDone : []), ...(linkVideos ? fnLowResVideoDone : [])].map((f) => f.id) });
      setGallery(res.gallery);
      setLowResFiles(res.files);
      const link = res.link || (res.gallery.clientGalleryUrl ? `${window.location.origin}${res.gallery.clientGalleryUrl}` : "");
      if (link) {
        const lrP = linkPhotos ? fnLowResPhotoDone : [];
        const lrV = linkVideos ? fnLowResVideoDone : [];
        setGenLink({
          url: link,
          source: linkSource,
          photos: lrP.length,
          videos: lrV.length,
          bytes: linkSource === "lowres" ? [...lrP, ...lrV].reduce((n, f) => n + (f.convertedSizeBytes || 0), 0) : [...lrP, ...lrV].reduce((n, f) => n + (f.originalSizeBytes || 0), 0),
        });
        try { await navigator.clipboard.writeText(link); toast("Client link copy aagiduchu ✓", "ok"); } catch { /* user can copy below */ }
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Client link create aagala", "bad");
    } finally { setSendingLink(false); }
  };
  const renderRequests = (cat: "photo" | "video") => {
    const reqs = (activeHandover?.permissionRequests ?? []).filter((r) => r.status === "pending" && (r.category === cat || r.category === "unlock"));
    if (!activeHandover) return null;
    if (reqs.length === 0) return null;
    return (
      <div className="space-y-2">
        {reqs.map((r, i) => (
          <div key={r.id ?? i} className="rounded-xl border border-[#C48A5A] bg-[#E7D6C1] p-3 text-xs text-[#1C0D06]">
            <div className="font-bold text-[#1C0D06]">📩 Crew request — {r.category === "unlock" ? "Session unlock" : cat === "photo" ? "Photos re-upload" : "Videos re-upload"}</div>
            {r.reason && <div className="mt-0.5 text-[#1C0D06]/85">“{r.reason}”</div>}
            <div className="mt-0.5 text-[10px] text-[#6E5340]">{r.by ?? "crew"} · {whenLabel(r.at)}</div>
            <Button size="sm" className="mt-2" onClick={() => void handleQuickGrantOrUnlock(activeHandover, r.category === "unlock" ? "unlock" : cat, 1)}>
              {r.category === "unlock" ? "Unlock session" : "Grant +1 attempt & unlock"}
            </Button>
          </div>
        ))}
      </div>
    );
  };
  const primaryFunctionName = activeFunction?.name || "Reception";
  const pageTitle = `${project?.clientName ?? "Karthik & Revathi"} — ${primaryFunctionName}`;
  const isBusinessPlan = (s.subscription?.planId ?? "business") === "business";
  const photoUsed = activeHandover?.photoAttemptsUsed ?? ((activeHandover?.photos ?? 0) > 0 ? 1 : 0);
  const photoMax = isBusinessPlan ? Math.max(3, activeHandover?.photoMaxAttempts ?? 3) : (activeHandover?.photoMaxAttempts ?? 1);
  const videoUsed = activeHandover?.videoAttemptsUsed ?? ((activeHandover?.videos ?? 0) > 0 ? 1 : 0);
  const videoMax = isBusinessPlan ? Math.max(3, activeHandover?.videoMaxAttempts ?? 3) : (activeHandover?.videoMaxAttempts ?? 1);
  const allPermissionRequests = React.useMemo(() => {
    const out: Array<{ h: Handover; r: NonNullable<Handover["permissionRequests"]>[number]; memberName: string }> = [];
    for (const h of projectHandovers) {
      const mName = s.members.find((m) => m.id === h.memberId)?.name || h.memberId;
      for (const r of h.permissionRequests ?? []) {
        out.push({ h, r, memberName: r.by || mName });
      }
    }
    return out;
  }, [projectHandovers, s.members]);
  const pendingPermissionRequests = allPermissionRequests.filter((x) => x.r.status === "pending");
  const reqForEvent = (eventId?: string) => pendingPermissionRequests.filter((x) => (project?.events.length ?? 0) <= 1 || !eventId || x.h.eventId === eventId);
  const eventRequests = reqForEvent(activeFunction?.eventId);

  const circBtn =
    "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#E7D6C1] bg-white text-[#1C0D06] shadow-xs transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white disabled:opacity-40";
  const cardCircBtn =
    "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/25 bg-white/14 text-white shadow-xs transition hover:bg-white hover:text-[#1C0D06] disabled:opacity-40";
  const pillBtn =
    "inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-4 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A]/40 hover:bg-[#E7D6C1] hover:text-[#6B4A3A]";
  const cardPillBtn =
    "inline-flex h-8 items-center gap-1.5 rounded-full border border-white/22 bg-white/14 px-3 text-[11px] font-bold text-white transition hover:bg-white hover:text-[#1C0D06] disabled:opacity-40";
  const cardSolidPill =
    "inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-[11px] font-extrabold text-[#1C0D06] shadow-xs transition hover:bg-[#FAF6F0] disabled:opacity-40";
  const indigoPill =
    "inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#C48A5A] via-[#B37848] to-[#6B4A3A] px-4.5 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgba(196,138,90,0.45)] transition hover:brightness-105 disabled:opacity-40";
  const lightPillBtn = pillBtn;
  const statusLabel = (v?: string, fallback = "Pending") => (v ?? fallback).replace(/_/g, " ");

  return (
    <>
      <CloudboardProductionHeader
        title={pageTitle}
        subtitle="SOP Handover Workspace — Event folders, Crew RAW approvals, Low-Res conversions, and Client Selection links."
        breadcrumbLabel="SOP Workspace"
        backHref={searchParams.get("tab") === "selection" ? "/handover?tab=lowres" : "/handover"}
        backLabel={searchParams.get("tab") === "selection" ? "Back to Client Selection" : "Data Handover"}
        icon={<HardDrive size={15} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeHandover ? (
              <span className={cn(pillBtn, "capitalize")}>{statusLabel(activeHandover.status)}</span>
            ) : null}
            <span className={pillBtn}>{dShort(activeFunction?.date || project?.events[0]?.date)}</span>
            {activeHandover ? (
              activeHandover.status !== "approved" ? (
                <button
                  type="button"
                  onClick={() => void handleCategoryDecision(activeHandover, "all", "approved")}
                  className={indigoPill}
                >
                  <Check size={14} /> Approve All RAW
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleLinkToPost(activeHandover)}
                  className={indigoPill}
                >
                  <CheckCircle2 size={14} /> Send to Post-Production
                </button>
              )
            ) : null}
          </div>
        }
      />

      <div className="px-5 pt-5 pb-12 sm:px-8">
        <div className="mx-auto max-w-[1380px] space-y-5 rounded-[30px] border border-[#E7D6C1] bg-white p-4 pb-10 text-[#1C0D06] shadow-[0_18px_48px_-18px_rgba(28,13,6,0.08)] sm:p-7">
          {/* ================= CLIENT BAND ================= */}
          <div className="grid grid-cols-1 gap-6 rounded-[26px] border border-[#E7D6C1] bg-[#FAF6F0] p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-4">
              <div className="flex items-center gap-4">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#C48A5A] via-[#6B4A3A] to-[#1C0D06] text-2xl font-extrabold text-white shadow-[0_12px_24px_-8px_rgba(196,138,90,0.5)]">
                  {(project?.clientName ?? "C").slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-2xl font-extrabold tracking-tight text-[#1C0D06]">
                    {project?.clientName ?? "Client"}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-[#6E5340]">
                    {project?.number} · {activeFnName}
                  </div>
                </div>
              </div>

              <div className="mt-4 inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-[#E7D6C1] p-1.5">
                {functionsList.map((fn, i) => {
                  const on = activeFunction?.id === fn.id;
                  const n = reqForEvent(fn.eventId).length;
                  return (
                    <button
                      key={fn.id}
                      type="button"
                      onClick={() => {
                        setActiveFunctionId(fn.id);
                        setSelectedHandoverId(fn.handovers[0]?.id ?? null);
                        setMsgOpen(false);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs transition-all",
                        on
                          ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                          : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
                      )}
                    >
                      {on && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-white">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                      <span>{fn.name}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none",
                          on ? "bg-[#E7D6C1] text-[#1C0D06]" : "bg-white/80 text-[#6E5340]"
                        )}
                      >
                        {i + 1}
                      </span>
                      {n > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-[#6B4A3A]" /> : null}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  title="Download photos"
                  onClick={() =>
                    activeFunction &&
                    setQuickDownloadModal({
                      functionItem: activeFunction,
                      mediaType: "photo",
                      version: "original",
                    })
                  }
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-r from-[#1C0D06] to-[#1C0D06] text-white shadow-xs transition hover:from-[#C48A5A] hover:to-[#6B4A3A]"
                >
                  <Download size={16} />
                </button>
                <button
                  type="button"
                  title="Open Photos Drive folder"
                  onClick={() => activeFunction && void handleOpenFunctionDrive(activeFunction, "photos_original")}
                  className={circBtn}
                >
                  <FolderOpen size={16} />
                </button>
                <button
                  type="button"
                  title="Open Videos Drive folder"
                  onClick={() => activeFunction && void handleOpenFunctionDrive(activeFunction, "videos_original")}
                  className={circBtn}
                >
                  <Film size={16} />
                </button>
                <button
                  type="button"
                  title="Create / copy client link"
                  disabled={sendingLink || !gallery}
                  onClick={() => void handleSendClientLink()}
                  className={circBtn}
                >
                  <Share2 size={16} />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    title="Crew messages"
                    aria-label="Crew messages"
                    onClick={() => setMsgOpen((v) => !v)}
                    className={cn(
                      circBtn,
                      eventRequests.length > 0 &&
                      "!border-[#C48A5A] !bg-[#6B4A3A] !text-white hover:!bg-[#6B4A3A]"
                    )}
                  >
                    <MessageSquare size={16} />
                  </button>
                  {eventRequests.length > 0 ? (
                    <span className="pointer-events-none absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#1C0D06] px-1 text-[9px] font-bold text-white">
                      {eventRequests.length}
                    </span>
                  ) : null}
                  {msgOpen ? (
                    <div className="absolute left-0 top-12 z-30 w-[320px] max-w-[85vw] rounded-[24px] border border-line bg-card p-3.5 shadow-2xl">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="text-sm font-extrabold text-ink">
                          {activeFnName} · Crew messages
                        </div>
                        <button
                          type="button"
                          onClick={() => setMsgOpen(false)}
                          className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-field"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {eventRequests.length === 0 ? (
                        <div className="rounded-2xl bg-field px-3 py-4 text-center text-xs font-medium text-muted">
                          Crew entha message-um anuppala
                        </div>
                      ) : (
                        <div className="max-h-[300px] space-y-2 overflow-y-auto">
                          {eventRequests.map(({ h: rh, r, memberName }, idx) => (
                            <div
                              key={r.id ?? `${rh.id}-${idx}`}
                              className="rounded-2xl border border-line bg-field/70 p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="truncate text-xs font-bold text-ink">
                                  {memberName}
                                </div>
                                <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold text-brand">
                                  {r.category === "photo"
                                    ? "Photos"
                                    : r.category === "video"
                                      ? "Videos"
                                      : "Unlock"}
                                </span>
                              </div>
                              <div className="mt-1 text-[11px] text-muted">
                                {r.reason ? `\u201c${r.reason}\u201d` : "No reason given"} ·{" "}
                                {whenLabel(r.at)}
                              </div>
                              <button
                                type="button"
                                disabled={grantingPerm}
                                onClick={() =>
                                  void handleQuickGrantOrUnlock(
                                    rh,
                                    r.category === "unlock" ? "unlock" : r.category,
                                    1
                                  )
                                }
                                className="mt-2 inline-flex h-7 items-center gap-1 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-3 text-[11px] font-bold text-white disabled:opacity-40"
                              >
                                <Check size={11} />{" "}
                                {r.category === "unlock" ? "Unlock session" : "Grant +1 & unlock"}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-2 lg:col-span-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Event details
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-bold text-ink">
                  {dShort(activeFunction?.date)}
                </span>
                {activeFunction?.venue ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-bold text-ink">
                    <MapPin size={12} className="text-brand" /> {activeFunction.venue}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-bold text-ink">
                  <User size={12} className="text-brand" />{" "}
                  {activeFunction?.crewNames.join(", ") || "—"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 lg:col-span-4">
              <div className="rounded-[22px] border border-[#E7D6C1] bg-[#E7D6C1] p-3.5">
                <div className="text-[11px] font-semibold text-[#1C0D06]">Photos</div>
                <div className="mt-0.5 text-xl font-extrabold leading-tight text-[#1C0D06]">
                  {activeFunction?.totalPhotos ?? 0}
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-[#6E5340]">
                  {photoUsed}/{photoMax} attempts
                </div>
              </div>
              <div className="rounded-[22px] border border-[#E7D6C1] bg-white p-3.5">
                <div className="text-[11px] font-semibold text-[#6E5340]">Videos</div>
                <div className="mt-0.5 text-xl font-extrabold leading-tight text-[#1C0D06]">
                  {activeFunction?.totalVideos ?? 0}
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-[#6E5340]">
                  {videoUsed}/{videoMax} attempts
                </div>
              </div>
              <div className="rounded-[22px] bg-gradient-to-br from-[#1C0D06] to-[#1C0D06] p-3.5 text-white">
                <div className="text-[11px] font-semibold text-[#C48A5A]">Size</div>
                <div className="mt-0.5 text-xl font-extrabold leading-tight text-white">
                  {fmtBytes(activeFunction?.totalBytes ?? 0)}
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-[#C48A5A]">
                  {functionsList.length} event{functionsList.length === 1 ? "" : "s"}
                </div>
              </div>
            </div>
          </div>

          {/* ================= EVENTS + TEAM + UPLOADS + CREW REQUESTS — ONE SECTION ================= */}
          <div className="rounded-[26px] border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-[#1C0D06] to-[#1C0D06] px-5 text-sm font-bold text-white">
                {project?.clientName ?? "Client"} · Events{" "}
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-extrabold text-white">
                  {functionsList.length}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E5340]">
                  Team
                </span>
                {(activeFunction?.crewNames ?? []).length === 0 && (
                  <span className="text-xs text-[#6E5340]">No team assigned</span>
                )}
                {(activeFunction?.crewNames ?? []).map((name) => {
                  const hh = activeFunction?.handovers.find(
                    (x) => (s.members.find((m) => m.id === x.memberId)?.name ?? "") === name
                  );
                  const on = !!hh && activeHandover?.id === hh.id;
                  return (
                    <button
                      key={name}
                      type="button"
                      disabled={!hh}
                      title={hh ? undefined : "Indha member innum upload pannala"}
                      onClick={() => hh && setSelectedHandoverId(hh.id)}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-55",
                        on
                          ? "border-[#6B4A3A] bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-white shadow-[0_6px_16px_rgba(196,138,90,0.4)]"
                          : "border-[#E7D6C1] bg-white text-[#1C0D06] hover:border-[#C48A5A]/40 hover:bg-[#E7D6C1]"
                      )}
                    >
                      <User size={11} /> {name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-12">
              <div className="min-w-0 rounded-[22px] border border-line bg-card px-4 py-3 lg:col-span-8">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold text-ink">
                    {activeFnName} uploads{" "}
                    <span className="font-medium text-muted">
                      · {uploadSessions.length} · {activeFunction?.totalPhotos ?? 0}P ·{" "}
                      {activeFunction?.totalVideos ?? 0}V
                    </span>
                  </h2>
                  {activeHandover ? (
                    <span className="truncate text-[11px] font-semibold text-muted">
                      {s.members.find((m) => m.id === activeHandover.memberId)?.name ?? "Crew"}
                    </span>
                  ) : null}
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {[{ n: "all" as "all" | number }, ...uploadSessions].map((u) => {
                    const isAll = u.n === "all";
                    const sess = isAll ? null : (u as (typeof uploadSessions)[number]);
                    const on = uploadChoice === u.n;
                    return (
                      <button
                        key={String(u.n)}
                        type="button"
                        title={sess?.reason ? `Reason: ${sess.reason}` : undefined}
                        onClick={() => setUploadChoice(u.n)}
                        className={cn(
                          "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-left text-xs font-bold transition",
                          on
                            ? "border-[#1C0D06] bg-[#1C0D06] text-white"
                            : "border-line bg-field text-ink hover:border-brand/40"
                        )}
                      >
                        {isAll ? "All uploads" : uploadLabel(sess!.n)}
                        {sess && sess.n === latestUpload ? (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[9px] font-extrabold",
                              on ? "bg-brand text-white" : "bg-brand-soft text-brand"
                            )}
                          >
                            Latest
                          </span>
                        ) : null}
                        {sess ? (
                          <span
                            className={cn(
                              "text-[10px] font-medium",
                              on ? "text-white/65" : "text-muted"
                            )}
                          >
                            {whenLabel(sess.at)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-[22px] border border-line bg-card px-4 py-3 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold text-ink">Crew requests</h2>
                  <span
                    className={cn(
                      "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-bold",
                      pendingPermissionRequests.length > 0
                        ? "bg-[#6B4A3A] text-white"
                        : "border border-line bg-field text-muted"
                    )}
                  >
                    {pendingPermissionRequests.length}
                  </span>
                </div>
                {pendingPermissionRequests.length === 0 ? (
                  <div className="mt-1.5 text-[11px] font-medium text-muted">
                    No pending requests
                  </div>
                ) : (
                  <div className="mt-1.5 max-h-[96px] space-y-1.5 overflow-y-auto pr-0.5">
                    {pendingPermissionRequests.map(({ h: rh, r, memberName }, idx) => {
                      const ev =
                        project?.events.find((e) => e.id === rh.eventId)?.name ?? "Event";
                      return (
                        <div
                          key={r.id ?? `${rh.id}-${idx}`}
                          className="flex items-center gap-2 rounded-xl border border-line bg-field/60 px-2.5 py-1.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[11px] font-bold text-ink">
                              {memberName} · {ev} ·{" "}
                              {r.category === "photo"
                                ? "Photos"
                                : r.category === "video"
                                  ? "Videos"
                                  : "Unlock"}
                            </div>
                            <div className="truncate text-[10px] text-muted">
                              {r.reason ? `\u201c${r.reason}\u201d` : "No reason"} ·{" "}
                              {whenLabel(r.at)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={grantingPerm}
                            title={
                              r.category === "unlock" ? "Unlock session" : "Grant +1 & unlock"
                            }
                            onClick={() =>
                              void handleQuickGrantOrUnlock(
                                rh,
                                r.category === "unlock" ? "unlock" : r.category,
                                1
                              )
                            }
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white disabled:opacity-40"
                          >
                            <Check size={11} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {activeHandover && (
            <>
              {/* ================= ROW C: PHOTOS · VIDEOS · CLIENT GALLERY (LIGHT CLOUDBOARD CONTAINER + SCULPTED FOLDERS) ================= */}
              <div className="relative overflow-hidden rounded-[28px] border border-[#E7D6C1] bg-[#FAF6F0] px-5 pb-6 pt-5 text-[#1C0D06] shadow-[0_16px_40px_-18px_rgba(28,13,6,0.08)] sm:px-6">
                {/* Header + Cloudboard Soft Pill Tray for Gallery Switcher */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[#E7D6C1] bg-white px-4 text-sm font-bold text-[#1C0D06] shadow-2xs">
                    {activeFnName} Workspace
                  </span>

                  <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[#E7D6C1] p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowLowRes({ photo: false, video: false });
                        setShowGallery({ photo: true, video: false });
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs transition-all",
                        showGallery.photo
                          ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                          : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
                      )}
                    >
                      {showGallery.photo && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-white">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                      <span>Photos Gallery</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold leading-none",
                          showGallery.photo ? "bg-[#E7D6C1] text-[#1C0D06]" : "bg-white text-[#6E5340]"
                        )}
                      >
                        {activeFunction?.totalPhotos ?? 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLowRes({ photo: false, video: false });
                        setShowGallery({ photo: false, video: true });
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs transition-all",
                        showGallery.video
                          ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                          : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
                      )}
                    >
                      {showGallery.video && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-white">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                      <span>Videos Gallery</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold leading-none",
                          showGallery.video ? "bg-[#E7D6C1] text-[#1C0D06]" : "bg-white text-[#6E5340]"
                        )}
                      >
                        {activeFunction?.totalVideos ?? 0}
                      </span>
                    </button>
                    {fnLowResPhotoDone.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowGallery({ photo: false, video: false });
                          setShowLowRes({ photo: true, video: false });
                        }}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs transition-all",
                          showLowRes.photo
                            ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                            : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
                        )}
                      >
                        {showLowRes.photo && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-white">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                        <span>Low-Res Photos ({fnLowResPhotoDone.length})</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
                  {/* ---------- Photos (Sculpted Dark Studio Folder) ---------- */}
                  <SculptedStudioFolder
                    variant="dark"
                    title={`Photos (${(activeFunction?.totalPhotos ?? activeHandover.photos ?? 0).toLocaleString("en-IN")})`}
                    subtitle={`${(activeFunction?.totalPhotos ?? activeHandover.photos ?? 0).toLocaleString("en-IN")} files, ${fmtBytes(activeFunction?.totalPhotoBytes ?? 0)} · Low-Res: ${fnLowResPhotoDone.length}`}
                    avatarNames={activeFunction?.crewNames?.length ? activeFunction.crewNames : ["Crew", project?.clientName || "Client"]}
                    totalFilesCount={activeFunction?.totalPhotos ?? activeHandover.photos ?? 0}
                    onHeaderClick={() => {
                      setShowLowRes({ photo: false, video: false });
                      setShowGallery({ photo: true, video: false });
                    }}
                    badge={
                      <span className="rounded-full border border-[#FAF6F0]/20 bg-[#FAF6F0]/12 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#FAF6F0]">
                        {photoUsed}/{photoMax} att
                      </span>
                    }
                  >
                    <div className="space-y-3 border-t border-[#FAF6F0]/14 pt-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCategoryDecision(activeHandover, "photo", "approved")
                          }
                          className={cardSolidPill}
                        >
                          <Check size={12} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRejectModal({ handover: activeHandover, category: "photo" })
                          }
                          className={cn(cardPillBtn, "hover:!bg-[#6B4A3A] hover:!text-white")}
                        >
                          <X size={12} /> Reject
                        </button>
                        <button
                          type="button"
                          disabled={photoLrBusy}
                          onClick={() => {
                            if (photoLrDone) {
                              setShowGallery({ photo: false, video: false });
                              setShowLowRes({ photo: true, video: false });
                            } else if (activeFunction)
                              void handleConvertFunctionPhotos(activeFunction);
                          }}
                          className={cn(
                            cardPillBtn,
                            photoLrDone && "!border-[#C48A5A] !bg-[#6B4A3A] !text-white",
                            photoLrBusy && "!bg-[#6B4A3A]/35 !text-white"
                          )}
                        >
                          {photoLrBusy ? (
                            `Converting ${fnLowResPhotoDone.length}/${Math.max(
                              fnPhotoLowRes.length,
                              fnLowResPhotoDone.length
                            )}…`
                          ) : photoLrDone ? (
                            <>
                              <Check size={12} /> Low-Res ({fnLowResPhotoDone.length})
                              {photoLrFailed ? ` · ${photoLrFailed} err` : ""}
                            </>
                          ) : (
                            "Convert Low-Res"
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareFunctionMedia("photo", true)}
                          className={cardPillBtn}
                        >
                          <Share2 size={12} /> Share ({fnLowResPhotoShared})
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF6F0]/14 px-3 py-1 text-[11px] font-bold capitalize text-[#FAF6F0]">
                          <span className="h-2 w-2 rounded-full bg-[#6B4A3A]" />
                          {statusLabel(
                            activeHandover.photoStatus,
                            (activeHandover.photos ?? 0) > 0 ? "uploaded" : "pending"
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={grantingPerm}
                            title="Grant +1 photo attempt & unlock"
                            onClick={() => void handleQuickGrantOrUnlock(activeHandover, "photo", 1)}
                            className={cardCircBtn}
                          >
                            <PlusCircle size={14} />
                          </button>
                          <button
                            type="button"
                            title="Open Photos Drive folder"
                            onClick={() =>
                              activeFunction &&
                              void handleOpenFunctionDrive(activeFunction, "photos_original")
                            }
                            className={cardCircBtn}
                          >
                            <ExternalLink size={14} />
                          </button>
                          <button
                            type="button"
                            title="Download photos"
                            onClick={() =>
                              activeFunction &&
                              setQuickDownloadModal({
                                functionItem: activeFunction,
                                mediaType: "photo",
                                version: "original",
                              })
                            }
                            className={cardCircBtn}
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            title="Open Photos Gallery"
                            onClick={() => {
                              setShowLowRes({ photo: false, video: false });
                              setShowGallery({ photo: true, video: false });
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-full bg-[#6B4A3A] px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#5B3E30]"
                          >
                            <Eye size={13} /> View
                          </button>
                        </div>
                      </div>
                    </div>
                  </SculptedStudioFolder>

                  {/* ---------- Videos (Sculpted Crisp White Studio Folder) ---------- */}
                  <SculptedStudioFolder
                    variant="light"
                    title={`Videos (${(activeFunction?.totalVideos ?? activeHandover.videos ?? 0).toLocaleString("en-IN")})`}
                    subtitle={`${(activeFunction?.totalVideos ?? activeHandover.videos ?? 0).toLocaleString("en-IN")} files, ${fmtBytes(activeFunction?.totalVideoBytes ?? 0)}${fnLowResVideoDone.length > 0 ? ` · Low-Res: ${fnLowResVideoDone.length}` : ""}`}
                    avatarNames={activeFunction?.crewNames?.length ? activeFunction.crewNames : ["Crew", project?.clientName || "Client"]}
                    totalFilesCount={activeFunction?.totalVideos ?? activeHandover.videos ?? 0}
                    onHeaderClick={() => {
                      setShowLowRes({ photo: false, video: false });
                      setShowGallery({ photo: false, video: true });
                    }}
                    badge={
                      <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#6E5340]">
                        {videoUsed}/{videoMax} att
                      </span>
                    }
                  >
                    <div className="space-y-3 border-t border-[#E6E2D6] pt-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCategoryDecision(activeHandover, "video", "approved")
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1C0D06] px-3.5 text-[11px] font-extrabold text-[#FAF6F0] shadow-2xs transition hover:bg-[#2C180E]"
                        >
                          <Check size={12} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRejectModal({ handover: activeHandover, category: "video" })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#D4CFC2] bg-[#FAF6F0] px-3 text-[11px] font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white"
                        >
                          <X size={12} /> Reject
                        </button>
                        {(activeFunction?.totalVideos ?? activeHandover.videos ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={videoLrBusy}
                            onClick={() => {
                              if (videoLrDone) {
                                setShowGallery({ photo: false, video: false });
                                setShowLowRes({ photo: false, video: true });
                              } else if (activeFunction)
                                void handleConvertFunctionVideos(activeFunction);
                            }}
                            className={cn(
                              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition",
                              videoLrDone
                                ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
                                : "border-[#D4CFC2] bg-[#FAF6F0] text-[#1C0D06] hover:border-[#1C0D06]"
                            )}
                          >
                            {videoLrBusy
                              ? "Converting…"
                              : videoLrDone
                                ? `Low-Res (${fnLowResVideoDone.length})`
                                : "Convert Low-Res"}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-1 text-[11px] font-bold capitalize text-[#1C0D06]">
                          <span className="h-2 w-2 rounded-full bg-[#6B4A3A]" />
                          {statusLabel(
                            activeHandover.videoStatus,
                            (activeHandover.videos ?? 0) > 0 ? "uploaded" : "pending"
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={grantingPerm}
                            title="Grant +1 video attempt & unlock"
                            onClick={() => void handleQuickGrantOrUnlock(activeHandover, "video", 1)}
                            className="grid h-9 w-9 place-items-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white disabled:opacity-40"
                          >
                            <PlusCircle size={14} />
                          </button>
                          <button
                            type="button"
                            title="Open Videos Drive folder"
                            onClick={() =>
                              activeFunction &&
                              void handleOpenFunctionDrive(activeFunction, "videos_original")
                            }
                            className="grid h-9 w-9 place-items-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white"
                          >
                            <ExternalLink size={14} />
                          </button>
                          <button
                            type="button"
                            title="Download videos"
                            onClick={() =>
                              activeFunction &&
                              setQuickDownloadModal({
                                functionItem: activeFunction,
                                mediaType: "video",
                                version: "original",
                              })
                            }
                            className="grid h-9 w-9 place-items-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            title="Open Videos Gallery"
                            onClick={() => {
                              setShowLowRes({ photo: false, video: false });
                              setShowGallery({ photo: false, video: true });
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-full bg-[#6B4A3A] px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#5B3E30]"
                          >
                            <Eye size={13} /> View
                          </button>
                        </div>
                      </div>
                    </div>
                  </SculptedStudioFolder>

                  {/* ---------- Client Gallery (Sculpted Dark Studio Folder) ---------- */}
                  <SculptedStudioFolder
                    variant="dark"
                    title={`Client Gallery (${fnLowResPhotoShared})`}
                    subtitle={`Selected ${fnLowResPhotoSelected}${gallery?.selectionLimit ? ` / ${gallery.selectionLimit}` : ""} · Priority ${fnLowResPhotoImportant}`}
                    avatarNames={[project?.clientName || "Client", "Studio"]}
                    totalFilesCount={fnLowResPhotoShared}
                    onHeaderClick={() => {
                      if (clientLink) {
                        window.open(clientLink, "_blank", "noopener,noreferrer");
                      } else if (gallery) {
                        setGenLink(null);
                        setLinkModal(true);
                      }
                    }}
                    badge={
                      <div className="flex items-center gap-1.5">
                        {gallery && (
                          <span className="rounded-full bg-[#FAF6F0]/14 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#E7D6C1] tabular-nums">
                            {gallery.selectionAttemptsUsed ?? (gallery.galleryLocked ? 1 : 0)}/
                            {Math.max(1, gallery.selectionMaxAttempts ?? 1)} att
                          </span>
                        )}
                        <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10.5px] font-extrabold text-white">
                          {gallery?.clientAccessStatus === "submitted"
                            ? "Submitted ✓"
                            : gallery?.clientToken
                              ? "Link Active"
                              : "Draft"}
                        </span>
                      </div>
                    }
                  >
                    <div className="space-y-3 border-t border-[#FAF6F0]/14 pt-3.5">
                      {gallery ? (
                        <select
                          aria-label="Client selection status"
                          value={selectionStatus(gallery).key}
                          onChange={async (e) => {
                            try {
                              const res = await adminManageClientSelectionApi(gallery.id, {
                                action: "set_status",
                                status: e.target.value as (typeof STATUS_OPTIONS)[number]["value"],
                              });
                              setGallery(res.gallery);
                              setLowResFiles(res.files);
                              toast("Status update aachu ✓ (Client Selection-lum maarum)", "ok");
                            } catch (er) {
                              toast(er instanceof Error ? er.message : "Status maaralai", "bad");
                            }
                          }}
                          className={cn(
                            "h-9 w-full cursor-pointer rounded-full border px-3.5 text-xs font-bold outline-none",
                            selectionStatus(gallery).tone
                          )}
                        >
                          {selectionStatus(gallery).key === "notsent" && (
                            <option value="notsent" className="bg-[#1C0D06] text-[#FAF6F0]">
                              Link not sent
                            </option>
                          )}
                          {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value} className="bg-[#1C0D06] text-[#FAF6F0]">
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : null}

                      <button
                        type="button"
                        disabled={!gallery}
                        onClick={() => {
                          setGenLink(null);
                          setLinkModal(true);
                        }}
                        className="inline-flex h-9.5 w-full items-center justify-center gap-2 rounded-full bg-[#6B4A3A] px-4 text-xs font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] disabled:opacity-40"
                      >
                        <Share2 size={13} />{" "}
                        {gallery?.clientToken ? "Send / Update Client Link" : "Create & Send Client Link"}
                      </button>

                      {gallery ? (
                        <div className="flex flex-wrap gap-1.5">
                          {gallery.clientAccessStatus === "submitted" && (
                            <button
                              type="button"
                              onClick={() => void handleAdminSelectionAction("approve_selection")}
                              className={cardSolidPill}
                            >
                              <Check size={12} /> Approve Selection
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await adminManageClientSelectionApi(gallery.id, {
                                  action: "grant_attempt",
                                });
                                setGallery(res.gallery);
                                setLowResFiles(res.files);
                                toast(
                                  "Granted +1 Attempt — Client can edit Photos & Album Templates ✓",
                                  "ok"
                                );
                              } catch (er) {
                                toast(
                                  er instanceof Error ? er.message : "Could not grant attempt",
                                  "bad"
                                );
                              }
                            }}
                            className={cardPillBtn}
                          >
                            <PlusCircle size={12} /> Attempt
                          </button>
                          {gallery.galleryLocked && (
                            <button
                              type="button"
                              onClick={() => void handleAdminSelectionAction("unlock")}
                              className={cardPillBtn}
                            >
                              <Unlock size={12} /> Unlock
                            </button>
                          )}
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF6F0]/14 px-3 py-1 text-[11px] font-bold text-[#FAF6F0]">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              gallery?.clientToken ? "bg-[#6B4A3A]" : "bg-[#FAF6F0]/40"
                            )}
                          />
                          {gallery?.clientAccessStatus === "submitted"
                            ? "Client finished"
                            : gallery?.clientToken
                              ? `Opened ${gallery.openCount ?? 0}x`
                              : "Convert Low-Res first"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {clientLink ? (
                            <>
                              <button
                                type="button"
                                title="Copy client link"
                                onClick={() => {
                                  navigator.clipboard
                                    .writeText(clientLink)
                                    .then(() => toast("Client link copied ✓", "ok"))
                                    .catch(() => toast(clientLink, "info"));
                                }}
                                className={cardCircBtn}
                              >
                                <Share2 size={14} />
                              </button>
                              <a
                                href={clientLink}
                                target="_blank"
                                rel="noreferrer"
                                title="Preview client gallery"
                                className="inline-flex h-9 items-center gap-1 rounded-full bg-[#FAF6F0] px-3.5 text-xs font-extrabold text-[#1C0D06] shadow-xs transition hover:bg-white"
                              >
                                <ExternalLink size={13} /> Open
                              </a>
                            </>
                          ) : null}
                          <button
                            type="button"
                            title="Export selection CSV"
                            onClick={() => void handleExportSelectionCsv()}
                            className={cardCircBtn}
                          >
                            <Download size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </SculptedStudioFolder>
                </div>
              </div>
            </>
          )}

          {linkModal && (
            <div
              className="fixed inset-0 z-[125] grid place-items-center bg-[#0B0D12]/70 p-4 backdrop-blur-md"
              onClick={() => setLinkModal(false)}
            >
              <div
                className="w-full max-w-lg overflow-hidden rounded-[28px] border border-white/60 bg-white text-[#111318] shadow-[0_32px_80px_-20px_rgba(17,19,24,0.45)] dark:border-white/10 dark:bg-[#151925] dark:text-white"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Omni Obsidian Modal Header */}
                <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#111318] px-6 py-4 text-white">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-violet-400/30 bg-violet-500/20 text-violet-200">
                      <Share2 size={17} />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-white">
                        Send Client Selection Gallery
                      </h3>
                      <p className="text-[11px] font-medium text-white/60">
                        {project?.clientName} · {activeFnName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLinkModal(false)}
                    className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white hover:text-[#111318]"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="space-y-4 p-6">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      1. File Quality Sent to Client
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2.5">
                      {(
                        [
                          ["lowres", "Low Resolution", "Fast mobile load"],
                          ["original", "Original Quality", "Full camera resolution"],
                        ] as const
                      ).map(([v, t, d]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setLinkSource(v)}
                          className={cn(
                            "rounded-2xl border p-3.5 text-left transition",
                            linkSource === v
                              ? "border-[#111318] bg-[#111318] text-white shadow-md"
                              : "border-slate-200 bg-slate-50/70 text-[#111318] hover:border-violet-400 dark:border-white/10 dark:bg-white/5 dark:text-white"
                          )}
                        >
                          <div className="flex items-center justify-between text-sm font-bold">
                            <span>{t}</span>
                            {linkSource === v && (
                              <span className="grid h-4 w-4 place-items-center rounded-full bg-violet-500 text-white">
                                <Check size={10} strokeWidth={3} />
                              </span>
                            )}
                          </div>
                          <div
                            className={cn(
                              "mt-0.5 text-[11px] font-medium",
                              linkSource === v ? "text-white/65" : "text-slate-500 dark:text-slate-400"
                            )}
                          >
                            {d}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      2. Include in Client Gallery
                    </div>
                    <div className="mt-2 space-y-2">
                      <div className={cn("grid gap-2", fnLowResVideoDone.length > 0 ? "grid-cols-2" : "grid-cols-1")}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs font-bold transition",
                            linkPhotos
                              ? "border-violet-400 bg-violet-50/50 text-[#111318] dark:border-violet-500/50 dark:bg-violet-500/10 dark:text-white"
                              : "border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/10 dark:bg-white/5"
                          )}
                        >
                          <span>Photos ({fnLowResPhotoDone.length})</span>
                          <input
                            type="checkbox"
                            checked={linkPhotos}
                            onChange={(e) => setLinkPhotos(e.target.checked)}
                            className="h-4 w-4 rounded accent-violet-600"
                          />
                        </label>
                        {fnLowResVideoDone.length > 0 && (
                          <label
                            className={cn(
                              "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs font-bold transition",
                              linkVideos
                                ? "border-violet-400 bg-violet-50/50 text-[#111318] dark:border-violet-500/50 dark:bg-violet-500/10 dark:text-white"
                                : "border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/10 dark:bg-white/5"
                            )}
                          >
                            <span>Low-Res Videos ({fnLowResVideoDone.length})</span>
                            <input
                              type="checkbox"
                              checked={linkVideos}
                              onChange={(e) => setLinkVideos(e.target.checked)}
                              className="h-4 w-4 rounded accent-violet-600"
                            />
                          </label>
                        )}
                      </div>

                      <label
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs font-bold transition",
                          linkAlbums
                            ? "border-violet-400 bg-violet-50/50 text-[#111318] dark:border-violet-500/50 dark:bg-violet-500/10 dark:text-white"
                            : "border-slate-200 bg-slate-50/70 text-slate-500 dark:border-white/10 dark:bg-white/5"
                        )}
                      >
                        <span>Album Templates (Client chooses album design &amp; photos)</span>
                        <input
                          type="checkbox"
                          checked={linkAlbums}
                          onChange={(e) => setLinkAlbums(e.target.checked)}
                          className="h-4 w-4 rounded accent-violet-600"
                        />
                      </label>
                    </div>
                  </div>

                  <div className={cn("grid gap-3", fnLowResVideoDone.length > 0 ? "grid-cols-2" : "grid-cols-1")}>
                    <div>
                      <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Photo Select Limit
                      </div>
                      <input
                        type="number"
                        min={0}
                        disabled={!linkPhotos}
                        value={selLimit}
                        onChange={(e) => setSelLimit(e.target.value)}
                        placeholder="No limit"
                        className="h-10 w-full rounded-full border border-slate-200 bg-slate-50/70 px-4 text-xs font-bold text-[#111318] outline-none focus:border-violet-500 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-white"
                      />
                    </div>
                    {fnLowResVideoDone.length > 0 && (
                      <div>
                        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Video Select Limit
                        </div>
                        <input
                          type="number"
                          min={0}
                          disabled={!linkVideos}
                          value={vidLimit}
                          onChange={(e) => setVidLimit(e.target.value)}
                          placeholder="No limit"
                          className="h-10 w-full rounded-full border border-slate-200 bg-slate-50/70 px-4 text-xs font-bold text-[#111318] outline-none focus:border-violet-500 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  {(genLink || clientLink) && (
                    <div className="rounded-2xl border border-white/10 bg-[#111318] p-4 text-white">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-violet-300">
                        <span>Client Gallery Link Ready ✓</span>
                        {genLink && (
                          <span className="text-white/60 normal-case">
                            {genLink.photos}P
                            {genLink.videos > 0 ? ` · ${genLink.videos}V` : ""} ·{" "}
                            {fmtBytes(genLink.bytes)}
                          </span>
                        )}
                      </div>
                      <input
                        readOnly
                        value={genLink?.url || clientLink}
                        onFocus={(e) => e.currentTarget.select()}
                        className="mt-2.5 h-9.5 w-full rounded-xl border border-white/15 bg-white/10 px-3.5 font-mono text-[11.5px] font-medium text-white outline-none"
                      />
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const targetUrl = genLink?.url || clientLink;
                            navigator.clipboard
                              .writeText(targetUrl)
                              .then(() => toast("Link copied ✓", "ok"))
                              .catch(() => toast("Link-a select panni Ctrl/Cmd+C", "info"));
                          }}
                          className="inline-flex h-8.5 items-center rounded-full bg-violet-600 px-4 text-xs font-bold text-white transition hover:bg-violet-500"
                        >
                          Copy Link
                        </button>
                        <a
                          href={genLink?.url || clientLink}
                          target="_blank"
                          rel="noreferrer"
                          title="Open Client Gallery"
                          className="inline-flex h-8.5 items-center gap-1 rounded-full bg-white px-3.5 text-xs font-bold text-[#111318] transition hover:bg-white/90"
                        >
                          <ExternalLink size={12} /> Preview
                        </a>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `Hi ${project?.clientName ?? ""}, ungal ${activeFnName} photos select panna indha studio gallery link-a open pannunga: ${genLink?.url || clientLink}`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8.5 items-center rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500 hover:text-white"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setLinkModal(false)}
                      className="inline-flex h-10 items-center rounded-full border border-slate-200 bg-white px-5 text-xs font-bold text-[#111318] transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
                    >
                      {genLink ? "Done" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      disabled={sendingLink || (!linkPhotos && !linkVideos && !linkAlbums)}
                      onClick={() => void handleSendClientLink()}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[#6B4A3A] px-5 text-xs font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] disabled:opacity-40"
                    >
                      <Share2 size={13} />{" "}
                      {sendingLink
                        ? "Generating…"
                        : genLink || gallery?.clientToken
                          ? "Update & Copy Link"
                          : "Generate & Copy Link"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <FullGalleryModal
            open={showGallery.photo || showGallery.video || showLowRes.photo || showLowRes.video}
            kind={
              showLowRes.photo
                ? "lowres_photo"
                : showLowRes.video
                  ? "lowres_video"
                  : showGallery.video
                    ? "video"
                    : "photo"
            }
            onKind={(k) => {
              setShowGallery({ photo: k === "photo", video: k === "video" });
              setShowLowRes({ photo: k === "lowres_photo", video: k === "lowres_video" });
            }}
            onClose={() => {
              setShowGallery({ photo: false, video: false });
              setShowLowRes({ photo: false, video: false });
            }}
            files={media.files} loading={media.loading} err={media.err}
            batch={uploadChoice} onBatch={setUploadChoice}
            lowResPhotos={fnLowResPhotoDone} lowResVideos={fnLowResVideoDone}
            title={`${activeFnName} Gallery`}
            onOpenDrive={activeFunction ? () => void handleOpenFunctionDrive(activeFunction, showLowRes.photo ? "photos_lowres" : showLowRes.video ? "videos_lowres" : showGallery.video ? "videos_original" : "photos_original") : undefined}
          />

          {/* ==================== FUNCTION DOWNLOAD CONFIRMATION MODAL (CENTERED 480PX) ==================== */}
          <Modal
            open={!!quickDownloadModal}
            onClose={() => setQuickDownloadModal(null)}
            title={
              quickDownloadModal
                ? `Download ${quickDownloadModal.mediaType === "photo" ? "Photos" : "Videos"
                } — ${quickDownloadModal.functionItem.name}`
                : "Download Confirmation"
            }
            width={480}
          >
            {quickDownloadModal &&
              (() => {
                const fn = quickDownloadModal.functionItem;
                const isPhoto = quickDownloadModal.mediaType === "photo";
                const isLowRes = quickDownloadModal.version === "lowres";
                const origCount = isPhoto ? fn.totalPhotos : fn.totalVideos;
                const origBytes = isPhoto ? fn.totalPhotoBytes : fn.totalVideoBytes;
                const lowResList = isPhoto ? fnLowResPhotoDone : fnLowResVideoDone;
                const missingLowResCount = Math.max(0, origCount - lowResList.length);
                const lowResBlocked =
                  isLowRes && (lowResList.length === 0 || missingLowResCount > 0);

                return (
                  <div className="space-y-4">
                    <p className="text-xs text-muted">
                      Choose whether to download the original full-resolution camera files or the compressed Low-Resolution copies for this function.
                    </p>

                    <div className="rounded-2xl border border-line bg-field/50 p-4 space-y-2 text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-muted">Project:</span>
                        <b className="text-ink">{project?.clientName}</b>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Function:</span>
                        <b className="text-ink">{fn.name}</b>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Media Type:</span>
                        <b className="text-ink uppercase">
                          {quickDownloadModal.mediaType}s
                        </b>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Selected File Count:</span>
                        <b className="font-mono text-ink">
                          {isLowRes ? lowResList.length : origCount} files
                        </b>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Resolution / Version:</span>
                        <b className="text-brand">
                          {isLowRes
                            ? "Low-Resolution Copy"
                            : "Original High-Resolution Quality"}
                        </b>
                      </div>
                      <div className="flex justify-between border-t border-line pt-2">
                        <span className="text-muted">Total Download Size:</span>
                        <b className="font-mono text-ink">
                          {fmtBytes(
                            isLowRes
                              ? isPhoto
                                ? fnLowResPhotoBytes
                                : fnLowResVideoBytes
                              : origBytes
                          )}
                        </b>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setQuickDownloadModal({
                            ...quickDownloadModal,
                            version: "original",
                          })
                        }
                        className={cn(
                          "flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition",
                          !isLowRes
                            ? "border-brand bg-brand text-white"
                            : "border-line bg-card text-ink"
                        )}
                      >
                        Original Quality ({origCount})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setQuickDownloadModal({
                            ...quickDownloadModal,
                            version: "lowres",
                          })
                        }
                        className={cn(
                          "flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition",
                          isLowRes
                            ? "border-brand bg-brand text-white"
                            : "border-line bg-card text-ink"
                        )}
                      >
                        Low-Resolution ({lowResList.length}/{origCount})
                      </button>
                    </div>

                    {lowResBlocked && (
                      <div className="rounded-xl border border-[#C48A5A] bg-[#E7D6C1] p-3 text-xs text-[#1C0D06] space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle size={14} className="text-[#1C0D06]" />
                          Low-Resolution Conversion Required ({missingLowResCount}{" "}
                          file(s) not converted)
                        </div>
                        <p>
                          {missingLowResCount} {quickDownloadModal.mediaType} file(s)
                          in <b>{fn.name}</b> do not have a Low-Resolution copy yet.
                          Please convert to Low-Res first or download Original
                          Quality.
                        </p>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        variant="secondary"
                        onClick={() => setQuickDownloadModal(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        disabled={lowResBlocked}
                        icon={<Download size={14} />}
                        onClick={() => {
                          setActiveFunctionId(fn.id);
                          if (fn.handovers[0])
                            setSelectedHandoverId(fn.handovers[0].id);
                          setRequestedMediaTab(quickDownloadModal.mediaType);
                          setActiveSection("files");
                          setQuickDownloadModal(null);
                          toast(
                            `Opened ${fn.name} ${quickDownloadModal.mediaType}s (${quickDownloadModal.version}) for download`,
                            "ok"
                          );
                        }}
                      >
                        Confirm &amp; Proceed to Download
                      </Button>
                    </div>
                  </div>
                );
              })()}
          </Modal>

          {/* ==================== REJECT CATEGORY MODAL (CENTERED 480PX) ==================== */}
          <Modal
            open={!!rejectModal}
            onClose={() => setRejectModal(null)}
            title={
              rejectModal
                ? `Reject ${rejectModal.category.toUpperCase()} Upload`
                : "Reject Upload"
            }
            width={480}
          >
            <div className="space-y-4">
              <p className="text-xs text-muted">
                Rejecting this category notifies the crew member with your reason and automatically unlocks re-upload permission.
              </p>
              <Field label="Rejection Reason (Required — sent to Crew Member)" required>
                <Textarea
                  autoFocus
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Missing bride entry photos, or corrupted video clip..."
                  rows={3}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setRejectModal(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  disabled={!rejectReason.trim() || submittingReview}
                  onClick={() =>
                    rejectModal &&
                    void handleCategoryDecision(
                      rejectModal.handover,
                      rejectModal.category,
                      "rejected",
                      rejectReason
                    )
                  }
                >
                  {submittingReview
                    ? "Rejecting..."
                    : "Confirm Reject & Unlock Re-Upload"}
                </Button>
              </div>
            </div>
          </Modal>
        </div>
      </div>
    </>
  );
}
