// Footage hand-over and editing: shoot → footage link → editor (next day) → ready → client review (approve / changes loop) → done.
import { z } from "zod";
import type {
  CategoryReviewStatus, DeliverableKind, Handover, HandoverAuditEntry, HandoverFileItem,
  HandoverPermissionRequest, HandoverRejectionEntry, HandoverScreenshot, HandoverUploadSession, Project, ProofComment, Task, TaskStatus,
} from "../domain/types.js";
import { projectMoney } from "../domain/rules.js";
import { consolidate, planDue, planOf, roundsUsed } from "../domain/post.js";
import { addDays, dShort, rupee } from "../lib/dates.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { DRIVE_RE, parse, zDate, zId } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { nowIso, today, timeNow } from "../lib/clock.js";
import { randomToken } from "../lib/crypto.js";
import { tx } from "../db/connection.js";
import { addPublicToken, resolvePublicToken } from "../db/repo.js";
import { feature, getMember, getProject, getTask, log, message, notify, patchProject, publicUrl, snapshot, type Ctx } from "./ctx.js";
import { presignUpload, presignVideoUpload, presignPdfUpload, finalizeUpload, alertIfNeeded, signGetUrl, signGetUrls, createZipDownloadUrl, archiveDriveFiles, folderInfo, storageConfigured, deletePhoto, driveWebViewUrl, listCrewDriveFolderFiles, inspectDriveFileIds, sessionFolderLabel, sessionDisplayLabel, type DiscoveredSessionFolder, type DriveTarget } from "./storage.js";
import { autoComplete, sendPaymentRequest } from "./payments.js";

const driveLinks = (s: string) => s.split(/\s+/).filter(Boolean);

const HandoverFileSchema = z.object({
  key: z.string().min(1),
  thumbKey: z.string().optional(),
  fileName: z.string().min(1),
  type: z.enum(["photo", "video", "screenshot"]),
  sizeBytes: z.number().min(0).optional(),
  durationSec: z.number().min(0).optional(),
  importedInto: z.string().optional(),
  uploadedAt: z.string().optional(),
  uploadedBy: z.string().optional(),
  status: z.enum(["active", "approved", "rejected", "deleted"]).optional(),
  rejectedReason: z.string().optional(),
  rejectedBy: z.string().optional(),
  rejectedAt: z.string().optional(),
  driveWebUrl: z.string().optional(),
  batchNumber: z.number().int().min(1).optional(),
  uploadReason: z.string().max(500).optional(),
  sessionFolderUrl: z.string().optional(),
});

const HandoverUploadSessionSchema = z.object({
  sessionNumber: z.number().int().min(1),
  label: z.string().min(1),
  uploadedAt: z.string(),
  uploadedBy: z.string(),
  reason: z.string().max(500).optional(),
  photoCount: z.number().int().min(0),
  videoCount: z.number().int().min(0),
  totalBytes: z.number().min(0),
  driveFolderId: z.string().optional(),
  driveFolderUrl: z.string().optional(),
});

const HandoverScreenshotSchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  fileName: z.string().min(1),
  sizeBytes: z.number().min(0).optional(),
  declaredFiles: z.number().int().min(0).optional(),
  declaredGb: z.number().min(0).optional(),
  note: z.string().max(500).optional(),
  uploadedAt: z.string(),
  uploadedBy: z.string().optional(),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  rejectedReason: z.string().optional(),
});

// =============== HANDOVER ===============
export const HandoverInput = z.object({
  projectId: zId, eventId: zId, memberId: zId.optional(),
  mode: z.enum(["drive", "hard_disk", "pen_drive", "card", "direct"]),
  link: z.string().trim().max(1500).optional(),
  fileKeys: z.array(z.string().min(1)).max(10000).optional(),
  files: z.array(HandoverFileSchema).max(10000).optional(),
  photos: z.number().int().min(0).max(1_000_000).optional(),
  videos: z.number().int().min(0).max(100_000).optional(),
  sizeGb: z.number().min(0).max(100_000).optional(),
  // Ch 9.2 / 9.3: crew-entered proof, screenshot of the folder properties, folder tag (decides which task the files feed)
  tag: z.enum(["candid_photo", "trad_photo", "candid_video", "trad_video", "drone", "other"]).optional(),
  declaredFiles: z.number().int().min(0).max(1_000_000).optional(), declaredGb: z.number().min(0).max(100_000).optional(),
  screenshot: z.string().max(1_500_000).optional(), screenshotName: z.string().trim().max(200).optional(), folderPath: z.string().trim().max(400).optional(),
  // direct uploads: the properties-screenshot lives in the member's Drive folder; the numbers are what the crew read off it
  proofKey: z.string().min(1).optional(), proofName: z.string().trim().max(200).optional(),
  proofFiles: z.number().int().min(0).max(1_000_000).optional(), proofGb: z.number().min(0).max(100_000).optional(),
  uploadComplete: z.boolean().optional(),
  // SOP extensions
  batchCategory: z.enum(["photo", "video", "screenshot"]).optional(),
  incrementAttempt: z.boolean().optional(),
  uploadReason: z.string().trim().max(500).optional(),
  sessionNumber: z.number().int().min(1).optional(),
  uploadSessions: z.array(HandoverUploadSessionSchema).max(100).optional(),
  photoAttemptsUsed: z.number().int().min(0).optional(),
  photoMaxAttempts: z.number().int().min(1).optional(),
  photoStatus: z.enum(["pending", "uploaded", "approved", "rejected"]).optional(),
  videoAttemptsUsed: z.number().int().min(0).optional(),
  videoMaxAttempts: z.number().int().min(1).optional(),
  videoStatus: z.enum(["pending", "uploaded", "approved", "rejected"]).optional(),
  screenshots: z.array(HandoverScreenshotSchema).max(500).optional(),
  proofStatus: z.enum(["pending", "uploaded", "approved", "rejected"]).optional(),
  locked: z.boolean().optional(),
  deadline: z.string().optional(),
});

/** Ch 9.2: for Drive uploads the counted files / size must match what the crew declared (2 % or 0.5 GB tolerance). */
export const handoverMismatch = (h: { mode: string; declaredFiles?: number; declaredGb?: number; photos?: number; videos?: number; sizeGb?: number }) => {
  const counted = (h.photos ?? 0) + (h.videos ?? 0), gb = h.sizeGb ?? 0;
  return h.mode === "drive" && (h.declaredFiles ?? 0) > 0 && counted > 0 && (h.declaredFiles !== counted || Math.abs((h.declaredGb ?? 0) - gb) > Math.max(0.5, gb * 0.02));
};

async function actorLabel(c: Ctx, fallbackMemberId?: string): Promise<{ name: string; role: "crew" | "admin" }> {
  const mid = c.user.memberId || fallbackMemberId;
  const m = mid ? await getMember(c, mid).catch(() => undefined) : undefined;
  const role: "crew" | "admin" = c.user.role === "crew" ? "crew" : "admin";
  return { name: m?.name ?? (role === "admin" ? "Studio Admin" : "Crew Member"), role };
}

function appendAudit(list: HandoverAuditEntry[] | undefined, entry: Omit<HandoverAuditEntry, "id" | "at">): HandoverAuditEntry[] {
  const next: HandoverAuditEntry = { id: uid("au"), at: nowIso(), ...entry };
  return [next, ...(list ?? [])].slice(0, 250);
}

/** Crew folder layout in the studio's Google Drive (the crew never sees Drive):
 *  All Projects / <crew member> / <date · client · event> / [Upload 01 – First Upload] / Photos / Original | Videos / Original | Verification
 *  Only a crew member who is allocated to that shoot can upload to it — checked here, not just in the screen. */
async function crewTarget(c: Ctx, projectId: string, eventId: string, sub: "Photos" | "Videos" | "Verification" | null, actAs?: string, sessionNumber?: number): Promise<{ target: DriveTarget; memberId?: string }> {
  const p = await getProject(c, projectId); // 404s if not this studio's project
  const ev = p.events.find((e) => e.id === eventId);
  if (!ev || ev.cancelled) throw notFound("Shoot not found");
  const memberId = c.user.role === "crew" ? c.user.memberId : actAs; // a crew member can only ever upload as themselves
  const member = memberId ? (await getMember(c, memberId))?.name : undefined;
  const sessionSeg = sessionNumber && sessionNumber >= 1 && (sub === "Photos" || sub === "Videos") ? [sessionFolderLabel(sessionNumber)] : [];
  const subSeg = sub === "Photos" || sub === "Videos" ? [sub, "Original"] : sub ? [sub] : [];
  return {
    memberId,
    target: { projectId, eventId, fromRoot: true, path: [member || "Team", `${ev.date} · ${p.clientName} · ${ev.name}`, ...sessionSeg, ...subSeg] },
  };
}

export async function presignFootagePhoto(c: Ctx, projectId: string, eventId: string, fileName: string, contentType: string, actAs?: string, sessionNumber?: number) {
  const video = /^video\//.test(contentType) || /\.(mp4|mov|mxf|avi|mkv|m4v|mts|r3d|braw)$/i.test(fileName);
  const { target, memberId } = await crewTarget(c, projectId, eventId, video ? "Videos" : "Photos", actAs, sessionNumber);

  // SOP Server-Side Enforcement: Check Lock & Category Upload Attempt Counters
  if (memberId) {
    const existing = (await c.docs.list<Handover>("handovers")).find(
      (x) => x.projectId === projectId && x.eventId === eventId && x.memberId === memberId
    );
    if (existing) {
      const catReupload = video ? existing.videoReuploadGranted : existing.photoReuploadGranted;
      if (existing.locked && !catReupload) {
        throw badRequest("This handover session is locked (Finish & Lock). Request Admin authorization to unlock before uploading.");
      }
      const planDefaultMax = 1;
      if (!video) {
        if (existing.photoStatus === "approved" && !existing.photoReuploadGranted) {
          throw badRequest("Photos are already approved by Admin and locked.");
        }
        const used = existing.photoAttemptsUsed ?? 0;
        const max = Math.max(planDefaultMax, existing.photoMaxAttempts ?? planDefaultMax);
        if (used >= max && !existing.photoReuploadGranted) {
          throw badRequest(`Photo upload limit reached (${used}/${max} attempts used). Request Admin permission for additional attempts.`);
        }
      } else {
        if (existing.videoStatus === "approved" && !existing.videoReuploadGranted) {
          throw badRequest("Videos are already approved by Admin and locked.");
        }
        const used = existing.videoAttemptsUsed ?? 0;
        const max = Math.max(planDefaultMax, existing.videoMaxAttempts ?? planDefaultMax);
        if (used >= max && !existing.videoReuploadGranted) {
          throw badRequest(`Video upload limit reached (${used}/${max} attempts used). Request Admin permission for additional attempts.`);
        }
      }
    }
  }

  return video ? await presignVideoUpload(c, target, fileName, contentType) : await presignUpload(c, target, fileName, contentType);
}

/** F5: the properties screenshot goes to <member> / <event> / Verification. Unlimited attempts by SOP. */
export async function presignProof(c: Ctx, projectId: string, eventId: string, fileName: string, contentType: string, actAs?: string) {
  if (!/^image\//.test(contentType)) throw badRequest("The proof must be an image (screenshot)");
  const { target } = await crewTarget(c, projectId, eventId, "Verification", actAs);
  return await presignUpload(c, target, fileName, contentType);
}

export async function confirmFootagePhoto(c: Ctx, raw: unknown) {
  const x = parse(z.object({ key: z.string().min(1), sizeBytes: z.number().int().min(1), contentType: z.string().optional(), driveId: z.string().optional() }), raw);
  const { key, sizeBytes } = await finalizeUpload(c, x.key, x.sizeBytes, { skipThumb: true, driveId: x.driveId }); // no server-side previews: the admin opens the real file from Drive
  const alert = await alertIfNeeded(c);
  return { key, sizeBytes, alert, driveWebUrl: driveWebViewUrl(key) };
}

export async function confirmProof(c: Ctx, raw: unknown) {
  const x = parse(z.object({ key: z.string().min(1), sizeBytes: z.number().int().min(1), driveId: z.string().optional() }), raw);
  const { key, sizeBytes } = await finalizeUpload(c, x.key, x.sizeBytes, { skipThumb: true, driveId: x.driveId });
  return { key, sizeBytes, driveWebUrl: driveWebViewUrl(key) };
}

/** Merge two file arrays without duplicates (preferring real Google Drive IDs over local/ demo keys, and preserving upload batchNumber 1, 2, 3... and uploadReason). */
function mergeHandoverFiles(
  existing: HandoverFileItem[] = [],
  incoming: HandoverFileItem[] = [],
  defaultActor?: string,
  now = nowIso(),
  incomingBatchNumber?: number,
  incomingReason?: string,
  incomingSessionFolderUrl?: string
): HandoverFileItem[] {
  const bySig = new Map<string, HandoverFileItem>();
  const sigOf = (f: HandoverFileItem) => `${f.fileName.toLowerCase()}::${f.sizeBytes ?? 0}`;
  for (const f of existing) {
    const s = sigOf(f);
    bySig.set(s, {
      ...f,
      batchNumber: f.batchNumber ?? 1,
      driveWebUrl: f.driveWebUrl ?? driveWebViewUrl(f.key),
    });
  }
  for (const f of incoming) {
    const s = sigOf(f);
    const old = bySig.get(s) ?? existing.find((x) => x.key === f.key);
    const keepRealKey = old && !old.key.startsWith("local/") && f.key.startsWith("local/") ? old.key : f.key;
    const bNum = old?.batchNumber ?? f.batchNumber ?? incomingBatchNumber ?? 1;
    const isIncomingBatch = incomingBatchNumber ? bNum === incomingBatchNumber : true;
    bySig.set(s, {
      ...old,
      ...f,
      key: keepRealKey,
      uploadedAt: old?.uploadedAt ?? f.uploadedAt ?? now,
      uploadedBy: f.uploadedBy ?? old?.uploadedBy ?? defaultActor,
      status: f.status ?? old?.status ?? "active",
      batchNumber: bNum,
      uploadReason: f.uploadReason ?? old?.uploadReason ?? (isIncomingBatch ? incomingReason : undefined),
      sessionFolderUrl: f.sessionFolderUrl ?? old?.sessionFolderUrl ?? (isIncomingBatch ? incomingSessionFolderUrl : undefined),
      driveWebUrl: f.driveWebUrl ?? old?.driveWebUrl ?? driveWebViewUrl(keepRealKey),
    });
  }
  return [...bySig.values()];
}

export function buildUploadSessions(
  files: HandoverFileItem[] = [],
  existingSessions: HandoverUploadSession[] = [],
  defaultActor = "Crew Member",
  defaultTime = nowIso(),
  driveSessionFolders: DiscoveredSessionFolder[] = [],
  fallbackDriveUrl?: string,
  incomingSessionPatch?: {
    sessionNumber: number;
    reason?: string;
    uploadedBy?: string;
    uploadedAt?: string;
    driveFolderUrl?: string;
  }
): HandoverUploadSession[] {
  const activeFiles = files.filter((f) => f.status !== "deleted");
  const sessionNums = new Set<number>([
    ...activeFiles.map((f) => f.batchNumber ?? 1),
    ...existingSessions.map((s) => s.sessionNumber),
    ...driveSessionFolders.map((d) => d.sessionNumber),
    ...(incomingSessionPatch ? [incomingSessionPatch.sessionNumber] : []),
  ]);
  const sortedNums = [...sessionNums].filter((n) => n >= 1).sort((a, b) => a - b);
  const out: HandoverUploadSession[] = [];
  for (const sNum of sortedNums) {
    const sFiles = activeFiles.filter((f) => (f.batchNumber ?? 1) === sNum);
    const prev = existingSessions.find((s) => s.sessionNumber === sNum);
    const dFolder = driveSessionFolders.find((d) => d.sessionNumber === sNum);
    const isPatch = incomingSessionPatch?.sessionNumber === sNum;
    const photoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "photo").length : (prev?.photoCount ?? 0);
    const videoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "video").length : (prev?.videoCount ?? 0);
    const totalBytes = sFiles.length > 0 ? sFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0) : (prev?.totalBytes ?? 0);
    if (photoCount === 0 && videoCount === 0 && !prev && !isPatch && !dFolder) continue;

    const latestFileTime = [...sFiles]
      .map((f) => f.uploadedAt)
      .filter((t): t is string => !!t)
      .sort()
      .pop();

    const uploadedAt =
      (isPatch && incomingSessionPatch?.uploadedAt) ||
      prev?.uploadedAt ||
      latestFileTime ||
      defaultTime;

    const uploadedBy =
      (isPatch && incomingSessionPatch?.uploadedBy) ||
      sFiles.find((f) => f.uploadedBy)?.uploadedBy ||
      prev?.uploadedBy ||
      defaultActor;

    const reason =
      (isPatch && incomingSessionPatch?.reason?.trim()) ||
      sFiles.find((f) => f.uploadReason?.trim())?.uploadReason?.trim() ||
      prev?.reason?.trim() ||
      (sNum === 1 ? "First Upload" : undefined);

    const driveFolderUrl =
      (isPatch && incomingSessionPatch?.driveFolderUrl) ||
      dFolder?.folderUrl ||
      sFiles.find((f) => f.sessionFolderUrl)?.sessionFolderUrl ||
      prev?.driveFolderUrl ||
      fallbackDriveUrl;

    out.push({
      sessionNumber: sNum,
      label: sessionDisplayLabel(sNum),
      uploadedAt,
      uploadedBy,
      reason,
      photoCount,
      videoCount,
      totalBytes,
      driveFolderId: dFolder?.folderId ?? prev?.driveFolderId,
      driveFolderUrl,
    });
  }
  return out;
}

