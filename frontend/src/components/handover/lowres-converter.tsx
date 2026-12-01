"use client";
import * as React from "react";
import {
  Sparkles, FolderOpen, ExternalLink, Download, CheckCircle2, AlertTriangle,
  RefreshCw, Sliders, Send, Copy, Eye, ZoomIn, ZoomOut, RotateCcw,
  ChevronLeft, ChevronRight, X, Search, Lock, Unlock, Calendar, Shield,
  Heart, Check, FileText, Image as ImageIcon, Loader2, Video, Star,
  CheckSquare, Square, ThumbsUp, Clock, FileDown
} from "lucide-react";
import { useStore } from "@/lib/store";
import { getToken, api } from "@/lib/api";
import { cn, dShort, ago } from "@/lib/format";
import {
  startLowResConversionApi,
  startLowResVideoConversionApi,
  getLowResGalleryDetailApi,
  retryFailedLowResConversionsApi,
  verifyLowResDriveLinkApi,
  updateLowResApprovalApi,
  sendGalleryToClientApi,
  adminManageClientSelectionApi,
  getClientSelectionReportApi,
  getHandoverFileUrls,
  type LowResGalleryDto,
  type LowResFileDto,
  type LowResSettings,
  type HandoverViewFile,
} from "@/lib/uploads";
import { Badge, Button, Card, Field, Input, Modal, Select, toast } from "@/components/ui";
import { fmtBytes } from "./media-viewer";

interface LowResConverterProps {
  projectId?: string;
  eventId?: string;
  handoverId?: string;
  compact?: boolean;
}

