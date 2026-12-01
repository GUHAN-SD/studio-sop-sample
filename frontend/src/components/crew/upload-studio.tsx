"use client";
// Modern Studio SOP-Based Crew Upload Dashboard:
//  - Section A: Independent Photos Upload (Drag & drop, thumbnails, size, remove before upload, progress, retry failed, 3 attempts)
//  - Section B: Independent Videos Upload (Drag & drop, video preview, duration & size, progress, retry failed, 3 attempts)
//  - Section C: Unlimited Screenshots / Proof Upload (Multiple selection, preview & download, proof submission history, 0 attempt cost)
//  - Finish & Lock System + Request Admin Permission / Unlock + SOP Audit History Timeline
import * as React from "react";
import {
  Aperture, Clapperboard, CheckCircle2, AlertTriangle, RotateCcw, ArrowLeft,
  FolderUp, Files, ScanLine, Loader2, ShieldCheck, WifiOff, Zap, ImagePlus,
  Lock, Unlock, Clock, Calendar, Users, FileCheck, Trash2, X, Play, Download,
  ExternalLink, PlusCircle, Send, History, Eye
} from "lucide-react";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { useCrewMember } from "@/lib/session";
import {
  UploadBatch, type BatchSnapshot, type BatchKind, fileSig, kindOf, uploadProof,
  lockHandoverApi, requestHandoverPermissionApi, switchStudioPlanApi, getHandoverFileUrls, type HandoverViewScreenshot
} from "@/lib/uploads";
import { api, getToken } from "@/lib/api";
import { toast, Modal, Button, Field, Textarea } from "@/components/ui";
import { addDays, dShort, cn, nowIso, uid } from "@/lib/format";
import type { Handover, HandoverFileItem, HandoverScreenshot } from "@/lib/types";
import { HandoverAuditTimeline, fmtBytes, fmtDuration } from "@/components/handover/media-viewer";
import { SculptedStudioFolder } from "@/components/handover/sculpted-media-folder";

interface Props {
  projectId: string;
  eventId: string;
  title: string;
  client: string;
  dateLabel: string;
  roleText: string;
  tag: NonNullable<Handover["tag"]>;
  onClose?: () => void;
}

type Saved = {
  sig: string;
  key: string;
  name: string;
  kind: BatchKind;
  size: number;
  durationSec?: number;
  status?: "active" | "approved" | "rejected" | "deleted";
  rejectedReason?: string;
  batchNumber?: number;
  uploadedAt?: string;
  uploadReason?: string;
};

const SECOND_UPLOAD_REASONS = [
  "Missing Photos",
  "Additional Photos",
  "Re-edited Photos",
  "Video Corrections",
  "Remaining Files",
] as const;

interface SelectedVideoMeta {
  durationSec?: number;
  previewUrl?: string;
}

const n = (x: number) => x.toLocaleString("en-IN");
const fmtEta = (s: number | null) =>
  s === null ? "estimating time…" : s < 60 ? `about ${s}s left` : s < 3600 ? `about ${Math.ceil(s / 60)} min left` : `about ${(s / 3600).toFixed(1)} hr left`;

const lsKey = (m: string, p: string, e: string) => `ccm-upload-v1:${m}:${p}:${e}`;
const readSaved = (k: string): Saved[] => {
  try { return JSON.parse(localStorage.getItem(k) || "[]") as Saved[]; } catch { return []; }
};
const writeSaved = (k: string, v: Saved[]) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ }
};