const isFakeSeedHandover = (h: Handover) =>
  (h.id === "h1" || h.id === "h2" || h.id === "h3") &&
  (!h.files || h.files.length === 0) &&
  (!h.fileKeys || h.fileKeys.length === 0);

/** Ensure there is ONLY ONE handover record per (projectId, eventId, memberId), merging any duplicates created across multiple upload sessions while tagging Upload #1, Upload #2, Upload #3. */
const dedupeChains = new Map<string, Promise<unknown>>();
/** Serialised per studio: concurrent runs (page polling + Convert click) write the same rows in different order and Postgres reports "deadlock detected". */
export function dedupeAndMergeHandovers(c: Ctx): Promise<Handover[]> {
  const key = c.studio.id;
  const prev = dedupeChains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => dedupeAndMergeHandoversInner(c));
  dedupeChains.set(key, next);
  void next.catch(() => undefined).finally(() => { if (dedupeChains.get(key) === next) dedupeChains.delete(key); });
  return next;
}
async function dedupeAndMergeHandoversInner(c: Ctx): Promise<Handover[]> {
  const all = await c.docs.list<Handover>("handovers");
  const groups = new Map<string, Handover[]>();
  for (const h of all) {
    const k = `${h.projectId}|${h.eventId}|${h.memberId}`;
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  const out: Handover[] = [];
  for (const [, list] of groups) {
    if (list.length === 1) {
      const single = list[0];
      let needsSave = false;
      // If legacy fileKeys exist without files, convert them to file items
      if ((!single.files || single.files.length === 0) && (single.fileKeys?.length ?? 0) > 0) {
        const hydrated = await inspectDriveFileIds(single.fileKeys!);
        if (hydrated.length > 0) {
          single.files = hydrated.map((d) => ({
            key: d.key,
            fileName: d.fileName,
            type: d.type,
            sizeBytes: d.sizeBytes,
            uploadedAt: d.uploadedAt ?? single.submittedAt,
            driveWebUrl: d.driveWebUrl,
            batchNumber: d.batchNumber ?? 1,
            status: "active" as const,
          }));
          needsSave = true;
        }
      }
      if ((single.files?.length ?? 0) > 0 && (!single.uploadSessions || single.uploadSessions.length === 0)) {
        single.uploadSessions = buildUploadSessions(
          single.files,
          single.uploadSessions ?? [],
          undefined,
          single.submittedAt ?? nowIso(),
          [],
          single.driveFolderUrl
        );
        needsSave = true;
      }
      if (needsSave) await c.docs.put("handovers", single);
      out.push(single);
      continue;
    }
    // Filter out fake seed handovers if real uploads exist for the same shoot + crew member
    const real = list.filter((h) => !isFakeSeedHandover(h));
    const pool = real.length > 0 ? real : list;
    const latestResetAt = pool.reduce((max, x) => ((x.resetAt ?? "") > max ? x.resetAt! : max), "");
    // Sort chronological oldest -> newest so batchNumber 1 = 1st upload, 2 = 2nd upload, 3 = 3rd upload
    const chronological = [...pool].sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));
    // Sort so a freshly reset record wins if no newer upload exists; otherwise real Drive files + latest submittedAt wins
    pool.sort((a, b) => {
      if (latestResetAt) {
        const aAfterReset = (a.resetAt ?? "") === latestResetAt || (a.submittedAt ?? "") > latestResetAt ? 1 : 0;
        const bAfterReset = (b.resetAt ?? "") === latestResetAt || (b.submittedAt ?? "") > latestResetAt ? 1 : 0;
        if (bAfterReset !== aAfterReset) return bAfterReset - aAfterReset;
      }
      const aRealFiles = (a.files ?? []).filter((f) => !f.key.startsWith("local/")).length + (a.fileKeys ?? []).filter((k) => !k.startsWith("local/")).length;
      const bRealFiles = (b.files ?? []).filter((f) => !f.key.startsWith("local/")).length + (b.fileKeys ?? []).filter((k) => !k.startsWith("local/")).length;
      if (bRealFiles !== aRealFiles) return bRealFiles - aRealFiles;
      return (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");
    });

    const primary = pool[0];
    let mergedFiles: HandoverFileItem[] = [];
    let screenshots: HandoverScreenshot[] = [];
    let auditLog: HandoverAuditEntry[] = [];
    let rejectionHistory: HandoverRejectionEntry[] = [];
    let permissionRequests: HandoverPermissionRequest[] = [];
    let maxPhotoAtt = 0;
    let maxVideoAtt = 0;

    for (let idx = 0; idx < chronological.length; idx++) {
      const item = chronological[idx];
      const batchNum = idx + 1;
      const isBeforeReset = !!latestResetAt && (item.submittedAt ?? "") <= latestResetAt && (item.resetAt ?? "") !== latestResetAt;
      for (const au of item.auditLog ?? []) {
        if (!auditLog.some((x) => x.id === au.id)) auditLog.push(au);
      }
      for (const rj of item.rejectionHistory ?? []) {
        if (!rejectionHistory.some((x) => x.id === rj.id)) rejectionHistory.push(rj);
      }
      for (const pr of item.permissionRequests ?? []) {
        if (!permissionRequests.some((x) => x.id === pr.id)) permissionRequests.push(pr);
      }
      if (isBeforeReset) continue;
      let itemFiles = item.files ?? [];
      if (itemFiles.length === 0 && (item.fileKeys?.length ?? 0) > 0) {
        const hydrated = await inspectDriveFileIds(item.fileKeys!);
        itemFiles = hydrated.map((d) => ({
          key: d.key,
          fileName: d.fileName,
          type: d.type,
          sizeBytes: d.sizeBytes,
          uploadedAt: d.uploadedAt ?? item.submittedAt,
          driveWebUrl: d.driveWebUrl,
          batchNumber: batchNum,
          status: "active" as const,
        }));
      }
      if (latestResetAt) {
        const resetMs = Date.parse(latestResetAt);
        if (!Number.isNaN(resetMs)) {
          itemFiles = itemFiles.filter((f) => {
            const upMs = f.uploadedAt ? Date.parse(f.uploadedAt) : NaN;
            return !Number.isNaN(upMs) && upMs > resetMs + 1000;
          });
        }
      }
      mergedFiles = mergeHandoverFiles(mergedFiles, itemFiles, undefined, item.submittedAt ?? nowIso(), batchNum);
      for (const sc of item.screenshots ?? []) {
        if (latestResetAt && (sc.uploadedAt ?? "") <= latestResetAt) continue;
        if (!screenshots.some((x) => x.key === sc.key)) screenshots.push(sc);
      }
      maxPhotoAtt = Math.max(maxPhotoAtt, item.photoAttemptsUsed ?? 0);
      maxVideoAtt = Math.max(maxVideoAtt, item.videoAttemptsUsed ?? 0);
    }

    auditLog.sort((a, b) => b.at.localeCompare(a.at));
    const photos = mergedFiles.length > 0 ? mergedFiles.filter((f) => f.type === "photo").length : primary.photos ?? 0;
    const videos = mergedFiles.length > 0 ? mergedFiles.filter((f) => f.type === "video").length : primary.videos ?? 0;
    const bytes = mergedFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
    const sizeGb = mergedFiles.length > 0 ? Math.round((bytes / 1024 ** 3) * 100) / 100 : primary.sizeGb ?? 0;

    const merged: Handover = {
      ...primary,
      mode: mergedFiles.length > 0 ? "direct" : primary.mode,
      files: mergedFiles.length > 0 ? mergedFiles : primary.files,
      fileKeys: mergedFiles.length > 0 ? mergedFiles.map((f) => f.key) : primary.fileKeys,
      photos,
      videos,
      sizeGb,
      photoAttemptsUsed: Math.max(maxPhotoAtt, photos > 0 ? 1 : 0),
      videoAttemptsUsed: Math.max(maxVideoAtt, videos > 0 ? 1 : 0),
      screenshots,
      auditLog: auditLog.slice(0, 250),
      rejectionHistory,
      permissionRequests,
      uploadSessions: buildUploadSessions(
        mergedFiles.length > 0 ? mergedFiles : (primary.files ?? []),
        primary.uploadSessions ?? [],
        undefined,
        primary.submittedAt ?? nowIso(),
        [],
        primary.driveFolderUrl
      ),
    };

    // Delete all duplicate rows for this (projectId, eventId, memberId) and save only the single merged record
    for (const old of list) {
      if (old.id !== merged.id) await c.docs.remove("handovers", old.id);
    }
    await c.docs.put("handovers", merged);
    out.push(merged);
  }
  return out;
}

export interface HandoverLookupHints {
  projectId?: string;
  eventId?: string;
  memberId?: string;
  memberName?: string;
  clientName?: string;
  eventName?: string;
  eventDate?: string;
  fileKeys?: string[];
}

/** Sync actual files from the crew member's Google Drive folder (and legacy fileKeys) into the Handover record. */
async function syncHandoverWithDriveFolder(c: Ctx, h: Handover, hints?: HandoverLookupHints): Promise<Handover> {
  if (!storageConfigured()) return h;
  try {
    const p = await c.docs.get<Project>("projects", h.projectId).catch(() => undefined);
    const ev = p?.events.find((e) => e.id === h.eventId);
    const memberObj = await getMember(c, h.memberId).catch(() => undefined);

    const clientName = p?.clientName || hints?.clientName || "Karthik & Revathi";
    const eventName = ev?.name || hints?.eventName || "Reception";
    const eventDate = ev?.date || hints?.eventDate || "";
    const memberName =
      memberObj?.name ||
      hints?.memberName ||
      (h.memberId === "m_karthik" ? "Karthik Raja" : h.memberId === "m_prakash" ? "Prakash S" : "Karthik Raja");

    const evLabel = eventDate ? `${eventDate} · ${clientName} · ${eventName}` : `${clientName} · ${eventName}`;
    const resetMs = h.resetAt ? Date.parse(h.resetAt) : NaN;
    const isAfterReset = (uploadedAt?: string) => {
      if (Number.isNaN(resetMs)) return true;
      const ms = uploadedAt ? Date.parse(uploadedAt) : NaN;
      return !Number.isNaN(ms) && ms > resetMs + 1000;
    };

    // 1. Check any legacy real Drive fileKeys on h or hints (skip hints.fileKeys if handover was reset)
    const candidateKeys = [...new Set([...(h.fileKeys ?? []), ...(h.resetAt ? [] : hints?.fileKeys ?? [])])].filter(
      (k) => k && !k.startsWith("local/")
    );
    const existingKeys = new Set((h.files ?? []).filter((f) => !f.key.startsWith("local/")).map((f) => f.key));
    const missingKeys = candidateKeys.filter((k) => !existingKeys.has(k));
    const hydratedFromKeys = (missingKeys.length > 0 ? await inspectDriveFileIds(missingKeys) : []).filter((f) => isAfterReset(f.uploadedAt));

    // 2. Discover files inside the crew member's Google Drive shoot folder (excluding archived / pre-reset files)
    const found = await listCrewDriveFolderFiles(memberName, evLabel, {
      projectId: h.projectId,
      eventId: h.eventId,
      clientName,
      eventName,
      afterIso: h.resetAt,
    });

    const driveItems: HandoverFileItem[] = [
      ...hydratedFromKeys.map((f) => ({
        key: f.key,
        fileName: f.fileName,
        type: f.type,
        sizeBytes: f.sizeBytes,
        uploadedAt: f.uploadedAt,
        driveWebUrl: f.driveWebUrl,
        batchNumber: f.batchNumber ?? 1,
        status: "active" as const,
      })),
      ...(found?.photos ?? []).filter((f) => isAfterReset(f.uploadedAt)).map((f) => ({
        key: f.key,
        fileName: f.fileName,
        type: "photo" as const,
        sizeBytes: f.sizeBytes,
        uploadedAt: f.uploadedAt,
        driveWebUrl: f.driveWebUrl,
        batchNumber: f.batchNumber ?? 1,
        sessionFolderUrl: f.sessionFolderUrl,
        status: "active" as const,
      })),
      ...(found?.videos ?? []).filter((f) => isAfterReset(f.uploadedAt)).map((f) => ({
        key: f.key,
        fileName: f.fileName,
        type: "video" as const,
        sizeBytes: f.sizeBytes,
        uploadedAt: f.uploadedAt,
        driveWebUrl: f.driveWebUrl,
        batchNumber: f.batchNumber ?? 1,
        sessionFolderUrl: f.sessionFolderUrl,
        status: "active" as const,
      })),
    ];

    const validProofs = (found?.proofs ?? []).filter((pr) => isAfterReset(pr.uploadedAt));
    if (driveItems.length === 0 && validProofs.length === 0) {
      if (!h.driveFolderUrl && found?.folderUrl) {
        const patched = { ...h, driveFolderUrl: found.folderUrl, folderPath: found.folderPath ?? h.folderPath };
        await c.docs.put("handovers", patched);
        return patched;
      }
      return h;
    }

    // Filter out any local/ fake items and any pre-reset items when we have real Drive items
    const existingReal = (h.files ?? []).filter((f) => !f.key.startsWith("local/") && isAfterReset(f.uploadedAt));
    const mergedFiles = mergeHandoverFiles(existingReal, driveItems, memberName);
    const photos = mergedFiles.filter((f) => f.type === "photo").length;
    const videos = mergedFiles.filter((f) => f.type === "video").length;
    const totalBytes = mergedFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
    const sizeGb = Math.round((totalBytes / 1024 ** 3) * 100) / 100;
    const maxPhotoBatch = Math.max(1, ...mergedFiles.filter((f) => f.type === "photo").map((f) => f.batchNumber ?? 1));
    const maxVideoBatch = Math.max(1, ...mergedFiles.filter((f) => f.type === "video").map((f) => f.batchNumber ?? 1));

    let screenshots = [...(h.screenshots ?? []).filter((s) => isAfterReset(s.uploadedAt))];
    for (const pr of validProofs) {
      if (!screenshots.some((s) => s.key === pr.key)) {
        screenshots.push({
          id: uid("sc"),
          key: pr.key,
          fileName: pr.fileName,
          sizeBytes: pr.sizeBytes,
          uploadedAt: pr.uploadedAt ?? h.submittedAt ?? nowIso(),
          uploadedBy: memberName,
          status: "pending",
        });
      }
    }

    const resolvedDriveUrl = found?.folderUrl ?? h.driveFolderUrl;
    const uploadSessions = buildUploadSessions(
      mergedFiles,
      h.uploadSessions ?? [],
      memberName,
      h.submittedAt ?? nowIso(),
      found?.sessionFolders ?? [],
      resolvedDriveUrl
    );

    const updated: Handover = {
      ...h,
      mode: "direct",
      files: mergedFiles,
      fileKeys: mergedFiles.map((f) => f.key),
      photos,
      videos,
      sizeGb,
      photoAttemptsUsed: Math.max(h.photoAttemptsUsed ?? 0, photos > 0 ? maxPhotoBatch : 0),
      videoAttemptsUsed: Math.max(h.videoAttemptsUsed ?? 0, videos > 0 ? maxVideoBatch : 0),
      driveFolderUrl: resolvedDriveUrl,
      folderPath: found?.folderPath ?? h.folderPath,
      proofKey: h.proofKey && !h.proofKey.startsWith("local/") ? h.proofKey : validProofs[0]?.key ?? h.proofKey,
      proofName: h.proofName ?? validProofs[0]?.fileName,
      screenshots,
      uploadSessions,
    };
    await c.docs.put("handovers", updated);
    return updated;
  } catch {
    return h;
  }
}

