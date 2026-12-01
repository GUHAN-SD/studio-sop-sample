"use client";
import * as React from "react";
import {
  Image as ImageIcon, Video, ShieldCheck, ExternalLink, Download, Trash2,
  XCircle, CheckCircle2, ZoomIn, ZoomOut, RotateCcw, ChevronLeft, ChevronRight,
  X, Play, AlertTriangle, Loader2, Eye, History, Lock, Unlock, PlusCircle,
  FileCheck, Clock, Sparkles, HardDrive, CheckSquare, Square, LayoutGrid, List,
  Search, FolderOpen, Edit3, Tag, Layers, User, Calendar
} from "lucide-react";
import type { Handover, HandoverAuditEntry, HandoverUploadSession } from "@/lib/types";
import {
  getHandoverFileUrls, deleteHandoverFileApi, rejectHandoverFileApi,
  updateHandoverSessionReasonApi, startLowResConversionApi, startLowResVideoConversionApi,
  listLowResGalleriesApi, getLowResGalleryDetailApi,
  type HandoverViewFile, type HandoverViewScreenshot, type LowResFileDto
} from "@/lib/uploads";
import { api, getToken } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn, dShort, ago } from "@/lib/format";
import { Badge, Button, Field, Input, Modal, Textarea, toast } from "@/components/ui";

const UPLOAD_REASON_PRESETS = [
  "Missing Photos",
  "Additional Photos",
  "Re-edited Photos",
  "Video Corrections",
  "Remaining Files",
] as const;