export function LowResConversionStudio({
  projectId: initialProjectId,
  eventId: initialEventId,
  handoverId,
  compact = false,
}: LowResConverterProps) {
  const s = useStore();
  const activeProjects = s.projects.filter((p) => p.state !== "archived");
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>(
    initialProjectId || activeProjects[0]?.id || "p1"
  );

  React.useEffect(() => {
    if (initialProjectId) setSelectedProjectId(initialProjectId);
  }, [initialProjectId]);

  const currentProject = s.projects.find((p) => p.id === selectedProjectId) ?? activeProjects[0];
  const projectHandovers = s.handovers.filter((h) => h.projectId === selectedProjectId);
  const currentHandover = handoverId
    ? s.handovers.find((h) => h.id === handoverId)
    : projectHandovers[0];
  const currentEvent =
    currentProject?.events.find((e) => e.id === (initialEventId || currentHandover?.eventId)) ??
    currentProject?.events[0];
  const currentMember = s.members.find((m) => m.id === currentHandover?.memberId);

  // Main Workspace View Mode:
  // 1) "select_originals" -> Checkbox select Original Photos & Videos to convert
  // 2) "lowres_gallery"   -> Checkbox select converted Low-Res Photos & Videos to send to Client
  // 3) "client_review"    -> Dedicated Client Review tab showing Client Selected & Important Photos + Videos
  const [workspaceMode, setWorkspaceMode] = React.useState<"select_originals" | "lowres_gallery" | "client_review">("lowres_gallery");

  // Original Crew Uploaded Files (for Checkbox conversion selection)
  const [originalCrewFiles, setOriginalCrewFiles] = React.useState<HandoverViewFile[]>([]);
  const [loadingOriginals, setLoadingOriginals] = React.useState<boolean>(false);
  const [checkedOriginalKeys, setCheckedOriginalKeys] = React.useState<Set<string>>(new Set());

  // Conversion Settings State
  const [showSettings, setShowSettings] = React.useState<boolean>(false);
  const [folderUrlInput, setFolderUrlInput] = React.useState<string>("");
  const [settings, setSettings] = React.useState<LowResSettings>({
    maxWidth: 1920,
    maxHeight: 1080,
    format: "jpeg",
    quality: 78,
    maintainAspectRatio: true,
    preserveOrientation: true,
    generateThumbnails: true,
    skipDuplicates: true,
  });

  // Gallery & Files State
  const [gallery, setGallery] = React.useState<LowResGalleryDto | null>(null);
  const [files, setFiles] = React.useState<LowResFileDto[]>([]);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [converting, setConverting] = React.useState<boolean>(false);
  const [convertingVideos, setConvertingVideos] = React.useState<boolean>(false);
  const [retrying, setRetrying] = React.useState<boolean>(false);
  const [openingDrive, setOpeningDrive] = React.useState<boolean>(false);

  // Checkbox selection on Converted Low-Res Files to send to Client
  const [checkedLowResIds, setCheckedLowResIds] = React.useState<Set<string>>(new Set());
  const [savingClientShare, setSavingClientShare] = React.useState<boolean>(false);

  // Gallery Filter & Lightbox State
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [filterTab, setFilterTab] = React.useState<
    "all" | "photos" | "videos" | "approved" | "selected" | "favorites" | "commented" | "pdf" | "failed"
  >("all");
  const [clientReviewFilter, setClientReviewFilter] = React.useState<
    "all_selected" | "important_photos" | "selected_videos" | "unselected"
  >("all_selected");
  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);
  const [zoom, setZoom] = React.useState<number>(1);
  const [managingClientAction, setManagingClientAction] = React.useState<boolean>(false);

  // Send to Client Modal State
  const [sendModalOpen, setSendModalOpen] = React.useState<boolean>(false);
  const [galleryEnabled, setGalleryEnabled] = React.useState<boolean>(true);
  const [galleryExpiry, setGalleryExpiry] = React.useState<string>("");
  const [galleryPassword, setGalleryPassword] = React.useState<string>("");
  const [allowDownload, setAllowDownload] = React.useState<boolean>(false);
  const [allowSelection, setAllowSelection] = React.useState<boolean>(true);
  const [shareAlbums, setShareAlbums] = React.useState<boolean>(true);
  const [sendingClient, setSendingClient] = React.useState<boolean>(false);
  const [generatedLink, setGeneratedLink] = React.useState<string>("");
  const [whatsappMsg, setWhatsappMsg] = React.useState<string>("");

  const ensureAuth = async () => {
    await api.ensureAdminSession().catch(() => false);
    if (!getToken()) throw new Error("Admin / Owner account-la login pannunga — appo dhaan indha action work aagum");
  };

  // Load Original Crew Files for Checkbox Selection
  const loadOriginalCrewFiles = React.useCallback(async () => {
    if (!currentHandover) return;
    setLoadingOriginals(true);
    try {
      await ensureAuth();
      const res = await getHandoverFileUrls(
        currentHandover.id,
        false,
        { offset: 0, limit: 250 },
        {
          projectId: selectedProjectId,
          eventId: currentEvent?.id,
          memberId: currentHandover.memberId,
          memberName: currentMember?.name,
          clientName: currentProject?.clientName,
          eventName: currentEvent?.name,
          eventDate: currentEvent?.date,
          fileKeys: (currentHandover.fileKeys ?? []).filter((k) => !k.startsWith("local/")),
        }
      );
      const valid = (res.files ?? []).filter(
        (f) => (f.type === "photo" || f.type === "video") && f.status !== "deleted"
      );
      setOriginalCrewFiles(valid);
      // Pre-check all originals by default if none checked yet
      setCheckedOriginalKeys((prev) => {
        if (prev.size > 0) return prev;
        return new Set(valid.map((f) => f.key));
      });
    } catch {
      const fallback = ((currentHandover.files ?? []) as HandoverViewFile[]).filter(
        (f) => (f.type === "photo" || f.type === "video") && f.status !== "deleted"
      );
      setOriginalCrewFiles(fallback);
      setCheckedOriginalKeys(new Set(fallback.map((f) => f.key)));
    } finally {
      setLoadingOriginals(false);
    }
  }, [currentHandover, selectedProjectId, currentEvent, currentMember?.name, currentProject?.clientName]);

  const loadGalleryForProject = React.useCallback(
    async (projId: string, silent = false) => {
      if (!projId) return;
      if (!silent) setLoading(true);
      try {
        await ensureAuth();
        const res = await getLowResGalleryDetailApi(projId);
        setGallery(res.gallery);
        setFiles(res.files);
        // Sync checkedLowResIds with approved files on initial load
        setCheckedLowResIds((prev) => {
          if (silent && prev.size > 0) return prev;
          return new Set(
            res.files.filter((f) => f.status === "completed" && f.approved).map((f) => f.id)
          );
        });
        if (res.gallery.settings) {
          setSettings((prev) => ({ ...prev, ...res.gallery.settings }));
        }
        setGalleryEnabled(res.gallery.galleryEnabled);
        setGalleryExpiry(res.gallery.galleryExpiry || "");
        setGalleryPassword(res.gallery.passwordPlain || "");
        setAllowDownload(res.gallery.allowDownload);
        setAllowSelection(res.gallery.allowSelection);
        setShareAlbums(res.gallery.shareAlbums !== false);
        if (res.gallery.clientToken && typeof window !== "undefined") {
          setGeneratedLink(`${window.location.origin}/client-gallery/${res.gallery.clientToken}`);
        }
      } catch {
        if (!silent) {
          setGallery(null);
          setFiles([]);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    void loadGalleryForProject(selectedProjectId);
    void loadOriginalCrewFiles();
  }, [selectedProjectId, loadGalleryForProject, loadOriginalCrewFiles]);

  // Poll conversion progress AND client selection updates every 3 seconds
  React.useEffect(() => {
    if (!selectedProjectId) return;
    const isConvertingNow =
      gallery?.status === "converting" ||
      gallery?.status === "scanning" ||
      gallery?.videoStatus === "converting";
    const timer = setInterval(
      () => {
        void loadGalleryForProject(selectedProjectId, true);
      },
      isConvertingNow ? 1500 : 4000
    );
    return () => clearInterval(timer);
  }, [gallery?.status, gallery?.videoStatus, selectedProjectId, loadGalleryForProject]);

  // Original Photo & Video lists
  const origPhotos = React.useMemo(
    () => originalCrewFiles.filter((f) => f.type === "photo"),
    [originalCrewFiles]
  );
  const origVideos = React.useMemo(
    () => originalCrewFiles.filter((f) => f.type === "video"),
    [originalCrewFiles]
  );
  const checkedOrigPhotos = React.useMemo(
    () => origPhotos.filter((f) => checkedOriginalKeys.has(f.key)),
    [origPhotos, checkedOriginalKeys]
  );
  const checkedOrigVideos = React.useMemo(
    () => origVideos.filter((f) => checkedOriginalKeys.has(f.key)),
    [origVideos, checkedOriginalKeys]
  );

  const toggleOriginalCheckbox = (key: string) => {
    setCheckedOriginalKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Convert Checked Photos to Low-Resolution
  const handleStartConversion = async (onlyChecked = false) => {
    if (!selectedProjectId) {
      toast("Please select a project first", "bad");
      return;
    }
    setConverting(true);
    try {
      await ensureAuth();
      const targetKeys = onlyChecked
        ? checkedOrigPhotos.map((f) => f.key).filter((k) => k && !k.startsWith("local/"))
        : projectHandovers
            .flatMap((h) => [
              ...(h.fileKeys ?? []),
              ...(h.files ?? [])
                .filter((f) => f.type === "photo" && f.status !== "deleted")
                .map((f) => f.key),
            ])
            .filter((k) => k && !k.startsWith("local/"));

      const res = await startLowResConversionApi({
        projectId: selectedProjectId,
        eventId: currentEvent?.id,
        functionId: currentEvent?.id,
        functionName: currentEvent?.name || "Reception",
        handoverId: currentHandover?.id,
        folderIdOrUrl:
          folderUrlInput.trim() ||
          currentHandover?.driveFolderUrl ||
          currentHandover?.link ||
          undefined,
        clientName: currentProject?.clientName || "Karthik & Revathi",
        projectName: currentProject
          ? `${currentProject.clientName}${currentEvent?.name ? ` — ${currentEvent.name}` : ""}`
          : "Karthik & Revathi — Reception",
        eventName: currentEvent?.name || "Reception",
        eventDate: currentEvent?.date || "",
        memberName: currentMember?.name || "Karthik Raja",
        fileKeys: targetKeys,
        selectedOnly: onlyChecked && targetKeys.length > 0,
        useFunctionFolders: true,
        settings,
      });

      setGallery(res.gallery);
      setFiles(res.files);
      setCheckedLowResIds(
        new Set(res.files.filter((f) => f.status === "completed" && f.approved).map((f) => f.id))
      );
      if (res.gallery.clientToken && typeof window !== "undefined") {
        setGeneratedLink(`${window.location.origin}/client-gallery/${res.gallery.clientToken}`);
      }
      setWorkspaceMode("lowres_gallery");
      toast(
        `Low-Resolution photo conversion started! Select converted files with checkboxes (☑) to send to Client.`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start photo conversion", "bad");
    } finally {
      setConverting(false);
    }
  };

  // Convert Checked Videos to Low-Resolution
  const handleStartVideoConversion = async (onlyChecked = false) => {
    if (!selectedProjectId) {
      toast("Please select a project first", "bad");
      return;
    }
    setConvertingVideos(true);
    try {
      await ensureAuth();
      const targetVideoKeys = onlyChecked
        ? checkedOrigVideos.map((f) => f.key).filter((k) => k && !k.startsWith("local/"))
        : origVideos.map((f) => f.key).filter((k) => k && !k.startsWith("local/"));

      const res = await startLowResVideoConversionApi({
        projectId: selectedProjectId,
        eventId: currentEvent?.id,
        functionId: currentEvent?.id,
        functionName: currentEvent?.name || "Reception",
        handoverId: currentHandover?.id,
        folderIdOrUrl:
          folderUrlInput.trim() ||
          currentHandover?.driveFolderUrl ||
          currentHandover?.link ||
          undefined,
        clientName: currentProject?.clientName || "Karthik & Revathi",
        projectName: currentProject
          ? `${currentProject.clientName}${currentEvent?.name ? ` — ${currentEvent.name}` : ""}`
          : "Karthik & Revathi — Reception",
        eventName: currentEvent?.name || "Reception",
        eventDate: currentEvent?.date || "",
        memberName: currentMember?.name || "Karthik Raja",
        fileKeys: targetVideoKeys,
        selectedOnly: onlyChecked && targetVideoKeys.length > 0,
      });

      setGallery(res.gallery);
      setFiles(res.files);
      setCheckedLowResIds(
        new Set(res.files.filter((f) => f.status === "completed" && f.approved).map((f) => f.id))
      );
      setWorkspaceMode("lowres_gallery");
      toast("Low-Resolution video conversion started! Saved to Videos/Low-Resolution.", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start video conversion", "bad");
    } finally {
      setConvertingVideos(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!gallery) return;
    setRetrying(true);
    try {
      await ensureAuth();
      const res = await retryFailedLowResConversionsApi(gallery.id);
      setGallery(res.gallery);
      setFiles(res.files);
      toast("Retrying failed conversions in background...", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to retry conversions", "bad");
    } finally {
      setRetrying(false);
    }
  };

  const handleOpenInGoogleDrive = async (
    folder: "lowres" | "original" | "photos_lowres" | "videos_lowres" = "lowres"
  ) => {
    if (!gallery) return;
    setOpeningDrive(true);
    try {
      await ensureAuth();
      const verified = await verifyLowResDriveLinkApi(gallery.id, folder);
      window.open(verified.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      const fallbackUrl =
        folder === "original" ? gallery.originalFolderUrl : gallery.lowresFolderUrl;
      if (fallbackUrl) {
        window.open(fallbackUrl, "_blank", "noopener,noreferrer");
      } else {
        toast(e instanceof Error ? e.message : "Could not verify Google Drive folder", "bad");
      }
    } finally {
      setOpeningDrive(false);
    }
  };

  // Toggle individual Low-Res checkbox for Client Sharing
  const handleToggleLowResCheckbox = async (file: LowResFileDto) => {
    if (!gallery) return;
    const nextApproved = !checkedLowResIds.has(file.id);
    setCheckedLowResIds((prev) => {
      const next = new Set(prev);
      if (nextApproved) next.add(file.id);
      else next.delete(file.id);
      return next;
    });
    setFiles((prev) =>
      prev.map((f) => (f.id === file.id ? { ...f, approved: nextApproved } : f))
    );
    try {
      await updateLowResApprovalApi(gallery.id, [file.id], nextApproved);
    } catch {
      // revert if needed
    }
  };

  // Bulk select/deselect Low-Res Photos & Videos for Client
  const handleBulkSetClientShare = async (targetIds: string[], approve: boolean) => {
    if (!gallery || targetIds.length === 0) return;
    setSavingClientShare(true);
    try {
      const res = await updateLowResApprovalApi(gallery.id, targetIds, approve);
      setGallery(res.gallery);
      setFiles(res.files);
      setCheckedLowResIds(
        new Set(res.files.filter((f) => f.status === "completed" && f.approved).map((f) => f.id))
      );
      toast(
        approve
          ? `☑ Checked ${targetIds.length} Low-Res file(s) to send to Client!`
          : `Unchecked ${targetIds.length} file(s) from Client Gallery.`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update client share selection", "bad");
    } finally {
      setSavingClientShare(false);
    }
  };

  const handleDownloadLowResFile = (f: LowResFileDto) => {
    const href = f.downloadUrl || f.previewUrl;
    if (!href) {
      toast("Low-resolution file URL not ready yet", "bad");
      return;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = f.convertedFileName || f.originalFileName || "lowres-file";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadBatchLowRes = (items: LowResFileDto[], label: string) => {
    const ready = items.filter((f) => f.status === "completed" && (f.downloadUrl || f.previewUrl));
    if (ready.length === 0) {
      toast(`No ${label} ready to download`, "info");
      return;
    }
    toast(`Downloading ${ready.length} ${label}...`, "ok");
    ready.forEach((f, idx) => {
      setTimeout(() => handleDownloadLowResFile(f), idx * 350);
    });
  };

  // Save checked Low-Res files & Send Gallery to Client
  const handleSaveAndSendToClient = async (sendWhatsAppNow = false) => {
    if (!gallery) return;
    const approvedIds = Array.from(checkedLowResIds);
    if (approvedIds.length === 0 && !shareAlbums) {
      toast("Please check (☑) at least 1 Low-Resolution photo, video, or Album design to send to the client.", "bad");
      return;
    }
    setSendingClient(true);
    try {
      await ensureAuth();
      const res = await sendGalleryToClientApi(gallery.id, {
        galleryEnabled,
        galleryExpiry: galleryExpiry.trim() || null,
        password: galleryPassword.trim() || null,
        allowDownload,
        allowSelection,
        shareAlbums,
        approvedFileIds: approvedIds,
        sendWhatsAppNow,
      });
      setGallery(res.gallery);
      setFiles(res.files);
      setCheckedLowResIds(
        new Set(res.files.filter((f) => f.status === "completed" && f.approved).map((f) => f.id))
      );
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const clientUrl = res.gallery.clientToken
        ? `${origin}/client-gallery/${res.gallery.clientToken}`
        : res.link;
      setGeneratedLink(clientUrl);
      setWhatsappMsg(res.whatsappText);

      if (sendWhatsAppNow) {
        const phone = (currentProject?.clientPhone || res.clientPhone || "").replace(/\D/g, "");
        if (currentProject?.clientPhone) {
          s.sendWhatsApp({
            projectId: currentProject.id,
            to: currentProject.clientPhone,
            toName: currentProject.clientName,
            template: "review_ready",
            text: res.whatsappText.replace(res.link, clientUrl),
          });
        }
        if (phone) {
          const waDigits = phone.length === 10 ? `91${phone}` : phone;
          window.open(
            `https://wa.me/${waDigits}?text=${encodeURIComponent(
              res.whatsappText.replace(res.link, clientUrl)
            )}`,
            "_blank",
            "noopener,noreferrer"
          );
        }
        toast(
          `Sent ${approvedIds.length} checked Low-Resolution file(s) to ${res.gallery.clientName}!`,
          "ok"
        );
      } else {
        await navigator.clipboard?.writeText(clientUrl).catch(() => {});
        toast(
          `Saved ${approvedIds.length} checked file(s) for Client & copied gallery link!`,
          "ok"
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to send Client Gallery", "bad");
    } finally {
      setSendingClient(false);
    }
  };

  // Admin Client Selection Actions (Approve Selection / Unlock Gallery / Export CSV)
  const handleAdminSelectionAction = async (
    action: "unlock" | "lock" | "approve_selection" | "request_changes"
  ) => {
    if (!gallery) return;
    setManagingClientAction(true);
    try {
      await ensureAuth();
      const res = await adminManageClientSelectionApi(gallery.id, { action });
      setGallery(res.gallery);
      setFiles(res.files);
      toast(
        action === "unlock"
          ? "Gallery unlocked! Client can now modify their photo & video selection."
          : action === "approve_selection"
          ? "Client selection approved for Post-Production!"
          : "Updated client selection status.",
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Action failed", "bad");
    } finally {
      setManagingClientAction(false);
    }
  };

  const handleExportClientSelectionCsv = async () => {
    if (!gallery) return;
    try {
      await ensureAuth();
      const rep = await getClientSelectionReportApi(gallery.id);
      const blob = new Blob([rep.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(gallery.projectName || "Project").replace(/[^a-zA-Z0-9_-]+/g, "_")}_Client_Selection.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast("Exported Client Selected Photos & Videos CSV!", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not export CSV", "bad");
    }
  };

  // Derived metrics & lists
  const completedFiles = files.filter((f) => f.status === "completed");
  const completedPhotos = completedFiles.filter((f) => f.mediaType !== "video" && f.sourceType !== "video");
  const completedVideos = completedFiles.filter((f) => f.mediaType === "video" || f.sourceType === "video");
  const approvedCount = completedFiles.filter((f) => checkedLowResIds.has(f.id) || f.approved).length;
  const approvedPhotosCount = completedPhotos.filter((f) => checkedLowResIds.has(f.id)).length;
  const approvedVideosCount = completedVideos.filter((f) => checkedLowResIds.has(f.id)).length;

  // Client Selection & Review counts
  const clientSelectedAll = completedFiles.filter((f) => f.clientSelected || f.clientFavorite);
  const clientSelectedPhotos = completedPhotos.filter((f) => f.clientSelected || f.clientFavorite);
  const clientImportantPhotos = completedPhotos.filter((f) => f.clientFavorite);
  const clientSelectedVideos = completedVideos.filter(
    (f) =>
      f.clientSelected ||
      f.clientFavorite ||
      f.videoReviewStatus === "approved" ||
      f.videoReviewStatus === "correction_requested" ||
      (f.videoComments && f.videoComments.length > 0)
  );
  const clientUnselectedFiles = completedFiles.filter(
    (f) => f.approved && !f.clientSelected && !f.clientFavorite
  );

  const isClientFinished = !!(
    gallery?.galleryLocked ||
    gallery?.submittedAt ||
    gallery?.clientAccessStatus === "submitted"
  );
  const hasClientActivity =
    isClientFinished || clientSelectedAll.length > 0 || clientSelectedVideos.length > 0;

  const pdfPagesCount = files.filter((f) => f.sourceType === "pdf_page").length;
  const failedCount = files.filter((f) => f.status === "failed").length;

  const filteredFiles = files.filter((f) => {
    const isVid = f.mediaType === "video" || f.sourceType === "video";
    if (filterTab === "photos" && isVid) return false;
    if (filterTab === "videos" && !isVid) return false;
    if (filterTab === "approved" && !checkedLowResIds.has(f.id)) return false;
    if (filterTab === "selected" && !f.clientSelected) return false;
    if (filterTab === "favorites" && !f.clientFavorite) return false;
    if (filterTab === "commented" && !(f.clientComment || (f.videoComments?.length ?? 0) > 0)) return false;
    if (filterTab === "pdf" && f.sourceType !== "pdf_page") return false;
    if (filterTab === "failed" && f.status !== "failed") return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName =
        f.originalFileName.toLowerCase().includes(q) ||
        (f.convertedFileName ?? "").toLowerCase().includes(q);
      if (!matchName) return false;
    }
    return true;
  });

  // Keyboard navigation for Full-Screen Lightbox
  React.useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      else if (e.key === "ArrowRight") {
        setZoom(1);
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % Math.max(1, filteredFiles.length)
        );
      } else if (e.key === "ArrowLeft") {
        setZoom(1);
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + Math.max(1, filteredFiles.length)) % Math.max(1, filteredFiles.length)
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, filteredFiles.length]);

  const activeLightboxFile =
    lightboxIndex !== null && filteredFiles[lightboxIndex] ? filteredFiles[lightboxIndex] : null;

  return (
    <div className="space-y-5">
      {/* ==================== PROMINENT ADMIN NOTIFICATION: CLIENT SELECTION FINISHED / IN PROGRESS ==================== */}
      {gallery && hasClientActivity && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-5 shadow-[0_18px_42px_-16px_rgba(28,13,6,0.14)] transition",
            isClientFinished
              ? "bg-gradient-to-br from-[rgb(var(--t-600))] via-[rgb(var(--brand))] to-[rgb(var(--t-800))] text-white"
              : "border border-line bg-card text-ink"
          )}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm",
                isClientFinished
                  ? "bg-white/15 text-white backdrop-blur-md"
                  : "bg-brand-soft text-brand"
              )}
            >
              <CheckCircle2 size={22} />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("text-sm font-extrabold tracking-tight", isClientFinished ? "text-white" : "text-ink")}>
                  {isClientFinished
                    ? `✓ Client Selection Finished & Submitted by ${gallery.clientName}!`
                    : `Client Selection in Progress (${gallery.clientName})`}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold",
                    isClientFinished
                      ? "bg-white text-[rgb(var(--t-800))]"
                      : "bg-[#FAF6F0] text-[#B4690E]"
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", isClientFinished ? "bg-[#C48A5A]" : "bg-amber-500")} />
                  {isClientFinished ? "FINISHED & LOCKED" : "LIVE SELECTION"}
                </span>
                {gallery.adminReviewStatus === "approved" && (
                  <span className="rounded-full bg-[#C48A5A]/25 px-3 py-0.5 text-[11px] font-bold text-white">
                    Admin Approved
                  </span>
                )}
              </div>
              <div className={cn("flex flex-wrap items-center gap-3 text-xs", isClientFinished ? "text-white/85" : "text-muted")}>
                <span>
                  Selected Photos: <b className={isClientFinished ? "text-white" : "text-brand"}>{clientSelectedPhotos.length}</b>
                </span>
                <span>•</span>
                <span>
                  ★ Important Photos: <b className={isClientFinished ? "text-amber-200" : "text-amber-700"}>{clientImportantPhotos.length}</b>
                </span>
                <span>•</span>
                <span>
                  Selected / Reviewed Videos:{" "}
                  <b className={isClientFinished ? "text-white" : "text-ink"}>{clientSelectedVideos.length}</b>
                </span>
                {gallery.submittedAt && (
                  <>
                    <span>•</span>
                    <span>
                      Submitted: <b className={isClientFinished ? "text-white" : "text-ink"}>{dShort(gallery.submittedAt)}</b> (
                      {ago(gallery.submittedAt)})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWorkspaceMode("client_review")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold transition",
                isClientFinished
                  ? "bg-white text-[#1C0D06] shadow-sm hover:bg-white/95"
                  : "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.5)] hover:opacity-95"
              )}
            >
              <Eye size={14} /> Open Client Review ({clientSelectedPhotos.length} Photos ·{" "}
              {clientSelectedVideos.length} Videos)
            </button>
            {isClientFinished && (
              <button
                type="button"
                disabled={managingClientAction}
                onClick={() => void handleAdminSelectionAction("unlock")}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md hover:bg-white/25"
              >
                <Unlock size={13} /> Unlock for Client
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportClientSelectionCsv()}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition",
                isClientFinished
                  ? "border border-white/25 bg-white/10 text-white hover:bg-white/20"
                  : "border border-line bg-field text-ink hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
              )}
            >
              <FileDown size={13} /> Export CSV
            </button>
          </div>
        </div>
      )}

      {/* ==================== HEADER & 3-STEP WORKFLOW BAR ==================== */}
      <div className="overflow-hidden rounded-[32px] border border-line bg-card shadow-[0_24px_64px_-16px_rgba(28,13,6,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-field/60 px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)]">
              <Sparkles size={19} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-base font-extrabold tracking-tight text-ink">
                  Studio SOP Tools — Checkbox Low-Res Conversion, Client Send &amp; Client Review
                </h3>
                {gallery && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold",
                      gallery.status === "completed"
                        ? "bg-[#FAF6F0] text-[#6B4A3A] border border-[#E7D6C1]"
                        : gallery.status === "converting"
                        ? "bg-brand-soft text-brand border border-brand/30"
                        : "bg-card text-muted border border-line"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        gallery.status === "completed"
                          ? "bg-[#C48A5A]"
                          : gallery.status === "converting"
                          ? "bg-brand"
                          : "bg-slate-400"
                      )}
                    />
                    {gallery.status === "converting"
                      ? `Converting (${gallery.progressPct}%)`
                      : gallery.status.toUpperCase()}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted">
                1. Check (<b className="text-ink">☑</b>) Photos &amp; Videos to Convert to Low-Res → 2. Check (
                <b className="text-ink">☑</b>) Low-Res files &amp; Albums to Send to Client → 3. Review Client Selected &amp;
                Important Photos/Videos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!initialProjectId && (
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="h-10 min-w-[220px] rounded-full border border-line bg-card px-4 text-xs font-bold text-ink outline-none transition focus:border-brand"
              >
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.clientName} ({p.number})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
            >
              <Sliders size={14} /> {showSettings ? "Hide Settings" : "Settings"}
            </button>
            <button
              type="button"
              disabled={converting || gallery?.status === "converting"}
              onClick={() => void handleStartConversion(false)}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)] transition hover:opacity-95 disabled:opacity-60"
            >
              {converting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Converting Photos...
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Convert Photos to Low-Res
                </>
              )}
            </button>
            <button
              type="button"
              disabled={convertingVideos}
              onClick={() => void handleStartVideoConversion(false)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1C0D06] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#2C180E] disabled:opacity-60"
            >
              {convertingVideos ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Converting Videos...
                </>
              ) : (
                <>
                  <Video size={14} /> Convert Videos to Low-Res
                </>
              )}
            </button>
            {gallery && (completedFiles.length > 0 || s.albumTemplates.some((t) => t.active)) && (
              <button
                type="button"
                onClick={() => {
                  if (gallery.clientToken && typeof window !== "undefined") {
                    setGeneratedLink(`${window.location.origin}/client-gallery/${gallery.clientToken}`);
                  }
                  setSendModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.5)] transition hover:opacity-95"
              >
                <Send size={14} /> Send Checked ({approvedCount}) to Client
              </button>
            )}
          </div>
        </div>

        {/* 3-Step Mode Switcher Tabs — Dark Obsidian Capsule */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-card px-6 py-3.5">
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-[22px] bg-[#1C0D06] p-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => setWorkspaceMode("select_originals")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition",
                workspaceMode === "select_originals"
                  ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_8px_18px_-4px_rgb(var(--brand)/0.55)]"
                  : "text-[#6E5340] hover:bg-white/5 hover:text-white"
              )}
            >
              <CheckSquare size={14} />
              1. Checkbox Select Originals to Convert ({origPhotos.length} Photos · {origVideos.length} Videos)
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceMode("lowres_gallery")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition",
                workspaceMode === "lowres_gallery"
                  ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_8px_18px_-4px_rgb(var(--brand)/0.55)]"
                  : "text-[#6E5340] hover:bg-white/5 hover:text-white"
              )}
            >
              <Send size={14} />
              2. Low-Res Gallery &amp; Checkbox Send to Client ({approvedCount}/{completedFiles.length} Checked)
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceMode("client_review")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition",
                workspaceMode === "client_review"
                  ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_8px_18px_-4px_rgb(var(--brand)/0.55)]"
                  : "text-[#6E5340] hover:bg-white/5 hover:text-white"
              )}
            >
              <Star size={14} className={clientSelectedAll.length > 0 ? "text-amber-400 fill-current" : ""} />
              3. Client Review — Selected Photos &amp; Videos ({clientSelectedPhotos.length} Photos ·{" "}
              {clientSelectedVideos.length} Videos)
              {isClientFinished && (
                <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[rgb(var(--t-800))]">
                  FINISHED
                </span>
              )}
            </button>
          </div>

          {gallery?.clientToken && (
            <a
              href={`/client-gallery/${gallery.clientToken}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-4 py-2 text-xs font-bold text-brand transition hover:bg-brand hover:text-white"
            >
              <ExternalLink size={13} /> Open Client Website Gallery
            </a>
          )}
        </div>

        {/* Optional Conversion Settings Drawer */}
        {showSettings && (
          <div className="border-t border-line bg-field/60 px-6 py-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted">Max Width (px)</label>
                <Input
                  type="number"
                  min={320}
                  max={6000}
                  value={settings.maxWidth}
                  onChange={(e) =>
                    setSettings({ ...settings, maxWidth: Math.max(320, Number(e.target.value) || 1920) })
                  }
                  className="h-9 rounded-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted">Max Height (px)</label>
                <Input
                  type="number"
                  min={320}
                  max={6000}
                  value={settings.maxHeight}
                  onChange={(e) =>
                    setSettings({ ...settings, maxHeight: Math.max(320, Number(e.target.value) || 1080) })
                  }
                  className="h-9 rounded-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted">Output Format</label>
                <Select
                  value={settings.format}
                  onChange={(e) =>
                    setSettings({ ...settings, format: e.target.value as "jpeg" | "webp" })
                  }
                  className="h-9 rounded-full text-xs"
                >
                  <option value="jpeg">JPEG (.jpg)</option>
                  <option value="webp">WebP (.webp)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted">
                  Quality ({settings.quality}%)
                </label>
                <Input
                  type="number"
                  min={30}
                  max={95}
                  value={settings.quality}
                  onChange={(e) =>
                    setSettings({ ...settings, quality: Number(e.target.value) || 78 })
                  }
                  className="h-9 rounded-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted">
                  Original Drive Folder Link (Optional)
                </label>
                <Input
                  value={folderUrlInput}
                  onChange={(e) => setFolderUrlInput(e.target.value)}
                  placeholder="Auto-detected from Crew Handover"
                  className="h-9 rounded-full text-xs"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== MODE 1: CHECKBOX SELECT ORIGINAL PHOTOS & VIDEOS TO CONVERT ==================== */}
      {workspaceMode === "select_originals" && (
        <div className="rounded-[32px] border border-line bg-card p-6 space-y-5 shadow-[0_24px_64px_-16px_rgba(28,13,6,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h4 className="text-sm font-extrabold text-ink flex items-center gap-2">
                <CheckSquare size={16} className="text-brand" />
                Step 1: Check (☑) Original Photos &amp; Videos to Convert to Low Resolution
              </h4>
              <p className="mt-0.5 text-xs text-muted">
                Select specific photos and videos using checkboxes below, then click{" "}
                <b className="text-ink">Convert Checked Photos</b> or <b className="text-ink">Convert Checked Videos</b>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCheckedOriginalKeys(new Set(originalCrewFiles.map((f) => f.key)))
                }
                className="rounded-full border border-line bg-field px-3.5 py-2 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
              >
                ☑ Select All ({originalCrewFiles.length})
              </button>
              <button
                type="button"
                onClick={() => setCheckedOriginalKeys(new Set())}
                className="rounded-full border border-line bg-card px-3.5 py-2 text-xs font-bold text-muted transition hover:text-ink"
              >
                ☐ Deselect All
              </button>
              <button
                type="button"
                disabled={converting || checkedOrigPhotos.length === 0}
                onClick={() => void handleStartConversion(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)] transition hover:opacity-95 disabled:opacity-50"
              >
                <Sparkles size={14} /> Convert Checked Photos ({checkedOrigPhotos.length})
              </button>
              <button
                type="button"
                disabled={convertingVideos || checkedOrigVideos.length === 0}
                onClick={() => void handleStartVideoConversion(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1C0D06] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#2C180E] disabled:opacity-50"
              >
                <Video size={14} /> Convert Checked Videos ({checkedOrigVideos.length})
              </button>
            </div>
          </div>

          {loadingOriginals ? (
            <div className="py-12 text-center text-xs font-medium text-muted">Loading original crew files...</div>
          ) : originalCrewFiles.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-line bg-field/60 py-12 text-center text-xs text-muted">
              No crew files found in this handover yet. Click <b className="text-ink">Convert Photos to Low-Res</b> above to scan the Google Drive folder directly.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {originalCrewFiles.map((f) => {
                const isChecked = checkedOriginalKeys.has(f.key);
                const alreadyConverted = files.some(
                  (lf) => lf.originalFileId === f.key && lf.status === "completed"
                );
                return (
                  <div
                    key={f.key}
                    onClick={() => toggleOriginalCheckbox(f.key)}
                    className={cn(
                      "cursor-pointer overflow-hidden rounded-[22px] border bg-card transition hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-14px_rgba(28,13,6,0.14)]",
                      isChecked
                        ? "border-2 border-brand ring-4 ring-brand/12"
                        : "border-line opacity-80"
                    )}
                  >
                    <div className="relative aspect-[4/3] w-full bg-field">
                      {f.type === "photo" && f.url ? (
                        <img
                          src={f.url}
                          alt={f.fileName}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center bg-[#1C0D06] text-white">
                          <Video size={24} className="text-[rgb(var(--t-400))]" />
                          <span className="mt-1 text-[10px] font-bold tracking-wider">VIDEO</span>
                        </div>
                      )}
                      <div className="absolute left-2.5 top-2.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm",
                            isChecked
                              ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white"
                              : "bg-white/95 text-[#1C0D06]"
                          )}
                        >
                          {isChecked ? <CheckSquare size={12} /> : <Square size={12} />}
                          {isChecked ? "Checked" : "Select"}
                        </span>
                      </div>
                      {alreadyConverted && (
                        <span className="absolute right-2.5 top-2.5 rounded-full bg-[#1C0D06]/90 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                          ✓ Low-Res Ready
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <div className="truncate text-xs font-bold text-ink">{f.fileName}</div>
                      <div className="mt-0.5 text-[10px] font-medium text-muted uppercase">
                        {f.type} · {fmtBytes(f.sizeBytes)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODE 2: LOW-RES GALLERY & CHECKBOX SELECTION TO SEND TO CLIENT ==================== */}
      {workspaceMode === "lowres_gallery" && (
        <div className="rounded-[32px] border border-line bg-card p-6 space-y-5 shadow-[0_24px_64px_-16px_rgba(28,13,6,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h4 className="text-sm font-extrabold text-ink flex items-center gap-2">
                <ImageIcon size={16} className="text-brand" />
                Step 2: Check (☑) Low-Resolution Photos, Videos &amp; Albums to Send to Client (
                {approvedPhotosCount} Photos · {approvedVideosCount} Videos{shareAlbums ? ` · ${s.albumTemplates.filter((t) => t.active).length} Albums` : ""} Checked)
              </h4>
              <p className="mt-0.5 text-xs text-muted">
                Admin controls which files and album templates the client can see and select. Check (<b className="text-ink">☑ Share with Client</b>) below, then click <b className="text-ink">Send Checked to Client</b>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShareAlbums((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition",
                  shareAlbums
                    ? "bg-[#1C0D06] text-white shadow-sm"
                    : "border border-line bg-field text-ink hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
                )}
              >
                {shareAlbums ? <CheckSquare size={13} className="text-[rgb(var(--t-400))]" /> : <Square size={13} />}
                Include Albums ({s.albumTemplates.filter((t) => t.active).length})
              </button>
              <button
                type="button"
                disabled={savingClientShare || completedFiles.length === 0}
                onClick={() =>
                  void handleBulkSetClientShare(
                    completedFiles.map((f) => f.id),
                    true
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-3.5 py-2 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand disabled:opacity-50"
              >
                <CheckSquare size={13} className="text-brand" /> Check All for Client (
                {completedFiles.length})
              </button>
              <button
                type="button"
                disabled={savingClientShare || completedFiles.length === 0}
                onClick={() =>
                  void handleBulkSetClientShare(
                    completedFiles.map((f) => f.id),
                    false
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-2 text-xs font-bold text-muted transition hover:text-ink disabled:opacity-50"
              >
                <Square size={13} /> Uncheck All
              </button>
              {gallery && (completedFiles.length > 0 || shareAlbums) && (
                <button
                  type="button"
                  onClick={() => setSendModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)] transition hover:opacity-95"
                >
                  <Send size={13} /> Send Checked ({approvedCount}{shareAlbums ? " + Albums" : ""}) to Client
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadGalleryForProject(selectedProjectId)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-2 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
          </div>

          {/* Filter & Search Bar — Finnova Dark Capsule + Pill Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-[22px] bg-[#1C0D06] p-1.5">
              {[
                { id: "all", label: `All Low-Res (${files.length})` },
                { id: "photos", label: `Photos (${completedPhotos.length})` },
                { id: "videos", label: `Videos (${completedVideos.length})` },
                { id: "approved", label: `☑ Checked for Client (${approvedCount})` },
                { id: "selected", label: `✓ Client Selected (${clientSelectedAll.length})` },
                { id: "favorites", label: `★ Client Important (${clientImportantPhotos.length})` },
                { id: "commented", label: `💬 Client Comments (${completedFiles.filter((f) => f.clientComment || (f.videoComments?.length ?? 0) > 0).length})` },
                ...(failedCount > 0 ? [{ id: "failed", label: `Failed (${failedCount})` }] : []),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id as typeof filterTab)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                    filterTab === t.id
                      ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_6px_16px_-4px_rgb(var(--brand)/0.55)]"
                      : "text-[#6E5340] hover:bg-white/5 hover:text-white"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search filename..."
                className="h-10 w-full rounded-full border border-line bg-field pl-9 pr-4 text-xs font-medium text-ink placeholder:text-muted outline-none transition focus:border-brand focus:bg-card"
              />
            </div>
          </div>

          {files.length === 0 ? (
            <div className="rounded-[26px] border border-dashed border-line bg-field/60 py-14 text-center space-y-3">
              <p className="text-xs font-medium text-muted">
                No Low-Resolution files converted yet for this project.
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setWorkspaceMode("select_originals")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-5 py-2.5 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)] transition hover:opacity-95"
                >
                  <CheckSquare size={14} /> Go to Step 1: Select Originals to Convert
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredFiles.map((f, idx) => {
                const isCompleted = f.status === "completed";
                const isFailed = f.status === "failed";
                const isVid = f.mediaType === "video" || f.sourceType === "video";
                const isCheckedForClient = checkedLowResIds.has(f.id);

                return (
                  <div
                    key={f.id}
                    className={cn(
                      "group relative flex flex-col justify-between overflow-hidden rounded-[22px] border bg-card transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(28,13,6,0.14)]",
                      isFailed
                        ? "border-rose-300 bg-rose-50/30"
                        : isCheckedForClient
                        ? "border-2 border-brand ring-4 ring-brand/12"
                        : "border-line opacity-80"
                    )}
                  >
                    <div>
                      {/* Top Checkbox Bar: Admin checks which Low-Res Photo/Video goes to Client */}
                      {isCompleted && (
                        <div
                          onClick={() => void handleToggleLowResCheckbox(f)}
                          className={cn(
                            "flex cursor-pointer items-center justify-between px-3.5 py-2 text-xs font-bold transition",
                            isCheckedForClient
                              ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white"
                              : "bg-field text-muted hover:text-ink"
                          )}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {isCheckedForClient ? <CheckSquare size={14} /> : <Square size={14} />}
                            {isCheckedForClient ? "Share with Client" : "Not Shared"}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase",
                              isCheckedForClient ? "bg-white/20 text-white" : "bg-card text-muted"
                            )}
                          >
                            {isVid ? "Video" : "Photo"}
                          </span>
                        </div>
                      )}

                      <div
                        className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-field"
                        onClick={() => {
                          if (isCompleted) {
                            setZoom(1);
                            setLightboxIndex(idx);
                          }
                        }}
                      >
                        {isCompleted && isVid ? (
                          <video
                            src={f.previewUrl}
                            controls
                            preload="metadata"
                            className="h-full w-full bg-black object-contain"
                          />
                        ) : isCompleted && (f.thumbUrl || f.previewUrl) ? (
                          <img
                            src={f.thumbUrl || f.previewUrl}
                            alt={f.convertedFileName || f.originalFileName}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : isFailed ? (
                          <div className="flex h-full flex-col items-center justify-center p-2 text-center text-rose-600">
                            <AlertTriangle size={20} />
                            <span className="mt-1 text-[10px] font-semibold line-clamp-2">
                              {f.errorMessage || "Conversion failed"}
                            </span>
                          </div>
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center text-muted">
                            <Loader2 size={20} className="animate-spin text-brand" />
                            <span className="mt-1 text-[10px] font-semibold">Converting...</span>
                          </div>
                        )}

                        {/* Client Selection / Important / Video Status Badges */}
                        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                          {f.clientSelected && (
                            <span className="rounded-full bg-[#1C0D06]/90 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm">
                              ✓ Client Selected
                            </span>
                          )}
                          {f.clientFavorite && (
                            <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-[#1C0D06] shadow-sm">
                              ★ Important
                            </span>
                          )}
                          {isVid && f.videoReviewStatus === "approved" && (
                            <span className="rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-bold text-white">
                              ✓ Video Approved
                            </span>
                          )}
                          {isVid && f.videoReviewStatus === "correction_requested" && (
                            <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-[#1C0D06]">
                              Correction Requested
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 space-y-2">
                      <div
                        className="truncate text-xs font-bold text-ink"
                        title={f.convertedFileName || f.originalFileName}
                      >
                        {f.convertedFileName || f.originalFileName}
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] font-medium text-muted">
                        <span>
                          {f.width && f.height
                            ? `${f.width}×${f.height}`
                            : isVid
                            ? "LOW-RES VIDEO"
                            : "LOW-RES PHOTO"}
                        </span>
                        <span>{f.convertedSizeBytes ? fmtBytes(f.convertedSizeBytes) : ""}</span>
                      </div>
                      {f.clientComment && (
                        <div className="truncate rounded-xl bg-[#FAF6F0] px-2 py-1 text-[10px] font-semibold text-[#B4690E]">
                          “{f.clientComment}”
                        </div>
                      )}
                      {isCompleted && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setZoom(1);
                              setLightboxIndex(idx);
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-line bg-field px-2.5 py-1.5 text-[11px] font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
                          >
                            <Eye size={11} /> Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadLowResFile(f)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#2C180E]"
                          >
                            <Download size={11} /> Download
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODE 3: DEDICATED CLIENT REVIEW (SELECTED & IMPORTANT PHOTOS + VIDEOS) ==================== */}
      {workspaceMode === "client_review" && (
        <div className="rounded-[32px] border border-line bg-card p-6 space-y-5 shadow-[0_24px_64px_-16px_rgba(28,13,6,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h4 className="text-base font-extrabold tracking-tight text-ink flex items-center gap-2">
                  <Star size={17} className="text-amber-500 fill-current" />
                  Step 3: Client Review — Client Selected &amp; Important Photos + Videos
                </h4>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-bold",
                    isClientFinished
                      ? "bg-brand-soft text-brand border border-brand/30"
                      : "bg-[#FAF6F0] text-[#B4690E] border border-amber-200"
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", isClientFinished ? "bg-brand" : "bg-amber-500")} />
                  {isClientFinished
                    ? "Client Clicked Finished (Selection Locked)"
                    : "Waiting for Client / Live Selection"}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Displays all Photos &amp; Videos selected by the client, priority{" "}
                <b className="text-amber-700">★ Important</b> highlights, client notes, and video timestamp feedback.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={managingClientAction}
                onClick={() => void handleAdminSelectionAction("approve_selection")}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.45)] transition hover:opacity-95 disabled:opacity-50"
              >
                <ThumbsUp size={13} /> Approve Client Selection
              </button>
              <button
                type="button"
                disabled={managingClientAction}
                onClick={() => void handleAdminSelectionAction("unlock")}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#B4690E] transition hover:bg-amber-100 disabled:opacity-50"
              >
                <Unlock size={13} /> Unlock Gallery for Client
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadBatchLowRes(
                    [...clientSelectedPhotos, ...clientSelectedVideos],
                    "Client Selected Files"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1C0D06] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2C180E]"
              >
                <Download size={13} /> Download Client Selected (
                {clientSelectedPhotos.length + clientSelectedVideos.length})
              </button>
              <button
                type="button"
                onClick={() => void handleExportClientSelectionCsv()}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-3.5 py-2 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
              >
                <FileDown size={13} /> Export Selected CSV
              </button>
            </div>
          </div>

          {/* Summary KPI Cards for Client Selection — Finnova Soft Metric Cards */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <div className="rounded-[24px] border border-brand/25 bg-brand-soft/60 p-4">
              <div className="text-xs font-bold text-brand">Client Selected Photos</div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono text-ink">
                {clientSelectedPhotos.length}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-muted">
                Out of {approvedPhotosCount} shared photos
              </div>
            </div>
            <div className="rounded-[24px] border border-amber-200/70 bg-[#FAF6F0] p-4">
              <div className="text-xs font-bold text-[#B4690E]">★ Important Photos</div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono text-[#1C0D06]">
                {clientImportantPhotos.length}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[#B4690E]/80">Priority album highlights</div>
            </div>
            <div className="rounded-[24px] border border-line bg-field/60 p-4">
              <div className="text-xs font-bold text-ink">Selected / Reviewed Videos</div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono text-brand">
                {clientSelectedVideos.length}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-muted">
                Out of {approvedVideosCount} shared videos
              </div>
            </div>
            <div className="rounded-[24px] bg-[#1C0D06] p-4 text-white">
              <div className="text-xs font-bold text-[#6E5340]">Client Submission Status</div>
              <div className="mt-1.5 text-base font-extrabold text-white">
                {isClientFinished ? "✓ Finished & Locked" : "Open for Client"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6E5340]">
                {gallery?.submittedAt
                  ? `Submitted ${ago(gallery.submittedAt)}`
                  : "Client can click Finished when done"}
              </div>
            </div>
          </div>

          {/* Client Review Filter Pills — Dark Obsidian Capsule */}
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-[22px] bg-[#1C0D06] p-1.5">
            {[
              {
                id: "all_selected",
                label: `✓ Client Selected Photos (${clientSelectedPhotos.length})`,
              },
              {
                id: "important_photos",
                label: `★ Important Photos Only (${clientImportantPhotos.length})`,
              },
              {
                id: "selected_videos",
                label: `🎬 Client Selected & Reviewed Videos (${clientSelectedVideos.length})`,
              },
              {
                id: "unselected",
                label: `Not Selected by Client (${clientUnselectedFiles.length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setClientReviewFilter(pill.id as typeof clientReviewFilter)}
                className={cn(
                  "rounded-full px-4 py-2 text-xs font-bold transition",
                  clientReviewFilter === pill.id
                    ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_8px_18px_-4px_rgb(var(--brand)/0.55)]"
                    : "text-[#6E5340] hover:bg-white/5 hover:text-white"
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Client Selected Photos Grid */}
          {(clientReviewFilter === "all_selected" ||
            clientReviewFilter === "important_photos" ||
            clientReviewFilter === "unselected") && (
            <div className="space-y-3">
              {(() => {
                const list =
                  clientReviewFilter === "important_photos"
                    ? clientImportantPhotos
                    : clientReviewFilter === "unselected"
                    ? clientUnselectedFiles
                    : clientSelectedPhotos;

                if (list.length === 0) {
                  return (
                    <div className="rounded-[24px] border border-dashed border-line bg-field/60 py-12 text-center text-xs font-medium text-muted">
                      No photos in this Client Review filter yet.
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {list.map((f) => (
                      <div
                        key={f.id}
                        className={cn(
                          "overflow-hidden rounded-[22px] border bg-card transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(28,13,6,0.14)]",
                          f.clientFavorite
                            ? "border-2 border-amber-400 ring-4 ring-amber-400/15"
                            : f.clientSelected
                            ? "border-2 border-brand ring-4 ring-brand/10"
                            : "border-line"
                        )}
                      >
                        <div className="relative aspect-[4/3] w-full bg-field">
                          <img
                            src={f.thumbUrl || f.previewUrl}
                            alt={f.convertedFileName || f.originalFileName}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1">
                            {f.clientSelected && (
                              <span className="rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                                ✓ Selected
                              </span>
                            )}
                            {f.clientFavorite && (
                              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-[#1C0D06] shadow-sm">
                                ★ Important
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-3.5 space-y-2">
                          <div className="truncate text-xs font-bold text-ink">
                            {f.originalFileName}
                          </div>
                          {f.clientComment && (
                            <div className="rounded-xl bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] font-semibold text-[#B4690E]">
                              Client Note: “{f.clientComment}”
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadLowResFile(f)}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#1C0D06] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#2C180E]"
                            >
                              <Download size={11} /> Download
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Client Selected & Reviewed Videos Grid */}
          {clientReviewFilter === "selected_videos" && (
            <div className="space-y-3">
              {clientSelectedVideos.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-line bg-field/60 py-12 text-center text-xs font-medium text-muted">
                  No videos selected or reviewed by the client yet.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {clientSelectedVideos.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-[26px] border border-line bg-card p-5 space-y-3.5 shadow-[0_14px_32px_-16px_rgba(28,13,6,0.1)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-sm text-ink">{v.originalFileName}</div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {v.clientSelected && (
                            <span className="rounded-full bg-brand-soft px-3 py-0.5 text-[11px] font-bold text-brand">
                              ✓ Client Selected Video
                            </span>
                          )}
                          {v.clientFavorite && (
                            <span className="rounded-full bg-[#FAF6F0] px-3 py-0.5 text-[11px] font-extrabold text-[#B4690E]">
                              ★ Important Video
                            </span>
                          )}
                          <span
                            className={cn(
                              "rounded-full px-3 py-0.5 text-[11px] font-bold",
                              v.videoReviewStatus === "approved"
                                ? "bg-[#FAF6F0] text-[#6B4A3A]"
                                : v.videoReviewStatus === "correction_requested"
                                ? "bg-[#FAF6F0] text-[#B4690E]"
                                : "bg-field text-muted"
                            )}
                          >
                            {v.videoReviewStatus === "approved"
                              ? "Approved by Client"
                              : v.videoReviewStatus === "correction_requested"
                              ? "Correction Requested"
                              : "Pending Review"}
                          </span>
                        </div>
                      </div>

                      {v.previewUrl && (
                        <video
                          src={v.previewUrl}
                          controls
                          preload="metadata"
                          className="aspect-video w-full rounded-[20px] bg-black object-contain"
                        />
                      )}

                      {v.videoComments && v.videoComments.length > 0 && (
                        <div className="space-y-1.5 rounded-[20px] bg-field/60 p-3.5 border border-line">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                            Client Timestamped Video Notes ({v.videoComments.length})
                          </div>
                          {v.videoComments.map((c) => (
                            <div key={c.id} className="flex items-start gap-2 text-xs">
                              <span className="rounded-full bg-[#1C0D06] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                {c.timestampLabel}
                              </span>
                              <span className="text-ink font-medium">{c.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Full-Screen Lightbox Preview */}
      {activeLightboxFile && lightboxIndex !== null && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#1C0D06]/95 text-white backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-3.5">
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-bold">
                {lightboxIndex + 1} / {filteredFiles.length}
              </span>
              <div className="text-sm font-bold">
                {activeLightboxFile.convertedFileName || activeLightboxFile.originalFileName}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleLowResCheckbox(activeLightboxFile)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition",
                  checkedLowResIds.has(activeLightboxFile.id)
                    ? "bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-[0_8px_18px_-4px_rgb(var(--brand)/0.55)]"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                )}
              >
                {checkedLowResIds.has(activeLightboxFile.id) ? (
                  <CheckSquare size={14} />
                ) : (
                  <Square size={14} />
                )}
                {checkedLowResIds.has(activeLightboxFile.id)
                  ? "Shared with Client"
                  : "Check to Share with Client"}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLowResFile(activeLightboxFile)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#1C0D06] transition hover:bg-white/90"
              >
                <Download size={14} /> Download Low-Res
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="rounded-full bg-white/10 p-2 transition hover:bg-rose-600"
                title="Close (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-auto p-6">
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxIndex(
                  (lightboxIndex - 1 + filteredFiles.length) % filteredFiles.length
                );
              }}
              className="absolute left-5 z-10 rounded-full bg-white/10 p-3 text-white transition hover:bg-white/25"
            >
              <ChevronLeft size={24} />
            </button>

            <img
              src={activeLightboxFile.previewUrl || activeLightboxFile.thumbUrl}
              alt={activeLightboxFile.convertedFileName || activeLightboxFile.originalFileName}
              style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
              className="max-h-[80vh] max-w-[88vw] rounded-2xl object-contain transition-transform duration-150"
            />

            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightboxIndex((lightboxIndex + 1) % filteredFiles.length);
              }}
              className="absolute right-5 z-10 rounded-full bg-white/10 p-3 text-white transition hover:bg-white/25"
            >
              <ChevronRight size={24} />
            </button>
          </div>
        </div>
      )}

      {/* ==================== SEND TO CLIENT CONFIGURATION MODAL (ADMIN SETS CLIENT OPTIONS) ==================== */}
      <Modal
        open={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        title={`Send Checked Photos, Videos & Albums to Client · ${gallery?.clientName ?? ""}`}
        width={650}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSendModalOpen(false)}
              className="inline-flex items-center justify-center rounded-full border border-line bg-card px-4 py-2 text-xs font-bold text-muted transition hover:text-ink"
            >
              Close
            </button>
            <button
              type="button"
              disabled={sendingClient}
              onClick={() => void handleSaveAndSendToClient(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1C0D06] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2C180E] disabled:opacity-60"
            >
              <Copy size={13} /> Save Client Options &amp; Copy Link
            </button>
            <button
              type="button"
              disabled={sendingClient}
              onClick={() => void handleSaveAndSendToClient(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-5 py-2 text-xs font-bold text-white shadow-[0_10px_22px_-6px_rgb(var(--brand)/0.5)] transition hover:opacity-95 disabled:opacity-60"
            >
              <Send size={14} /> Send Checked ({approvedCount}{shareAlbums ? " + Albums" : ""}) via WhatsApp
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[24px] bg-gradient-to-br from-[rgb(var(--t-600))] via-[rgb(var(--brand))] to-[rgb(var(--t-800))] p-4 text-xs text-white shadow-[0_16px_36px_-14px_rgb(var(--brand)/0.55)] space-y-1.5">
            <div className="font-extrabold text-sm flex items-center gap-2">
              <Shield size={16} className="text-white" />
              Admin-Controlled Client Gallery — Photos, Videos &amp; Album Designs
            </div>
            <p className="text-white/90 leading-relaxed">
              You have checked <b>{approvedPhotosCount} Low-Resolution Photo(s)</b>,{" "}
              <b>{approvedVideosCount} Low-Resolution Video(s)</b>
              {shareAlbums
                ? `, and ${s.albumTemplates.filter((t) => t.active).length} active Album Design Template(s)`
                : ""}{" "}
              to share with the client.
            </p>
          </div>

          {generatedLink && (
            <div className="rounded-[22px] border border-line bg-field/60 p-4 space-y-2">
              <div className="text-xs font-extrabold text-ink">Secure Client Gallery Website URL</div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={generatedLink}
                  className="h-10 flex-1 rounded-full border border-line bg-card px-4 font-mono text-xs text-ink outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(generatedLink);
                    toast("Client Gallery link copied!", "ok");
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-card px-4 text-xs font-bold text-ink transition hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
                >
                  <Copy size={13} /> Copy
                </button>
                <a
                  href={generatedLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] px-4 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                >
                  <ExternalLink size={13} /> Open
                </a>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Gallery Expiry Date (Optional)">
              <Input
                type="date"
                value={galleryExpiry}
                onChange={(e) => setGalleryExpiry(e.target.value)}
                className="rounded-full"
              />
            </Field>
            <Field label="Password Protection (Optional PIN / Password)">
              <Input
                type="text"
                value={galleryPassword}
                onChange={(e) => setGalleryPassword(e.target.value)}
                placeholder="Leave blank for direct link access"
                className="rounded-full"
              />
            </Field>
          </div>

          <div className="space-y-2.5 rounded-[22px] border border-line bg-field/60 p-4 text-xs text-ink">
            <div className="font-extrabold text-ink">
              Admin Sets Client Selection Options (What Client Can See &amp; Do)
            </div>
            <label className="flex items-center justify-between cursor-pointer py-1.5">
              <span>
                <b>Enable Client Gallery Link</b> — Allow client to open the gallery website
              </span>
              <input
                type="checkbox"
                checked={galleryEnabled}
                onChange={(e) => setGalleryEnabled(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer py-1.5 border-t border-line">
              <span>
                <b>Include Album Templates ({s.albumTemplates.filter((t) => t.active).length} active designs)</b> — Let client browse Album designs &amp; pick photos for each album
              </span>
              <input
                type="checkbox"
                checked={shareAlbums}
                onChange={(e) => setShareAlbums(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer py-1.5 border-t border-line">
              <span>
                <b>Enable Client Selection Option (Photos &amp; Videos)</b> — Client can select Photos/Videos, mark ★ Important, and click <b>Finished</b>
              </span>
              <input
                type="checkbox"
                checked={allowSelection}
                onChange={(e) => setAllowSelection(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer py-1.5 border-t border-line">
              <span>
                <b>Allow Low-Resolution Preview Download</b> — Client can download low-res copies only
              </span>
              <input
                type="checkbox"
                checked={allowDownload}
                onChange={(e) => setAllowDownload(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