/** Admin File Management & Internal Media Viewer: sign fresh short-lived URLs for viewing inside CRM, downloading original, and opening in Google Drive. */
export async function handoverFileUrls(
  c: Ctx,
  handoverId: string,
  o: { light?: boolean; view?: boolean; offset?: number; limit?: number; hints?: HandoverLookupHints } = {}
) {
  const deduped = await dedupeAndMergeHandovers(c);
  let h = deduped.find((x) => x.id === handoverId);
  if (!h && o.hints?.projectId && o.hints?.eventId && o.hints?.memberId) {
    h = deduped.find(
      (x) =>
        x.projectId === o.hints!.projectId &&
        x.eventId === o.hints!.eventId &&
        x.memberId === o.hints!.memberId
    );
  }
  if (!h && o.hints?.projectId && o.hints?.eventId) {
    // Handover existed only in client localStorage so far — create a canonical record and sync from Google Drive
    const memId = c.user.role === "crew" ? c.user.memberId : o.hints.memberId;
    if (memId) h = {
      id: `h_${o.hints.projectId}_${o.hints.eventId}_${memId}`,
      projectId: o.hints.projectId,
      eventId: o.hints.eventId,
      memberId: memId,
      mode: "direct",
      status: "pending",
      submittedAt: nowIso(),
      files: [],
      fileKeys: o.hints.fileKeys ?? [],
    };
  }
  if (!h) throw notFound("Handover not found");
  if (c.user.role === "crew" && h.memberId !== c.user.memberId) throw forbidden("This handover is not yours");

  // Always sync with Google Drive if files array is empty, has local/ placeholders, or is missing Drive URLs
  const realCount = (h.files ?? []).filter((f) => !f.key.startsWith("local/")).length;
  if (realCount === 0 || realCount < (h.photos ?? 0) + (h.videos ?? 0) || !h.driveFolderUrl) {
    h = await syncHandoverWithDriveFolder(c, h, o.hints);
  }

  const all = o.light ? [] : h.files ?? [];
  const offset = Math.max(0, o.offset ?? 0), limit = Math.min(200, Math.max(1, o.limit ?? Math.max(1, all.length)));
  const files = o.limit === undefined && o.offset === undefined ? all : all.slice(offset, offset + limit);
  const viewUrls = await Promise.all(files.map((f) => signGetUrl(f.key, 3600)));
  const downloadUrls = await Promise.all(files.map((f) => signGetUrl(f.key, 3600, { download: true, name: f.fileName })));
  const proofUrl = h.proofKey ? await signGetUrl(h.proofKey, 3600) : "";
  const proofDownloadUrl = h.proofKey ? await signGetUrl(h.proofKey, 3600, { download: true, name: h.proofName ?? "proof.png" }) : "";

  const screenshotsWithUrls = await Promise.all(
    (h.screenshots ?? []).map(async (sc) => ({
      ...sc,
      url: await signGetUrl(sc.key, 3600),
      downloadUrl: await signGetUrl(sc.key, 3600, { download: true, name: sc.fileName }),
      driveUrl: driveWebViewUrl(sc.key),
    }))
  );

  const computedSessions = buildUploadSessions(
    h.files ?? [],
    h.uploadSessions ?? [],
    undefined,
    h.submittedAt ?? nowIso(),
    [],
    h.driveFolderUrl
  );
  if ((!h.uploadSessions || h.uploadSessions.length === 0) && computedSessions.length > 0) {
    h = { ...h, uploadSessions: computedSessions };
  }

  return {
    total: (h.files ?? []).length,
    files: files.map((f, i) => ({
      ...f,
      batchNumber: f.batchNumber ?? 1,
      url: viewUrls[i] || undefined,
      downloadUrl: downloadUrls[i] || undefined,
      driveUrl: f.driveWebUrl ?? driveWebViewUrl(f.key),
    })),
    proof: proofUrl
      ? {
          key: h.proofKey,
          name: h.proofName ?? "proof.png",
          url: proofUrl,
          downloadUrl: proofDownloadUrl || proofUrl,
          driveUrl: driveWebViewUrl(h.proofKey),
        }
      : undefined,
    screenshots: screenshotsWithUrls,
    driveFolderUrl: h.driveFolderUrl,
    uploadSessions: h.uploadSessions ?? computedSessions,
    handover: h,
  };
}

export async function handoverFolderZipUrl(
  c: Ctx,
  handoverId: string,
  raw: unknown
) {
  const x = parse(
    z.object({
      category: z.enum(["photo", "video", "screenshot", "all"]).default("photo"),
      batch: z.union([z.literal("all"), z.number().int().min(1)]).optional(),
      projectId: z.string().optional(),
      eventId: z.string().optional(),
      memberId: z.string().optional(),
      memberName: z.string().optional(),
      clientName: z.string().optional(),
      eventName: z.string().optional(),
      eventDate: z.string().optional(),
    }),
    raw ?? {}
  );

  const deduped = await dedupeAndMergeHandovers(c);
  let h = deduped.find((it) => it.id === handoverId);
  if (!h && x.projectId && x.eventId && x.memberId) {
    h = deduped.find((it) => it.projectId === x.projectId && it.eventId === x.eventId && it.memberId === x.memberId);
  }
  if (!h) throw notFound("Handover record not found");

  const realCount = (h.files ?? []).filter((f) => !f.key.startsWith("local/")).length;
  if (realCount === 0 || realCount < (h.photos ?? 0) + (h.videos ?? 0)) {
    h = await syncHandoverWithDriveFolder(c, h, x);
  }

  const p = await c.docs.get<Project>("projects", h.projectId).catch(() => undefined);
  const ev = p?.events.find((e) => e.id === h.eventId);
  const m = await getMember(c, h.memberId).catch(() => undefined);

  const items: { key: string; fileName: string }[] = [];
  if (x.category === "screenshot" || x.category === "all") {
    const scList = [...(h.screenshots ?? [])];
    if (h.proofKey && !scList.some((s) => s.key === h.proofKey)) {
      scList.push({
        id: "proof",
        key: h.proofKey,
        fileName: h.proofName ?? "proof-screenshot.png",
        uploadedAt: h.submittedAt ?? nowIso(),
      });
    }
    for (const sc of scList) {
      if (sc.key && !sc.key.startsWith("local/")) {
        items.push({ key: sc.key, fileName: sc.fileName || "proof-screenshot.png" });
      }
    }
  }
  if (x.category === "photo" || x.category === "video" || x.category === "all") {
    for (const f of h.files ?? []) {
      if (f.status === "deleted" || f.key.startsWith("local/")) continue;
      if (x.category !== "all" && f.type !== x.category) continue;
      if (x.batch && x.batch !== "all" && (f.batchNumber ?? 1) !== x.batch) continue;
      items.push({ key: f.key, fileName: f.fileName });
    }
  }

  if (items.length === 0) {
    throw badRequest(`No ${x.category === "screenshot" ? "proof screenshots" : x.category === "all" ? "files" : `${x.category}s`} found in Google Drive to download.`);
  }

  const catLabel =
    x.category === "photo" ? "Photos" : x.category === "video" ? "Videos" : x.category === "screenshot" ? "Proof" : "All Files";
  const batchSuffix = x.batch && x.batch !== "all" ? ` - Upload ${x.batch}` : "";
  const parts = [
    p?.number,
    (p?.clientName || x.clientName || "").trim(),
    (ev?.name || x.eventName || "").trim(),
    (m?.name || x.memberName || "").trim(),
    `${catLabel}${batchSuffix}`,
  ].filter(Boolean);
  const folderName = parts.join(" - ") || `${catLabel} Folder`;
  const zipName = `${folderName}.zip`;
  const url = createZipDownloadUrl({ zipName, folderName, items });
  if (!url) throw badRequest("Google Drive storage is not connected or files are local demo placeholders.");

  return { url, folderName, zipName, count: items.length };
}