export function UploadStudio({ projectId, eventId, title, client, dateLabel, roleText, tag, onClose }: Props) {
  const s = useStore();
  const me = useCrewMember();
  const project = s.projects.find((p) => p.id === projectId);
  const event = project?.events.find((e) => e.id === eventId);
  const dedupedHandovers = React.useMemo(() => dedupeHandoversClient(s.handovers), [s.handovers]);
  const existing = dedupedHandovers.find((h) => h.projectId === projectId && h.eventId === eventId && h.memberId === me.id);

  // Assigned crew members on this shoot
  const assignedCrew = React.useMemo(() => {
    if (!event) return [me.name];
    const names = event.slots
      .filter((sl) => sl.memberId && sl.status !== "declined")
      .map((sl) => s.members.find((m) => m.id === sl.memberId)?.name)
      .filter(Boolean) as string[];
    return names.length ? [...new Set(names)] : [me.name];
  }, [event, s.members, me.name]);

  const deadlineDate = existing?.deadline ?? (event ? addDays(event.date, 1) : undefined);

  const storageKey = lsKey(me.id, projectId, eventId);
  // Admin "Reset upload": forget what this device remembers about earlier uploads of this shoot (once per reset).
  const resetMarker = `${storageKey}:reset`;
  const resetPending = (): boolean => {
    if (!existing?.resetAt) return false;
    try { return localStorage.getItem(resetMarker) !== existing.resetAt; } catch { return false; }
  };
  const [savedMap, setSavedMap] = React.useState<Map<string, Saved>>(() => {
    const m = new Map<string, Saved>();
    if (resetPending()) {
      writeSaved(storageKey, []);
      try { localStorage.setItem(resetMarker, existing!.resetAt!); } catch { /* ignore */ }
      return m;
    }
    for (const x of readSaved(storageKey)) m.set(x.sig, x);
    for (const f of existing?.files ?? []) {
      if (f.type === "photo" || f.type === "video") {
        const sig = fileSig({ name: f.fileName, sizeBytes: f.sizeBytes });
        m.set(sig, {
          sig,
          key: f.key,
          name: f.fileName,
          kind: f.type,
          size: f.sizeBytes ?? 0,
          durationSec: f.durationSec,
          status: f.status,
          rejectedReason: f.rejectedReason,
          batchNumber: f.batchNumber ?? 1,
          uploadedAt: f.uploadedAt,
        });
      }
    }
    return m;
  });

  // Independent file staging queues for Section A (Photos) and Section B (Videos)
  const [stagedPhotos, setStagedPhotos] = React.useState<File[]>([]);
  const [stagedVideos, setStagedVideos] = React.useState<File[]>([]);
  const [photoUploadReason, setPhotoUploadReason] = React.useState<string>("");
  const [videoUploadReason, setVideoUploadReason] = React.useState<string>("");
  const [videoMeta, setVideoMeta] = React.useState<Record<string, SelectedVideoMeta>>({});
  const [previewVideoModal, setPreviewVideoModal] = React.useState<{ name: string; url: string; size: number; duration?: number } | null>(null);

  // Separate upload batches & snapshots for Photos and Videos
  const [photoSnap, setPhotoSnap] = React.useState<BatchSnapshot | null>(null);
  const [videoSnap, setVideoSnap] = React.useState<BatchSnapshot | null>(null);
  const photoBatchRef = React.useRef<UploadBatch | null>(null);
  const videoBatchRef = React.useRef<UploadBatch | null>(null);

  // Connection & Auth state
  const [hasToken, setHasToken] = React.useState<boolean>(() => !!getToken());
  const [connecting, setConnecting] = React.useState(false);
  const [connectErr, setConnectErr] = React.useState<string>("");

  // Modals: Finish & Lock, Request Extra Attempts / Unlock, View Files
  const [confirmLockOpen, setConfirmLockOpen] = React.useState(false);
  const [locking, setLocking] = React.useState(false);
  const [permModal, setPermModal] = React.useState<"photo" | "video" | "unlock" | null>(null);
  const [permReason, setPermReason] = React.useState("");
  const [requestingPerm, setRequestingPerm] = React.useState(false);
  const [showFileInspector, setShowFileInspector] = React.useState(false);

  const connectDrive = React.useCallback(async (silent = false, forceSync = false) => {
    const savedMember = typeof window !== "undefined" ? localStorage.getItem("studio_crm_member_id") : null;
    if (getToken() && savedMember === me.id && !forceSync) { setHasToken(true); setConnectErr(""); return true; }
    setConnecting(true);
    try {
      const st = useStore.getState();
      await api.crewQuick(me.id);
      if (typeof window !== "undefined") localStorage.setItem("studio_crm_member_id", me.id);
      setHasToken(!!getToken());
      setConnectErr("");
      await st.syncFromBackend().catch(() => false);
      if (!silent && getToken()) toast("Connected to studio Google Drive", "ok");
      return !!getToken();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not connect to server";
      setConnectErr(msg);
      if (!silent) toast(`Drive login failed: ${msg}`, "bad");
      return false;
    } finally {
      setConnecting(false);
    }
  }, [me]);

  React.useEffect(() => {
    let active = true;
    async function initAndSyncDrive() {
      await connectDrive(true, true);
      if (!active || !getToken()) return;
      try {
        const hId = existing?.id || `h_${projectId}_${eventId}_${me.id}`;
        const res = await getHandoverFileUrls(hId, false, undefined, {
          projectId,
          eventId,
          memberId: me.id,
          memberName: me.name,
          clientName: client,
          eventName: title,
          eventDate: event?.date,
        });
        if (!active) return;
        const resetMs = existing?.resetAt ? Date.parse(existing.resetAt) : NaN;
        const freshFiles = (res.files ?? []).filter((f) => {
          if (Number.isNaN(resetMs)) return true;
          const upMs = f.uploadedAt ? Date.parse(f.uploadedAt) : NaN;
          return !Number.isNaN(upMs) && upMs > resetMs + 1000;
        });
        if (freshFiles.length > 0) {
          setSavedMap((prev) => {
            const next = new Map(prev);
            for (const f of freshFiles) {
              if (f.type === "photo" || f.type === "video") {
                const sig = fileSig({ name: f.fileName, sizeBytes: f.sizeBytes });
                next.set(sig, {
                  sig,
                  key: f.key,
                  name: f.fileName,
                  kind: f.type,
                  size: f.sizeBytes ?? 0,
                  durationSec: f.durationSec,
                  status: f.status,
                  rejectedReason: f.rejectedReason,
                  batchNumber: f.batchNumber ?? 1,
                  uploadedAt: f.uploadedAt,
                  uploadReason: f.uploadReason,
                });
              }
            }
            writeSaved(storageKey, [...next.values()]);
            return next;
          });
          await useStore.getState().syncFromBackend().catch(() => false);
        }
      } catch {
        // non-fatal background sync
      }
    }
    void initAndSyncDrive();
    return () => { active = false; };
  }, [connectDrive, existing?.id, existing?.resetAt, projectId, eventId, me.id, me.name, client, title, event?.date, storageKey]);

  React.useEffect(() => {
    if (!existing?.resetAt || !resetPending()) return;
    setSavedMap(new Map());
    setStagedPhotos([]);
    setStagedVideos([]);
    setPhotoSnap(null);
    setVideoSnap(null);
    writeSaved(storageKey, []);
    try { localStorage.setItem(resetMarker, existing.resetAt); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.resetAt]);

  // Attempt & Lock calculations (SOP Section 3, 4, 5 — Business Subscription Gate for 3-Attempt Upload)
  const planBaseMax = 1; // one-time upload for everyone; more only via Admin grant
  const photoAttemptsUsed = existing?.photoAttemptsUsed ?? ((existing?.photos ?? 0) > 0 ? 1 : 0);
  const photoMaxAttempts = Math.max(planBaseMax, existing?.photoMaxAttempts ?? planBaseMax);
  const photoAttemptsRemaining = Math.max(0, photoMaxAttempts - photoAttemptsUsed);
  const photoStatus = existing?.photoStatus ?? ((existing?.photos ?? 0) > 0 ? "uploaded" : "pending");
  const photoReuploadGranted = existing?.photoReuploadGranted ?? false;

  const videoAttemptsUsed = existing?.videoAttemptsUsed ?? ((existing?.videos ?? 0) > 0 ? 1 : 0);
  const videoMaxAttempts = Math.max(planBaseMax, existing?.videoMaxAttempts ?? planBaseMax);
  const videoAttemptsRemaining = Math.max(0, videoMaxAttempts - videoAttemptsUsed);
  const videoStatus = existing?.videoStatus ?? ((existing?.videos ?? 0) > 0 ? "uploaded" : "pending");
  const videoReuploadGranted = existing?.videoReuploadGranted ?? false;

  const isSessionLocked = !!existing?.locked;
  const isOverallApproved = existing?.status === "approved" || existing?.status === "verified";

  // Saved file counts
  const savedList = React.useMemo(() => [...savedMap.values()], [savedMap]);
  const uploadedPhotosCount = savedList.filter((x) => x.kind === "photo").length;
  const uploadedVideosCount = savedList.filter((x) => x.kind === "video").length;
  const uploadedPhotoBytes = savedList
    .filter((x) => x.kind === "photo")
    .reduce((a, x) => a + x.size, 0);
  const uploadedVideoBytes = savedList
    .filter((x) => x.kind === "video")
    .reduce((a, x) => a + x.size, 0);
  const uploadedBytesTotal = savedList.reduce((a, x) => a + x.size, 0);
  const proofCount = (existing?.screenshots?.length ?? 0) || (existing?.proofKey ? 1 : 0);
  const proofStatus = existing?.proofStatus ?? (proofCount > 0 ? "uploaded" : "pending");

  // Lock upload option immediately once Photos or Videos is uploaded 1 time (unless Admin unlocked / granted re-upload)
  const photoLocked =
    (isSessionLocked && !photoReuploadGranted) ||
    (photoStatus === "approved" && !photoReuploadGranted) ||
    ((photoAttemptsRemaining <= 0 || (uploadedPhotosCount > 0 && photoMaxAttempts <= 1)) &&
      !photoReuploadGranted);

  const videoLocked =
    (isSessionLocked && !videoReuploadGranted) ||
    (videoStatus === "approved" && !videoReuploadGranted) ||
    ((videoAttemptsRemaining <= 0 || (uploadedVideosCount > 0 && videoMaxAttempts <= 1)) &&
      !videoReuploadGranted);

  // Completion percentage across the handover workflow
  const completionPct = React.useMemo(() => {
    if (isSessionLocked || isOverallApproved) return 100;
    const hasMedia = uploadedPhotosCount > 0 || uploadedVideosCount > 0;
    let score = 0;
    if (hasMedia) score += 70;
    if (proofCount > 0) score += 15;
    return score;
  }, [uploadedPhotosCount, uploadedVideosCount, proofCount, isSessionLocked, isOverallApproved]);

  // Extract video duration & object URL when staging videos
  React.useEffect(() => {
    let active = true;
    for (const f of stagedVideos) {
      const sig = fileSig(f);
      if (videoMeta[sig]) continue;
      const url = URL.createObjectURL(f);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => {
        if (!active) return;
        const dur = Number.isFinite(v.duration) ? Math.round(v.duration) : undefined;
        setVideoMeta((prev) => ({ ...prev, [sig]: { durationSec: dur, previewUrl: url } }));
      };
      v.onerror = () => {
        if (!active) return;
        setVideoMeta((prev) => ({ ...prev, [sig]: { previewUrl: url } }));
      };
      v.src = url;
    }
    return () => { active = false; };
  }, [stagedVideos, videoMeta]);

  // Persist handover state to store & PostgreSQL
  const persistHandover = React.useCallback(
    (
      nextMap: Map<string, Saved>,
      opts: {
        complete: boolean;
        batchCategory?: "photo" | "video" | "screenshot";
        incrementAttempt?: boolean;
        uploadReason?: string;
        sessionNumber?: number;
        extra?: Partial<Handover>;
      }
    ) => {
      const all = [...nextMap.values()];
      writeSaved(storageKey, all);
      const photos = all.filter((x) => x.kind === "photo").length;
      const videos = all.filter((x) => x.kind === "video").length;
      const bytes = all.reduce((a, x) => a + x.size, 0);
      const files: HandoverFileItem[] = all.map((x) => ({
        key: x.key,
        fileName: x.name,
        type: x.kind,
        sizeBytes: x.size,
        durationSec: x.durationSec,
        status: x.status ?? "active",
        rejectedReason: x.rejectedReason,
        batchNumber: x.batchNumber ?? 1,
        uploadedAt: x.uploadedAt,
        uploadReason: x.uploadReason,
      }));
      s.submitHandover({
        projectId,
        eventId,
        memberId: me.id,
        mode: "direct",
        tag,
        fileKeys: all.map((x) => x.key),
        files,
        photos,
        videos,
        sizeGb: Math.round((bytes / 1024 ** 3) * 100) / 100,
        uploadComplete: opts.complete,
        proofKey: existing?.proofKey,
        proofName: existing?.proofName,
        proofFiles: existing?.proofFiles,
        proofGb: existing?.proofGb,
        screenshots: existing?.screenshots,
        batchCategory: opts.batchCategory,
        incrementAttempt: opts.incrementAttempt,
        uploadReason: opts.uploadReason,
        sessionNumber: opts.sessionNumber,
        ...opts.extra,
      });
    },
    [storageKey, s, projectId, eventId, me.id, tag, existing]
  );

  // Add Photos to staging
  const handleAddPhotos = (list: FileList | null) => {
    if (!list || !list.length) return;
    if (photoLocked) {
      toast("Photo uploads are currently locked. Request Admin permission first.", "bad");
      return;
    }
    const added: File[] = [];
    let skipped = 0;
    for (const f of Array.from(list)) {
      if (f.name.startsWith(".")) continue;
      if (kindOf(f) !== "photo") { skipped++; continue; }
      const sig = fileSig(f);
      const prevSaved = savedMap.get(sig);
      if (prevSaved && prevSaved.status !== "rejected") { skipped++; continue; }
      if (stagedPhotos.some((x) => fileSig(x) === sig)) continue;
      added.push(f);
    }
    if (skipped > 0 && added.length === 0) {
      toast(`${skipped} file(s) skipped (already uploaded or not a photo)`, "info");
    }
    if (added.length > 0) setStagedPhotos((prev) => [...prev, ...added]);
  };

  // Add Videos to staging
  const handleAddVideos = (list: FileList | null) => {
    if (!list || !list.length) return;
    if (videoLocked) {
      toast("Video uploads are currently locked. Request Admin permission first.", "bad");
      return;
    }
    const added: File[] = [];
    let skipped = 0;
    for (const f of Array.from(list)) {
      if (f.name.startsWith(".")) continue;
      if (kindOf(f) !== "video") { skipped++; continue; }
      const sig = fileSig(f);
      const prevSaved = savedMap.get(sig);
      if (prevSaved && prevSaved.status !== "rejected") { skipped++; continue; }
      if (stagedVideos.some((x) => fileSig(x) === sig)) continue;
      added.push(f);
    }
    if (skipped > 0 && added.length === 0) {
      toast(`${skipped} file(s) skipped (already uploaded or not a video)`, "info");
    }
    if (added.length > 0) setStagedVideos((prev) => [...prev, ...added]);
  };

  // Start Photo Batch Upload
  const startPhotoUpload = async () => {
    if (!stagedPhotos.length) return;
    if (photoLocked) {
      toast("Photo uploads are already marked Finished.", "bad");
      return;
    }
    const nextSessionNum = photoAttemptsUsed + 1;
    if (!getToken()) await connectDrive(true);
    const b = new UploadBatch(projectId, eventId, setPhotoSnap, 3, !getToken(), me.id, nextSessionNum);
    b.add(stagedPhotos.map((file) => ({ file, kind: "photo" as const })));
    photoBatchRef.current = b;
    await runCategoryBatch(b, "photo", false, photoUploadReason.trim() || "Crew Upload");
  };

  // Start Video Batch Upload
  const startVideoUpload = async () => {
    if (!stagedVideos.length) return;
    if (videoLocked) {
      toast("Video uploads are already marked Finished.", "bad");
      return;
    }
    const nextSessionNum = videoAttemptsUsed + 1;
    if (!getToken()) await connectDrive(true);
    const b = new UploadBatch(projectId, eventId, setVideoSnap, 2, !getToken(), me.id, nextSessionNum);
    b.add(stagedVideos.map((file) => ({ file, kind: "video" as const })));
    videoBatchRef.current = b;
    await runCategoryBatch(b, "video", false, videoUploadReason.trim() || "Crew Upload");
  };

  const runCategoryBatch = async (b: UploadBatch, category: "photo" | "video", isRetry = false, sessionReason?: string) => {
    let workingMap = new Map(savedMap);
    const batchNumber = isRetry
      ? Math.max(1, category === "photo" ? photoAttemptsUsed : videoAttemptsUsed)
      : (category === "photo" ? photoAttemptsUsed : videoAttemptsUsed) + 1;
    const resolvedReason = sessionReason || (batchNumber === 1 ? "First Upload" : category === "photo" ? photoUploadReason.trim() : videoUploadReason.trim()) || undefined;
    const batchNow = nowIso();
    await b.run();
    let newlyCompleted = 0;
    for (const it of b.items) {
      if (it.state === "done" && it.key) {
        const sig = fileSig(it.file);
        const prevItem = workingMap.get(sig);
        if (!prevItem || prevItem.status === "rejected") {
          newlyCompleted++;
        }
        const meta = videoMeta[sig];
        workingMap.set(sig, {
          sig,
          key: it.key,
          name: it.file.name,
          kind: it.kind,
          size: it.file.size,
          durationSec: meta?.durationSec,
          status: "active",
          batchNumber: prevItem && prevItem.status !== "rejected" ? (prevItem.batchNumber ?? batchNumber) : batchNumber,
          uploadedAt: prevItem && prevItem.status !== "rejected" ? (prevItem.uploadedAt ?? batchNow) : batchNow,
          uploadReason: prevItem && prevItem.status !== "rejected" ? (prevItem.uploadReason ?? resolvedReason) : resolvedReason,
        });
      }
    }
    setSavedMap(new Map(workingMap));

    const snap = b.snapshot();
    const allSucceeded = snap.failed === 0 && snap.done > 0;
    const anySucceeded = newlyCompleted > 0 || snap.done > 0;

    // SOP Rule: Count successful upload submissions, not individual files. Do not count failed network transfers.
    if (anySucceeded) {
      persistHandover(workingMap, {
        complete: snap.failed === 0,
        batchCategory: category,
        incrementAttempt: allSucceeded && !isRetry,
        uploadReason: resolvedReason,
        sessionNumber: batchNumber,
      });
    }

    if (allSucceeded) {
      if (category === "photo") {
        setStagedPhotos([]);
        setPhotoUploadReason("");
      } else {
        setStagedVideos([]);
        setVideoUploadReason("");
      }
      toast(
        `${n(snap.done)} ${category === "photo" ? "photo(s)" : "video(s)"} uploaded to Upload Session 0${batchNumber} in Google Drive!`,
        "ok"
      );
    } else if (snap.failed > 0) {
      toast(`${snap.failed} ${category} file(s) failed — click Retry Failed (no extra attempt used)`, "bad");
    }
  };

  const retryFailedPhotos = async () => {
    if (!photoBatchRef.current) return;
    for (const x of photoBatchRef.current.items) {
      if (x.state === "failed") { x.state = "queued"; x.pct = 0; x.error = undefined; }
    }
    await runCategoryBatch(photoBatchRef.current, "photo", true);
  };

  const retryFailedVideos = async () => {
    if (!videoBatchRef.current) return;
    for (const x of videoBatchRef.current.items) {
      if (x.state === "failed") { x.state = "queued"; x.pct = 0; x.error = undefined; }
    }
    await runCategoryBatch(videoBatchRef.current, "video", true);
  };

  // Finish & Lock Handler (SOP Section 5)
  const handleFinishAndLock = async () => {
    if (!existing) {
      toast("Upload files first before locking the session.", "bad");
      return;
    }
    setLocking(true);
    try {
      if (getToken()) {
        const updated = await lockHandoverApi(existing.id);
        s.upsert("handovers", updated);
      } else {
        s.patch("handovers", existing.id, {
          locked: true,
          lockedAt: nowIso(),
          lockedBy: me.name,
          uploadComplete: true,
          auditLog: [
            {
              id: uid("au"),
              at: nowIso(),
              actor: me.name,
              actorRole: "crew",
              action: "finish_lock",
              category: "all",
              detail: `Finished & Locked handover session (${uploadedPhotosCount} photos, ${uploadedVideosCount} videos)`,
            },
            ...(existing.auditLog ?? []),
          ],
        });
      }
      toast("Handover session Finished & Locked! Admin notified for review.", "ok");
      setConfirmLockOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not lock handover session", "bad");
    } finally {
      setLocking(false);
    }
  };

  // Request Extra Attempts / Unlock Handler (works even if handover record was not initialized yet)
  const handleRequestPermission = async () => {
    if (!permModal || !permReason.trim()) return;
    setRequestingPerm(true);
    try {
      const targetHandoverId = existing?.id || `h_${projectId}_${eventId}_${me.id}`;
      const label =
        permModal === "photo"
          ? "Photo Attempt & Unlock"
          : permModal === "video"
          ? "Video Attempt & Unlock"
          : "Session Unlock";
      if (!getToken()) await connectDrive(true);
      if (getToken()) {
        const updated = await requestHandoverPermissionApi(targetHandoverId, permModal, permReason.trim(), {
          projectId,
          eventId,
          memberId: me.id,
        });
        s.upsert("handovers", updated);
        await s.syncFromBackend().catch(() => false);
      } else {
        const reqItem = {
          id: uid("prq"),
          at: nowIso(),
          by: me.name,
          category: permModal,
          reason: permReason.trim(),
          status: "pending" as const,
        };
        if (existing) {
          s.patch("handovers", existing.id, {
            permissionRequests: [reqItem, ...(existing.permissionRequests ?? [])],
          });
        } else {
          s.upsert("handovers", {
            id: targetHandoverId,
            projectId,
            eventId,
            memberId: me.id,
            mode: "direct",
            tag,
            status: "pending",
            submittedAt: nowIso(),
            photos: uploadedPhotosCount,
            videos: uploadedVideosCount,
            sizeGb: 0,
            photoAttemptsUsed,
            photoMaxAttempts,
            videoAttemptsUsed,
            videoMaxAttempts,
            permissionRequests: [reqItem],
          });
        }
        s.notify(
          `${me.name} requested ${label} (${client}): "${permReason.trim()}"`,
          `/handover/project/${projectId}?handoverId=${targetHandoverId}`
        );
      }
      if (getToken()) toast(`Request sent to Admin! (${label}) — Admin will grant attempt & unlock.`, "ok");
      else toast("Request indha device-la mattum save aachu — Admin-ku POGALA. Logout panni 'Team Member' tab-la login panni thirumba anuppunga.", "bad");
      setPermModal(null);
      setPermReason("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to send request", "bad");
    } finally {
      setRequestingPerm(false);
    }
  };

  const photoRunning = (photoSnap?.uploading ?? 0) + (photoSnap?.queued ?? 0) > 0;
  const videoRunning = (videoSnap?.uploading ?? 0) + (videoSnap?.queued ?? 0) > 0;
  const hasIncompleteUploads =
    (photoSnap?.failed ?? 0) > 0 || (videoSnap?.failed ?? 0) > 0 || existing?.uploadComplete === false;
  const canFinishAndLock =
    !isSessionLocked &&
    !photoRunning &&
    !videoRunning &&
    stagedPhotos.length === 0 &&
    stagedVideos.length === 0 &&
    (uploadedPhotosCount > 0 || uploadedVideosCount > 0) &&
    !hasIncompleteUploads;

  return (
    <div className="space-y-5 pb-20 text-[#1C0D06]">
      {/* ==================== 1. CLOUDBOARD CREW HANDOVER HEADER & PROJECT OVERVIEW ==================== */}
      <div className="relative overflow-hidden rounded-[26px] border border-[#E7D6C1] bg-white p-5 text-[#1C0D06] shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] sm:p-6">

        <div className="relative space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
              >
                <ArrowLeft size={13} /> All Shoots
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#E7D6C1] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#1C0D06]">
                {roleText}
              </span>
              {isSessionLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-800">
                  <Lock size={12} /> Locked Session
                </span>
              ) : isOverallApproved ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] border border-[#E7D6C1] px-3 py-1 text-xs font-bold text-[#6B4A3A]">
                  <ShieldCheck size={12} /> Approved by Admin
                </span>
              ) : existing?.status === "rejected" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-700">
                  <AlertTriangle size={12} /> Re-Upload Needed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] border border-[#E7D6C1] px-3 py-1 text-xs font-bold text-[#6B4A3A]">
                  <Unlock size={12} /> Active Session
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="text-xs font-medium text-[#6E5340]">
                Project: <b className="text-[#1C0D06]">{project?.number ?? projectId}</b> · Client: <b className="text-[#1C0D06]">{client}</b>
              </div>
              <h1 className="mt-0.5 text-2xl font-extrabold leading-tight tracking-tight text-[#1C0D06]">{title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6E5340]">
                <span className="inline-flex items-center gap-1">
                  <Calendar size={13} className="text-[#C48A5A]" /> Event: {dateLabel}
                </span>
                {deadlineDate && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <Clock size={13} /> Handover Deadline: {dShort(deadlineDate)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Users size={13} className="text-[#C48A5A]" /> Crew: {assignedCrew.join(", ")}
                </span>
              </div>
            </div>

            {/* Completion Progress Pill */}
            <div className="min-w-[220px] rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#6E5340]">Handover Completion</span>
                <span className="font-mono font-extrabold text-[#1C0D06]">{completionPct}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E7D6C1]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C48A5A] to-[#C48A5A] transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[11px] font-medium text-[#6E5340] tabular-nums">
                {n(uploadedPhotosCount)} photos · {n(uploadedVideosCount)} videos · {fmtBytes(uploadedBytesTotal)}
              </div>
            </div>
          </div>

          {/* 4 Status Indicators Grid */}
          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
            <StatusMiniCard
              label="Photos Status"
              status={photoStatus}
              sub={`${n(uploadedPhotosCount)} photo(s) uploaded`}
              locked={photoLocked}
            />
            <StatusMiniCard
              label="Videos Status"
              status={videoStatus}
              sub={`${n(uploadedVideosCount)} video(s) uploaded`}
              locked={videoLocked}
            />
            <StatusMiniCard
              label="Screenshot Proof"
              status={proofStatus}
              sub={proofCount > 0 ? `${proofCount} proof(s) uploaded` : "Optional"}
              locked={false}
            />
            <StatusMiniCard
              label="Upload Session"
              status={
                isOverallApproved
                  ? "approved"
                  : existing?.status === "rejected"
                  ? "rejected"
                  : isSessionLocked
                  ? "approved"
                  : existing
                  ? "uploaded"
                  : "pending"
              }
              sub={
                isOverallApproved
                  ? "Verified & Approved"
                  : existing?.status === "rejected"
                  ? "Re-upload Active"
                  : isSessionLocked
                  ? "Finished & Sent to Admin"
                  : uploadedPhotosCount + uploadedVideosCount > 0
                  ? "Click Finished Below"
                  : "Upload Photos / Videos"
              }
              locked={isSessionLocked}
            />
          </div>
        </div>
      </div>

      {/* Drive Connection Banner if Offline */}
      {!hasToken && (
        <div className="space-y-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-rose-600" />
              <span>
                <b>Offline Demo Mode</b> — Click Connect so files upload directly to the Studio Google Drive.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void connectDrive(false)}
              disabled={connecting}
              className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {connecting ? "Connecting…" : "Connect to Drive"}
            </button>
          </div>
          {connectErr && <div className="rounded-lg bg-rose-100 px-2.5 py-1.5 font-mono text-[11px] text-rose-800">Reason: {connectErr}</div>}
        </div>
      )}

      {/* ==================== ADMIN REJECTION & RE-UPLOAD SOP BANNERS ==================== */}
      {(existing?.status === "rejected" || photoStatus === "rejected" || videoStatus === "rejected" || proofStatus === "rejected") && (
        <div className="space-y-2 rounded-3xl border-2 border-rose-300 bg-rose-50/90 p-4 text-sm text-rose-950 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-rose-800">
            <AlertTriangle size={18} className="text-rose-600" />
            Admin Rejection Notice — Re-Upload Permission Restored
          </div>
          {photoStatus === "rejected" && (
            <div className="rounded-xl border border-rose-200 bg-white p-3 text-xs">
              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold uppercase text-rose-800">Photos Rejected</span>{" "}
              <b className="ml-1">{existing?.photoRejectedReason || existing?.reason || "Please re-upload corrected photos."}</b>
              {existing?.photoRejectedBy && <span className="ml-2 text-muted">— by {existing.photoRejectedBy}</span>}
              <div className="mt-1 text-[#6B4A3A] font-medium">
                ✓ Photo upload permission has been automatically restored ({photoAttemptsRemaining} attempt(s) available). Video status is preserved.
              </div>
            </div>
          )}
          {videoStatus === "rejected" && (
            <div className="rounded-xl border border-rose-200 bg-white p-3 text-xs">
              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold uppercase text-rose-800">Videos Rejected</span>{" "}
              <b className="ml-1">{existing?.videoRejectedReason || existing?.reason || "Please re-upload corrected videos."}</b>
              {existing?.videoRejectedBy && <span className="ml-2 text-muted">— by {existing.videoRejectedBy}</span>}
              <div className="mt-1 text-[#6B4A3A] font-medium">
                ✓ Video upload permission has been automatically restored ({videoAttemptsRemaining} attempt(s) available). Photo status is preserved.
              </div>
            </div>
          )}
          {proofStatus === "rejected" && (
            <div className="rounded-xl border border-rose-200 bg-white p-3 text-xs">
              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold uppercase text-rose-800">Proof Screenshot Rejected</span>{" "}
              <b className="ml-1">{existing?.proofRejectedReason || "Please upload a clear Folder Properties screenshot."}</b>
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTIONS A & B: SCULPTED PHOTOS & VIDEOS UPLOAD FOLDERS (EXACT MATCH TO UPLOADED IMAGE) ==================== */}
      <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <CategoryUploadSection
          stepNo="A"
          title="Photos"
          subtitle="JPG, PNG, HEIC, CR2/CR3, NEF, ARW, DNG · Drag & drop or choose files/folder"
          kind="photo"
          attemptsUsed={photoAttemptsUsed}
          maxAttempts={photoMaxAttempts}
          attemptsRemaining={photoAttemptsRemaining}
          status={photoStatus}
          locked={photoLocked}
          reuploadGranted={photoReuploadGranted}
          uploadedCount={uploadedPhotosCount}
          uploadedBytes={uploadedPhotoBytes}
          avatarNames={[me.name, client || "Client", title || "Shoot"]}
          stagedFiles={stagedPhotos}
          uploadReason={photoUploadReason}
          onUploadReasonChange={setPhotoUploadReason}
          onAddFiles={handleAddPhotos}
          onRemoveStaged={(idx) => setStagedPhotos((prev) => prev.filter((_, i) => i !== idx))}
          onClearStaged={() => setStagedPhotos([])}
          onStartUpload={startPhotoUpload}
          snap={photoSnap}
          onRetryFailed={retryFailedPhotos}
          onClearSnap={() => setPhotoSnap(null)}
          onRequestPermission={() => {
            setPermModal("photo");
            setPermReason("");
          }}
        />

        <CategoryUploadSection
          stepNo="B"
          title="Videos"
          subtitle="MP4, MOV, MXF, MTS, BRAW · Preview clip, duration & size before uploading"
          kind="video"
          attemptsUsed={videoAttemptsUsed}
          maxAttempts={videoMaxAttempts}
          attemptsRemaining={videoAttemptsRemaining}
          status={videoStatus}
          locked={videoLocked}
          reuploadGranted={videoReuploadGranted}
          uploadedCount={uploadedVideosCount}
          uploadedBytes={uploadedVideoBytes}
          avatarNames={[me.name, client || "Client", title || "Shoot"]}
          stagedFiles={stagedVideos}
          uploadReason={videoUploadReason}
          onUploadReasonChange={setVideoUploadReason}
          videoMeta={videoMeta}
          onPreviewVideo={(f) => {
            const meta = videoMeta[fileSig(f)];
            setPreviewVideoModal({
              name: f.name,
              url: meta?.previewUrl ?? URL.createObjectURL(f),
              size: f.size,
              duration: meta?.durationSec,
            });
          }}
          onAddFiles={handleAddVideos}
          onRemoveStaged={(idx) => setStagedVideos((prev) => prev.filter((_, i) => i !== idx))}
          onClearStaged={() => setStagedVideos([])}
          onStartUpload={startVideoUpload}
          snap={videoSnap}
          onRetryFailed={retryFailedVideos}
          onClearSnap={() => setVideoSnap(null)}
          onRequestPermission={() => {
            setPermModal("video");
            setPermReason("");
          }}
        />
      </div>

      {/* ==================== PRIMARY "FINISHED" BUTTON RIGHT BELOW PHOTOS & VIDEOS ==================== */}
      <section className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white",
                isSessionLocked || isOverallApproved
                  ? "bg-[#6B4A3A]"
                  : "bg-[#1C0D06]"
              )}
            >
              <CheckCircle2 size={21} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#1C0D06]">
                  {isSessionLocked || isOverallApproved
                    ? "Photos & Videos Upload Finished"
                    : "Complete Photos & Videos Upload"}
                </h2>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-extrabold",
                    isSessionLocked || isOverallApproved
                      ? "bg-[#6B4A3A] text-white"
                      : "bg-[#E7D6C1] text-[#1C0D06]"
                  )}
                >
                  {isSessionLocked || isOverallApproved
                    ? "✓ Finished"
                    : `${n(uploadedPhotosCount)} Photos · ${n(uploadedVideosCount)} Videos`}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#6E5340]">
                {isSessionLocked || isOverallApproved
                  ? `Submitted to Studio Admin (${n(uploadedPhotosCount)} photos, ${n(uploadedVideosCount)} videos · ${fmtBytes(uploadedBytesTotal)}).`
                  : stagedPhotos.length > 0 || stagedVideos.length > 0
                  ? "Click Upload inside the Photos / Videos folder first, then click Finished."
                  : uploadedPhotosCount + uploadedVideosCount > 0
                  ? "All selected Photos & Videos are uploaded — click Finished to submit to Studio Admin."
                  : "Upload your Photos and/or Videos above, then click Finished."}
              </p>
            </div>
          </div>

          {isSessionLocked || isOverallApproved ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-[#1C0D06] px-5 py-2.5 text-sm font-extrabold text-[#FAF6F0]">
              <CheckCircle2 size={16} className="text-[#C48A5A]" />
              <span>Finished ✓</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={!canFinishAndLock || locking}
              onClick={() => setConfirmLockOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-[#6B4A3A] px-7 py-3 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(196,138,90,0.5)] transition hover:brightness-105 active:scale-95 disabled:opacity-40"
            >
              <CheckCircle2 size={17} />
              <span>{locking ? "Finishing…" : "Finished"}</span>
            </button>
          )}
        </div>
      </section>

      {/* ==================== SECTION C: SCREENSHOTS / PROOF UPLOAD (OPTIONAL) ==================== */}
      <ScreenshotsProofSection
        projectId={projectId}
        eventId={eventId}
        memberId={me.id}
        memberName={me.name}
        counted={{ files: uploadedPhotosCount + uploadedVideosCount, bytes: uploadedBytesTotal }}
        existing={existing}
        onSaveProof={(patch) =>
          persistHandover(savedMap, {
            complete: existing?.uploadComplete !== false,
            batchCategory: "screenshot",
            incrementAttempt: false,
            extra: patch,
          })
        }
      />

      {/* ==================== SECTION E: UPLOADED FILES PRIVACY NOTICE & SOP AUDIT TIMELINE (NO CREW FILE PREVIEW) ==================== */}
      {existing && (
        <section className="rounded-3xl border border-line bg-card p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-slate-900 text-[#E7D6C1]">
                <ShieldCheck size={19} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-ink">
                    Uploaded Files Secured in Studio Google Drive ({n(uploadedPhotosCount)} Photos, {n(uploadedVideosCount)} Videos)
                  </h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700">
                    Crew File Preview Disabled After Upload
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  Once uploaded / finished, photo &amp; video file previews are hidden on the Crew portal for studio security. Only Studio Admin can preview and manage uploaded files.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowFileInspector((v) => !v)}
              className="inline-flex items-center gap-2 rounded-2xl border border-line bg-field/60 px-4 py-2 text-xs font-semibold text-ink hover:bg-field"
            >
              <History size={14} />
              {showFileInspector ? "Hide SOP Audit History" : "View SOP Audit Log"}
            </button>
          </div>
          {showFileInspector && (
            <HandoverAuditTimeline
              auditLog={existing.auditLog ?? []}
              rejectionHistory={existing.rejectionHistory}
            />
          )}
        </section>
      )}

      {/* ==================== MODAL: CONFIRM FINISHED ==================== */}
      <Modal
        open={confirmLockOpen}
        onClose={() => !locking && setConfirmLockOpen(false)}
        title="Mark Upload Finished?"
        width={460}
        footer={
          <>
            <Button variant="secondary" disabled={locking} onClick={() => setConfirmLockOpen(false)}>
              Cancel
            </Button>
            <Button disabled={locking} onClick={handleFinishAndLock}>
              {locking ? "Finishing…" : "Yes, Finished"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted text-xs">
            Confirm that your Photos &amp; Videos upload is complete:
          </p>
          <div className="rounded-xl border border-line bg-field/60 p-3 text-xs space-y-1.5">
            <div className="flex justify-between"><span>Photos Uploaded:</span><b>{n(uploadedPhotosCount)} files</b></div>
            <div className="flex justify-between"><span>Videos Uploaded:</span><b>{n(uploadedVideosCount)} files</b></div>
            <div className="flex justify-between"><span>Total Size Stored:</span><b>{fmtBytes(uploadedBytesTotal)}</b></div>
          </div>
        </div>
      </Modal>

      {/* ==================== MODAL: REQUEST EXTRA ATTEMPTS OR UNLOCK ==================== */}
      <Modal
        open={!!permModal}
        onClose={() => !requestingPerm && setPermModal(null)}
        title={
          permModal === "unlock"
            ? "Request Admin to Unlock Session"
            : `Request Additional ${permModal === "photo" ? "Photo" : "Video"} Upload Attempts`
        }
        width={440}
        footer={
          <>
            <Button variant="secondary" disabled={requestingPerm} onClick={() => setPermModal(null)}>
              Cancel
            </Button>
            <Button disabled={requestingPerm || !permReason.trim()} onClick={handleRequestPermission}>
              {requestingPerm ? "Sending…" : "Send Request to Admin"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-muted">
            {permModal === "unlock"
              ? "Explain why you need the locked handover session reopened."
              : `You have used ${permModal === "photo" ? `${photoAttemptsUsed}/${photoMaxAttempts}` : `${videoAttemptsUsed}/${videoMaxAttempts}`} attempts. Let the Admin know why additional upload attempts are needed.`}
          </p>
          <Field label="Reason for Admin" required>
            <Textarea
              autoFocus
              value={permReason}
              onChange={(e) => setPermReason(e.target.value)}
              placeholder="e.g. Found 2nd memory card with reception candid clips / internet dropped during batch."
            />
          </Field>
        </div>
      </Modal>

      {/* ==================== MODAL: STAGED VIDEO PREVIEW ==================== */}
      <Modal
        open={!!previewVideoModal}
        onClose={() => setPreviewVideoModal(null)}
        title={previewVideoModal ? `Video Preview — ${previewVideoModal.name}` : "Video Preview"}
        width={640}
        footer={<Button variant="secondary" onClick={() => setPreviewVideoModal(null)}>Close</Button>}
      >
        {previewVideoModal && (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-xl bg-black">
              <video src={previewVideoModal.url} controls autoPlay className="max-h-[55vh] w-full" />
            </div>
            <div className="text-xs text-muted tabular-nums">
              File size: {fmtBytes(previewVideoModal.size)}
              {previewVideoModal.duration ? ` · Duration: ${fmtDuration(previewVideoModal.duration)}` : ""}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function StatusMiniCard({
  label,
  status,
  sub,
  locked,
}: {
  label: string;
  status: string;
  sub: string;
  locked: boolean;
}) {
  const badge =
    status === "approved"
      ? { text: "Approved", cls: "bg-[#6B4A3A] text-white", bg: "border border-[#E7D6C1] bg-[#FAF6F0]/70" }
      : status === "rejected"
      ? { text: "Rejected", cls: "bg-rose-600 text-white", bg: "border border-rose-200 bg-rose-50/70" }
      : status === "uploaded"
      ? { text: locked ? "Locked" : "Uploaded", cls: "bg-[#1C0D06] text-white", bg: "border border-[#E7D6C1] bg-[#E7D6C1]" }
      : { text: locked ? "Locked" : "Pending", cls: "bg-white text-[#4A3326] border border-[#E7D6C1]", bg: "border border-[#E7D6C1] bg-[#FAF6F0]" };

  return (
    <div className={cn("rounded-2xl p-3.5", badge.bg)}>
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[11px] font-semibold text-[#6E5340]">{label}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", badge.cls)}>
          {badge.text}
        </span>
      </div>
      <div className="mt-1.5 truncate text-xs font-bold tabular-nums text-[#1C0D06]">{sub}</div>
    </div>
  );
}

interface CategorySectionProps {
  stepNo: string;
  title: string;
  subtitle: string;
  kind: BatchKind;
  attemptsUsed: number;
  maxAttempts: number;
  attemptsRemaining: number;
  status: string;
  locked: boolean;
  reuploadGranted: boolean;
  uploadedCount: number;
  uploadedBytes: number;
  avatarNames: string[];
  stagedFiles: File[];
  uploadReason: string;
  onUploadReasonChange: (val: string) => void;
  videoMeta?: Record<string, SelectedVideoMeta>;
  onPreviewVideo?: (f: File) => void;
  onAddFiles: (l: FileList | null) => void;
  onRemoveStaged: (idx: number) => void;
  onClearStaged: () => void;
  onStartUpload: () => void;
  snap: BatchSnapshot | null;
  onRetryFailed: () => void;
  onClearSnap: () => void;
  onRequestPermission: () => void;
}

function CategoryUploadSection({
  title,
  subtitle,
  kind,
  attemptsUsed,
  maxAttempts,
  attemptsRemaining,
  status,
  locked,
  reuploadGranted,
  uploadedCount,
  uploadedBytes,
  avatarNames,
  stagedFiles,
  uploadReason,
  onUploadReasonChange,
  videoMeta,
  onPreviewVideo,
  onAddFiles,
  onRemoveStaged,
  onClearStaged,
  onStartUpload,
  snap,
  onRetryFailed,
  onClearSnap,
  onRequestPermission,
}: CategorySectionProps) {
  const folderRef = React.useRef<HTMLInputElement>(null);
  const filesRef = React.useRef<HTMLInputElement>(null);
  const [drag, setDrag] = React.useState(false);

  const isPhoto = kind === "photo";
  const isDark = isPhoto; // Left folder = Dark (#1C0D06) Photos, Right folder = Crisp White (#FFFFFF) Videos
  const accept = isPhoto
    ? "image/*,.cr2,.cr3,.nef,.arw,.raf,.orf,.dng,.rw2,.heic"
    : "video/*,.mxf,.mts,.r3d,.braw";

  const stagedBytes = stagedFiles.reduce((a, f) => a + f.size, 0);
  const running = (snap?.uploading ?? 0) + (snap?.queued ?? 0) > 0;
  const hasFailed = (snap?.failed ?? 0) > 0;
  const justDone =
    !!snap && !running && !hasFailed && snap.done === snap.total && snap.total > 0;

  // Create object URLs for up to 12 photo thumbnails in staging
  const [thumbUrls, setThumbUrls] = React.useState<
    { name: string; size: number; url?: string; idx: number }[]
  >([]);
  React.useEffect(() => {
    if (!isPhoto || stagedFiles.length === 0) {
      setThumbUrls([]);
      return;
    }
    const slice = stagedFiles.slice(0, 12);
    const created: string[] = [];
    const list = slice.map((f, idx) => {
      const canThumb = f.type.startsWith("image/") && f.size < 30 * 1024 * 1024;
      const u = canThumb ? URL.createObjectURL(f) : undefined;
      if (u) created.push(u);
      return { name: f.name, size: f.size, url: u, idx };
    });
    setThumbUrls(list);
    return () => {
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [isPhoto, stagedFiles]);

  const totalDisplayCount = uploadedCount + stagedFiles.length;
  const totalDisplayBytes = uploadedBytes + stagedBytes;
  const previewCircleUrls = thumbUrls
    .map((t) => t.url)
    .filter((u): u is string => !!u);

  const folderSubtitle =
    stagedFiles.length > 0
      ? `${n(uploadedCount)} uploaded · +${n(stagedFiles.length)} ready (${fmtBytes(stagedBytes)})`
      : `${n(uploadedCount)} ${uploadedCount === 1 ? "file" : "files"}, ${fmtBytes(totalDisplayBytes)}`;

  return (
    <SculptedStudioFolder
      variant={isDark ? "dark" : "light"}
      title={`${title} (${n(totalDisplayCount)})`}
      subtitle={folderSubtitle}
      thumbs={previewCircleUrls}
      avatarNames={avatarNames}
      totalFilesCount={totalDisplayCount}
      dragActive={drag && !locked && !running}
      onDragOver={(e) => {
        if (locked || running) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (locked || running) return;
        e.preventDefault();
        setDrag(false);
        onAddFiles(e.dataTransfer.files);
      }}
      onHeaderClick={() => {
        if (!locked && !running) filesRef.current?.click();
      }}
      badge={
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold",
              status === "approved"
                ? isDark
                  ? "bg-[#FAF6F0] text-[#1C0D06]"
                  : "bg-[#1C0D06] text-[#FAF6F0]"
                : status === "rejected"
                ? "bg-[#6B4A3A] text-white"
                : locked
                ? isDark
                  ? "bg-[#FAF6F0]/18 text-[#FAF6F0]"
                  : "bg-[#E5E1D6] text-[#1C0D06]"
                : "bg-[#6B4A3A] text-white"
            )}
          >
            {locked && status !== "approved" && status !== "rejected" && (
              <Lock size={10} />
            )}
            <span>
              {status === "approved"
                ? "✓ Approved"
                : status === "rejected"
                ? "Re-Upload Active"
                : locked
                ? "Locked"
                : reuploadGranted
                ? "Re-Upload Ready"
                : "Active"}
            </span>
          </span>
        </div>
      }
    >
      <div
        className={cn(
          "space-y-3.5 border-t pt-4",
          isDark ? "border-[#FAF6F0]/14" : "border-[#E6E2D6]"
        )}
      >
        {/* Hidden file & folder inputs */}
        <input
          ref={folderRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            onAddFiles(e.target.files);
            e.target.value = "";
          }}
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        />
        <input
          ref={filesRef}
          type="file"
          multiple
          accept={accept}
          hidden
          onChange={(e) => {
            onAddFiles(e.target.files);
            e.target.value = "";
          }}
        />

        {/* Already uploaded confirmation chip */}
        {uploadedCount > 0 && (
          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-xs",
              isDark
                ? "border-[#C48A5A]/40 bg-[#2C180E] text-[#FAF6F0]"
                : "border-[#E7D6C1] bg-[#E7D6C1] text-[#1C0D06]"
            )}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 size={14} className="shrink-0 text-[#C48A5A]" />
              <span>
                <b>{n(uploadedCount)}</b> {isPhoto ? "photo(s)" : "video(s)"} saved in Google Drive
              </span>
            </span>
            <span className="font-mono text-[11px] font-bold opacity-80">
              {fmtBytes(uploadedBytes)}
            </span>
          </div>
        )}

        {/* Locked State vs Direct Upload Dropzone inside the Folder */}
        {locked ? (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs",
              isDark
                ? "border-[#FAF6F0]/18 bg-[#2C180E] text-[#FAF6F0]"
                : "border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06]"
            )}
          >
            <div className="flex items-center gap-2 font-semibold">
              <Lock size={15} className="shrink-0 text-[#C48A5A]" />
              <span>
                {status === "approved"
                  ? `${title} approved by Admin.`
                  : `${title} upload locked (1-time upload completed).`}
              </span>
            </div>
          </div>
        ) : (
          !running && (
            <div
              className={cn(
                "rounded-2xl border-2 border-dashed p-4 transition",
                drag
                  ? "border-[#C48A5A] bg-[#6B4A3A]/15"
                  : isDark
                  ? "border-[#FAF6F0]/22 bg-[#2C180E]/75 hover:border-[#C48A5A]"
                  : "border-[#D4CFC2] bg-[#FAF6F0]/75 hover:border-[#C48A5A]"
              )}
            >
              <p
                className={cn(
                  "text-xs font-medium",
                  isDark ? "text-[#E7D6C1]" : "text-[#6E5340]"
                )}
              >
                {subtitle}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => filesRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#6B4A3A] px-4 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-4px_rgba(196,138,90,0.45)] transition hover:bg-[#5B3E30] active:scale-95"
                >
                  <Files size={14} /> Select {isPhoto ? "Photos" : "Videos"}
                </button>
                <button
                  type="button"
                  onClick={() => folderRef.current?.click()}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition active:scale-95",
                    isDark
                      ? "border-[#FAF6F0]/25 bg-[#FAF6F0]/12 text-[#FAF6F0] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                      : "border-[#D4CFC2] bg-white text-[#1C0D06] hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                  )}
                >
                  <FolderUp size={14} /> Select Folder
                </button>
              </div>
            </div>
          )
        )}

        {/* Staged Files Preview & Upload CTA Right Inside the Folder */}
        {stagedFiles.length > 0 && !running && (
          <div
            className={cn(
              "space-y-3 rounded-2xl border p-3.5",
              isDark
                ? "border-[#FAF6F0]/18 bg-[#2C180E]"
                : "border-[#E7D6C1] bg-[#FAF6F0]"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className={cn("font-semibold", isDark ? "text-white" : "text-[#1C0D06]")}>
                Ready: <b>{n(stagedFiles.length)}</b> {isPhoto ? "photo(s)" : "video(s)"} ·{" "}
                <span className="font-mono">{fmtBytes(stagedBytes)}</span>
              </div>
              <button
                type="button"
                onClick={onClearStaged}
                className={cn(
                  "text-xs font-bold underline",
                  isDark ? "text-[#E7D6C1] hover:text-white" : "text-[#6E5340] hover:text-[#1C0D06]"
                )}
              >
                Clear all
              </button>
            </div>

            {isPhoto ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {thumbUrls.map((t) => (
                  <div
                    key={`${t.name}-${t.idx}`}
                    className="group relative overflow-hidden rounded-xl border border-[#FAF6F0]/20 bg-[#140905] p-1 text-[10.5px] text-[#FAF6F0]"
                  >
                    <div className="aspect-square w-full overflow-hidden rounded-lg bg-[#140905]">
                      {t.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={t.url} alt={t.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-[10px] text-[#E7D6C1]">
                          RAW
                        </div>
                      )}
                    </div>
                    <div className="mt-1 truncate font-medium" title={t.name}>
                      {t.name}
                    </div>
                    <div className="text-[10px] text-[#E7D6C1] tabular-nums">{fmtBytes(t.size)}</div>
                    <button
                      type="button"
                      onClick={() => onRemoveStaged(t.idx)}
                      title="Remove before uploading"
                      className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-[#6B4A3A]"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
                {stagedFiles.length > 12 && (
                  <div className="grid place-items-center rounded-xl border border-dashed border-[#FAF6F0]/25 bg-[#140905] p-2 text-center text-xs font-semibold text-[#E7D6C1]">
                    +{n(stagedFiles.length - 12)} more
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#E2DDD0] rounded-xl border border-[#E7D6C1] bg-white text-[#1C0D06]">
                {stagedFiles.slice(0, 20).map((f, idx) => {
                  const meta = videoMeta?.[fileSig(f)];
                  return (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onPreviewVideo?.(f)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C0D06] text-[#C48A5A] hover:opacity-90"
                          title="Preview video before upload"
                        >
                          <Play size={13} />
                        </button>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#1C0D06]">{f.name}</div>
                          <div className="text-[11px] text-[#6E5340] tabular-nums">
                            {fmtBytes(f.size)}
                            {meta?.durationSec ? ` · ${fmtDuration(meta.durationSec)}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPreviewVideo?.(f)}
                          className="rounded-full border border-[#D4CFC2] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#1C0D06] hover:border-[#C48A5A]"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStaged(idx)}
                          className="rounded-full p-1.5 text-[#6E5340] hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
                          title="Remove video"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onStartUpload}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#6B4A3A] py-3 text-xs font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] active:scale-[0.99]"
            >
              Upload {n(stagedFiles.length)} {isPhoto ? "Photo(s)" : "Video(s)"} ({fmtBytes(stagedBytes)})
            </button>
          </div>
        )}

        {/* Live Upload Progress & Retry Failed Inside the Folder */}
        {snap && (running || hasFailed || justDone) && (
          <div className="space-y-3 rounded-2xl bg-[#140905] p-4 text-[#FAF6F0]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#E7D6C1]">
                  {running
                    ? `Uploading ${title}…`
                    : justDone
                    ? `${title} Completed`
                    : `${title} Paused with Errors`}
                </div>
                <div className="mt-0.5 text-base font-extrabold tabular-nums">
                  {snap.pct}% · {n(snap.done)}/{n(snap.total)} files ({fmtBytes(snap.bytesDone)} /{" "}
                  {fmtBytes(snap.bytesTotal)})
                </div>
              </div>
              {running && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF6F0]/12 px-3 py-1 text-xs tabular-nums">
                  <Zap size={13} className="text-[#C48A5A]" />
                  {snap.speed > 0 ? `${fmtBytes(snap.speed)}/s` : "starting…"} · {fmtEta(snap.etaSec)}
                </div>
              )}
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-[#FAF6F0]/15">
              <div
                className="h-full rounded-full bg-[#6B4A3A] transition-all duration-300"
                style={{ width: `${snap.pct}%` }}
              />
            </div>

            {snap.waitingForNetwork && (
              <div className="flex items-center gap-2 rounded-xl bg-[#2C180E] px-3 py-2 text-xs text-[#FAF6F0]">
                <WifiOff size={14} className="text-[#C48A5A]" /> Waiting for network — will resume automatically.
              </div>
            )}

            {running && snap.current.length > 0 && (
              <ul className="space-y-1 text-xs">
                {snap.current.map((c) => (
                  <li key={c.name} className="flex items-center justify-between gap-2 text-[#E7D6C1]">
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono">{c.pct}%</span>
                  </li>
                ))}
              </ul>
            )}

            {hasFailed && (
              <div className="space-y-2 rounded-xl border border-[#C48A5A]/40 bg-[#2C180E] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#FAF6F0]">
                    <AlertTriangle size={14} className="text-[#C48A5A]" /> {n(snap.failed)} file(s) failed (Attempt NOT deducted)
                  </span>
                  <button
                    type="button"
                    onClick={onRetryFailed}
                    className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-3 py-1.5 text-xs font-bold text-[#1C0D06] hover:brightness-95"
                  >
                    <RotateCcw size={12} /> Retry Failed
                  </button>
                </div>
                <ul className="max-h-24 space-y-1 overflow-auto text-[11px] text-[#E7D6C1]">
                  {snap.failedItems.map((f) => (
                    <li key={f.id} className="flex justify-between gap-2">
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0">{f.error}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {justDone && (
              <div className="flex items-center justify-between pt-1 text-xs text-[#C48A5A]">
                <span className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 size={15} /> Upload completed ✓ — {n(snap.done)} file(s) saved
                </span>
                <button
                  type="button"
                  onClick={onClearSnap}
                  className="text-[#E7D6C1] underline hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </SculptedStudioFolder>
  );
}

function ScreenshotsProofSection({
  projectId,
  eventId,
  memberId,
  memberName,
  counted,
  existing,
  onSaveProof,
}: {
  projectId: string;
  eventId: string;
  memberId: string;
  memberName: string;
  counted: { files: number; bytes: number };
  existing?: Handover;
  onSaveProof: (p: Partial<Handover>) => void;
}) {
  const [selectedImgs, setSelectedImgs] = React.useState<File[]>([]);
  const [previews, setPreviews] = React.useState<{ name: string; url: string; size: number }[]>([]);
  const [files, setFiles] = React.useState(existing?.proofFiles ? String(existing.proofFiles) : "");
  const [gb, setGb] = React.useState(existing?.proofGb ? String(existing.proofGb) : "");
  const [note, setNote] = React.useState("");
  const [pct, setPct] = React.useState<number | null>(null);
  const [signedHistory, setSignedHistory] = React.useState<HandoverViewScreenshot[]>([]);

  React.useEffect(() => {
    const urls = selectedImgs.map((f) => ({ name: f.name, url: URL.createObjectURL(f), size: f.size }));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u.url));
  }, [selectedImgs]);

  // Reset local proof inputs & history immediately whenever Admin resets this handover
  React.useEffect(() => {
    if (!existing?.resetAt) return;
    if ((existing.screenshots?.length ?? 0) === 0 && !existing.proofKey) {
      setSignedHistory([]);
      setSelectedImgs([]);
      setFiles("");
      setGb("");
      setNote("");
    }
  }, [existing?.resetAt, existing?.screenshots?.length, existing?.proofKey]);

  // Load signed URLs for proof history so crew can preview & download their submitted screenshots
  React.useEffect(() => {
    if (!existing?.id || !getToken()) {
      setSignedHistory([]);
      return;
    }
    if ((existing.screenshots?.length ?? 0) === 0 && !existing.proofKey) {
      setSignedHistory([]);
      return;
    }
    let cancelled = false;
    void getHandoverFileUrls(existing.id, true)
      .then((r) => {
        if (cancelled) return;
        const resetMs = existing.resetAt ? Date.parse(existing.resetAt) : NaN;
        const validScreenshots = (r.screenshots ?? []).filter((sc) => {
          if (Number.isNaN(resetMs)) return true;
          const upMs = sc.uploadedAt ? Date.parse(sc.uploadedAt) : NaN;
          return !Number.isNaN(upMs) && upMs > resetMs + 1000;
        });
        if (validScreenshots.length > 0) {
          setSignedHistory(validScreenshots);
        } else if (r.proof && !existing.resetAt) {
          setSignedHistory([
            {
              id: "legacy",
              key: r.proof.key ?? "proof",
              fileName: r.proof.name,
              declaredFiles: existing.proofFiles,
              declaredGb: existing.proofGb,
              uploadedAt: existing.submittedAt ?? nowIso(),
              url: r.proof.url,
              downloadUrl: r.proof.downloadUrl ?? r.proof.url,
            },
          ]);
        } else {
          setSignedHistory([]);
        }
      })
      .catch(() => {
        if (!cancelled) setSignedHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [existing?.id, existing?.resetAt, existing?.screenshots?.length, existing?.proofKey, existing?.proofFiles, existing?.proofGb, existing?.submittedAt]);

  const sentFiles = Number(files) || 0;
  const sentGb = Number(gb) || 0;
  const countedGb = counted.bytes / 1024 ** 3;
  const matches =
    sentFiles > 0 &&
    sentGb > 0 &&
    sentFiles === counted.files &&
    Math.abs(sentGb - countedGb) <= Math.max(0.5, countedGb * 0.02);
  const mismatch = sentFiles > 0 && sentGb > 0 && !matches;

  const handleUploadProofs = async () => {
    if (selectedImgs.length === 0 && !existing?.proofKey) {
      toast("Select at least one screenshot image to upload", "bad");
      return;
    }
    try {
      setPct(0);
      const newScreenshots: HandoverScreenshot[] = [...(existing?.screenshots ?? [])];
      let latestKey = existing?.proofKey;
      let latestName = existing?.proofName;

      for (let i = 0; i < selectedImgs.length; i++) {
        const img = selectedImgs[i];
        const key = getToken()
          ? await uploadProof(projectId, eventId, img, (p) => setPct(Math.round(((i + p / 100) / selectedImgs.length) * 100)), memberId)
          : `local/proof/${img.name}`;
        latestKey = key;
        latestName = img.name;
        newScreenshots.unshift({
          id: uid("sc"),
          key,
          fileName: img.name,
          sizeBytes: img.size,
          declaredFiles: sentFiles || undefined,
          declaredGb: sentGb || undefined,
          note: note.trim() || undefined,
          uploadedAt: nowIso(),
          uploadedBy: memberName,
          status: "pending",
        });
      }

      onSaveProof({
        proofKey: latestKey,
        proofName: latestName,
        proofFiles: sentFiles || existing?.proofFiles,
        proofGb: sentGb || existing?.proofGb,
        screenshots: newScreenshots,
        proofStatus: "uploaded",
      });
      setSelectedImgs([]);
      setNote("");
      toast("Screenshot proof(s) uploaded! (0 Photo/Video attempts used)", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not upload screenshot proof", "bad");
    } finally {
      setPct(null);
    }
  };

  const historyList = signedHistory.length > 0 ? signedHistory : ((existing?.screenshots ?? []) as HandoverViewScreenshot[]);

  return (
    <section className="rounded-[26px] border border-[#E7D6C1] bg-[#FAF6F0] p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] space-y-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#1C0D06] to-[#C48A5A] text-white shadow-xs">
            <ScanLine size={21} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#1C0D06] px-2 py-0.5 text-[10px] font-bold text-white">
                SECTION C
              </span>
              <h2 className="text-base font-bold text-[#1C0D06]">Screenshots / Proof Upload</h2>
              <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                Unlimited Attempts
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6E5340]">
              Upload Folder Properties / Get Info / Memory Card screenshots at any time. Never consumes Photo or Video attempts.
            </p>
          </div>
        </div>
      </div>

      {/* Multiple Screenshot Selection */}
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#E7D6C1] bg-white p-4 transition hover:border-[#C48A5A]">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
            <ImagePlus size={22} />
          </span>
          <div>
            <div className="text-sm font-bold text-[#1C0D06]">
              {selectedImgs.length > 0
                ? `${selectedImgs.length} screenshot(s) selected`
                : "Select Screenshot / Proof Images (Multiple allowed)"}
            </div>
            <div className="text-xs text-[#6E5340]">PNG, JPG, WEBP up to 15 MB each · Upload at any time</div>
          </div>
        </div>
        <span className="rounded-xl bg-[#1C0D06] px-3.5 py-2 text-xs font-bold text-white">Browse Screenshots</span>
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []).filter((f) => {
              if (f.size > 15_000_000) {
                toast(`${f.name} is over 15 MB`, "bad");
                return false;
              }
              return true;
            });
            if (list.length) setSelectedImgs((prev) => [...prev, ...list]);
            e.target.value = "";
          }}
        />
      </label>

      {/* Selected Previews */}
      {previews.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {previews.map((p, idx) => (
            <div key={`${p.name}-${idx}`} className="relative overflow-hidden rounded-xl border border-line bg-field p-1.5 text-xs">
              <img src={p.url} alt={p.name} className="h-24 w-full rounded-lg object-cover" />
              <div className="mt-1 truncate font-medium text-ink">{p.name}</div>
              <button
                type="button"
                onClick={() => setSelectedImgs((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute right-2 top-2 rounded-full bg-black/70 p-1 text-white hover:bg-rose-600"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Optional Folder Properties Numbers + Note */}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-muted">
          Files shown in Properties
          <input
            inputMode="numeric"
            value={files}
            onChange={(e) => setFiles(e.target.value.replace(/\D/g, ""))}
            placeholder="e.g. 1325"
            className="mt-1 w-full rounded-field border border-line bg-field px-3 py-2.5 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Size shown in Properties (GB)
          <input
            inputMode="decimal"
            value={gb}
            onChange={(e) => setGb(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="e.g. 64.5"
            className="mt-1 w-full rounded-field border border-line bg-field px-3 py-2.5 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand"
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Proof Note (Optional)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Card 1 + Card 2 folder properties"
            className="mt-1 w-full rounded-field border border-line bg-field px-3 py-2.5 text-sm text-ink outline-none focus:border-brand"
          />
        </label>
      </div>

      {matches && (
        <div className="flex items-center gap-2 rounded-xl bg-ok-soft px-3 py-2 text-xs font-medium text-ok">
          <CheckCircle2 size={14} /> Matches uploaded files ({n(counted.files)} files · {fmtBytes(counted.bytes)})
        </div>
      )}
      {mismatch && (
        <div className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-xs text-ink">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" /> Uploaded {n(counted.files)} files ·{" "}
          {fmtBytes(counted.bytes)}, declared {n(sentFiles)} files · {sentGb} GB. Both will be visible to Admin.
        </div>
      )}

      <button
        type="button"
        onClick={handleUploadProofs}
        disabled={(selectedImgs.length === 0 && !existing?.proofKey) || pct !== null}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] py-3 text-sm font-bold text-white shadow-[0_8px_20px_-4px_rgba(196,138,90,0.45)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-40"
      >
        {pct !== null ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Uploading Screenshot Proof {pct}%…
          </>
        ) : selectedImgs.length > 0 ? (
          `Upload ${selectedImgs.length} Screenshot Proof(s)`
        ) : (
          "Update Proof Numbers"
        )}
      </button>

      {/* Proof Submission History */}
      {historyList.length > 0 && (
        <div className="space-y-2 border-t border-line pt-3">
          <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <History size={13} className="text-muted" /> Proof Submission History ({historyList.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {historyList.map((sc) => (
              <div key={sc.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-field/40 p-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  {sc.url ? (
                    <img src={sc.url} alt={sc.fileName} className="h-10 w-10 shrink-0 rounded-lg object-cover border border-line" />
                  ) : (
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-card border border-line text-muted">
                      <FileCheck size={16} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{sc.fileName}</div>
                    <div className="text-[10px] text-muted">
                      {sc.declaredFiles ? `${sc.declaredFiles} files · ${sc.declaredGb ?? 0} GB · ` : ""}
                      {sc.uploadedAt ? dShort(sc.uploadedAt.slice(0, 10)) : ""}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {sc.url && (
                    <a href={sc.url} target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-card px-2 py-1 font-semibold text-brand hover:bg-field">
                      Preview
                    </a>
                  )}
                  {(sc.downloadUrl || sc.url) && (
                    <a href={sc.downloadUrl ?? sc.url} download={sc.fileName} target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-card p-1 text-ink hover:bg-field" title="Download">
                      <Download size={13} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