export function fmtBytes(b?: number) {
  if (!b || b <= 0) return "0 MB";
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

export function fmtDuration(sec?: number) {
  if (!sec || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ordinalBatchLabel(batchNum: number): string {
  const numStr = String(Math.max(1, batchNum)).padStart(2, "0");
  if (batchNum === 1) return `Upload Session ${numStr} – First Upload`;
  if (batchNum === 2) return `Upload Session ${numStr} – Second Upload`;
  return `Upload Session ${numStr} – Additional Upload`;
}

export function shortBatchLabel(batchNum: number): string {
  const numStr = String(Math.max(1, batchNum)).padStart(2, "0");
  if (batchNum === 1) return `Session ${numStr} · First Upload`;
  if (batchNum === 2) return `Session ${numStr} · Second Upload`;
  return `Session ${numStr} · Additional Upload`;
}

function fmtDateTime(iso?: string): string {
  if (!iso) return "Recorded in CRM";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface AdminFileManagerProps {
  handover: Handover;
  isAdmin?: boolean;
  onUpdated?: (h: Handover) => void;
  initialMediaFilter?: "all" | "photo" | "video";
  functionName?: string;
  lowResFiles?: LowResFileDto[];
}

export function HandoverFileManager({
  handover: h,
  isAdmin = true,
  onUpdated,
  initialMediaFilter,
  functionName,
  lowResFiles: externalLowResFiles,
}: AdminFileManagerProps) {
  const store = useStore();
  const [tab, setTab] = React.useState<"photo" | "video" | "screenshot" | "history">(
    initialMediaFilter === "video" ? "video" : "photo"
  );

  React.useEffect(() => {
    if (initialMediaFilter === "video") setTab("video");
    else if (initialMediaFilter === "photo") setTab("photo");
  }, [initialMediaFilter]);
  const [selectedBatch, setSelectedBatch] = React.useState<number | "all">(1);
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "approved" | "rejected">("all");

  const [files, setFiles] = React.useState<HandoverViewFile[]>([]);
  const [serverSessions, setServerSessions] = React.useState<HandoverUploadSession[]>(h.uploadSessions ?? []);
  const [screenshots, setScreenshots] = React.useState<HandoverViewScreenshot[]>([]);
  const [legacyProof, setLegacyProof] = React.useState<{ key?: string; name: string; url: string; downloadUrl?: string; driveUrl?: string } | undefined>();
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [brokenImgs, setBrokenImgs] = React.useState<Record<string, boolean>>({});
  const [resolvedDriveFolderUrl, setResolvedDriveFolderUrl] = React.useState<string | undefined>(h.driveFolderUrl);

  // Multi-selection & Low-Res / Video Conversion state (SOP Section 4 & 5)
  const [selectedKeys, setSelectedKeys] = React.useState<Set<string>>(new Set());
  const [convertingPhotos, setConvertingPhotos] = React.useState(false);
  const [convertingVideos, setConvertingVideos] = React.useState(false);
  const [convertedLowResMap, setConvertedLowResMap] = React.useState<Record<string, LowResFileDto>>({});
  const [convertedVideoKeys, setConvertedVideoKeys] = React.useState<Set<string>>(new Set());
  const [lowResFolderUrl, setLowResFolderUrl] = React.useState<string | undefined>();

  // Edit Session Reason Modal state (SOP Section 2 & 3)
  const [editingSessionReason, setEditingSessionReason] = React.useState<{ sessionNumber: number; currentReason: string } | null>(null);
  const [savingReason, setSavingReason] = React.useState(false);

  // Internal Lightbox / Video Viewer state
  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [activeVideo, setActiveVideo] = React.useState<HandoverViewFile | null>(null);
  const [activeProofUrl, setActiveProofUrl] = React.useState<{ name: string; url: string; downloadUrl?: string; driveUrl?: string } | null>(null);

  // Admin Delete & Reject Modals
  const [confirmDelete, setConfirmDelete] = React.useState<HandoverViewFile | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [rejectTarget, setRejectTarget] = React.useState<HandoverViewFile | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [rejecting, setRejecting] = React.useState(false);

  const gallerySectionRef = React.useRef<HTMLDivElement>(null);

  const projectObj = React.useMemo(() => store.projects.find((p) => p.id === h.projectId), [store.projects, h.projectId]);
  const eventObj = React.useMemo(() => projectObj?.events.find((e) => e.id === h.eventId), [projectObj, h.eventId]);
  const memberObj = React.useMemo(() => store.members.find((m) => m.id === h.memberId), [store.members, h.memberId]);
  const crewName = memberObj?.name || (h.memberId === "m_karthik" ? "Karthik Raja" : "Crew Member");
  const projectDisplayTitle = projectObj
    ? `${projectObj.clientName}${eventObj?.name ? ` — ${eventObj.name}` : ""}`
    : "Karthik & Revathi — Reception";

  const isDemoLocal =
    files.length > 0
      ? files.every((f) => !f.url || f.key?.startsWith("local/"))
      : ((h.fileKeys ?? []).length > 0 && (h.fileKeys ?? []).every((k) => k.startsWith("local/")));

  const hRef = React.useRef(h);
  hRef.current = h;

  React.useEffect(() => {
    if (externalLowResFiles && externalLowResFiles.length > 0) {
      const map: Record<string, LowResFileDto> = {};
      const vidKeys = new Set<string>();
      for (const lf of externalLowResFiles) {
        if (lf.status === "completed") {
          map[lf.originalFileId] = lf;
          if (lf.mediaType === "video") vidKeys.add(lf.originalFileId);
        }
      }
      setConvertedLowResMap((prev) => ({ ...prev, ...map }));
      if (vidKeys.size > 0) {
        setConvertedVideoKeys((prev) => new Set([...prev, ...vidKeys]));
      }
    }
  }, [externalLowResFiles]);

  const loadExistingLowRes = React.useCallback(async () => {
    if (!getToken() || !h.projectId) return;
    try {
      const detail = await getLowResGalleryDetailApi(h.projectId, h.eventId).catch(() => null);
      if (detail?.files?.length) {
        const map: Record<string, LowResFileDto> = {};
        for (const lf of detail.files) {
          if (lf.status === "completed") {
            map[lf.originalFileId] = lf;
          }
        }
        setConvertedLowResMap(map);
        if (detail.gallery?.lowresFolderUrl) {
          setLowResFolderUrl(detail.gallery.lowresFolderUrl);
        }
      }
    } catch {
      // ignore if no low-res gallery exists yet
    }
  }, [h.projectId, h.eventId]);

  const loadFiles = React.useCallback(async (offset = 0) => {
    const h = hRef.current;
    setLoading(true);
    setErr("");
    try {
      if (isAdmin) {
        await api.ensureAdminSession().catch(() => false);
      } else if (!getToken()) {
        try {
          await api.crewQuick(h.memberId || "m_karthik");
        } catch {
          // ignore if quick login is disabled
        }
      }
      if (!getToken()) {
        setFiles((h.files ?? []) as HandoverViewFile[]);
        setServerSessions(h.uploadSessions ?? []);
        setScreenshots((h.screenshots ?? []) as HandoverViewScreenshot[]);
        setTotal((h.files ?? []).length);
        return;
      }
      const r = await getHandoverFileUrls(
        h.id,
        false,
        { offset, limit: 150 },
        {
          projectId: h.projectId,
          eventId: h.eventId,
          memberId: h.memberId,
          memberName: memberObj?.name,
          clientName: projectObj?.clientName,
          eventName: eventObj?.name,
          eventDate: eventObj?.date,
          fileKeys: (h.fileKeys ?? []).filter((k) => !k.startsWith("local/")),
        }
      );
      setFiles((prev) => (offset === 0 ? r.files : [...prev, ...r.files]));
      setTotal(r.total);
      setLegacyProof(r.proof);
      setScreenshots(r.screenshots ?? []);
      if (r.uploadSessions) setServerSessions(r.uploadSessions);
      if (r.driveFolderUrl) setResolvedDriveFolderUrl(r.driveFolderUrl);
      if (r.handover && (r.files.length > 0 || r.driveFolderUrl)) {
        const hadLocalOnly = (h.files ?? []).length > 0 && (h.files ?? []).every((f) => f.key?.startsWith("local/"));
        if (hadLocalOnly || (r.handover.files?.length ?? 0) !== (h.files?.length ?? 0)) {
          store.upsert("handovers", r.handover);
          onUpdated?.(r.handover);
        }
      }
      void loadExistingLowRes();
    } catch (e) {
      if ((h.files ?? []).length > 0) {
        setFiles((h.files ?? []) as HandoverViewFile[]);
        setServerSessions(h.uploadSessions ?? []);
        setScreenshots((h.screenshots ?? []) as HandoverViewScreenshot[]);
        setTotal((h.files ?? []).length);
      } else {
        setErr(e instanceof Error ? e.message : "Could not load files from storage");
      }
    } finally {
      setLoading(false);
    }
  }, [h.id, h.projectId, h.eventId, h.memberId, memberObj?.name, projectObj?.clientName, eventObj?.name, eventObj?.date, loadExistingLowRes]);

  React.useEffect(() => {
    void loadFiles(0);
  }, [loadFiles]);

  const photoFiles = React.useMemo(() => files.filter((f) => f.type === "photo" && f.status !== "deleted"), [files]);
  const videoFiles = React.useMemo(() => files.filter((f) => f.type === "video" && f.status !== "deleted"), [files]);

  // Build canonical Upload Sessions list (Upload Session 01 – First Upload, Upload Session 02 – Second Upload, Upload Session 03 – Additional Upload)
  const uploadSessions: HandoverUploadSession[] = React.useMemo(() => {
    const activeFiles = files.filter((f) => (f.type === "photo" || f.type === "video") && f.status !== "deleted");
    const sessionNums = new Set<number>([
      ...activeFiles.map((f) => f.batchNumber ?? 1),
      ...(serverSessions ?? []).map((s) => s.sessionNumber),
      ...(h.uploadSessions ?? []).map((s) => s.sessionNumber),
    ]);
    if (sessionNums.size === 0 && ((h.photos ?? 0) > 0 || (h.videos ?? 0) > 0)) {
      sessionNums.add(1);
    }
    const sorted = [...sessionNums].filter((n) => n >= 1).sort((a, b) => a - b);
    return sorted.map((sNum) => {
      const sFiles = activeFiles.filter((f) => (f.batchNumber ?? 1) === sNum);
      const srv =
        serverSessions.find((s) => s.sessionNumber === sNum) ??
        (h.uploadSessions ?? []).find((s) => s.sessionNumber === sNum);
      const photoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "photo").length : (srv?.photoCount ?? (sNum === 1 ? (h.photos ?? 0) : 0));
      const videoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "video").length : (srv?.videoCount ?? (sNum === 1 ? (h.videos ?? 0) : 0));
      const totalBytes = sFiles.length > 0 ? sFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0) : (srv?.totalBytes ?? (sNum === 1 ? Math.round((h.sizeGb ?? 0) * 1024 ** 3) : 0));
      const latestUpload = [...sFiles]
        .map((f) => f.uploadedAt)
        .filter((t): t is string => !!t)
        .sort()
        .pop();
      const reason =
        srv?.reason ||
        sFiles.find((f) => f.uploadReason)?.uploadReason ||
        (sNum === 1 ? "First Upload" : undefined);
      const driveFolderUrl =
        srv?.driveFolderUrl ||
        sFiles.find((f) => f.sessionFolderUrl)?.sessionFolderUrl ||
        resolvedDriveFolderUrl ||
        h.driveFolderUrl ||
        h.link;
      return {
        sessionNumber: sNum,
        label: ordinalBatchLabel(sNum),
        uploadedAt: srv?.uploadedAt || latestUpload || h.submittedAt || new Date().toISOString(),
        uploadedBy: srv?.uploadedBy || sFiles.find((f) => f.uploadedBy)?.uploadedBy || crewName,
        reason,
        photoCount,
        videoCount,
        totalBytes,
        driveFolderId: srv?.driveFolderId,
        driveFolderUrl,
      };
    });
  }, [files, serverSessions, h, resolvedDriveFolderUrl, crewName]);

  // Keep selectedBatch valid when sessions load
  React.useEffect(() => {
    if (selectedBatch !== "all" && uploadSessions.length > 0 && !uploadSessions.some((s) => s.sessionNumber === selectedBatch)) {
      setSelectedBatch(uploadSessions[0].sessionNumber);
    }
  }, [uploadSessions, selectedBatch]);

  React.useEffect(() => {
    if (photoFiles.length === 0 && videoFiles.length > 0 && tab === "photo") {
      setTab("video");
    }
  }, [photoFiles.length, videoFiles.length, tab]);

  // Filter files by active Upload Session, Search Query, and Status Filter (Never mix different upload sessions unless "all" is explicitly chosen)
  const filterItem = React.useCallback(
    (f: HandoverViewFile) => {
      if (selectedBatch !== "all" && (f.batchNumber ?? 1) !== selectedBatch) return false;
      if (statusFilter !== "all") {
        const effectiveStatus = f.status ?? "active";
        if (effectiveStatus !== statusFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!f.fileName.toLowerCase().includes(q) && !(f.uploadReason ?? "").toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    },
    [selectedBatch, statusFilter, searchQuery]
  );

  const visiblePhotos = React.useMemo(() => photoFiles.filter(filterItem), [photoFiles, filterItem]);
  const visibleVideos = React.useMemo(() => videoFiles.filter(filterItem), [videoFiles, filterItem]);
  const currentSessionObj = React.useMemo(
    () => (selectedBatch === "all" ? undefined : uploadSessions.find((s) => s.sessionNumber === selectedBatch)),
    [selectedBatch, uploadSessions]
  );

  // Selection helpers
  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const currentTabFiles = tab === "video" ? visibleVideos : visiblePhotos;
  const allCurrentTabSelected =
    currentTabFiles.length > 0 && currentTabFiles.every((f) => selectedKeys.has(f.key));

  const handleSelectAllCurrent = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const f of currentTabFiles) next.add(f.key);
      return next;
    });
  };

  const handleSelectAllSession = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const f of [...visiblePhotos, ...visibleVideos]) next.add(f.key);
      return next;
    });
  };

  const handleDeselectAll = () => {
    setSelectedKeys(new Set());
  };

  const selectedPhotoItems = React.useMemo(
    () => photoFiles.filter((f) => selectedKeys.has(f.key)),
    [photoFiles, selectedKeys]
  );
  const selectedVideoItems = React.useMemo(
    () => videoFiles.filter((f) => selectedKeys.has(f.key)),
    [videoFiles, selectedKeys]
  );
  const selectedAllItems = React.useMemo(
    () => [...selectedPhotoItems, ...selectedVideoItems],
    [selectedPhotoItems, selectedVideoItems]
  );

  // Download single photo/video or a batch of files
  const getDirectDownloadHref = React.useCallback((f: HandoverViewFile): string | undefined => {
    if (f.downloadUrl) return f.downloadUrl;
    if (f.url) return f.url;
    if (f.key && !f.key.startsWith("local/") && !f.key.startsWith("up_")) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(f.key)}`;
    }
    return undefined;
  }, []);

  const downloadSingleFile = React.useCallback(
    (f: HandoverViewFile) => {
      const href = getDirectDownloadHref(f);
      if (!href) {
        toast("Indha file Demo Mode-la mattum irukku — Google Drive-la real file upload panna udane download pannalaam.", "bad");
        return;
      }
      const a = document.createElement("a");
      a.href = href;
      a.download = f.fileName || "download";
      a.target = "_blank";
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },
    [getDirectDownloadHref]
  );

  const downloadBatchFiles = React.useCallback(
    (items: HandoverViewFile[], label: string) => {
      const downloadable = items.filter((f) => !!getDirectDownloadHref(f));
      if (downloadable.length === 0) {
        toast("Download panna Google Drive files illa (Demo Mode record mattum irukku).", "bad");
        return;
      }
      toast(`Downloading ${downloadable.length} file(s) from ${label}…`, "ok");
      downloadable.forEach((f, idx) => {
        setTimeout(() => {
          downloadSingleFile(f);
        }, idx * 400);
      });
    },
    [getDirectDownloadHref, downloadSingleFile]
  );

  // Convert Selected Photos to Low Resolution (SOP Section 5)
  const handleConvertSelectedPhotos = async () => {
    const targetPhotos = selectedPhotoItems.length > 0 ? selectedPhotoItems : visiblePhotos;
    const realKeys = targetPhotos.map((f) => f.key).filter((k) => k && !k.startsWith("local/"));
    if (realKeys.length === 0) {
      toast("Select at least one Google Drive photo to convert to Low Resolution.", "bad");
      return;
    }
    setConvertingPhotos(true);
    try {
      toast(`Converting ${realKeys.length} selected photo(s) to Low Resolution…`, "info");
      const res = await startLowResConversionApi({
        projectId: h.projectId,
        eventId: h.eventId,
        handoverId: h.id,
        clientName: projectObj?.clientName,
        projectName: projectDisplayTitle,
        eventName: eventObj?.name,
        eventDate: eventObj?.date,
        memberName: crewName,
        fileKeys: realKeys,
        selectedOnly: true,
        waitForCompletion: true,
      });
      const nextMap: Record<string, LowResFileDto> = { ...convertedLowResMap };
      for (const lf of res.files ?? []) {
        if (lf.status === "completed") {
          nextMap[lf.originalFileId] = lf;
        }
      }
      setConvertedLowResMap(nextMap);
      if (res.gallery?.lowresFolderUrl) {
        setLowResFolderUrl(res.gallery.lowresFolderUrl);
      }
      toast(
        `Converted ${realKeys.length} selected photo(s) to Low Resolution! Click "Download Converted Files" to download.`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Low-Resolution conversion failed", "bad");
    } finally {
      setConvertingPhotos(false);
    }
  };

  // Convert Selected Videos (SOP Section 5 & Function-wise Spec Section 9)
  const handleConvertSelectedVideos = async () => {
    const targetVideos = selectedVideoItems.length > 0 ? selectedVideoItems : visibleVideos;
    if (targetVideos.length === 0) {
      toast("Select at least one video to convert.", "bad");
      return;
    }
    setConvertingVideos(true);
    try {
      const realKeys = targetVideos.map((v) => v.key).filter((k) => k && !k.startsWith("local/"));
      if (realKeys.length > 0 && getToken()) {
        await startLowResVideoConversionApi({
          projectId: h.projectId,
          eventId: h.eventId,
          functionId: h.eventId,
          functionName: functionName || eventObj?.name,
          handoverId: h.id,
          clientName: projectObj?.clientName,
          projectName: projectDisplayTitle,
          eventName: eventObj?.name,
          eventDate: eventObj?.date,
          memberName: crewName,
          fileKeys: realKeys,
          selectedOnly: true,
          waitForCompletion: true,
        }).catch(() => null);
      } else {
        await new Promise((r) => setTimeout(r, 400));
      }
      setConvertedVideoKeys((prev) => {
        const next = new Set(prev);
        for (const v of targetVideos) next.add(v.key);
        return next;
      });
      toast(
        `${targetVideos.length} selected video(s) converted to Low Resolution in Videos/Low-Resolution!`,
        "ok"
      );
    } finally {
      setConvertingVideos(false);
    }
  };

  // Download Converted Files (Low-Res Photos + Converted Videos for Selected or Current Session)
  const convertedReadyItems = React.useMemo(() => {
    const scopePhotos = selectedPhotoItems.length > 0 ? selectedPhotoItems : visiblePhotos;
    const scopeVideos = selectedVideoItems.length > 0 ? selectedVideoItems : visibleVideos;
    const lowResPhotos = scopePhotos
      .map((f) => convertedLowResMap[f.key])
      .filter((lf): lf is LowResFileDto => !!lf && !!(lf.downloadUrl || lf.previewUrl));
    const readyVideos = scopeVideos.filter((v) => convertedVideoKeys.has(v.key));
    return { lowResPhotos, readyVideos, totalCount: lowResPhotos.length + readyVideos.length };
  }, [selectedPhotoItems, visiblePhotos, selectedVideoItems, visibleVideos, convertedLowResMap, convertedVideoKeys]);

  const handleDownloadConvertedFiles = () => {
    const { lowResPhotos, readyVideos, totalCount } = convertedReadyItems;
    if (totalCount === 0) {
      toast("Convert selected photos or videos first before downloading converted files.", "bad");
      return;
    }
    toast(`Downloading ${totalCount} converted low-resolution file(s)…`, "ok");
    let delayIdx = 0;
    for (const lf of lowResPhotos) {
      const href = lf.downloadUrl || lf.previewUrl;
      if (!href) continue;
      const idx = delayIdx++;
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = href;
        a.download = lf.convertedFileName || `LowRes-${lf.originalFileName}`;
        a.target = "_blank";
        a.rel = "noreferrer";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, idx * 400);
    }
    for (const v of readyVideos) {
      const idx = delayIdx++;
      setTimeout(() => {
        downloadSingleFile(v);
      }, idx * 400);
    }
  };

  // Save Upload Session Reason (SOP Section 2 & 3)
  const handleSaveSessionReason = async () => {
    if (!editingSessionReason || !editingSessionReason.currentReason.trim()) return;
    setSavingReason(true);
    const { sessionNumber, currentReason } = editingSessionReason;
    const cleanReason = currentReason.trim();
    try {
      if (getToken()) {
        const updated = await updateHandoverSessionReasonApi(h.id, sessionNumber, cleanReason);
        store.upsert("handovers", updated);
        if (updated.uploadSessions) setServerSessions(updated.uploadSessions);
        onUpdated?.(updated);
      } else {
        const nextFiles = (h.files ?? []).map((f) =>
          (f.batchNumber ?? 1) === sessionNumber ? { ...f, uploadReason: cleanReason } : f
        );
        const nextSessions = uploadSessions.map((s) =>
          s.sessionNumber === sessionNumber ? { ...s, reason: cleanReason } : s
        );
        store.patch("handovers", h.id, { files: nextFiles, uploadSessions: nextSessions });
        setServerSessions(nextSessions);
      }
      setFiles((prev) =>
        prev.map((f) => ((f.batchNumber ?? 1) === sessionNumber ? { ...f, uploadReason: cleanReason } : f))
      );
      toast(`Saved reason for ${ordinalBatchLabel(sessionNumber)}: "${cleanReason}"`, "ok");
      setEditingSessionReason(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to update session reason", "bad");
    } finally {
      setSavingReason(false);
    }
  };

  // Keyboard navigation for Photo Lightbox
  React.useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowRight") {
        setZoom(1);
        setLightboxIndex((i) => (i !== null && i < visiblePhotos.length - 1 ? i + 1 : i));
      }
      if (e.key === "ArrowLeft") {
        setZoom(1);
        setLightboxIndex((i) => (i !== null && i > 0 ? i - 1 : i));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, visiblePhotos.length]);

  const handleDeleteFile = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (getToken()) {
        const res = await deleteHandoverFileApi(h.id, confirmDelete.key);
        store.upsert("handovers", res.handover);
        onUpdated?.(res.handover);
      } else {
        const rem = (h.files ?? []).filter((f) => f.key !== confirmDelete.key);
        const photos = rem.filter((f) => f.type === "photo").length;
        const videos = rem.filter((f) => f.type === "video").length;
        store.patch("handovers", h.id, { files: rem, photos, videos });
      }
      setFiles((prev) => prev.filter((f) => f.key !== confirmDelete.key));
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(confirmDelete.key);
        return next;
      });
      setTotal((t) => Math.max(0, t - 1));
      toast(`Deleted "${confirmDelete.fileName}" from storage & database`, "ok");
      if (lightboxIndex !== null) setLightboxIndex(null);
      if (activeVideo?.key === confirmDelete.key) setActiveVideo(null);
      setConfirmDelete(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to delete file from storage", "bad");
    } finally {
      setDeleting(false);
    }
  };

  const handleRejectFile = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    setRejecting(true);
    try {
      if (getToken()) {
        const updated = await rejectHandoverFileApi(h.id, rejectTarget.key, rejectReason.trim());
        store.upsert("handovers", updated);
        onUpdated?.(updated);
      } else {
        const nextFiles = (h.files ?? []).map((f) =>
          f.key === rejectTarget.key ? { ...f, status: "rejected" as const, rejectedReason: rejectReason.trim() } : f
        );
        store.patch("handovers", h.id, {
          files: nextFiles,
          locked: false,
          ...(rejectTarget.type === "photo"
            ? { photoStatus: "rejected", photoRejectedReason: rejectReason.trim(), photoReuploadGranted: true }
            : { videoStatus: "rejected", videoRejectedReason: rejectReason.trim(), videoReuploadGranted: true }),
        });
      }
      setFiles((prev) =>
        prev.map((f) =>
          f.key === rejectTarget.key
            ? { ...f, status: "rejected", rejectedReason: rejectReason.trim(), rejectedBy: "Studio Admin" }
            : f
        )
      );
      toast(`Rejected "${rejectTarget.fileName}" — Crew re-upload permission restored`, "info");
      setRejectTarget(null);
      setRejectReason("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to reject file", "bad");
    } finally {
      setRejecting(false);
    }
  };

  const allProofs: HandoverViewScreenshot[] = React.useMemo(() => {
    if (screenshots.length > 0) return screenshots;
    if (legacyProof) {
      return [
        {
          id: "legacy_proof",
          key: legacyProof.key ?? h.proofKey ?? "proof",
          fileName: legacyProof.name,
          declaredFiles: h.proofFiles,
          declaredGb: h.proofGb,
          uploadedAt: h.submittedAt ?? new Date().toISOString(),
          url: legacyProof.url,
          downloadUrl: legacyProof.downloadUrl ?? legacyProof.url,
          driveUrl: legacyProof.driveUrl,
          status: h.proofStatus === "approved" ? "approved" : h.proofStatus === "rejected" ? "rejected" : "pending",
        },
      ];
    }
    return [];
  }, [screenshots, legacyProof, h]);

  const totalStorageBytes = React.useMemo(() => {
    const b = [...photoFiles, ...videoFiles].reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
    return b > 0 ? b : Math.round((h.sizeGb ?? 0) * 1024 ** 3);
  }, [photoFiles, videoFiles, h.sizeGb]);

  const currentLightboxPhoto = lightboxIndex !== null ? visiblePhotos[lightboxIndex] : null;
  const activeDriveFolderUrl =
    currentSessionObj?.driveFolderUrl || resolvedDriveFolderUrl || h.driveFolderUrl || h.link;

  return (
    <div className="space-y-5 rounded-2xl border border-line bg-card p-4 sm:p-5 shadow-xs">
      {/* ==================== 1. STICKY TOOLBAR: SEGMENTED TABS + DOWNLOAD ALL / SYNC DRIVE / OPEN DRIVE ==================== */}
      <div className="sticky top-0 z-20 -mx-2 rounded-2xl border border-line bg-card/95 p-3 backdrop-blur shadow-2xs space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Segmented Control Tabs: Photos / Videos / Proof / Audit with counts */}
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line bg-field/70 p-1"
            role="tablist"
            aria-label="Media viewer tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "photo"}
              onClick={() => setTab("photo")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition",
                tab === "photo"
                  ? "bg-card text-ink shadow-2xs"
                  : "text-muted hover:text-ink"
              )}
            >
              <ImageIcon size={14} className="text-sky-600" />
              <span>Photos</span>
              <span className="rounded-full bg-field px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink tabular-nums">
                {visiblePhotos.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === "video"}
              onClick={() => setTab("video")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition",
                tab === "video"
                  ? "bg-card text-ink shadow-2xs"
                  : "text-muted hover:text-ink"
              )}
            >
              <Video size={14} className="text-[#1C0D06]" />
              <span>Videos</span>
              <span className="rounded-full bg-field px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink tabular-nums">
                {visibleVideos.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === "screenshot"}
              onClick={() => setTab("screenshot")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition",
                tab === "screenshot"
                  ? "bg-card text-ink shadow-2xs"
                  : "text-muted hover:text-ink"
              )}
            >
              <FileCheck size={14} className="text-[#6B4A3A]" />
              <span>Proof</span>
              <span className="rounded-full bg-field px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink tabular-nums">
                {allProofs.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === "history"}
              onClick={() => setTab("history")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition",
                tab === "history"
                  ? "bg-card text-ink shadow-2xs"
                  : "text-muted hover:text-ink"
              )}
            >
              <History size={14} className="text-amber-600" />
              <span>Audit</span>
              <span className="rounded-full bg-field px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink tabular-nums">
                {(h.auditLog ?? []).length}
              </span>
            </button>
          </div>

          {/* Right Toolbar Actions: Download all, Sync from Google Drive, Open Drive */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={visiblePhotos.length === 0 && visibleVideos.length === 0}
              onClick={() =>
                downloadBatchFiles(
                  selectedAllItems.length > 0
                    ? selectedAllItems
                    : [...visiblePhotos, ...visibleVideos],
                  selectedAllItems.length > 0
                    ? "Selected Files"
                    : "All Session Files"
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95 disabled:opacity-40"
              title="Download all visible or selected files"
            >
              <Download size={13} />
              <span>
                Download all (
                {selectedAllItems.length > 0
                  ? selectedAllItems.length
                  : visiblePhotos.length + visibleVideos.length}
                )
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadFiles(0)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-card px-3 text-xs font-semibold text-ink transition hover:bg-field disabled:opacity-50"
              title="Sync and reload files from Google Drive"
            >
              <RotateCcw
                size={13}
                className={loading ? "animate-spin text-brand" : "text-brand"}
              />
              <span>Sync from Google Drive</span>
            </button>

            {(activeDriveFolderUrl || lowResFolderUrl) && (
              <a
                href={activeDriveFolderUrl || lowResFolderUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-card px-3 text-xs font-semibold text-ink transition hover:bg-field"
                title="Open Google Drive folder in a new tab"
              >
                <FolderOpen size={13} className="text-[#6B4A3A]" />
                <span>Open Drive</span>
              </a>
            )}
          </div>
        </div>

        {/* Sub-row: Project & Crew Meta + Search, Status Filter & View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted tabular-nums">
            <span className="font-bold text-ink">{projectDisplayTitle}</span>
            <span>·</span>
            <span>
              Crew: <b className="text-ink">{crewName}</b>
            </span>
            {eventObj?.date && (
              <>
                <span>·</span>
                <span>{dShort(eventObj.date)}</span>
              </>
            )}
            <span>·</span>
            <span>
              Total: <b className="text-ink">{fmtBytes(totalStorageBytes)}</b>
            </span>
          </div>

          {(tab === "photo" || tab === "video") && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  type="text"
                  aria-label="Search file name"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search file name…"
                  className="h-8 w-44 rounded-xl border border-line bg-field pl-8 pr-2.5 text-xs text-ink outline-none focus:border-brand"
                />
              </div>

              <select
                aria-label="Filter files by review status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as typeof statusFilter)
                }
                className="h-8 rounded-xl border border-line bg-field px-2.5 text-xs font-semibold text-ink outline-none"
              >
                <option value="all">All Status</option>
                <option value="active">Uploaded</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>

              <div className="inline-flex rounded-xl border border-line bg-field p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition",
                    viewMode === "grid"
                      ? "bg-card text-ink shadow-2xs"
                      : "text-muted hover:text-ink"
                  )}
                  title="Grid View"
                >
                  <LayoutGrid size={13} /> Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition",
                    viewMode === "list"
                      ? "bg-card text-ink shadow-2xs"
                      : "text-muted hover:text-ink"
                  )}
                  title="List View"
                >
                  <List size={13} /> List
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== 2. UPLOAD SESSIONS (1ST / 2ND / 3RD UPLOAD) WITH COLOURED LEFT ACCENT ==================== */}
      {uploadSessions.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-ink">
                Upload Sessions ({uploadSessions.length})
              </h4>
              <p className="text-[11px] text-muted">
                1st, 2nd, and 3rd uploads are tracked as separate cards with their uploader, date, reason, file count, and size.
              </p>
            </div>
            {uploadSessions.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedBatch(
                    selectedBatch === "all"
                      ? uploadSessions[0].sessionNumber
                      : "all"
                  );
                  setSelectedKeys(new Set());
                }}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                  selectedBatch === "all"
                    ? "border-brand bg-brand text-white shadow-xs"
                    : "border-line bg-field text-ink hover:bg-card"
                )}
              >
                {selectedBatch === "all"
                  ? "Viewing All Sessions Combined"
                  : "Show All Sessions Combined"}
              </button>
            )}
          </div>

          <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {uploadSessions.map((sess) => {
              const isSelectedSession = selectedBatch === sess.sessionNumber;
              const sessionFiles = files.filter(
                (f) =>
                  (f.type === "photo" || f.type === "video") &&
                  f.status !== "deleted" &&
                  (f.batchNumber ?? 1) === sess.sessionNumber
              );
              const isSecondOrLater = sess.sessionNumber >= 2;
              const driveUrlForSession =
                sess.driveFolderUrl ||
                resolvedDriveFolderUrl ||
                h.driveFolderUrl;

              const leftAccentClass =
                sess.sessionNumber === 1
                  ? "border-l-4 border-l-emerald-500"
                  : sess.sessionNumber === 2
                  ? "border-l-4 border-l-sky-500"
                  : "border-l-4 border-l-[#C48A5A]";

              return (
                <div
                  key={sess.sessionNumber}
                  className={cn(
                    "group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-4 transition-all duration-150",
                    leftAccentClass,
                    isSelectedSession
                      ? "border-brand bg-brand-soft/15 ring-2 ring-brand/20 shadow-xs"
                      : "border-line bg-card hover:border-ink/25 hover:shadow-xs"
                  )}
                >
                  <div className="space-y-3">
                    {/* Header: Session Pill, Uploader & Active Badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold",
                            sess.sessionNumber === 1
                              ? "bg-[#E7D6C1] text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : sess.sessionNumber === 2
                              ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                              : "bg-[#E7D6C1] text-[#1C0D06] dark:bg-[#1C0D06] dark:text-[#C48A5A]"
                          )}
                        >
                          <Layers size={11} />
                          {sess.label}
                        </span>
                        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted tabular-nums">
                          <span className="font-bold text-ink">
                            {sess.uploadedBy}
                          </span>
                          <span>·</span>
                          <span title={fmtDateTime(sess.uploadedAt)}>
                            {fmtDateTime(sess.uploadedAt)}
                          </span>
                        </div>
                      </div>
                      {isSelectedSession && (
                        <Badge tone="ok" dot>
                          Viewing
                        </Badge>
                      )}
                    </div>

                    {/* Upload Reason Row */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-field/40 px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Tag
                          size={12}
                          className={
                            isSecondOrLater
                              ? "text-sky-600 shrink-0"
                              : "text-[#6B4A3A] shrink-0"
                          }
                        />
                        <span
                          className={cn(
                            "font-semibold truncate",
                            isSecondOrLater && !sess.reason
                              ? "text-amber-700 italic"
                              : "text-ink"
                          )}
                        >
                          {sess.reason ||
                            (isSecondOrLater
                              ? "No reason set"
                              : "First Upload")}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingSessionReason({
                            sessionNumber: sess.sessionNumber,
                            currentReason:
                              sess.reason ||
                              (sess.sessionNumber === 1
                                ? "First Upload"
                                : "Missing Photos"),
                          })
                        }
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2 py-0.5 text-[11px] font-semibold text-ink hover:text-brand"
                        title="Edit upload session reason"
                      >
                        <Edit3 size={11} /> Edit
                      </button>
                    </div>

                    {/* Tabular Counts & Size */}
                    <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                      <div className="rounded-xl border border-line bg-card px-2 py-2">
                        <div className="font-mono text-sm font-extrabold text-sky-700 dark:text-sky-300">
                          {sess.photoCount}
                        </div>
                        <div className="text-[10px] font-medium text-muted">
                          Photos
                        </div>
                      </div>
                      <div className="rounded-xl border border-line bg-card px-2 py-2">
                        <div className="font-mono text-sm font-extrabold text-[#1C0D06] dark:text-[#C48A5A]">
                          {sess.videoCount}
                        </div>
                        <div className="text-[10px] font-medium text-muted">
                          Videos
                        </div>
                      </div>
                      <div className="rounded-xl border border-line bg-card px-2 py-2">
                        <div className="font-mono text-sm font-extrabold text-ink">
                          {fmtBytes(sess.totalBytes)}
                        </div>
                        <div className="text-[10px] font-medium text-muted">
                          Size
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Session Actions: View Gallery | Download | Drive */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBatch(sess.sessionNumber);
                        setSelectedKeys(new Set());
                        if (sess.photoCount === 0 && sess.videoCount > 0)
                          setTab("video");
                        else setTab("photo");
                        gallerySectionRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "nearest",
                        });
                      }}
                      className={cn(
                        "flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition",
                        isSelectedSession
                          ? "bg-brand text-white"
                          : "border border-line bg-card text-ink hover:bg-field"
                      )}
                    >
                      <Eye size={13} /> View Gallery
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBatchFiles(sessionFiles, sess.label)
                      }
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-line bg-card px-2.5 text-xs font-semibold text-ink hover:bg-field"
                      title={`Download all files in ${sess.label}`}
                    >
                      <Download size={13} /> Download
                    </button>
                    {driveUrlForSession && (
                      <a
                        href={driveUrlForSession}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-line bg-card px-2.5 text-xs font-semibold text-ink hover:bg-field"
                        title={`Open Google Drive folder for ${sess.label}`}
                      >
                        <FolderOpen size={13} className="text-[#6B4A3A]" />{" "}
                        Drive
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 3. COMPACT MULTI-SELECT & CONVERSION BAR ==================== */}
      <div
        ref={gallerySectionRef}
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-field/40 px-4 py-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <button
            type="button"
            onClick={
              allCurrentTabSelected ? handleDeselectAll : handleSelectAllCurrent
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-card px-2.5 font-semibold text-ink hover:bg-field"
          >
            {allCurrentTabSelected ? (
              <CheckSquare size={13} className="text-brand" />
            ) : (
              <Square size={13} />
            )}
            {allCurrentTabSelected ? "Deselect All" : "Select All"}
          </button>

          {selectedKeys.size > 0 && (
            <span className="font-bold text-brand">
              {selectedKeys.size} selected ({selectedPhotoItems.length} photos,{" "}
              {selectedVideoItems.length} videos)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={
              convertingPhotos ||
              (selectedPhotoItems.length === 0 && visiblePhotos.length === 0)
            }
            onClick={handleConvertSelectedPhotos}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-card px-3 font-semibold text-ink hover:bg-field disabled:opacity-40"
          >
            {convertingPhotos ? (
              <Loader2 size={13} className="animate-spin text-brand" />
            ) : (
              <Sparkles size={13} className="text-brand" />
            )}
            Convert Photos (
            {selectedPhotoItems.length > 0
              ? selectedPhotoItems.length
              : visiblePhotos.length}
            )
          </button>

          {visibleVideos.length > 0 && (
            <button
              type="button"
              disabled={
                convertingVideos ||
                (selectedVideoItems.length === 0 && visibleVideos.length === 0)
              }
              onClick={handleConvertSelectedVideos}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-card px-3 font-semibold text-ink hover:bg-field disabled:opacity-40"
            >
              {convertingVideos ? (
                <Loader2 size={13} className="animate-spin text-[#1C0D06]" />
              ) : (
                <Video size={13} className="text-[#1C0D06]" />
              )}
              Convert Videos (
              {selectedVideoItems.length > 0
                ? selectedVideoItems.length
                : visibleVideos.length}
              )
            </button>
          )}

          {convertedReadyItems.totalCount > 0 && (
            <button
              type="button"
              onClick={handleDownloadConvertedFiles}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 font-semibold text-emerald-800 hover:bg-[#E7D6C1]"
            >
              <Download size={13} />
              Download Low-Res ({convertedReadyItems.totalCount})
            </button>
          )}
        </div>
      </div>

      {isDemoLocal && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0 text-amber-600" />
            <span>
              <b>Demo Local Record:</b> Upload real files in{" "}
              <b>/crew/handover</b> or click <b>Sync from Google Drive</b> to
              load live Drive thumbnails.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadFiles(0)}
            className="rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
          >
            Sync Now
          </button>
        </div>
      )}

      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {err}
        </div>
      )}

      {/* Skeleton Loader (no layout jump) */}
      {loading && files.length === 0 && (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-2xl border border-line bg-card p-2.5 space-y-2.5"
            >
              <div className="aspect-square w-full animate-pulse rounded-xl bg-field" />
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-field" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-field" />
            </div>
          ))}
        </div>
      )}

      {/* ==================== TAB 1: PHOTO GRID (SQUARE THUMBNAILS, LAZY LOADING, HOVER OVERLAY) ==================== */}
      {tab === "photo" && !loading && (
        <div className="space-y-4">
          {visiblePhotos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line py-10 text-center text-xs text-muted">
              No photos found in{" "}
              {selectedBatch === "all"
                ? "this handover"
                : ordinalBatchLabel(selectedBatch)}
              .
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
              {visiblePhotos.map((f, idx) => {
                const canPreview = !!f.url && !brokenImgs[f.key];
                const isRejected = f.status === "rejected";
                const isApproved =
                  f.status === "approved" || h.photoStatus === "approved";
                const isSelected = selectedKeys.has(f.key);
                const lowResItem = convertedLowResMap[f.key];
                const batchNum = f.batchNumber ?? 1;

                return (
                  <div
                    key={f.key || `${f.fileName}-${idx}`}
                    className={cn(
                      "group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition duration-150 hover:shadow-sm",
                      isSelected
                        ? "border-2 border-brand ring-2 ring-brand/20"
                        : isRejected
                        ? "border-rose-300 bg-rose-50/20"
                        : isApproved
                        ? "border-[#E7D6C1]"
                        : "border-line"
                    )}
                  >
                    {/* Square Thumbnail with Lazy Loading & Hover Overlay */}
                    <div className="relative aspect-square w-full overflow-hidden bg-slate-900/5">
                      {/* Multi-Select Checkbox */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectKey(f.key);
                        }}
                        aria-label={isSelected ? "Deselect photo" : "Select photo"}
                        className={cn(
                          "absolute left-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-lg border shadow-xs transition",
                          isSelected
                            ? "border-brand bg-brand text-white"
                            : "border-white/80 bg-black/55 text-white hover:bg-black/80"
                        )}
                      >
                        {isSelected ? (
                          <CheckSquare size={14} />
                        ) : (
                          <Square size={14} />
                        )}
                      </button>

                      {/* Status Badges */}
                      <div className="absolute right-2 top-2 z-10 flex flex-wrap items-center justify-end gap-1">
                        <span className="rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          S0{batchNum}
                        </span>
                        {lowResItem && (
                          <span className="rounded-md bg-sky-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Low-Res
                          </span>
                        )}
                        {isRejected ? (
                          <span className="rounded-md bg-rose-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Rejected
                          </span>
                        ) : isApproved ? (
                          <span className="rounded-md bg-[#6B4A3A]/95 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Approved
                          </span>
                        ) : null}
                      </div>

                      {/* Image or Placeholder */}
                      <div
                        onClick={() => {
                          setZoom(1);
                          setLightboxIndex(idx);
                        }}
                        className="h-full w-full cursor-pointer"
                      >
                        {canPreview ? (
                          <img
                            src={f.url}
                            alt={f.fileName}
                            loading="lazy"
                            onError={() =>
                              setBrokenImgs((prev) => ({
                                ...prev,
                                [f.key]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-3 text-center text-xs text-muted">
                            <ImageIcon size={24} className="text-slate-400" />
                            <span className="font-semibold text-ink">
                              {f.key?.startsWith("local/")
                                ? "Demo Record"
                                : "RAW / High-Res"}
                            </span>
                            <span className="text-[10px]">
                              Click to open viewer
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Hover Overlay with View / Download */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoom(1);
                            setLightboxIndex(idx);
                          }}
                          className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-lg bg-white/95 px-2.5 text-xs font-bold text-slate-900 shadow-xs hover:bg-white"
                        >
                          <Eye size={13} /> View
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            downloadSingleFile(f);
                          }}
                          className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-bold text-white shadow-xs hover:opacity-95"
                        >
                          <Download size={13} /> Download
                        </button>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div className="flex flex-1 flex-col justify-between p-2.5 text-xs">
                      <div>
                        <div
                          className="truncate font-semibold text-ink"
                          title={f.fileName}
                        >
                          {f.fileName}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted tabular-nums">
                          <span>{fmtBytes(f.sizeBytes)}</span>
                          {f.uploadedAt && (
                            <span>{dShort(f.uploadedAt.slice(0, 10))}</span>
                          )}
                        </div>
                        {isRejected && f.rejectedReason && (
                          <div
                            className="mt-1 rounded bg-rose-100/80 px-1.5 py-1 text-[10px] text-rose-800 line-clamp-2"
                            title={f.rejectedReason}
                          >
                            Reason: {f.rejectedReason}
                          </div>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="mt-2 flex items-center justify-between border-t border-line pt-1.5">
                          {f.driveUrl ? (
                            <a
                              href={f.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                            >
                              <ExternalLink size={11} /> Drive
                            </a>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(f);
                                setRejectReason(f.rejectedReason ?? "");
                              }}
                              title="Reject photo with reason"
                              aria-label={`Reject ${f.fileName}`}
                              className="rounded p-1 text-amber-600 hover:bg-amber-50"
                            >
                              <XCircle size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(f)}
                              title="Delete photo from Google Drive"
                              aria-label={`Delete ${f.fileName}`}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* LIST VIEW FOR PHOTOS */
            <div className="overflow-x-auto rounded-2xl border border-line bg-card">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-line bg-field text-[11px] font-bold uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3.5 py-2.5">Select</th>
                    <th className="px-3.5 py-2.5">File Name</th>
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Version</th>
                    <th className="px-3.5 py-2.5">Conversion Status</th>
                    <th className="px-3.5 py-2.5">Shared Status</th>
                    <th className="px-3.5 py-2.5">Client Selection</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visiblePhotos.map((f, idx) => {
                    const isSelected = selectedKeys.has(f.key);
                    const lowResItem = convertedLowResMap[f.key];
                    const isImportant = !!lowResItem?.clientFavorite;
                    const isClientSelected = !!(
                      lowResItem?.clientSelected || isImportant
                    );
                    return (
                      <tr
                        key={f.key || `${f.fileName}-${idx}`}
                        className={cn(
                          "transition",
                          isSelected
                            ? "bg-brand-soft/20"
                            : "hover:bg-field/40"
                        )}
                      >
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleSelectKey(f.key)}
                            className="text-ink hover:text-brand"
                          >
                            {isSelected ? (
                              <CheckSquare size={16} className="text-brand" />
                            ) : (
                              <Square size={16} />
                            )}
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            {f.url && !brokenImgs[f.key] ? (
                              <img
                                src={f.url}
                                alt={f.fileName}
                                loading="lazy"
                                onClick={() => {
                                  setZoom(1);
                                  setLightboxIndex(idx);
                                }}
                                className="h-9 w-9 cursor-pointer rounded-lg border border-line object-cover"
                              />
                            ) : (
                              <div className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-field text-muted">
                                <ImageIcon size={15} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-bold text-ink">
                                {f.fileName}
                              </div>
                              <div className="text-[10px] text-muted tabular-nums">
                                {fmtBytes(f.sizeBytes)} · Session 0
                                {f.batchNumber ?? 1}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                            Photo
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                              Original
                            </span>
                            {lowResItem && (
                              <span className="rounded bg-[#E7D6C1] px-2 py-0.5 text-[10px] font-bold text-teal-800">
                                Low-Res
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          {lowResItem ? (
                            <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Converted
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {lowResItem?.approved ? (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                              Shared
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Not Shared
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {isClientSelected ? (
                              <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                Selected
                              </span>
                            ) : (
                              <span className="text-[11px] text-muted">—</span>
                            )}
                            {isImportant && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                ★ Important
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setZoom(1);
                                setLightboxIndex(idx);
                              }}
                              className="rounded-lg border border-line bg-field px-2.5 py-1 font-semibold text-ink hover:bg-card"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadSingleFile(f)}
                              className="rounded-lg bg-brand px-2.5 py-1 font-semibold text-white"
                            >
                              Download
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: VIDEO GALLERY (16:9 CARDS WITH DURATION CHIP & CLICK-TO-PLAY) ==================== */}
      {tab === "video" && !loading && (
        <div className="space-y-4">
          {visibleVideos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line py-10 text-center text-xs text-muted">
              No videos found in{" "}
              {selectedBatch === "all"
                ? "this handover"
                : ordinalBatchLabel(selectedBatch)}
              .
            </div>
          ) : (
            <div
              className={
                viewMode === "grid"
                  ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  : "space-y-3"
              }
            >
              {visibleVideos.map((f, idx) => {
                const isRejected = f.status === "rejected";
                const isApproved =
                  f.status === "approved" || h.videoStatus === "approved";
                const isSelected = selectedKeys.has(f.key);
                const isConvertedVideo = convertedVideoKeys.has(f.key);
                const batchNum = f.batchNumber ?? 1;

                return (
                  <div
                    key={f.key || `${f.fileName}-${idx}`}
                    className={cn(
                      "flex flex-col justify-between overflow-hidden rounded-2xl border bg-card transition duration-150 hover:shadow-sm",
                      isSelected
                        ? "border-2 border-brand ring-2 ring-brand/20"
                        : isRejected
                        ? "border-rose-300 bg-rose-50/20"
                        : isApproved
                        ? "border-[#E7D6C1]"
                        : "border-line"
                    )}
                  >
                    {/* 16:9 Click-to-Play Video Card (never autoloads video) */}
                    <div
                      onClick={() => setActiveVideo(f)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveVideo(f);
                        }
                      }}
                      className="group relative aspect-video w-full cursor-pointer overflow-hidden bg-slate-900 text-white"
                      title="Click to play video"
                    >
                      {/* Checkbox Top-Left */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectKey(f.key);
                        }}
                        aria-label={isSelected ? "Deselect video" : "Select video"}
                        className={cn(
                          "absolute left-3 top-3 z-20 flex h-7 w-7 items-center justify-center rounded-lg border shadow-xs transition",
                          isSelected
                            ? "border-brand bg-brand text-white"
                            : "border-white/70 bg-black/50 text-white hover:bg-black/80"
                        )}
                      >
                        {isSelected ? (
                          <CheckSquare size={14} />
                        ) : (
                          <Square size={14} />
                        )}
                      </button>

                      {/* Session & Status Chips Top-Right */}
                      <div className="absolute right-3 top-3 z-10 flex flex-wrap items-center gap-1">
                        <span className="rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          Session 0{batchNum}
                        </span>
                        {isConvertedVideo && (
                          <span className="rounded-md bg-sky-600/95 px-2 py-0.5 text-[10px] font-bold text-white">
                            720p Ready
                          </span>
                        )}
                        {isRejected ? (
                          <span className="rounded-md bg-rose-600/95 px-2 py-0.5 text-[10px] font-bold text-white">
                            Rejected
                          </span>
                        ) : isApproved ? (
                          <span className="rounded-md bg-[#6B4A3A]/95 px-2 py-0.5 text-[10px] font-bold text-white">
                            Approved
                          </span>
                        ) : null}
                      </div>

                      {/* Center Click-to-Play Button */}
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/30 backdrop-blur transition-transform duration-150 group-hover:scale-110 group-hover:bg-brand">
                          <Play size={20} className="ml-0.5 fill-current" />
                        </span>
                        <span className="text-[11px] font-semibold text-white/80">
                          Click to play video
                        </span>
                      </div>

                      {/* Duration Chip Bottom-Right */}
                      <div className="absolute bottom-2.5 right-3 flex items-center gap-1.5">
                        {f.durationSec ? (
                          <span className="rounded-md bg-black/80 px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
                            {fmtDuration(f.durationSec)}
                          </span>
                        ) : (
                          <span className="rounded-md bg-black/70 px-2 py-0.5 font-mono text-[10px] text-white/80">
                            RAW Clip
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Video Metadata & Controls */}
                    <div className="p-3.5 space-y-2.5 text-xs">
                      <div>
                        <div
                          className="truncate font-bold text-sm text-ink"
                          title={f.fileName}
                        >
                          {f.fileName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-muted tabular-nums">
                          <span>{fmtBytes(f.sizeBytes)}</span>
                          {f.durationSec ? (
                            <span>· {fmtDuration(f.durationSec)}</span>
                          ) : null}
                          {f.uploadReason ? (
                            <span>· {f.uploadReason}</span>
                          ) : null}
                        </div>
                        {isRejected && f.rejectedReason && (
                          <div className="mt-1.5 rounded-lg bg-rose-100/80 px-2 py-1 text-[11px] text-rose-800">
                            <b>Rejected:</b> {f.rejectedReason}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveVideo(f)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-ink px-2.5 font-semibold text-card hover:opacity-90"
                          >
                            <Play size={12} /> Play
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadSingleFile(f)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-2.5 font-semibold text-white hover:opacity-95"
                          >
                            <Download size={12} /> Download
                          </button>
                          {f.driveUrl && (
                            <a
                              href={f.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-card px-2 font-semibold text-ink hover:bg-field"
                            >
                              <ExternalLink size={12} /> Drive
                            </a>
                          )}
                        </div>

                        {isAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(f);
                                setRejectReason(f.rejectedReason ?? "");
                              }}
                              title="Reject video clip"
                              aria-label={`Reject ${f.fileName}`}
                              className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50"
                            >
                              <XCircle size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(f)}
                              title="Delete video clip"
                              aria-label={`Delete ${f.fileName}`}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 size={14} />
                            </button>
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

      {/* ==================== TAB 3: SCREENSHOTS / PROOF HISTORY ==================== */}
      {tab === "screenshot" && !loading && (
        <div className="space-y-3">
          {allProofs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line py-8 text-center text-xs text-muted">
              No proof screenshots uploaded yet.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {allProofs.map((sc) => (
                <div
                  key={sc.id}
                  className="flex items-start gap-3 rounded-2xl border border-line bg-field/40 p-3.5"
                >
                  {sc.url ? (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveProofUrl({
                          name: sc.fileName,
                          url: sc.url!,
                          downloadUrl: sc.downloadUrl,
                          driveUrl: sc.driveUrl,
                        })
                      }
                      className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-line bg-card"
                    >
                      <img
                        src={sc.url}
                        alt={sc.fileName}
                        loading="lazy"
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </button>
                  ) : (
                    <div className="grid h-20 w-20 shrink-0 place-items-center rounded-xl border border-line bg-card text-muted">
                      <FileCheck size={22} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-xs space-y-1 tabular-nums">
                    <div className="truncate font-semibold text-ink">
                      {sc.fileName}
                    </div>
                    {sc.declaredFiles || sc.declaredGb ? (
                      <div className="text-muted">
                        Declared:{" "}
                        <b className="text-ink">{sc.declaredFiles ?? 0} files</b>{" "}
                        · <b className="text-ink">{sc.declaredGb ?? 0} GB</b>
                      </div>
                    ) : null}
                    {sc.note && (
                      <div className="text-muted italic">
                        &ldquo;{sc.note}&rdquo;
                      </div>
                    )}
                    <div className="text-[11px] text-muted">
                      Uploaded {sc.uploadedAt ? ago(sc.uploadedAt) : "recently"}{" "}
                      {sc.uploadedBy ? `by ${sc.uploadedBy}` : ""}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {sc.url && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveProofUrl({
                              name: sc.fileName,
                              url: sc.url!,
                              downloadUrl: sc.downloadUrl,
                              driveUrl: sc.driveUrl,
                            })
                          }
                          className="font-semibold text-brand hover:underline"
                        >
                          Preview
                        </button>
                      )}
                      {(sc.downloadUrl || sc.url) && (
                        <a
                          href={sc.downloadUrl ?? sc.url}
                          download={sc.fileName}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-ink hover:underline"
                        >
                          Download
                        </a>
                      )}
                      {sc.driveUrl && (
                        <a
                          href={sc.driveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-muted hover:text-ink hover:underline"
                        >
                          Open in Drive
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: SOP AUDIT LOG TIMELINE ==================== */}
      {tab === "history" && (
        <HandoverAuditTimeline
          auditLog={h.auditLog ?? []}
          rejectionHistory={h.rejectionHistory ?? []}
        />
      )}

      {tab !== "screenshot" && tab !== "history" && files.length < total && (
        <button
          type="button"
          disabled={loading}
          onClick={() => loadFiles(files.length)}
          className="w-full rounded-xl border border-line bg-field py-2.5 text-xs font-semibold text-ink hover:bg-card disabled:opacity-50"
        >
          {loading
            ? "Loading more files…"
            : `Load more files (${files.length} of ${total})`}
        </button>
      )}

      {/* ==================== MODAL: EDIT / SET UPLOAD SESSION REASON (480PX) ==================== */}
      <Modal
        open={!!editingSessionReason}
        onClose={() => !savingReason && setEditingSessionReason(null)}
        title={
          editingSessionReason
            ? `Set Upload Reason — ${ordinalBatchLabel(
                editingSessionReason.sessionNumber
              )}`
            : "Set Upload Session Reason"
        }
        width={480}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingReason}
              onClick={() => setEditingSessionReason(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={savingReason || !editingSessionReason?.currentReason.trim()}
              onClick={handleSaveSessionReason}
            >
              {savingReason ? "Saving…" : "Save Upload Reason"}
            </Button>
          </>
        }
      >
        {editingSessionReason && (
          <div className="space-y-3">
            <p className="text-xs text-muted">
              Record why this upload session was submitted so Admin and Post-Production teams can track every upload batch independently:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {UPLOAD_REASON_PRESETS.map((preset) => {
                const active = editingSessionReason.currentReason === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setEditingSessionReason({
                        ...editingSessionReason,
                        currentReason: preset,
                      })
                    }
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-semibold transition",
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-field text-ink hover:bg-card"
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <Field label="Upload Session Reason" required>
              <Input
                autoFocus
                value={editingSessionReason.currentReason}
                onChange={(e) =>
                  setEditingSessionReason({
                    ...editingSessionReason,
                    currentReason: e.target.value,
                  })
                }
                placeholder="e.g. Missing Photos, Additional Photos, Re-edited Photos, Video Corrections…"
              />
            </Field>
          </div>
        )}
      </Modal>

      {/* ==================== FULL-SCREEN PHOTO LIGHTBOX WITH ZOOM & KEYBOARD ARROWS/ESC ==================== */}
      {currentLightboxPhoto && (
        <div
          tabIndex={0}
          role="dialog"
          aria-modal="true"
          aria-label={`Photo preview: ${currentLightboxPhoto.fileName}`}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setLightboxIndex(null);
            } else if (
              e.key === "ArrowLeft" &&
              lightboxIndex !== null &&
              lightboxIndex > 0
            ) {
              setZoom(1);
              setLightboxIndex(lightboxIndex - 1);
            } else if (
              e.key === "ArrowRight" &&
              lightboxIndex !== null &&
              lightboxIndex < visiblePhotos.length - 1
            ) {
              setZoom(1);
              setLightboxIndex(lightboxIndex + 1);
            }
          }}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white focus:outline-none"
        >
          {/* Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">
                {currentLightboxPhoto.fileName}
              </div>
              <div className="text-xs text-white/60 tabular-nums">
                Photo {(lightboxIndex ?? 0) + 1} of {visiblePhotos.length} ·{" "}
                {fmtBytes(currentLightboxPhoto.sizeBytes)} ·{" "}
                {ordinalBatchLabel(currentLightboxPhoto.batchNumber ?? 1)}
                {currentLightboxPhoto.uploadedBy
                  ? ` · Uploaded by ${currentLightboxPhoto.uploadedBy}`
                  : ""}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleSelectKey(currentLightboxPhoto.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold",
                  selectedKeys.has(currentLightboxPhoto.key)
                    ? "bg-brand text-white"
                    : "bg-white/15 text-white hover:bg-white/25"
                )}
              >
                {selectedKeys.has(currentLightboxPhoto.key) ? (
                  <CheckSquare size={14} />
                ) : (
                  <Square size={14} />
                )}
                {selectedKeys.has(currentLightboxPhoto.key)
                  ? "Selected"
                  : "Select Photo"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))
                }
                aria-label="Zoom out"
                className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
                title="Zoom Out"
              >
                <ZoomOut size={16} />
              </button>
              <span className="min-w-[48px] text-center font-mono text-xs tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))
                }
                aria-label="Zoom in"
                className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
                title="Zoom In"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                aria-label="Reset zoom"
                className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
                title="Reset Zoom"
              >
                <RotateCcw size={16} />
              </button>

              {(currentLightboxPhoto.downloadUrl ||
                currentLightboxPhoto.url) && (
                <a
                  href={
                    currentLightboxPhoto.downloadUrl ?? currentLightboxPhoto.url
                  }
                  download={currentLightboxPhoto.fileName}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/25"
                >
                  <Download size={14} /> Download Original
                </a>
              )}
              {currentLightboxPhoto.driveUrl && (
                <a
                  href={currentLightboxPhoto.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30"
                >
                  <ExternalLink size={14} /> Open in Drive
                </a>
              )}
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRejectTarget(currentLightboxPhoto);
                      setRejectReason(currentLightboxPhoto.rejectedReason ?? "");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30"
                  >
                    <XCircle size={14} /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(currentLightboxPhoto)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/30"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => setLightboxIndex(null)}
                aria-label="Close lightbox"
                className="ml-2 rounded-lg bg-white/10 p-2 hover:bg-white/20"
                title="Close (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Center Image Canvas with Next/Prev */}
          <div className="relative flex flex-1 items-center justify-center overflow-auto p-6">
            {lightboxIndex !== null && lightboxIndex > 0 && (
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setLightboxIndex(lightboxIndex - 1);
                }}
                aria-label="Previous photo"
                className="absolute left-4 z-10 rounded-full bg-white/15 p-3 text-white backdrop-blur hover:bg-white/30"
                title="Previous Photo (←)"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            {currentLightboxPhoto.url ? (
              <img
                src={currentLightboxPhoto.url}
                alt={currentLightboxPhoto.fileName}
                className={cn(
                  "max-h-[80vh] max-w-[88vw] rounded-lg object-contain shadow-2xl transition-transform duration-150",
                  zoom <= 0.5
                    ? "scale-50"
                    : zoom <= 0.75
                    ? "scale-75"
                    : zoom <= 1
                    ? "scale-100"
                    : zoom <= 1.25
                    ? "scale-125"
                    : zoom <= 1.5
                    ? "scale-150"
                    : zoom <= 2
                    ? "scale-[2]"
                    : zoom <= 2.5
                    ? "scale-[2.5]"
                    : "scale-[3]"
                )}
              />
            ) : (
              <div className="text-center text-sm text-white/70">
                Preview unavailable for this RAW format. Use Download Original or Open in Drive above.
              </div>
            )}

            {lightboxIndex !== null &&
              lightboxIndex < visiblePhotos.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setLightboxIndex(lightboxIndex + 1);
                  }}
                  aria-label="Next photo"
                  className="absolute right-4 z-10 rounded-full bg-white/15 p-3 text-white backdrop-blur hover:bg-white/30"
                  title="Next Photo (→)"
                >
                  <ChevronRight size={24} />
                </button>
              )}
          </div>
        </div>
      )}

      {/* ==================== BUILT-IN VIDEO PLAYER MODAL ==================== */}
      <Modal
        open={!!activeVideo}
        onClose={() => setActiveVideo(null)}
        title={
          activeVideo ? `Video Player — ${activeVideo.fileName}` : "Video Player"
        }
        width={760}
        footer={
          activeVideo ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted tabular-nums">
                Size: {fmtBytes(activeVideo.sizeBytes)}
                {activeVideo.durationSec
                  ? ` · Duration: ${fmtDuration(activeVideo.durationSec)}`
                  : ""}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(activeVideo.downloadUrl || activeVideo.url) && (
                  <a
                    href={activeVideo.downloadUrl ?? activeVideo.url}
                    download={activeVideo.fileName}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2 text-xs font-semibold text-ink hover:bg-field"
                  >
                    <Download size={14} /> Download Original
                  </a>
                )}
                {activeVideo.driveUrl && (
                  <a
                    href={activeVideo.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white hover:opacity-95"
                  >
                    <ExternalLink size={14} /> Open in Google Drive
                  </a>
                )}
                <Button variant="secondary" onClick={() => setActiveVideo(null)}>
                  Close
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {activeVideo && (
          <div className="space-y-3">
            {activeVideo.url ? (
              <div className="overflow-hidden rounded-2xl bg-black">
                <video
                  key={activeVideo.key}
                  src={activeVideo.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[65vh] w-full"
                />
              </div>
            ) : (
              <div className="rounded-xl bg-field p-6 text-center text-sm text-muted">
                Video stream URL is not available in offline demo mode.
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ==================== PROOF SCREENSHOT PREVIEW MODAL ==================== */}
      <Modal
        open={!!activeProofUrl}
        onClose={() => setActiveProofUrl(null)}
        title={activeProofUrl?.name ?? "Proof Screenshot"}
        width={680}
        footer={
          activeProofUrl ? (
            <>
              {(activeProofUrl.downloadUrl || activeProofUrl.url) && (
                <a
                  href={activeProofUrl.downloadUrl ?? activeProofUrl.url}
                  download={activeProofUrl.name}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-2 text-xs font-semibold text-ink"
                >
                  <Download size={14} /> Download Screenshot
                </a>
              )}
              {activeProofUrl.driveUrl && (
                <a
                  href={activeProofUrl.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white"
                >
                  <ExternalLink size={14} /> Open in Drive
                </a>
              )}
              <Button
                variant="secondary"
                onClick={() => setActiveProofUrl(null)}
              >
                Close
              </Button>
            </>
          ) : undefined
        }
      >
        {activeProofUrl && (
          <div className="flex justify-center overflow-hidden rounded-xl border border-line bg-slate-950 p-2">
            <img
              src={activeProofUrl.url}
              alt={activeProofUrl.name}
              className="max-h-[70vh] object-contain"
            />
          </div>
        )}
      </Modal>

      {/* ==================== MODAL: DELETE SOP CONFIRMATION (CENTERED 480PX) ==================== */}
      <Modal
        open={!!confirmDelete}
        onClose={() => !deleting && setConfirmDelete(null)}
        title="Delete File from Storage & CRM"
        width={480}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setConfirmDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleting}
              onClick={handleDeleteFile}
            >
              {deleting
                ? "Deleting from Google Drive…"
                : "Confirm Permanent Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <b>Studio Delete SOP Warning:</b> This action permanently deletes{" "}
            <b>{confirmDelete?.fileName}</b> ({fmtBytes(confirmDelete?.sizeBytes)}
            ) from Google Drive storage, updates project file counts &amp;
            storage usage, and records the deletion in the SOP Audit Log.
          </div>
          <p className="text-muted text-xs">
            Deletion will only complete once Google Drive confirms the file has been removed.
          </p>
        </div>
      </Modal>

      {/* ==================== MODAL: REJECT FILE WITH MANDATORY REASON (CENTERED 480PX) ==================== */}
      <Modal
        open={!!rejectTarget}
        onClose={() => !rejecting && setRejectTarget(null)}
        title={`Reject File — ${rejectTarget?.fileName ?? ""}`}
        width={480}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={rejecting}
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rejecting || !rejectReason.trim()}
              onClick={handleRejectFile}
            >
              {rejecting
                ? "Saving Rejection…"
                : "Reject File & Enable Re-Upload"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-muted">
            Rejecting this file keeps it in the submission history, notifies the Crew Member, and automatically restores re-upload permission for the{" "}
            <b>{rejectTarget?.type === "video" ? "Videos" : "Photos"}</b>{" "}
            category (even if all 3 attempts were used).
          </p>
          <Field label="Mandatory Rejection Reason" required>
            <Textarea
              autoFocus
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Corrupted file / out of focus / wrong event clip — please re-upload original."
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export function HandoverAuditTimeline({
  auditLog,
  rejectionHistory = [],
}: {
  auditLog: HandoverAuditEntry[];
  rejectionHistory?: Handover["rejectionHistory"];
}) {
  if (!auditLog.length && !(rejectionHistory?.length)) {
    return (
      <div className="rounded-xl border border-dashed border-line py-8 text-center text-xs text-muted">
        No SOP audit events recorded yet. Uploads, approvals, rejections, locks, and deletions will appear here chronologically.
      </div>
    );
  }

  return (
    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
      {auditLog.map((item) => {
        const isReject = item.action.includes("reject");
        const isApprove = item.action.includes("approve");
        const isDelete = item.action === "delete_file";
        const isLock = item.action === "finish_lock";
        const isUnlock = item.action === "admin_unlock" || item.action === "grant_attempts";
        return (
          <div
            key={item.id}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-3 text-xs",
              isReject
                ? "border-rose-200 bg-rose-50/50"
                : isApprove
                ? "border-[#E7D6C1] bg-[#FAF6F0]/40"
                : isDelete
                ? "border-amber-200 bg-amber-50/40"
                : "border-line bg-field/40"
            )}
          >
            <div
              className={cn(
                "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white",
                isReject
                  ? "bg-rose-600"
                  : isApprove
                  ? "bg-[#6B4A3A]"
                  : isDelete
                  ? "bg-amber-600"
                  : isLock
                  ? "bg-slate-800"
                  : isUnlock
                  ? "bg-[#6B4A3A]"
                  : "bg-sky-600"
              )}
            >
              {isReject ? (
                <XCircle size={14} />
              ) : isApprove ? (
                <CheckCircle2 size={14} />
              ) : isDelete ? (
                <Trash2 size={14} />
              ) : isLock ? (
                <Lock size={14} />
              ) : isUnlock ? (
                <Unlock size={14} />
              ) : (
                <Clock size={14} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-ink">
                  {item.actor}{" "}
                  <span className="ml-1 rounded-full border border-line bg-card px-2 py-0.5 text-[10px] font-medium uppercase text-muted">
                    {item.actorRole}
                  </span>
                  {item.category && (
                    <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-brand">
                      {item.category}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted tabular-nums">
                  {new Date(item.at).toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="mt-1 text-ink/90">{item.detail}</div>
              {item.reason && (
                <div className="mt-1 rounded-lg bg-rose-100/80 px-2.5 py-1 text-[11px] font-medium text-rose-900">
                  Reason: &ldquo;{item.reason}&rdquo;
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