export async function submitHandover(c: Ctx, raw: unknown): Promise<Handover> {
  const h = parse(HandoverInput, raw);
  return await tx(async () => {
    const p = await getProject(c, h.projectId);
    const ev = p.events.find((e) => e.id === h.eventId);
    if (!ev || ev.cancelled) throw notFound("Shoot not found");
    const memberId = c.user.role === "crew" ? c.user.memberId : (h.memberId || c.user.memberId);
    if (!memberId) throw badRequest("Who is uploading? memberId is required");
    if (h.mode === "drive") {
      if (!h.link) throw badRequest("Paste the Google Drive link of the footage");
      for (const l of driveLinks(h.link)) if (!DRIVE_RE.test(l)) throw badRequest("Each footage link must be a Google Drive link");
    }

    // Deduplicate existing handovers for this studio first so there is never more than 1 record per (projectId, eventId, memberId)
    const allExisting = await dedupeAndMergeHandovers(c);
    const prev = allExisting.find((x) => x.projectId === h.projectId && x.eventId === h.eventId && x.memberId === memberId);

    if (prev && prev.locked && h.batchCategory !== "screenshot") {
      const canReupload = (h.batchCategory === "photo" && prev.photoReuploadGranted) || (h.batchCategory === "video" && prev.videoReuploadGranted);
      if (!canReupload) throw badRequest("This handover session is locked (Finish & Lock). Request Admin authorization to unlock.");
    }
    if (prev && (prev.status === "approved" || prev.status === "verified") && !prev.photoReuploadGranted && !prev.videoReuploadGranted && h.batchCategory !== "screenshot") {
      throw badRequest("This footage was already approved by the admin — it can't be submitted again. Ask the admin if something needs to change.");
    }

    const actor = await actorLabel(c, memberId);
    const now = nowIso();

    const planDefaultMax = 1; // Business plan gets 3 attempts; other plans get 1 unless Admin grants extra
    // Calculate attempt counters & category statuses first so we know the current batchNumber (1, 2, 3...)
    let photoMaxAttempts = Math.max(planDefaultMax, prev?.photoMaxAttempts ?? h.photoMaxAttempts ?? planDefaultMax);
    let videoMaxAttempts = Math.max(planDefaultMax, prev?.videoMaxAttempts ?? h.videoMaxAttempts ?? planDefaultMax);
    let photoAttemptsUsed = prev?.photoAttemptsUsed ?? h.photoAttemptsUsed ?? ((prev?.photos ?? 0) > 0 && !isFakeSeedHandover(prev!) ? 1 : 0);
    let videoAttemptsUsed = prev?.videoAttemptsUsed ?? h.videoAttemptsUsed ?? ((prev?.videos ?? 0) > 0 && !isFakeSeedHandover(prev!) ? 1 : 0);
    let photoReuploadGranted = prev?.photoReuploadGranted ?? false;
    let videoReuploadGranted = prev?.videoReuploadGranted ?? false;
    let auditLog = prev?.auditLog ?? [];

    let incomingBatchNum = h.sessionNumber ?? 1;
    if (h.incrementAttempt && h.batchCategory === "photo") {
      if (photoAttemptsUsed >= photoMaxAttempts && !photoReuploadGranted) {
        throw badRequest("Photos upload is locked after one-time upload.");
      }
      photoAttemptsUsed += 1;
      incomingBatchNum = h.sessionNumber ?? photoAttemptsUsed;
      photoReuploadGranted = false;
    } else if (h.incrementAttempt && h.batchCategory === "video") {
      if (videoAttemptsUsed >= videoMaxAttempts && !videoReuploadGranted) {
        throw badRequest("Videos upload is locked after one-time upload.");
      }
      videoAttemptsUsed += 1;
      incomingBatchNum = h.sessionNumber ?? videoAttemptsUsed;
      videoReuploadGranted = false;
    } else {
      incomingBatchNum = h.sessionNumber ?? Math.max(1, h.batchCategory === "video" ? videoAttemptsUsed : photoAttemptsUsed);
    }

    const sessionReason =
      h.uploadReason?.trim() ||
      (incomingBatchNum === 1 ? "First Upload" : undefined);

    // direct uploads: remember where the member's folder and session folder are in Drive, so the admin can open either
    let where: { driveFolderUrl?: string; folderPath?: string } = {
      driveFolderUrl: prev?.driveFolderUrl,
      folderPath: prev?.folderPath,
    };
    let currentSessionFolderUrl: string | undefined;
    if (h.mode === "direct" && storageConfigured() && !(h.files ?? []).every((f) => f.key.startsWith("local/"))) {
      try {
        const member = (await getMember(c, memberId))?.name || "Team";
        const shootPath = [member, `${ev.date} · ${p.clientName} · ${ev.name}`];
        const f = await folderInfo(c, { projectId: h.projectId, fromRoot: true, path: shootPath });
        where = { driveFolderUrl: f.url, folderPath: f.path };
        if (h.batchCategory === "photo" || h.batchCategory === "video") {
          const sf = await folderInfo(c, {
            projectId: h.projectId,
            fromRoot: true,
            path: [...shootPath, sessionFolderLabel(incomingBatchNum)],
          }).catch(() => undefined);
          currentSessionFolderUrl = sf?.url;
        }
      } catch { /* the record is still saved; only the folder link is missing */ }
    }

    const prevResetMs = prev?.resetAt ? Date.parse(prev.resetAt) : NaN;
    const isFreshAfterReset = (uploadedAt?: string) => {
      if (Number.isNaN(prevResetMs)) return true;
      if (!uploadedAt) return true; // brand-new item without timestamp gets stamped with `now`
      const ms = Date.parse(uploadedAt);
      return Number.isNaN(ms) || ms > prevResetMs + 1000;
    };
    const incomingFreshFiles = (h.files ?? []).filter((f) => isFreshAfterReset(f.uploadedAt));

    // UNION previous files and incoming files so uploading a 2nd or 3rd batch accumulates into the SAME single handover record with batchNumber 1, 2, 3!
    const mergedFiles: HandoverFileItem[] = mergeHandoverFiles(
      prev?.files ?? [],
      incomingFreshFiles,
      actor.name,
      now,
      incomingBatchNum,
      sessionReason,
      currentSessionFolderUrl
    );
    const totalPhotos = mergedFiles.length > 0 ? mergedFiles.filter((f) => f.type === "photo").length : (h.photos ?? prev?.photos ?? 0);
    const totalVideos = mergedFiles.length > 0 ? mergedFiles.filter((f) => f.type === "video").length : (h.videos ?? prev?.videos ?? 0);
    const totalBytes = mergedFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
    const totalSizeGb = mergedFiles.length > 0 ? Math.round((totalBytes / 1024 ** 3) * 100) / 100 : (h.sizeGb ?? prev?.sizeGb ?? 0);

    const incomingFreshScreenshots = (h.screenshots ?? []).filter((sc) => isFreshAfterReset(sc.uploadedAt));
    // Ignore stale proofKey sent from an unrefreshed tab during a photo/video batch if the handover was reset
    const effectiveProofKey =
      h.batchCategory === "screenshot"
        ? h.proofKey
        : prev?.resetAt && !prev.proofKey && incomingFreshScreenshots.length === 0
        ? undefined
        : h.proofKey ?? prev?.proofKey;

    let photoStatus: CategoryReviewStatus = prev?.photoStatus ?? h.photoStatus ?? (totalPhotos > 0 ? "uploaded" : "pending");
    let videoStatus: CategoryReviewStatus = prev?.videoStatus ?? h.videoStatus ?? (totalVideos > 0 ? "uploaded" : "pending");
    let proofStatus: CategoryReviewStatus =
      prev?.proofStatus ?? h.proofStatus ?? (effectiveProofKey || incomingFreshScreenshots.length > 0 ? "uploaded" : "pending");

    if (h.incrementAttempt && h.batchCategory === "photo") {
      photoStatus = "uploaded";
      auditLog = appendAudit(auditLog, {
        actor: actor.name,
        actorRole: "crew",
        action: "photo_upload",
        category: "photo",
        detail: `${sessionDisplayLabel(incomingBatchNum)} (Attempt ${photoAttemptsUsed}/${photoMaxAttempts}) · Total ${totalPhotos} photos${sessionReason ? ` · Reason: ${sessionReason}` : ""}`,
        reason: sessionReason,
      });
    } else if (h.incrementAttempt && h.batchCategory === "video") {
      videoStatus = "uploaded";
      auditLog = appendAudit(auditLog, {
        actor: actor.name,
        actorRole: "crew",
        action: "video_upload",
        category: "video",
        detail: `${sessionDisplayLabel(incomingBatchNum)} (Attempt ${videoAttemptsUsed}/${videoMaxAttempts}) · Total ${totalVideos} videos${sessionReason ? ` · Reason: ${sessionReason}` : ""}`,
        reason: sessionReason,
      });
    }

    // Handle unlimited screenshots / proof submission
    let screenshots: HandoverScreenshot[] = [...(prev?.screenshots ?? [])];
    for (const sc of incomingFreshScreenshots) {
      if (!screenshots.some((x) => x.key === sc.key)) screenshots.unshift(sc);
    }
    if (effectiveProofKey && !screenshots.some((s) => s.key === effectiveProofKey)) {
      screenshots = [
        {
          id: uid("sc"),
          key: effectiveProofKey,
          fileName: h.proofName ?? "proof-screenshot.png",
          declaredFiles: h.proofFiles,
          declaredGb: h.proofGb,
          uploadedAt: now,
          uploadedBy: actor.name,
          status: "pending",
        },
        ...screenshots,
      ];
    }
    if (h.batchCategory === "screenshot" || (effectiveProofKey && effectiveProofKey !== prev?.proofKey)) {
      proofStatus = "uploaded";
      auditLog = appendAudit(auditLog, {
        actor: actor.name,
        actorRole: "crew",
        action: "screenshot_upload",
        category: "screenshot",
        detail: `Uploaded proof screenshot "${h.proofName ?? screenshots[0]?.fileName ?? "proof"}"${h.proofFiles ? ` (${h.proofFiles} files · ${h.proofGb ?? 0} GB)` : ""}`,
      });
    }

    const uploadSessions = buildUploadSessions(
      mergedFiles,
      h.uploadSessions ?? prev?.uploadSessions ?? [],
      actor.name,
      now,
      [],
      where.driveFolderUrl,
      h.batchCategory === "photo" || h.batchCategory === "video" || h.uploadReason
        ? {
            sessionNumber: incomingBatchNum,
            reason: sessionReason,
            uploadedBy: actor.name,
            uploadedAt: now,
            driveFolderUrl: currentSessionFolderUrl,
          }
        : undefined
    );

    const drive = h.mode === "drive";
    const overallStatus: Handover["status"] =
      drive ? "received" : prev?.status === "rejected" && (photoStatus === "uploaded" || videoStatus === "uploaded") ? "pending" : prev?.status ?? "pending";

    const canonicalId = prev && !isFakeSeedHandover(prev) ? prev.id : `h_${h.projectId}_${h.eventId}_${memberId}`;
    const {
      batchCategory: _bc,
      incrementAttempt: _ia,
      uploadReason: _ur,
      sessionNumber: _sn,
      proofKey: _pk,
      proofName: _pn,
      proofFiles: _pf,
      proofGb: _pg,
      ...cleanH
    } = h;
    const item: Handover = {
      ...prev,
      ...cleanH,
      ...where,
      proofKey: effectiveProofKey,
      proofName: effectiveProofKey ? h.proofName ?? prev?.proofName : undefined,
      proofFiles: effectiveProofKey ? h.proofFiles ?? prev?.proofFiles : undefined,
      proofGb: effectiveProofKey ? h.proofGb ?? prev?.proofGb : undefined,
      files: mergedFiles,
      fileKeys: mergedFiles.map((f) => f.key),
      photos: totalPhotos,
      videos: totalVideos,
      sizeGb: totalSizeGb,
      ...(h.mode === "direct" && h.uploadComplete === undefined ? { uploadComplete: prev?.uploadComplete ?? true } : {}),
      memberId,
      id: canonicalId,
      status: overallStatus,
      submittedAt: now,
      receivedAt: drive ? now : prev?.receivedAt,
      ...(handoverMismatch(h) ? { mismatch: true } : { mismatch: false }),
      photoAttemptsUsed,
      photoMaxAttempts,
      photoStatus,
      photoReuploadGranted,
      videoAttemptsUsed,
      videoMaxAttempts,
      videoStatus,
      videoReuploadGranted,
      screenshots,
      proofStatus,
      locked: h.locked ?? prev?.locked ?? false,
      rejectionHistory: prev?.rejectionHistory ?? [],
      permissionRequests: prev?.permissionRequests ?? [],
      auditLog,
      deadline: h.deadline ?? prev?.deadline ?? addDays(ev.date, 1),
      uploadSessions,
    };

    await c.docs.removeWhere<Handover>("handovers", (x) => x.projectId === h.projectId && x.eventId === h.eventId && x.memberId === memberId);
    await c.docs.put("handovers", item);
    const m = await getMember(c, memberId);
    await patchProject(c, h.projectId, (x) => { x.steps.forEach((st) => { if (st.label === `Shoot — ${ev.name}`) st.done = true; }); });
    await notify(c, `${m?.name} uploaded footage for ${p.clientName}`, `/projects/${h.projectId}?tab=shoots`);
    await log(c, "Handover", "Submitted", `${m?.name} uploaded footage for ${p.clientName}`, "/handover");
    if (drive) await handOffEvent(c, h.projectId, h.eventId, today());
    return item;
  });
}

export async function listHandovers(c: Ctx, f: { projectId?: string } = {}) {
  let hs = await dedupeAndMergeHandovers(c);
  if (f.projectId) hs = hs.filter((h) => h.projectId === f.projectId);
  if (c.user.role === "crew") hs = hs.filter((h) => h.memberId === c.user.memberId);
  return hs;
}

export async function updateHandoverSessionReason(c: Ctx, id: string, sessionNumber: number, reason: string) {
  const sNum = Math.max(1, Math.floor(sessionNumber || 1));
  const why = (reason ?? "").trim();
  if (!why) throw badRequest("Please enter an upload reason for this session.");
  const deduped = await dedupeAndMergeHandovers(c);
  const h = deduped.find((x) => x.id === id);
  if (!h) throw notFound("Handover record not found");

  const actor = await actorLabel(c, h.memberId);
  const now = nowIso();
  const updatedFiles = (h.files ?? []).map((f) =>
    (f.batchNumber ?? 1) === sNum ? { ...f, uploadReason: why } : f
  );
  const uploadSessions = buildUploadSessions(
    updatedFiles,
    h.uploadSessions ?? [],
    actor.name,
    h.submittedAt ?? now,
    [],
    h.driveFolderUrl,
    { sessionNumber: sNum, reason: why }
  );
  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: actor.role,
    action: "photo_upload",
    category: "all",
    detail: `Updated ${sessionDisplayLabel(sNum)} reason: "${why}"`,
    reason: why,
  });

  const next = (await c.docs.patch<Handover>("handovers", h.id, {
    files: updatedFiles,
    uploadSessions,
    auditLog,
  }))!;
  await log(c, "Handover", "Updated", `Updated ${sessionDisplayLabel(sNum)} reason to "${why}"`, "/handover");
  return next;
}

export async function setHandoverStatus(c: Ctx, id: string, status: Handover["status"], reason?: string) {
  if (!["pending", "received", "verified", "approved", "rejected"].includes(status)) throw badRequest("Unknown status");
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const deduped = await dedupeAndMergeHandovers(c);
    h = deduped.find((item) => item.id === id);
  }
  if (!h) throw notFound("Footage record not found");
  if (status === "rejected" && !reason?.trim()) throw badRequest("Write why the footage is rejected");

  const actor = await actorLabel(c);
  const now = nowIso();
  const patch: Partial<Handover> = { status, reason: reason?.trim() || undefined };

  if (status === "rejected") {
    const why = reason!.trim();
    // Admin Reject automatically restores re-upload permission and unlocks session
    patch.locked = false;
    patch.photoStatus = (h.photos ?? 0) > 0 ? "rejected" : h.photoStatus;
    patch.photoRejectedReason = why;
    patch.photoRejectedBy = actor.name;
    patch.photoRejectedAt = now;
    patch.photoReuploadGranted = true;
    if ((h.photoAttemptsUsed ?? 0) >= (h.photoMaxAttempts ?? 1)) {
      patch.photoMaxAttempts = (h.photoAttemptsUsed ?? 3) + 1;
    }
    patch.videoStatus = (h.videos ?? 0) > 0 ? "rejected" : h.videoStatus;
    patch.videoRejectedReason = why;
    patch.videoRejectedBy = actor.name;
    patch.videoRejectedAt = now;
    patch.videoReuploadGranted = true;
    if ((h.videoAttemptsUsed ?? 0) >= (h.videoMaxAttempts ?? 1)) {
      patch.videoMaxAttempts = (h.videoAttemptsUsed ?? 3) + 1;
    }
    patch.rejectionHistory = [
      { id: uid("rj"), at: now, by: actor.name, category: "all", reason: why },
      ...(h.rejectionHistory ?? []),
    ];
    patch.auditLog = appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "reject_handover",
      category: "all",
      detail: `Rejected handover & restored re-upload permission`,
      reason: why,
    });
  } else if (status === "approved") {
    if ((h.photos ?? 0) > 0) patch.photoStatus = "approved";
    if ((h.videos ?? 0) > 0) patch.videoStatus = "approved";
    if (h.proofKey || (h.screenshots?.length ?? 0) > 0) patch.proofStatus = "approved";
    patch.photoReuploadGranted = false;
    patch.videoReuploadGranted = false;
    patch.auditLog = appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "approve_handover",
      category: "all",
      detail: `Approved handover (${h.photos ?? 0} photos, ${h.videos ?? 0} videos)`,
    });
  }

  const next = (await c.docs.patch<Handover>("handovers", h.id, patch))!;
  await log(c, "Handover", "Updated", `Footage ${status} by ${actor.name}`, "/handover");
  const m = await getMember(c, h.memberId);
  if (status === "rejected" && m) {
    await message(c, { projectId: h.projectId, to: m.phone, toName: m.name, template: "footage_rejected", text: `${m.name}, your footage was rejected: ${reason}. Re-upload permission has been enabled.` });
    await notify(c, `Rejected ${m.name}'s handover: ${reason}`, `/crew/handover`);
  } else if (status === "approved" && m) {
    await notify(c, `Approved ${m.name}'s RAW handover`, `/handover`);
    await handOffEvent(c, h.projectId, h.eventId, today());
  }
  return next;
}

/** SOP Section 5: Crew Finish & Lock — validates uploads + proof, then locks the session against further uploads. */
export async function lockHandover(c: Ctx, id: string) {
  const h = await c.docs.get<Handover>("handovers", id);
  if (!h) throw notFound("Handover record not found");
  if (c.user.role === "crew" && h.memberId !== c.user.memberId) throw forbidden("This handover is not yours");
  const totalFiles = (h.photos ?? 0) + (h.videos ?? 0) + (h.files?.length ?? 0);
  if (totalFiles === 0 && h.mode === "direct") throw badRequest("Upload at least one photo or video before marking Finished.");
  if (h.uploadComplete === false) throw badRequest("Wait for incomplete uploads to finish before marking Finished.");

  const actor = await actorLabel(c, h.memberId);
  const now = nowIso();
  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: actor.role,
    action: "finish_lock",
    category: "all",
    detail: `Finished & Locked handover session (${h.photos ?? 0} photos, ${h.videos ?? 0} videos, ${(h.screenshots?.length ?? (h.proofKey ? 1 : 0))} proof screenshots)`,
  });

  const next = (await c.docs.patch<Handover>("handovers", id, {
    locked: true,
    lockedAt: now,
    lockedBy: actor.name,
    uploadComplete: true,
    photoReuploadGranted: false,
    videoReuploadGranted: false,
    auditLog,
  }))!;
  await notify(c, `${actor.name} finished & locked handover (${h.photos ?? 0} photos, ${h.videos ?? 0} videos)`, "/handover");
  await log(c, "Handover", "Locked", `${actor.name} finished & locked handover`, "/handover");
  return next;
}

/** SOP Section 5: Admin Unlock — unlocks a locked upload session and records who unlocked it. */
export async function unlockHandover(c: Ctx, id: string, note?: string) {
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const deduped = await dedupeAndMergeHandovers(c);
    h = deduped.find((item) => item.id === id);
  }
  if (!h) throw notFound("Handover record not found");
  const actor = await actorLabel(c);
  const now = nowIso();
  const permissionRequests = (h.permissionRequests ?? []).map((pr) =>
    pr.status === "pending" && pr.category === "unlock"
      ? { ...pr, status: "granted" as const, resolvedBy: actor.name, resolvedAt: now }
      : pr
  );
  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: "admin",
    action: "admin_unlock",
    category: "all",
    detail: `Admin unlocked upload session${note ? ` — ${note}` : ""}`,
  });
  const next = (await c.docs.patch<Handover>("handovers", h.id, {
    locked: false,
    unlockedAt: now,
    unlockedBy: actor.name,
    permissionRequests,
    auditLog,
  }))!;
  const m = await getMember(c, h.memberId);
  if (m) await notify(c, `Admin unlocked upload session for ${m.name}`, "/crew/handover");
  await log(c, "Handover", "Unlocked", `${actor.name} unlocked handover session for ${m?.name ?? h.memberId}`, "/handover");
  return next;
}

/** SOP Section 3 & 5: Admin Grants Additional Attempts for Photos or Videos. */
export async function grantHandoverAttempts(c: Ctx, id: string, raw: unknown) {
  const x = parse(z.object({
    category: z.enum(["photo", "video"]),
    additionalAttempts: z.number().int().min(1).max(20).default(1),
    note: z.string().trim().max(300).optional(),
  }), raw);
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const deduped = await dedupeAndMergeHandovers(c);
    h = deduped.find((item) => item.id === id);
  }
  if (!h) throw notFound("Handover record not found");
  const actor = await actorLabel(c);
  const now = nowIso();
  const baseMax = 1;

  const patch: Partial<Handover> = { locked: false, unlockedAt: now, unlockedBy: actor.name };
  if (x.category === "photo") {
    const curMax = h.photoMaxAttempts ?? baseMax;
    const curUsed = h.photoAttemptsUsed ?? 0;
    patch.photoMaxAttempts = Math.max(curMax, curUsed) + x.additionalAttempts;
    patch.photoReuploadGranted = true;
    if (h.photoStatus === "approved" || h.photoStatus === "rejected") patch.photoStatus = "uploaded";
  } else {
    const curMax = h.videoMaxAttempts ?? baseMax;
    const curUsed = h.videoAttemptsUsed ?? 0;
    patch.videoMaxAttempts = Math.max(curMax, curUsed) + x.additionalAttempts;
    patch.videoReuploadGranted = true;
    if (h.videoStatus === "approved" || h.videoStatus === "rejected") patch.videoStatus = "uploaded";
  }

  patch.permissionRequests = (h.permissionRequests ?? []).map((pr) =>
    pr.status === "pending" && (pr.category === x.category || pr.category === "unlock")
      ? { ...pr, status: "granted" as const, resolvedBy: actor.name, resolvedAt: now }
      : pr
  );
  patch.auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: "admin",
    action: "grant_attempts",
    category: x.category,
    detail: `Granted +${x.additionalAttempts} ${x.category} upload attempt(s) & unlocked category${x.note ? ` (${x.note})` : ""}`,
  });

  const next = (await c.docs.patch<Handover>("handovers", h.id, patch))!;
  const m = await getMember(c, h.memberId);
  if (m) {
    await notify(c, `Admin granted +${x.additionalAttempts} ${x.category} attempt(s) & unlocked ${x.category} upload for ${m.name}`, "/crew/handover");
    await message(c, {
      projectId: h.projectId,
      to: m.phone,
      toName: m.name,
      template: "handover_attempt_granted",
      text: `Admin granted +${x.additionalAttempts} ${x.category.toUpperCase()} upload attempt(s) and unlocked your ${x.category} upload section.${x.note ? ` Note: ${x.note}` : ""}`,
    });
  }
  await log(c, "Handover", "Updated", `${actor.name} granted +${x.additionalAttempts} ${x.category} attempts to ${m?.name ?? h.memberId}`, "/handover");
  return next;
}

/** SOP Section 3 & 5: Crew Requests Additional Upload Attempts or Session Unlock. */
export async function requestHandoverPermission(c: Ctx, id: string, raw: unknown) {
  const x = parse(z.object({
    category: z.enum(["photo", "video", "unlock"]),
    reason: z.string().trim().min(2).max(500),
    projectId: z.string().optional(),
    eventId: z.string().optional(),
    memberId: z.string().optional(),
  }), raw);
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const deduped = await dedupeAndMergeHandovers(c);
    h = deduped.find(
      (item) =>
        item.id === id ||
        (x.projectId && x.eventId && x.memberId && item.projectId === x.projectId && item.eventId === x.eventId && item.memberId === x.memberId)
    );
  }
  const now = nowIso();
  if (c.user.role === "crew" && h && h.memberId !== c.user.memberId) throw forbidden("This handover is not yours");
  const resolvedMemberId = h?.memberId || (c.user.role === "crew" ? c.user.memberId : x.memberId) || c.user.memberId;
  const resolvedProjectId = h?.projectId || x.projectId;
  const resolvedEventId = h?.eventId || x.eventId;
  if (!resolvedMemberId || !resolvedProjectId || !resolvedEventId) throw badRequest("Which shoot is this request for?");

  if (!h) {
    const canonicalId = id && !id.startsWith("undefined") ? id : `h_${resolvedProjectId}_${resolvedEventId}_${resolvedMemberId}`;
    const baseMax = 1;
    h = {
      id: canonicalId,
      projectId: resolvedProjectId,
      eventId: resolvedEventId,
      memberId: resolvedMemberId,
      mode: "direct",
      status: "pending",
      submittedAt: now,
      photos: 0,
      videos: 0,
      sizeGb: 0,
      photoAttemptsUsed: 0,
      photoMaxAttempts: baseMax,
      videoAttemptsUsed: 0,
      videoMaxAttempts: baseMax,
      locked: false,
      permissionRequests: [],
      auditLog: [],
    };
    await c.docs.put("handovers", h);
  }

  const actor = await actorLabel(c, h.memberId);
  const reqItem: HandoverPermissionRequest = {
    id: uid("prq"),
    at: now,
    by: actor.name,
    category: x.category,
    reason: x.reason,
    status: "pending",
  };
  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: "crew",
    action: "request_permission",
    category: x.category === "unlock" ? "all" : x.category,
    detail: `Requested ${x.category === "unlock" ? "session unlock" : `extra ${x.category} upload attempt & unlock`}: "${x.reason}"`,
  });
  const next = (await c.docs.patch<Handover>("handovers", h.id, {
    permissionRequests: [reqItem, ...(h.permissionRequests ?? [])],
    auditLog,
  }))!;
  const p = await c.docs.get<Project>("projects", h.projectId);
  const label =
    x.category === "photo"
      ? "📷 Photo Upload Attempt & Unlock"
      : x.category === "video"
      ? "🎬 Video Upload Attempt & Unlock"
      : "🔓 Session Unlock";
  await notify(
    c,
    `${actor.name} requested ${label} (${p?.clientName ?? h.projectId}): "${x.reason}"`,
    `/handover/project/${h.projectId}?handoverId=${h.id}`
  );
  await message(c, {
    projectId: h.projectId,
    to: c.studio.business.phone || "+919876500001",
    toName: `Admin · ${actor.name} (${x.category.toUpperCase()} Request)`,
    template: `crew_permission_${x.category}`,
    text: `[CREW REQUEST - ${label}] From ${actor.name} for ${p?.clientName ?? h.projectId}: "${x.reason}" — Go to Admin Handover to Grant Attempt & Unlock.`,
  });
  await log(c, "Handover", "Updated", `${actor.name} requested ${x.category} permission: "${x.reason}"`, "/handover");
  return next;
}

/** SOP Section 4: Admin Category-Level Review (Approve / Reject Photos, Videos, Screenshots, or All independently). */
export async function reviewHandoverCategory(c: Ctx, id: string, raw: unknown) {
  const x = parse(z.object({
    category: z.enum(["photo", "video", "screenshot", "all"]),
    decision: z.enum(["approved", "rejected"]),
    reason: z.string().trim().max(1000).optional(),
  }), raw);
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const deduped = await dedupeAndMergeHandovers(c);
    h = deduped.find((item) => item.id === id);
  }
  if (!h) throw notFound("Handover record not found");
  if (x.decision === "rejected" && !x.reason?.trim()) {
    throw badRequest("A rejection reason is mandatory when rejecting uploads.");
  }
  if (x.category === "all") {
    return await setHandoverStatus(c, h.id, x.decision === "approved" ? "approved" : "rejected", x.reason);
  }

  const actor = await actorLabel(c);
  const now = nowIso();
  const why = x.reason?.trim() ?? "";
  const patch: Partial<Handover> = {};

  if (x.decision === "rejected") {
    // Unlock session so crew can re-upload the rejected category, while preserving the other category!
    patch.locked = false;
    if (x.category === "photo") {
      patch.photoStatus = "rejected";
      patch.photoRejectedReason = why;
      patch.photoRejectedBy = actor.name;
      patch.photoRejectedAt = now;
      patch.photoReuploadGranted = true;
      // Even if normal 3 attempts are exhausted, automatically provide re-upload permission
      const used = h.photoAttemptsUsed ?? 0;
      const max = h.photoMaxAttempts ?? 1;
      if (used >= max) patch.photoMaxAttempts = used + 1;
      patch.files = (h.files ?? []).map((f) =>
        f.type === "photo" ? { ...f, status: "rejected" as const, rejectedReason: why, rejectedBy: actor.name, rejectedAt: now } : f
      );
    } else if (x.category === "video") {
      patch.videoStatus = "rejected";
      patch.videoRejectedReason = why;
      patch.videoRejectedBy = actor.name;
      patch.videoRejectedAt = now;
      patch.videoReuploadGranted = true;
      const used = h.videoAttemptsUsed ?? 0;
      const max = h.videoMaxAttempts ?? 1;
      if (used >= max) patch.videoMaxAttempts = used + 1;
      patch.files = (h.files ?? []).map((f) =>
        f.type === "video" ? { ...f, status: "rejected" as const, rejectedReason: why, rejectedBy: actor.name, rejectedAt: now } : f
      );
    } else if (x.category === "screenshot") {
      patch.proofStatus = "rejected";
      patch.proofRejectedReason = why;
      patch.screenshots = (h.screenshots ?? []).map((s) => ({ ...s, status: "rejected" as const, rejectedReason: why }));
    }
    patch.status = "rejected";
    patch.reason = `[${x.category.toUpperCase()}] ${why}`;
    patch.rejectionHistory = [
      { id: uid("rj"), at: now, by: actor.name, category: x.category, reason: why },
      ...(h.rejectionHistory ?? []),
    ];
    patch.auditLog = appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "reject_category",
      category: x.category,
      detail: `Rejected ${x.category} uploads & enabled re-upload permission`,
      reason: why,
    });
  } else {
    // Approved category
    if (x.category === "photo") {
      patch.photoStatus = "approved";
      patch.photoRejectedReason = undefined;
      patch.photoReuploadGranted = false;
      patch.files = (h.files ?? []).map((f) => (f.type === "photo" && f.status !== "rejected" ? { ...f, status: "approved" as const } : f));
    } else if (x.category === "video") {
      patch.videoStatus = "approved";
      patch.videoRejectedReason = undefined;
      patch.videoReuploadGranted = false;
      patch.files = (h.files ?? []).map((f) => (f.type === "video" && f.status !== "rejected" ? { ...f, status: "approved" as const } : f));
    } else if (x.category === "screenshot") {
      patch.proofStatus = "approved";
      patch.proofRejectedReason = undefined;
      patch.screenshots = (h.screenshots ?? []).map((s) => ({ ...s, status: "approved" as const }));
    }

    const nextPhotoSt = x.category === "photo" ? "approved" : h.photoStatus;
    const nextVideoSt = x.category === "video" ? "approved" : h.videoStatus;
    const photosDone = (h.photos ?? 0) === 0 || nextPhotoSt === "approved";
    const videosDone = (h.videos ?? 0) === 0 || nextVideoSt === "approved";
    if (photosDone && videosDone && ((h.photos ?? 0) > 0 || (h.videos ?? 0) > 0)) {
      patch.status = "approved";
      patch.reason = undefined;
    }

    patch.auditLog = appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "approve_category",
      category: x.category,
      detail: `Approved ${x.category} uploads`,
    });
  }

  const next = (await c.docs.patch<Handover>("handovers", h.id, patch))!;
  const m = await getMember(c, h.memberId);
  if (x.decision === "rejected" && m) {
    await message(c, {
      projectId: h.projectId,
      to: m.phone,
      toName: m.name,
      template: "footage_rejected",
      text: `${m.name}, your ${x.category} upload was rejected by ${actor.name}: "${why}". Re-upload permission has been restored for ${x.category}.`,
    });
    await notify(c, `${actor.name} rejected ${m.name}'s ${x.category} upload: ${why}`, "/crew/handover");
  } else if (next.status === "approved") {
    await handOffEvent(c, h.projectId, h.eventId, today());
  }
  await log(c, "Handover", "Updated", `${actor.name} ${x.decision} ${x.category} for ${m?.name ?? h.memberId}`, "/handover");
  return next;
}

/** SOP Section 6: Admin Rejects a Specific File with Reason (keeps file in history, restores category re-upload permission). */
export async function rejectHandoverFile(c: Ctx, id: string, raw: unknown) {
  const x = parse(z.object({
    fileKey: z.string().min(1),
    reason: z.string().trim().min(2).max(1000),
  }), raw);
  const h = await c.docs.get<Handover>("handovers", id);
  if (!h) throw notFound("Handover record not found");
  const target = (h.files ?? []).find((f) => f.key === x.fileKey);
  if (!target) throw notFound("File not found in handover");

  const actor = await actorLabel(c);
  const now = nowIso();
  const files = (h.files ?? []).map((f) =>
    f.key === x.fileKey
      ? { ...f, status: "rejected" as const, rejectedReason: x.reason, rejectedBy: actor.name, rejectedAt: now }
      : f
  );

  const patch: Partial<Handover> = {
    files,
    locked: false,
    rejectionHistory: [
      { id: uid("rj"), at: now, by: actor.name, category: "file", fileKey: target.key, fileName: target.fileName, reason: x.reason },
      ...(h.rejectionHistory ?? []),
    ],
    auditLog: appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "reject_file",
      category: target.type === "video" ? "video" : "photo",
      detail: `Rejected file "${target.fileName}" & enabled re-upload`,
      reason: x.reason,
    }),
  };

  if (target.type === "photo") {
    patch.photoStatus = "rejected";
    patch.photoRejectedReason = `File "${target.fileName}": ${x.reason}`;
    patch.photoRejectedBy = actor.name;
    patch.photoRejectedAt = now;
    patch.photoReuploadGranted = true;
    if ((h.photoAttemptsUsed ?? 0) >= (h.photoMaxAttempts ?? 1)) {
      patch.photoMaxAttempts = (h.photoAttemptsUsed ?? 3) + 1;
    }
  } else if (target.type === "video") {
    patch.videoStatus = "rejected";
    patch.videoRejectedReason = `File "${target.fileName}": ${x.reason}`;
    patch.videoRejectedBy = actor.name;
    patch.videoRejectedAt = now;
    patch.videoReuploadGranted = true;
    if ((h.videoAttemptsUsed ?? 0) >= (h.videoMaxAttempts ?? 1)) {
      patch.videoMaxAttempts = (h.videoAttemptsUsed ?? 3) + 1;
    }
  }

  const next = (await c.docs.patch<Handover>("handovers", h.id, patch))!;
  const m = await getMember(c, h.memberId);
  if (m) {
    await notify(c, `File "${target.fileName}" rejected by ${actor.name}: ${x.reason}`, "/crew/handover");
  }
  await log(c, "Handover", "Updated", `${actor.name} rejected file "${target.fileName}"`, "/handover");
  return next;
}

/** SOP Section 6: Delete SOP — Deletes the actual file from Google Drive first, confirms deletion, updates DB record, file count, storage usage, and audit log. */
export async function deleteHandoverFile(c: Ctx, id: string, fileKey: string) {
  const h = await c.docs.get<Handover>("handovers", id);
  if (!h) throw notFound("Handover record not found");
  const target = (h.files ?? []).find((f) => f.key === fileKey);
  const screenshotTarget = !target ? (h.screenshots ?? []).find((s) => s.key === fileKey) : undefined;
  if (!target && !screenshotTarget && h.proofKey !== fileKey) {
    throw notFound("File not found in this handover");
  }

  const sizeBytes = target?.sizeBytes ?? screenshotTarget?.sizeBytes ?? 0;
  const fileName = target?.fileName ?? screenshotTarget?.fileName ?? h.proofName ?? fileKey;

  // Step 1: Delete from Google Drive storage provider first (throws on Drive failure so DB stays consistent)
  if (!fileKey.startsWith("local/") && storageConfigured()) {
    await deletePhoto(c, fileKey, sizeBytes, [target?.thumbKey]);
  }

  // Step 2: Update handover record counts, storage calculation, and audit log
  const actor = await actorLabel(c);
  const remainingFiles = (h.files ?? []).filter((f) => f.key !== fileKey);
  const remainingKeys = (h.fileKeys ?? []).filter((k) => k !== fileKey);
  const remainingScreenshots = (h.screenshots ?? []).filter((s) => s.key !== fileKey);

  const photos = remainingFiles.filter((f) => f.type === "photo").length;
  const videos = remainingFiles.filter((f) => f.type === "video").length;
  const totalBytes = remainingFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
  const sizeGb = Math.round((totalBytes / 1024 ** 3) * 100) / 100;

  const fmtSize = sizeBytes >= 1024 ** 2 ? `${(sizeBytes / 1024 ** 2).toFixed(1)} MB` : `${Math.round(sizeBytes / 1024)} KB`;
  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: "admin",
    action: "delete_file",
    category: target?.type === "video" ? "video" : target?.type === "photo" ? "photo" : "screenshot",
    detail: `Deleted "${fileName}" (${fmtSize}) from Google Drive & CRM`,
  });

  const patch: Partial<Handover> = {
    files: remainingFiles,
    fileKeys: remainingKeys,
    screenshots: remainingScreenshots,
    photos,
    videos,
    sizeGb,
    ...(h.proofKey === fileKey ? { proofKey: remainingScreenshots[0]?.key, proofName: remainingScreenshots[0]?.fileName } : {}),
    auditLog,
  };

  const next = (await c.docs.patch<Handover>("handovers", h.id, patch))!;
  await log(c, "Handover", "Deleted", `${actor.name} deleted file "${fileName}" from storage`, "/handover");
  return { handover: next, deletedKey: fileKey, fileName };
}

/** SOP Section 8 & 10: Connect Approved Handover to Post-Production Tasks & Deliverables. */
export async function linkHandoverToPostProduction(c: Ctx, id: string) {
  const h = await c.docs.get<Handover>("handovers", id);
  if (!h) throw notFound("Handover record not found");
  const p = await getProject(c, h.projectId);
  const actor = await actorLabel(c);

  // Ensure editing tasks exist for project deliverables
  await createTasksFromDeliverables(c, h.projectId);

  const folderLink = h.driveFolderUrl || h.link;
  const allTasks = (await c.docs.list<Task>("tasks")).filter((t) => t.projectId === h.projectId);
  let linkedCount = 0;

  for (const t of allTasks) {
    const links = [...new Set([...(t.footageLinks ?? []), ...(folderLink ? [folderLink] : [])])];
    const nextStatus = t.status === "upcoming" ? "to_edit" : t.status;
    await c.docs.patch<Task>("tasks", t.id, {
      footageLinks: links.length ? links : t.footageLinks,
      status: nextStatus,
      start: t.start ?? today(),
    });
    linkedCount++;
  }

  const auditLog = appendAudit(h.auditLog, {
    actor: actor.name,
    actorRole: "admin",
    action: "post_production_import",
    category: "all",
    detail: `Connected approved footage to ${linkedCount} Post-Production task(s) for ${p.clientName}`,
  });

  const next = (await c.docs.patch<Handover>("handovers", id, { auditLog }))!;
  await log(c, "Post", "Updated", `Connected handover footage to ${linkedCount} post-production tasks for ${p.clientName}`, "/post-production");
  return { handover: next, linkedTasks: linkedCount };
}

/** Ch 9.1 B: the admin clicks Received — the exact time is stored, with the disk / folder it was copied to. */
export async function markHandoverReceived(c: Ctx, id: string, storedAt: string) {
  const h = await c.docs.get<Handover>("handovers", id);
  if (!h) throw notFound("Footage record not found");
  if (!storedAt?.trim()) throw badRequest("Write which disk / folder it was copied to");
  const next = (await c.docs.patch<Handover>("handovers", id, { status: "received", receivedAt: nowIso(), storedAt: storedAt.trim() }))!;
  await log(c, "Handover", "Updated", `Physical copy received — stored at ${storedAt.trim()}`, "/handover");
  await handOffEvent(c, h.projectId, h.eventId, today());
  return next;
}

// =============== TASKS / EDITORS ===============
/** Editors AND crew (photographers / videographers) can be assigned editing tasks; both only ever see and touch their own. */
export const isTaskWorker = (c: Ctx) => c.user.role === "editor" || c.user.role === "crew";

export async function listTasks(c: Ctx, f: { projectId?: string; status?: string; editorId?: string } = {}) {
  let ts = await c.docs.list<Task>("tasks");
  if (isTaskWorker(c)) ts = ts.filter((t) => t.editorId === c.user.memberId);
  if (f.projectId) ts = ts.filter((t) => t.projectId === f.projectId);
  if (f.status) ts = ts.filter((t) => t.status === f.status);
  if (f.editorId) ts = ts.filter((t) => t.editorId === f.editorId);
  const projects = new Map((await c.docs.list<Project>("projects")).map((p) => [p.id, p]));
  return ts.map((t) => ({ ...t, client: projects.get(t.projectId)?.clientName, shootDate: projects.get(t.projectId)?.events.find((e) => e.id === t.eventId)?.date }));
}

export const AllocateInput = z.object({
  projectId: zId, eventId: zId.optional(), title: z.string().trim().min(2).max(120),
  kind: z.enum(["photo", "retouch", "album", "video", "highlight", "frame"]), editorId: zId.optional(), due: zDate.optional(),
  units: z.number().int().min(1).max(1000).optional(), unitLabel: z.string().trim().max(20).optional(),
});

async function editorOk(c: Ctx, id?: string) {
  if (!id) return undefined;
  const m = await getMember(c, id);
  if (!m || m.status === "inactive" || m.type === "owner" || m.type === "admin") throw badRequest("Pick an active team member");
  return m;
}

export async function allocateEditor(c: Ctx, raw: unknown): Promise<Task> {
  const t = parse(AllocateInput, raw);
  return await tx(async () => {
    const p = await getProject(c, t.projectId);
    const ev = t.eventId ? p.events.find((e) => e.id === t.eventId) : undefined;
    if (t.eventId && !ev) throw notFound("Shoot not found");
    const ed = await editorOk(c, t.editorId);
    if (t.due && ev && t.due < ev.date) throw badRequest("Due date is before the shoot");
    const handoffDone = !!ev && addDays(ev.date, 1) <= today();
    const footage = (await c.docs.list<Handover>("handovers")).filter((h) => h.projectId === t.projectId && (!t.eventId || h.eventId === t.eventId) && h.link).flatMap((h) => driveLinks(h.link!));
    const task: Task = {
      id: uid("t"), projectId: t.projectId, eventId: t.eventId, title: t.title, kind: t.kind as DeliverableKind, editorId: t.editorId, due: t.due,
      status: handoffDone && footage.length ? "to_edit" : "upcoming", unitsTotal: t.units ?? 1, unitLabel: t.unitLabel ?? "Item", unitsDone: [], approvedUnits: [], version: 1,
      footageLinks: handoffDone && footage.length ? [...new Set(footage)] : undefined, start: handoffDone && footage.length ? today() : undefined,
    };
    await c.docs.put("tasks", task);
    if (ed) await message(c, { projectId: t.projectId, to: ed.phone, toName: ed.name, template: "editor_allocated", text: `${ed.name}, you will edit "${t.title}" for ${p.clientName}${ev ? ` (shoot ${dShort(ev.date)})` : ""}. Footage reaches you the day after the shoot.` });
    await log(c, "Post", "Created", `Allocated "${t.title}" to ${ed?.name ?? "—"} for ${p.clientName}`, `/projects/${t.projectId}?tab=shoots`);
    return task;
  });
}

export async function changeEditor(c: Ctx, taskId: string, editorId: string) {
  const t = await getTask(c, taskId);
  const m = (await editorOk(c, editorId))!;
  if (t.status === "done") throw badRequest("This task is already approved");
  const next = (await c.docs.patch<Task>("tasks", taskId, { editorId }))!;
  if (t.status !== "upcoming") await message(c, { projectId: t.projectId, to: m.phone, toName: m.name, template: "task_assigned", text: `You now edit "${t.title}". Footage: ${(t.footageLinks ?? []).join(" ") || "coming soon"}` });
  await log(c, "Post", "Updated", `"${t.title}" moved to ${m.name}`, "/post-production");
  return next;
}
export async function assignTask(c: Ctx, taskId: string, raw: unknown) {
  const x = parse(z.object({ editorId: zId, start: zDate, due: zDate }), raw);
  if (x.due < x.start) throw badRequest("Due date is before start date");
  await getTask(c, taskId);
  await c.docs.patch<Task>("tasks", taskId, { start: x.start, due: x.due });
  return await changeEditor(c, taskId, x.editorId);
}

const EDITOR_NEXT: Record<TaskStatus, TaskStatus[]> = {
  upcoming: ["to_edit", "editing", "ready"],
  to_edit: ["editing", "ready"],
  editing: ["to_edit", "ready"],
  ready: ["editing"],
  changes: ["editing", "ready"],
  done: [],
};

export async function setTaskStatus(c: Ctx, taskId: string, status: TaskStatus) {
  if (!["upcoming", "to_edit", "editing", "ready", "changes", "done"].includes(status)) throw badRequest("Unknown status");
  const t = await getTask(c, taskId);
  if (isTaskWorker(c)) {
    if (t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
    if (t.status === status) return t;
    const submitting = status === "ready" && hasEdited(t) && (t.status === "upcoming" || t.status === "to_edit");
    if (!submitting && !EDITOR_NEXT[t.status].includes(status)) throw badRequest(`You can't move from ${t.status.replace("_", " ")} to ${status.replace("_", " ")}`);
  }
  if (status === "ready" && !hasEdited(t)) throw badRequest("Upload the edited album PDF / video (or paste the Drive link) first");
  if (status === "done" && !hasEdited(t)) throw badRequest("No edited file to approve");
  const patch: Partial<Task> = { status };
  if (status === "editing" && t.status === "ready") patch.internalNote = undefined;
  if (!isTaskWorker(c) && status !== "ready") patch.sentToClientAt = undefined;
  if (!isTaskWorker(c) && status === "ready" && t.sentToClientAt) patch.sentToClientAt = undefined; // admin moved it back to "Pending Admin Review"
  if (status === "editing" && !t.start) patch.start = today();
  if (status === "done") { patch.approvedUnits = Array.from({ length: t.unitsTotal }, (_, i) => i + 1); patch.clientComment = undefined; }
  const next = (await c.docs.patch<Task>("tasks", taskId, patch))!;
  await log(c, "Post", "Updated", `"${t.title}" → ${status.replace("_", " ")}`, "/post-production");
  if (status === "done") await afterApproval(c, t.projectId);
  return next;
}

export async function setOutputLink(c: Ctx, taskId: string, link: string) {
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  if (!DRIVE_RE.test(link.trim())) throw badRequest("Paste a Google Drive link");
  return (await c.docs.patch<Task>("tasks", taskId, { outputLink: link.trim() }))!;
}

export async function sendToClient(c: Ctx, taskId: string, notify = true) {
  feature(c, "client_review", "Client review");
  const t = await getTask(c, taskId);
  const p = await getProject(c, t.projectId);
  if (!hasEdited(t)) throw badRequest("No edited file or link");
  if (t.status === "done") throw badRequest("Already approved");
  if (t.status !== "ready" && notify && isTaskWorker(c)) throw badRequest("Editor must mark it Ready for review first");
  // One link per review round: if the client already submitted a review on the current link, a NEW link (round 2, 3 …) is created and the old one is closed.
  const used = !!t.reviewToken && (t.reviews ?? []).some((r) => !r.token || r.token === t.reviewToken);
  const token = !t.reviewToken || used ? randomToken(18) : t.reviewToken;
  await addPublicToken(token, "review", c.studio.id, taskId);
  const links = [...(t.reviewLinks ?? [])];
  if (t.reviewToken && !links.some((l) => l.token === t.reviewToken)) links.push({ token: t.reviewToken, round: links.length + 1, at: t.sentToClientAt ?? nowIso(), version: t.version });
  if (!links.some((l) => l.token === token)) links.push({ token, round: links.length + 1, at: nowIso(), version: t.version });
  const next = (await c.docs.patch<Task>("tasks", taskId, { status: "ready", reviewLinks: links, reviewToken: token, sentToClientAt: nowIso(), internalNote: undefined, versions: [...(t.versions ?? []).filter((v) => v.v !== t.version), { v: t.version, at: nowIso(), link: t.outputLink, unitKeys: t.unitKeys, videoKey: t.videoKey, videoKeys: t.videoKeys, pdfKey: t.pdfKey }], reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "sent" }] }))!; // Ch 12.1 / R10: every version is kept, including the real uploaded pages/video/PDF at the time it was sent, for side-by-side comparison later
  const link = publicUrl(`/review/${token}`);
  const msg = notify ? await message(c, { projectId: p.id, to: p.clientPhone, toName: p.clientName, template: "review_ready", text: `Hi ${p.clientName}, your ${t.title} is ready for review: ${link} — please Approve or Request changes.` }) : undefined;
  await log(c, "Post", notify ? "Sent" : "Link", notify ? `Sent "${t.title}" to ${p.clientName} for review` : `Review link created for "${t.title}" (${p.clientName})`, `/projects/${p.id}?tab=delivery`);
  return { task: next, link, message: msg };
}

/** Approve (balance request + auto-complete may follow) or ask for changes (back to the editor with the comment). */
export async function clientReview(c: Ctx, taskId: string, approve: boolean, comment?: string) {
  return await tx(async () => {
    const t = await getTask(c, taskId);
    if (t.status !== "ready" || !t.sentToClientAt) throw badRequest(t.status === "done" ? "Already approved — thank you!" : "This version is not open for review");
    if (!approve && !(comment ?? "").trim()) throw badRequest("Please write what should change");
    const p = await getProject(c, t.projectId);
    if (approve) {
      await c.docs.patch<Task>("tasks", t.id, { status: "done", clientComment: undefined, approvedAt: nowIso(), approvedVersion: t.version, reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "approved" }], approvedUnits: Array.from({ length: t.unitsTotal }, (_, i) => i + 1) });
      await notify(c, `${p.clientName} approved ${t.title}`, `/projects/${t.projectId}?tab=delivery`);
      await log(c, "Post", "Approved", `${p.clientName} approved "${t.title}"`, `/projects/${t.projectId}`);
      await afterApproval(c, t.projectId);
    } else {
      const text = comment!.trim().slice(0, 1000);
      const free = c.studio.business.freeRounds ?? 2; // Ch 12: free correction rounds
      const over = roundsUsed(t) + 1 > free;
      if (over && !t.extraRoundAllowed) throw badRequest(`The ${free} free correction round(s) are already used. Please contact the studio to allow another round.`);
      await c.docs.patch<Task>("tasks", t.id, { status: "changes", clientComment: text, sentToClientAt: undefined, version: t.version + 1, extraRound: over || t.extraRound, ...(over ? { extraRoundAllowed: undefined } : {}), reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "changes", note: text }] });
      if (over) await notify(c, `${p.clientName}: correction round ${roundsUsed(t) + 1} on ${t.title} is beyond the ${free} free rounds — may be chargeable`, `/projects/${t.projectId}?tab=delivery`);
      const ed = t.editorId ? await getMember(c, t.editorId) : undefined;
      if (ed) await message(c, { projectId: t.projectId, to: ed.phone, toName: ed.name, template: "client_changes", text: `${p.clientName} asked for changes on "${t.title}": ${text}` });
      await notify(c, `${p.clientName} asked for changes on ${t.title}`, `/projects/${t.projectId}?tab=delivery`);
      await log(c, "Post", "Updated", `${p.clientName} requested changes on "${t.title}"`, `/projects/${t.projectId}`);
    }
    return { ok: true };
  });
}

/**
 * After a deliverable is approved: when EVERYTHING is approved → project stage "Ready for print" (Ch 13.1), the "after editing" payment
 * milestone becomes due and the client is asked for it (or the legacy "balance after editing" request), then auto-complete.
 */
async function afterApproval(c: Ctx, projectId: string) {
  const p = await c.docs.get<Project>("projects", projectId);
  if (!p) return;
  const snap = await snapshot(c);
  const allDone = snap.tasks.filter((x) => x.projectId === projectId).every((x) => x.status === "done");
  let cur = p;
  if (allDone && !["delivered", "closed", "cancelled"].includes(p.stage)) {
    cur = await patchProject(c, projectId, (x) => { x.stage = "ready_for_print"; });
    await notify(c, `${p.clientName}: all deliverables approved — Ready for print. Send the final payment message.`, `/projects/${projectId}?tab=delivery`);
  }
  const m3 = allDone ? cur.schedule.find((r) => /editing/i.test(r.label) && r.status !== "paid") : undefined;
  if (m3) {
    await patchProject(c, projectId, (x) => { const r = x.schedule.find((q) => q.id === m3.id); if (r) { r.status = "due"; r.due = today(); } });
    await message(c, { projectId, to: p.clientPhone, toName: p.clientName, template: "payment_request", text: `Hi ${p.clientName}, all your edited work is approved. ${m3.label}: ${rupee(m3.amount)} is now due. UPI: ${c.studio.business.upi}. Thank you — ${c.studio.brand.name}` });
    await notify(c, `${p.clientName}: all edits approved — "${m3.label}" ${rupee(m3.amount)} is now due`, `/projects/${projectId}?tab=money`);
    await log(c, "Payments", "Updated", `Milestone "${m3.label}" unlocked — all edited deliverables approved`, `/projects/${projectId}?tab=money`);
  } else if (allDone && p.finalDue === "after_editing" && projectMoney(snap, p).remaining > 0) await sendPaymentRequest(c, projectId);
  await autoComplete(c, projectId);
}

// ---------- footage hand-off to editors (runs from the daily job and right after an upload) ----------
export async function handOffEvent(c: Ctx, projectId: string, eventId: string, day: string) {
  const p = await c.docs.get<Project>("projects", projectId);
  const ev = p?.events.find((e) => e.id === eventId);
  if (!p || !ev || addDays(ev.date, 1) > day) return { handedOff: 0, alerts: 0 };
  const hhmm = c.studio.business.footageHandoffTime ?? "09:00";
  if (day === today() && addDays(ev.date, 1) === day && timeNow() < hhmm) return { handedOff: 0, alerts: 0 }; // before the hand-off time on the first day
  const out = { handedOff: 0, alerts: 0 };
  const links = (await c.docs.list<Handover>("handovers")).filter((h) => h.projectId === p.id && h.eventId === ev.id && h.link && h.status !== "rejected").flatMap((h) => driveLinks(h.link!));
  for (const t of await c.docs.list<Task>("tasks")) {
    if (t.projectId !== projectId || t.eventId !== eventId || t.status !== "upcoming") continue;
    if (links.length) {
      await c.docs.patch<Task>("tasks", t.id, { status: "to_edit", footageLinks: [...new Set([...(t.footageLinks ?? []), ...links])], start: day });
      const ed = t.editorId ? await getMember(c, t.editorId) : undefined;
      if (ed) await message(c, { projectId: p.id, to: ed.phone, toName: ed.name, template: "footage_ready", text: `${ed.name}, footage for ${p.clientName} — ${ev.name} is ready. Edit "${t.title}": ${links.join(" ")}` });
      out.handedOff++;
    } else if (!t.footageAlerted) {
      await c.docs.patch<Task>("tasks", t.id, { footageAlerted: true });
      await notify(c, `No footage uploaded yet for ${p.clientName} — ${ev.name}. ${t.title} is waiting.`, `/projects/${p.id}?tab=shoots`);
      out.alerts++;
    }
  }
  return out;
}

export async function createTasksFromDeliverables(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const existing = new Set((await c.docs.list<Task>("tasks")).filter((t) => t.projectId === projectId).map((t) => t.deliverableId));
  const fresh: Task[] = p.deliverables.filter((d) => !existing.has(d.id)).map((d) => ({
    id: uid("t"), projectId, deliverableId: d.id, eventId: p.events.find((e) => !e.cancelled)?.id, title: d.name, kind: d.kind, status: "upcoming", unitsTotal: d.units, unitLabel: d.unitLabel, unitsDone: [], approvedUnits: [], version: 1,
    due: planDue(planOf(c.studio.business, p), { title: d.name, kind: d.kind }, p), // Ch 10.2 deadline plan
  }));
  for (const t of fresh) await c.docs.put("tasks", t);
  if (fresh.length) await log(c, "Post", "Created", `Created ${fresh.length} editing task${fresh.length > 1 ? "s" : ""} for ${p.clientName}`, `/projects/${projectId}`);
  return fresh;
}

// =============== client review page (public) + legacy sheet-wise proof ===============
export async function reviewByToken(token: string) {
  const r = await resolvePublicToken(token, "review");
  return r ?? undefined;
}
export async function publicReviewView(c: Ctx, taskId: string, token?: string) {
  const t = await getTask(c, taskId);
  const p = await getProject(c, t.projectId);
  if (token && t.reviewToken && token !== t.reviewToken) return { superseded: true, title: t.title, kind: t.kind, version: t.version, status: t.status, open: false, clientName: p.clientName, studio: { name: c.studio.brand.name, logo: c.studio.brand.logo } };
  if (!t.reviewToken) throw notFound("This review link is not open");
  const open = t.status === "done" || !!t.sentToClientAt;
  // F10/F11: real uploaded album pages / review video are served through fresh short-lived signed URLs, same private-bucket rule as the photo gallery.
  const unitUrls = open && t.unitKeys?.length ? await signGetUrls(t.unitKeys.map((k) => ({ key: k }))) : [];
  const videoUrl = open && t.videoKey ? await signGetUrl(t.videoKey) : undefined;
  const videoUrls = open ? (await Promise.all([t.videoKey, ...(t.videoKeys ?? [])].filter(Boolean).map((k) => signGetUrl(k as string, 7200)))).filter(Boolean) : [];
  const pdfUrl = open && t.pdfKey ? await signGetUrl(t.pdfKey, 7200) : undefined;
  return {
    round: (t.reviews?.length ?? 0) + 1, videoUrls, pdfUrl, eventName: p.events.find((e) => e.id === t.eventId)?.name, eventDate: p.events.find((e) => e.id === t.eventId)?.date, clientComment: t.clientComment,
    title: t.title, kind: t.kind, version: t.version, status: t.status, open: t.status === "ready" && !!t.sentToClientAt,
    outputLink: open ? (videoUrl ?? t.outputLink) : undefined, roundLimitReached: t.status === "ready" && !!t.sentToClientAt && roundsUsed(t) + 1 > (c.studio.business.freeRounds ?? 2) && !t.extraRoundAllowed, unitUrls: unitUrls.map((u) => u.url), unitsTotal: t.unitsTotal, unitLabel: t.unitLabel, approvedUnits: t.approvedUnits,
    clientName: p.clientName, studio: { name: c.studio.brand.name, logo: c.studio.brand.logo, primary: c.studio.brand.primary, phone: c.studio.business.phone },
    comments: (await c.docs.list<ProofComment>("proofComments")).filter((x) => x.taskId === taskId),
  };
}

// ---------------- F10/F11: designer/editor upload real album pages / review video to R2 ----------------
/** Edited files are saved in Drive as "<Client> - <Event> - <Deliverable>.<ext>" so the studio can tell them apart at a glance. */
async function editedFileName(c: Ctx, t: Task, original: string, suffix = ""): Promise<string> {
  const p = await getProject(c, t.projectId).catch(() => undefined);
  const ev = p?.events.find((e) => e.id === t.eventId) ?? p?.events.find((e) => !e.cancelled);
  const ext = /\.[A-Za-z0-9]{1,6}$/.exec(original)?.[0] ?? "";
  return `${[p?.clientName, ev?.name, t.title].filter(Boolean).join(" - ")}${suffix}${ext}`.replace(/[\\/:*?"<>|]+/g, " ");
}
export async function presignTaskUnit(c: Ctx, taskId: string, unit: number, fileName: string, contentType: string) {
  const t = await getTask(c, taskId);
  return await presignUpload(c, { projectId: t.projectId, path: ["Album", "Pages"] }, await editedFileName(c, t, fileName, ` - ${t.unitLabel} ${unit}`), contentType);
}
export async function confirmTaskUnit(c: Ctx, taskId: string, unit: number, raw: unknown) {
  const x = parse(z.object({ key: z.string().min(1), sizeBytes: z.number().int().min(1), driveId: z.string().optional() }), raw);
  const t = await getTask(c, taskId);
  const up = await finalizeUpload(c, x.key, x.sizeBytes, { skipThumb: true, driveId: x.driveId });
  const unitKeys = [...(t.unitKeys ?? [])];
  unitKeys[unit - 1] = up.key;
  return await c.docs.patch<Task>("tasks", taskId, { unitKeys, uploadedAt: nowIso() });
}
export async function presignTaskVideo(c: Ctx, taskId: string, fileName: string, contentType: string, part = 1) {
  const t = await getTask(c, taskId);
  return await presignVideoUpload(c, { projectId: t.projectId, path: ["Video", "Review"] }, await editedFileName(c, t, fileName, part > 1 ? ` - Video ${part}` : ""), contentType);
}
export async function confirmTaskVideo(c: Ctx, taskId: string, raw: unknown) {
  const x = parse(z.object({ key: z.string().min(1), sizeBytes: z.number().int().min(1), driveId: z.string().optional(), part: z.number().int().min(1).max(500).optional() }), raw);
  const t = await getTask(c, taskId);
  const up = await finalizeUpload(c, x.key, x.sizeBytes, { skipThumb: true, driveId: x.driveId });
  if ((x.part ?? 1) > 1) return await c.docs.patch<Task>("tasks", taskId, { videoKeys: [...(t.videoKeys ?? []), up.key], uploadedAt: nowIso() });
  return await c.docs.patch<Task>("tasks", taskId, { videoKey: up.key, videoKeys: [], uploadedAt: nowIso() });
}

/** An edited deliverable exists: Drive link, uploaded PDF, uploaded video or uploaded pages. */
function hasEdited(t: Task): boolean { return !!(t.outputLink || t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean)); }

export async function presignTaskPdf(c: Ctx, taskId: string, fileName: string, contentType: string) {
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  return await presignPdfUpload(c, { projectId: t.projectId, path: ["Album", "PDF"] }, await editedFileName(c, t, fileName.endsWith(".pdf") ? fileName : fileName + ".pdf"), contentType);
}
export async function confirmTaskPdf(c: Ctx, taskId: string, raw: unknown) {
  const x = parse(z.object({ key: z.string().min(1), sizeBytes: z.number().int().min(1), driveId: z.string().optional() }), raw);
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  const up = await finalizeUpload(c, x.key, x.sizeBytes, { skipThumb: true, driveId: x.driveId });
  await log(c, "Task", "Upload", `${c.actor} uploaded the edited album PDF for "${t.title}"`, "/post-production").catch(() => {});
  return await c.docs.patch<Task>("tasks", taskId, { pdfKey: up.key, uploadedAt: nowIso() });
}
/** Admin: what the editor delivered, with an "open in our Drive" link and a short-lived "open in the CRM gallery" link for each file. */
export async function taskEditedFiles(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  const mk = async (label: string, key: string, type: "pdf" | "video" | "image") => ({ label, type, driveUrl: driveWebViewUrl(key), viewUrl: (await signGetUrl(key, 3600)) || undefined, downloadUrl: (await signGetUrl(key, 3600, { download: true, name: `${t.title} - ${label}${type === "pdf" ? ".pdf" : type === "video" ? ".mp4" : ".jpg"}` })) || undefined });
  const files: { label: string; type: "pdf" | "video" | "image"; driveUrl?: string; viewUrl?: string; downloadUrl?: string }[] = [];
  if (t.pdfKey) files.push(await mk("Album PDF", t.pdfKey, "pdf"));
  if (t.videoKey) files.push(await mk(t.kind === "highlight" ? "Highlight video" : "Edited video", t.videoKey, "video"));
  for (const [i, k] of (t.videoKeys ?? []).entries()) files.push(await mk(`Video ${i + 2}`, k, "video"));
  for (const [i, k] of (t.unitKeys ?? []).entries()) if (k) files.push(await mk(`${t.unitLabel} ${i + 1}`, k, "image"));
  return { taskId, title: t.title, kind: t.kind, outputLink: t.outputLink, files };
}

export const CommentInput = z.object({
  taskId: zId, unit: z.number().int().min(1).max(10000), x: z.number().min(0).max(100).optional(), y: z.number().min(0).max(100).optional(),
  timestamp: z.number().min(0).max(100_000).optional(), text: z.string().trim().max(1000).optional(), voiceSeconds: z.number().min(0).max(600).optional(),
  audio: z.string().max(1_500_000).optional(), transcript: z.string().trim().max(2000).optional(), version: z.number().int().min(1).optional(), // Ch 12.2: voice note + its text
}).refine((v) => v.text || v.voiceSeconds || v.audio || v.transcript, "Write a comment or record a voice note");

export async function addComment(c: Ctx, raw: unknown) {
  const x = parse(CommentInput, raw);
  const t = await getTask(c, x.taskId);
  if (x.unit > t.unitsTotal) throw badRequest(`${t.unitLabel} ${x.unit} does not exist`);
  const newRound = t.status === "ready" && !!t.sentToClientAt;
  const free = c.studio.business.freeRounds ?? 2;
  const over = newRound && roundsUsed(t) + 1 > free;
  if (over && !t.extraRoundAllowed) throw badRequest(`The ${free} free correction round(s) are already used. Please contact the studio to allow another round.`);
  const comment: ProofComment = { ...x, id: uid("pc"), createdAt: nowIso(), resolved: false, version: x.version ?? t.version };
  await c.docs.put("proofComments", comment);
  await c.docs.patch<Task>("tasks", t.id, { status: "changes", sentToClientAt: undefined, approvedUnits: t.approvedUnits.filter((u) => u !== x.unit),
    ...(newRound ? { version: t.version + 1, extraRound: over || t.extraRound, ...(over ? { extraRoundAllowed: undefined } : {}), reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "changes" as const, note: x.text ?? x.transcript }] } : {}) });
  if (over) await notify(c, `${(await getProject(c, t.projectId)).clientName}: correction round ${roundsUsed(t) + 1} on ${t.title} is beyond the ${free} free rounds — may be chargeable`, "/post-production");
  const ed = t.editorId ? await getMember(c, t.editorId) : undefined;
  if (ed) await message(c, { projectId: t.projectId, to: ed.phone, toName: ed.name, template: "correction", text: `New correction on ${t.title} — ${t.unitLabel} ${x.unit}${x.voiceSeconds ? " (voice note)" : ""}.` });
  await notify(c, `Client commented on ${t.title} — ${t.unitLabel} ${x.unit}`, "/post-production");
  return comment;
}
const CorrectionIn = z.object({
  videoNo: z.number().int().min(0).max(10000), timestamp: z.number().min(0).max(1_000_000).optional(), frame: z.number().int().min(0).max(100_000_000).optional(),
  text: z.string().trim().max(1000).optional(), audio: z.string().max(2_500_000).optional(), voiceSeconds: z.number().min(0).max(600).optional(),
}).refine((v) => v.text || v.audio, "Each correction needs a text or a voice message");
/** Client review submission: ONE outcome ("No Correction" or "Correction Required" with ≥1 timestamped text/voice corrections). Saved on the task + as proofComments, so the Admin dashboard and the exact assigned Editor both hold it. */
export async function submitReview(c: Ctx, taskId: string, raw: unknown, token?: string) {
  const x = parse(z.object({ outcome: z.enum(["no_correction", "correction_required"]), corrections: z.array(CorrectionIn).max(500).default([]) }), raw);
  const t0 = await getTask(c, taskId);
  if (token && t0.reviewToken && token !== t0.reviewToken) throw badRequest("This link has been replaced by a newer one — please use the latest link from the studio");
  const reviewedVersion = t0.version;
  if (x.outcome === "correction_required" && !x.corrections.length) throw badRequest("Add at least one correction, or choose “No Correction”");
  const summary = x.corrections.map((k) => (k.text ?? "Voice message")).join(" · ").slice(0, 900) || "Corrections submitted";
  await clientReview(c, taskId, x.outcome === "no_correction", x.outcome === "no_correction" ? undefined : `${x.corrections.length} correction(s): ${summary}`);
  const reviewId = uid("rv");
  const t = await getTask(c, taskId);
  for (const k of x.corrections) {
    await c.docs.put("proofComments", {
      id: uid("pc"), taskId, unit: Math.max(1, k.videoNo), videoNo: k.videoNo, timestamp: k.timestamp, frame: k.frame, text: k.text, audio: k.audio, voiceSeconds: k.voiceSeconds,
      version: reviewedVersion, reviewId, status: "pending", resolved: false, createdAt: nowIso(),
    } as ProofComment);
  }
  await c.docs.patch<Task>("tasks", taskId, { reviews: [...(t.reviews ?? []), { id: reviewId, round: (t.reviews?.length ?? 0) + 1, version: reviewedVersion, outcome: x.outcome, at: nowIso(), corrections: x.corrections.length, token: token ?? t.reviewToken }] });
  const p = await getProject(c, t.projectId);
  const ed = t.editorId ? await getMember(c, t.editorId) : undefined;
  await notify(c, x.outcome === "no_correction" ? `${p.clientName}: No Correction on "${t.title}" — review completed` : `${p.clientName} submitted ${x.corrections.length} correction(s) on "${t.title}"${ed ? ` — assigned to ${ed.name}` : ""}`, "/handover");
  return { ok: true, reviewId };
}
export async function setCorrectionStatus(c: Ctx, taskId: string, cid: string, status: string) {
  if (!["pending", "in_progress", "completed"].includes(status)) throw badRequest("Unknown status");
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  const cm = (await c.docs.list<ProofComment>("proofComments")).find((k) => k.id === cid && k.taskId === taskId);
  if (!cm) throw notFound("Correction not found");
  return await c.docs.patch<ProofComment>("proofComments", cid, { status: status as ProofComment["status"], resolved: status === "completed" });
}
async function recount(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  const cms = (await c.docs.list<ProofComment>("proofComments")).filter((k) => k.taskId === taskId && k.reviewId);
  await c.docs.patch<Task>("tasks", taskId, { reviews: (t.reviews ?? []).map((r) => ({ ...r, corrections: cms.filter((k) => k.reviewId === r.id).length })) });
}
/** Admin: fix the wording of one client correction. */
export async function editCorrection(c: Ctx, taskId: string, cid: string, text: string) {
  const cm = (await c.docs.list<ProofComment>("proofComments")).find((k) => k.id === cid && k.taskId === taskId);
  if (!cm) throw notFound("Correction not found");
  const v = text.trim().slice(0, 1000);
  if (!v && !cm.audio) throw badRequest("Write the correction text");
  return await c.docs.patch<ProofComment>("proofComments", cid, { text: v || undefined });
}
/** Admin: delete one correction. */
export async function deleteCorrection(c: Ctx, taskId: string, cid: string) {
  const cm = (await c.docs.list<ProofComment>("proofComments")).find((k) => k.id === cid && k.taskId === taskId);
  if (!cm) throw notFound("Correction not found");
  await c.docs.remove("proofComments", cid);
  await recount(c, taskId);
  return { ok: true };
}
/** Admin: clear a whole client review round (its outcome and all its corrections). */
export async function clearReview(c: Ctx, taskId: string, reviewId: string) {
  const t = await getTask(c, taskId);
  if (!(t.reviews ?? []).some((r) => r.id === reviewId)) throw notFound("Review not found");
  for (const k of (await c.docs.list<ProofComment>("proofComments")).filter((x) => x.taskId === taskId && x.reviewId === reviewId)) await c.docs.remove("proofComments", k.id);
  await c.docs.patch<Task>("tasks", taskId, { reviews: (t.reviews ?? []).filter((r) => r.id !== reviewId) });
  return { ok: true };
}
export const resolveComment = async (c: Ctx, id: string) => await c.docs.patch<ProofComment>("proofComments", id, { resolved: true }) ?? (() => { throw notFound("Comment not found"); })();
export async function toggleUnit(c: Ctx, taskId: string, unit: number) {
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  if (!Number.isInteger(unit) || unit < 1 || unit > t.unitsTotal) throw badRequest("Unknown unit");
  const done = t.unitsDone.includes(unit) ? t.unitsDone.filter((u) => u !== unit) : [...t.unitsDone, unit].sort((a, b) => a - b);
  return (await c.docs.patch<Task>("tasks", taskId, { unitsDone: done, status: t.status === "to_edit" ? "editing" : t.status }))!;
}
export async function approveUnit(c: Ctx, taskId: string, unit: number) {
  const t = await getTask(c, taskId);
  if (!Number.isInteger(unit) || unit < 1 || unit > t.unitsTotal) throw badRequest("Unknown unit");
  if (t.approvedUnits.includes(unit)) return t;
  return (await c.docs.patch<Task>("tasks", taskId, { approvedUnits: [...t.approvedUnits, unit].sort((a, b) => a - b) }))!;
}
export async function approveTask(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  if (!hasEdited(t)) throw badRequest("No edited file to approve");
  if (!t.reviewToken || !t.sentToClientAt || t.status !== "ready") {
    const token = t.reviewToken ?? randomToken(18);
    await addPublicToken(token, "review", c.studio.id, taskId);
    await c.docs.patch<Task>("tasks", taskId, { reviewToken: token, sentToClientAt: t.sentToClientAt ?? nowIso(), status: "ready" });
  }
  return await clientReview(c, taskId, true);
}
export async function submitRevision(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  if (isTaskWorker(c) && t.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  if (!hasEdited(t)) throw badRequest("Upload the edited file or paste the Drive link first");
  if (t.status !== "changes" && t.status !== "editing") throw badRequest("Nothing to submit");
  const next = (await c.docs.patch<Task>("tasks", taskId, { status: "ready" }))!;
  await log(c, "Post", "Submitted", `Fixed version of "${t.title}" ready for review`, "/post-production");
  return next;
}

// =============== Ch 10–12: deadline plan, album template, internal review, correction summary ===============
/** Fill due dates of open tasks from the plan (only empty ones, unless `overwrite`). */
export async function applyDeadlinePlan(c: Ctx, projectId: string, overwrite = false) {
  const p = await getProject(c, projectId);
  const plan = planOf(c.studio.business, p);
  let n = 0;
  for (const t of (await c.docs.list<Task>("tasks")).filter((x) => x.projectId === projectId && x.status !== "done")) {
    if (t.due && !overwrite) continue;
    const due = planDue(plan, t, p);
    if (due && due !== t.due) { await c.docs.patch<Task>("tasks", t.id, { due }); n++; }
  }
  if (n) await log(c, "Post", "Updated", `Deadline plan applied to ${n} task${n > 1 ? "s" : ""} of ${p.clientName}`, "/post-production");
  return { updated: n };
}
export async function setAlbumTemplate(c: Ctx, taskId: string, templateId: string, by: "client" | "admin" = "admin") {
  const t = await getTask(c, taskId);
  if (t.kind !== "album") throw badRequest("Templates are for album tasks");
  const tp = await c.docs.get<import("../domain/types.js").AlbumTemplate>("albumTemplates", templateId);
  if (!tp || !tp.active) throw notFound("Template not found");
  const next = (await c.docs.patch<Task>("tasks", taskId, { albumTemplateId: templateId, templateBy: by }))!;
  await log(c, "Post", "Updated", `Album template ${tp.code} chosen by ${by}`, "/post-production");
  return next;
}
/** Internal review (Ch 12.1): the admin sends work back to the editor BEFORE the client sees it. */
export async function sendBack(c: Ctx, taskId: string, note: string) {
  const t = await getTask(c, taskId);
  if (t.status === "done" || !hasEdited(t)) throw badRequest("Nothing to send back yet");
  if (!note.trim()) throw badRequest("Write a note for the editor");
  const next = (await c.docs.patch<Task>("tasks", taskId, { status: "editing", internalNote: note.trim(), sentToClientAt: undefined }))!;
  const ed = t.editorId ? await getMember(c, t.editorId) : undefined;
  if (ed) await message(c, { projectId: t.projectId, to: ed.phone, toName: ed.name, template: "internal_changes", text: `Internal review: "${t.title}" needs changes — ${note.trim()}` });
  await log(c, "Post", "Updated", `Internal review: sent "${t.title}" back to the editor`, "/post-production");
  return next;
}
export async function closeTask(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  if (t.status !== "done") throw badRequest("Only an approved task can be closed");
  return (await c.docs.patch<Task>("tasks", taskId, { closedAt: nowIso() }))!;
}
/** R10: sign the stored page/video keys of one past version (by its version number) so the admin side can show it in a side-by-side viewer against the current version — same short-lived signed-URL rule as everywhere else. */
export async function versionUrls(c: Ctx, taskId: string, v: number) {
  const t = await getTask(c, taskId);
  const ver = t.versions?.find((x) => x.v === v);
  if (!ver) throw notFound("That version is not on record");
  const unitUrls = ver.unitKeys?.length ? await signGetUrls(ver.unitKeys.map((k) => ({ key: k }))) : [];
  const videoUrl = ver.videoKey ? await signGetUrl(ver.videoKey, 3600) : undefined;
  const videoUrls = (await Promise.all([ver.videoKey, ...(ver.videoKeys ?? [])].filter(Boolean).map((k) => signGetUrl(k as string, 3600)))).filter(Boolean);
  const pdfUrl = ver.pdfKey ? await signGetUrl(ver.pdfKey, 3600) : undefined;
  return { v: ver.v, at: ver.at, link: ver.link, unitUrls: unitUrls.map((u) => u.url), videoUrl, videoUrls, pdfUrl };
}
/** Ch 12.2: all comments of a task turned into a numbered instruction list (rule-based here; an LLM can replace `consolidate`). Editable by the editor. */
export async function instructions(c: Ctx, taskId: string) {
  const t = await getTask(c, taskId);
  const comments = (await c.docs.list<ProofComment>("proofComments")).filter((x) => x.taskId === taskId && !x.resolved);
  return { items: consolidate(comments, t.unitLabel, t.kind === "video" || t.kind === "highlight"), total: comments.length };
}


/** Admin "Reset upload": clears this crew member's upload for ONE event so they can upload from scratch (1 fresh attempt). Drive files are sent to the Drive trash. */
export async function resetHandoverUpload(c: Ctx, id: string, raw: unknown) {
  const x = parse(
    z.object({
      reason: z.string().trim().max(300).optional(),
      projectId: z.string().optional(),
      eventId: z.string().optional(),
      memberId: z.string().optional(),
    }),
    raw ?? {}
  );
  let h = await c.docs.get<Handover>("handovers", id);
  if (!h) {
    const merged = await dedupeAndMergeHandovers(c);
    h = merged.find(
      (item) =>
        item.id === id ||
        (!!x.projectId && !!x.eventId && !!x.memberId && item.projectId === x.projectId && item.eventId === x.eventId && item.memberId === x.memberId)
    );
  }
  if (!h) throw notFound("Handover record not found");
  const p = await getProject(c, h.projectId);
  const ev = p.events.find((e) => e.id === h!.eventId);
  const member = await getMember(c, h.memberId);
  let archived = 0;
  if (storageConfigured() && ev) {
    try {
      const found = await listCrewDriveFolderFiles(member?.name ?? "Team", `${ev.date} · ${p.clientName} · ${ev.name}`, {
        projectId: h.projectId,
        clientName: p.clientName,
        eventName: ev.name,
        eventId: h.eventId,
      });
      const ids = [
        ...(found?.photos ?? []).map((f) => f.key),
        ...(found?.videos ?? []).map((f) => f.key),
        ...(found?.proofs ?? []).map((f) => f.key),
        ...(h.screenshots ?? []).map((s) => s.key),
        ...(h.proofKey ? [h.proofKey] : []),
      ];
      // Only files belonging to THIS event (or inside its folder) are archived — archiveDriveFiles skips any file stamped with a different eventId.
      const { target } = await crewTarget(c, h.projectId, h.eventId, null, h.memberId);
      archived = await archiveDriveFiles(c, target, ids, h.eventId);
    } catch (e) {
      throw badRequest(`Could not delete the Drive files (${e instanceof Error ? e.message : "Drive error"}). Nothing was reset.`);
    }
  }
  // Remove any duplicate handover rows for this exact (projectId, eventId, memberId) so old files never merge back
  await c.docs.removeWhere<Handover>(
    "handovers",
    (item) => item.id !== h!.id && item.projectId === h!.projectId && item.eventId === h!.eventId && item.memberId === h!.memberId
  );
  const actor = await actorLabel(c);
  const now = nowIso();
  const next = (await c.docs.patch<Handover>("handovers", h.id, {
    files: [],
    fileKeys: [],
    screenshots: [],
    uploadSessions: [],
    photos: 0,
    videos: 0,
    sizeGb: 0,
    declaredFiles: undefined,
    declaredGb: undefined,
    screenshot: undefined,
    screenshotName: undefined,
    proofKey: undefined,
    proofName: undefined,
    proofFiles: undefined,
    proofGb: undefined,
    photoAttemptsUsed: 0,
    videoAttemptsUsed: 0,
    photoMaxAttempts: 1,
    videoMaxAttempts: 1,
    photoStatus: "pending",
    videoStatus: "pending",
    proofStatus: "pending",
    status: "pending",
    photoRejectedReason: undefined,
    videoRejectedReason: undefined,
    proofRejectedReason: undefined,
    photoReuploadGranted: false,
    videoReuploadGranted: false,
    uploadComplete: false,
    locked: false,
    mismatch: false,
    permissionRequests: (h.permissionRequests ?? []).map((pr) =>
      pr.status === "pending" ? { ...pr, status: "dismissed" as const, resolvedBy: actor.name, resolvedAt: now } : pr
    ),
    resetAt: now,
    resetBy: actor.name,
    auditLog: appendAudit(h.auditLog, {
      actor: actor.name,
      actorRole: "admin",
      action: "admin_reset",
      category: "all",
      detail: `Admin reset this upload${x.reason ? ` — ${x.reason}` : ""} · ${archived} Drive file(s) deleted from Drive (Trash)`,
    }),
  }))!;
  if (member) await notify(c, `Admin reset your upload for ${ev?.name ?? "the shoot"} — you can upload again`, "/crew/handover");
  await log(c, "Handover", "Reset", `${actor.name} reset ${member?.name ?? h.memberId}'s upload for ${p.clientName} · ${ev?.name ?? ""}`, "/handover");
  return next;
}
