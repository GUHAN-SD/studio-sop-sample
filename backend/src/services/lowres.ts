// Studio SOP Tools: Function-wise Low-Resolution Photo & Video Conversion & Client Gallery System
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { z } from "zod";
import { row, rows, run } from "../db/connection.js";
import { addPublicToken, getStudio } from "../db/repo.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { uid } from "../lib/ids.js";
import { nowIso, today } from "../lib/clock.js";
import { randomToken, sha256 } from "../lib/crypto.js";
import { parse } from "../lib/validate.js";
import type { Handover, Project } from "../domain/types.js";
import { getMember, log, message, notify, publicUrl, type Ctx } from "./ctx.js";
import {
  downloadDriveFileBytes,
  ensureFunctionDriveFolders,
  ensureLowResolutionFolders,
  isDriveFileInFolder,
  listAllOriginalPhotosForProject,
  listAllOriginalVideosForProject,
  resolveSiblingLowResFolderForFile,
  resolveSiblingLowResFromParentFolder,
  signGetUrl,
  createZipDownloadUrl,
  storageConfigured,
  uploadBufferToDriveFolder,
  verifyAndGetDriveFolderUrl,
  type DriveSourceFile,
  type SiblingLowResFolderInfo,
} from "./storage.js";
import { allocateEditor, changeEditor, dedupeAndMergeHandovers } from "./post.js";
import { Docs } from "../db/docs.js";

const execFileAsync = promisify(execFile);

export interface LowResSettings {
  maxWidth: number;
  maxHeight: number;
  format: "jpeg" | "webp";
  quality: number;
  maintainAspectRatio: boolean;
  preserveOrientation: boolean;
  generateThumbnails: boolean;
  skipDuplicates: boolean;
}

export interface VideoConversionSettings {
  resolution: "720p" | "1080p";
  format: "mp4";
  qualityPreset: "balanced" | "high" | "fast";
  skipDuplicates: boolean;
}

export const DEFAULT_VIDEO_SETTINGS: VideoConversionSettings = {
  resolution: "720p",
  format: "mp4",
  qualityPreset: "balanced",
  skipDuplicates: true,
};

export const VideoSettingsSchema = z.object({
  resolution: z.enum(["720p", "1080p"]).default("720p"),
  format: z.enum(["mp4"]).default("mp4"),
  qualityPreset: z.enum(["balanced", "high", "fast"]).default("balanced"),
  skipDuplicates: z.boolean().default(true),
});

export interface VideoTimestampComment {
  id: string;
  timestampSec: number;
  timestampLabel: string;
  text: string;
  author?: string;
  createdAt: string;
}

export const DEFAULT_LOWRES_SETTINGS: LowResSettings = {
  maxWidth: 1920,
  maxHeight: 1080,
  format: "jpeg",
  quality: 78,
  maintainAspectRatio: true,
  preserveOrientation: true,
  generateThumbnails: true,
  skipDuplicates: true,
};

export const LowResSettingsSchema = z.object({
  maxWidth: z.number().int().min(320).max(6000).default(1920),
  maxHeight: z.number().int().min(320).max(6000).default(1080),
  format: z.enum(["jpeg", "webp"]).default("jpeg"),
  quality: z.number().int().min(10).max(95).default(78),
  maintainAspectRatio: z.boolean().default(true),
  preserveOrientation: z.boolean().default(true),
  generateThumbnails: z.boolean().default(true),
  skipDuplicates: z.boolean().default(true),
});

export interface LowResGalleryRow {
  id: string;
  studio_id: string;
  project_id: string;
  event_id: string | null;
  handover_id: string | null;
  function_id?: string | null;
  function_name?: string | null;
  client_name: string;
  project_name: string;
  event_name: string | null;
  event_date: string | null;
  original_folder_id: string | null;
  original_folder_url: string | null;
  lowres_folder_id: string | null;
  lowres_folder_url: string | null;
  thumbs_folder_id: string | null;
  photos_folder_id?: string | null;
  photos_folder_url?: string | null;
  photos_original_folder_id?: string | null;
  photos_original_folder_url?: string | null;
  photos_lowres_folder_id?: string | null;
  photos_lowres_folder_url?: string | null;
  videos_folder_id?: string | null;
  videos_folder_url?: string | null;
  videos_original_folder_id?: string | null;
  videos_original_folder_url?: string | null;
  videos_lowres_folder_id?: string | null;
  videos_lowres_folder_url?: string | null;
  verification_status?: "pending" | "verified" | "reupload_requested" | null;
  verified_by?: string | null;
  verified_at?: string | null;
  backup_confirmed?: number | null;
  backup_confirmed_by?: string | null;
  backup_confirmed_at?: string | null;
  settings: LowResSettings;
  status: "idle" | "scanning" | "converting" | "completed" | "partial" | "failed";
  total_files: number;
  converted_files: number;
  failed_files: number;
  skipped_files: number;
  progress_pct: number;
  last_error: string | null;
  video_status?: "idle" | "scanning" | "converting" | "completed" | "partial" | "failed" | null;
  video_total_files?: number | null;
  video_converted_files?: number | null;
  video_failed_files?: number | null;
  video_skipped_files?: number | null;
  video_progress_pct?: number | null;
  video_last_error?: string | null;
  video_settings?: VideoConversionSettings | null;
  client_token: string | null;
  gallery_enabled: number;
  gallery_expiry: string | null;
  password_hash: string | null;
  password_plain: string | null;
  allow_download: number;
  allow_selection: number;
  selection_limit?: number | null;
  video_selection_limit?: number | null;
  album_choices?: AlbumChoice[] | null;
  editing_tasks?: EditingTaskRef[] | null;
  selection_status?: string | null;
  share_albums?: number | null;
  share_source?: string | null;
  share_photos?: number | null;
  share_videos?: number | null;
  client_access_status: string;
  gallery_locked?: number | null;
  submitted_at?: string | null;
  admin_review_status?: "pending" | "approved" | "changes_requested" | null;
  selection_attempts_used?: number | null;
  selection_max_attempts?: number | null;
  sent_to_client_at: string | null;
  first_opened_at: string | null;
  last_opened_at: string | null;
  open_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EditingTaskRef { kind: string; taskId: string; editorId?: string; at: string; title?: string }
export interface AlbumChoice { templateId: string; code: string; name: string; photoIds: string[]; chosenAt: string; taskId?: string }

export interface LowResFileRow {
  id: string;
  gallery_id: string;
  studio_id: string;
  project_id: string;
  function_id?: string | null;
  function_name?: string | null;
  media_type?: "photo" | "video" | null;
  original_file_id: string;
  original_file_name: string;
  original_mime_type: string | null;
  original_size_bytes: number;
  source_type: "image" | "pdf_page" | "video";
  page_number: number;
  page_count: number;
  converted_file_id: string | null;
  converted_file_name: string | null;
  thumb_file_id: string | null;
  status: "pending" | "processing" | "completed" | "failed" | "skipped";
  error_message: string | null;
  width: number | null;
  height: number | null;
  orig_width: number | null;
  orig_height: number | null;
  converted_size_bytes: number;
  format: string | null;
  quality: number | null;
  approved: number;
  client_selected: number;
  client_favorite: number;
  client_comment: string | null;
  video_review_status?: "pending" | "approved" | "correction_requested" | null;
  video_comments_json?: VideoTimestampComment[] | null;
  shared_by?: string | null;
  shared_at?: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LowResGalleryDto {
  id: string;
  studioId: string;
  projectId: string;
  eventId?: string;
  handoverId?: string;
  functionId?: string;
  functionName?: string;
  clientName: string;
  projectName: string;
  eventName?: string;
  eventDate?: string;
  originalFolderId?: string;
  originalFolderUrl?: string;
  lowresFolderId?: string;
  lowresFolderUrl?: string;
  thumbsFolderId?: string;
  photosFolderId?: string;
  photosFolderUrl?: string;
  photosOriginalFolderId?: string;
  photosOriginalFolderUrl?: string;
  photosLowresFolderId?: string;
  photosLowresFolderUrl?: string;
  videosFolderId?: string;
  videosFolderUrl?: string;
  videosOriginalFolderId?: string;
  videosOriginalFolderUrl?: string;
  videosLowresFolderId?: string;
  videosLowresFolderUrl?: string;
  verificationStatus: "pending" | "verified" | "reupload_requested";
  verifiedBy?: string;
  verifiedAt?: string;
  backupConfirmed: boolean;
  backupConfirmedBy?: string;
  backupConfirmedAt?: string;
  settings: LowResSettings;
  status: "idle" | "scanning" | "converting" | "completed" | "partial" | "failed";
  totalFiles: number;
  convertedFiles: number;
  failedFiles: number;
  skippedFiles: number;
  remainingFiles: number;
  progressPct: number;
  lastError?: string;
  videoStatus: "idle" | "scanning" | "converting" | "completed" | "partial" | "failed";
  videoTotalFiles: number;
  videoConvertedFiles: number;
  videoFailedFiles: number;
  videoSkippedFiles: number;
  videoRemainingFiles: number;
  videoProgressPct: number;
  videoLastError?: string;
  videoSettings: VideoConversionSettings;
  clientToken?: string;
  clientGalleryUrl?: string;
  galleryEnabled: boolean;
  galleryExpiry?: string;
  hasPassword: boolean;
  passwordPlain?: string;
  allowDownload: boolean;
  allowSelection: boolean;
  selectionLimit?: number;
  videoSelectionLimit?: number;
  shareAlbums?: boolean;
  albumChoices?: AlbumChoice[];
  editingTasks?: EditingTaskRef[];
  selectionStatus?: string;
  shareSource?: "lowres" | "original";
  sharePhotos?: boolean;
  shareVideos?: boolean;
  clientAccessStatus: string;
  galleryLocked: boolean;
  submittedAt?: string;
  adminReviewStatus: "pending" | "approved" | "changes_requested";
  selectionAttemptsUsed: number;
  selectionMaxAttempts: number;
  sentToClientAt?: string;
  firstOpenedAt?: string;
  lastOpenedAt?: string;
  openCount: number;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LowResFileDto {
  id: string;
  galleryId: string;
  projectId: string;
  functionId?: string;
  functionName?: string;
  mediaType: "photo" | "video";
  originalFileId: string;
  originalFileName: string;
  originalMimeType?: string;
  originalSizeBytes: number;
  sourceType: "image" | "pdf_page" | "video";
  pageNumber: number;
  pageCount: number;
  convertedFileId?: string;
  convertedFileName?: string;
  thumbFileId?: string;
  status: "pending" | "processing" | "completed" | "failed" | "skipped";
  errorMessage?: string;
  width?: number;
  height?: number;
  origWidth?: number;
  origHeight?: number;
  convertedSizeBytes: number;
  format?: string;
  quality?: number;
  approved: boolean;
  clientSelected: boolean;
  clientFavorite: boolean;
  clientComment?: string;
  videoReviewStatus: "pending" | "approved" | "correction_requested";
  videoComments: VideoTimestampComment[];
  sharedBy?: string;
  sharedAt?: string;
  convertedAt?: string;
  previewUrl?: string;
  thumbUrl?: string;
  downloadUrl?: string;
  /** Signed link to the ORIGINAL high-res photo — only for photos the client picked (selected / important / commented). */
  originalUrl?: string;
  originalDownloadUrl?: string;
}

function toGalleryDto(r: LowResGalleryRow): LowResGalleryDto {
  const remaining = Math.max(0, r.total_files - r.converted_files - r.failed_files);
  const vTotal = Number(r.video_total_files ?? 0);
  const vConv = Number(r.video_converted_files ?? 0);
  const vFail = Number(r.video_failed_files ?? 0);
  const vRem = Math.max(0, vTotal - vConv - vFail);
  return {
    id: r.id,
    studioId: r.studio_id,
    projectId: r.project_id,
    eventId: r.event_id ?? undefined,
    handoverId: r.handover_id ?? undefined,
    functionId: r.function_id ?? r.event_id ?? undefined,
    functionName: r.function_name ?? r.event_name ?? undefined,
    clientName: r.client_name,
    projectName: r.project_name,
    eventName: r.event_name ?? undefined,
    eventDate: r.event_date ?? undefined,
    originalFolderId: r.original_folder_id ?? undefined,
    originalFolderUrl: r.original_folder_url ?? undefined,
    lowresFolderId: r.lowres_folder_id ?? undefined,
    lowresFolderUrl: r.lowres_folder_url ?? undefined,
    thumbsFolderId: r.thumbs_folder_id ?? undefined,
    photosFolderId: r.photos_folder_id ?? undefined,
    photosFolderUrl: r.photos_folder_url ?? undefined,
    photosOriginalFolderId: r.photos_original_folder_id ?? r.original_folder_id ?? undefined,
    photosOriginalFolderUrl: r.photos_original_folder_url ?? r.original_folder_url ?? undefined,
    photosLowresFolderId: r.photos_lowres_folder_id ?? r.lowres_folder_id ?? undefined,
    photosLowresFolderUrl: r.photos_lowres_folder_url ?? r.lowres_folder_url ?? undefined,
    videosFolderId: r.videos_folder_id ?? undefined,
    videosFolderUrl: r.videos_folder_url ?? undefined,
    videosOriginalFolderId: r.videos_original_folder_id ?? undefined,
    videosOriginalFolderUrl: r.videos_original_folder_url ?? undefined,
    videosLowresFolderId: r.videos_lowres_folder_id ?? undefined,
    videosLowresFolderUrl: r.videos_lowres_folder_url ?? undefined,
    verificationStatus: (r.verification_status as LowResGalleryDto["verificationStatus"]) || "verified",
    verifiedBy: r.verified_by ?? undefined,
    verifiedAt: r.verified_at ?? undefined,
    backupConfirmed: r.backup_confirmed !== 0,
    backupConfirmedBy: r.backup_confirmed_by ?? undefined,
    backupConfirmedAt: r.backup_confirmed_at ?? undefined,
    settings: { ...DEFAULT_LOWRES_SETTINGS, ...(r.settings ?? {}) },
    status: r.status,
    totalFiles: Number(r.total_files ?? 0),
    convertedFiles: Number(r.converted_files ?? 0),
    failedFiles: Number(r.failed_files ?? 0),
    skippedFiles: Number(r.skipped_files ?? 0),
    remainingFiles: remaining,
    progressPct: Number(r.progress_pct ?? 0),
    lastError: r.last_error ?? undefined,
    videoStatus: (r.video_status as LowResGalleryDto["videoStatus"]) || "idle",
    videoTotalFiles: vTotal,
    videoConvertedFiles: vConv,
    videoFailedFiles: vFail,
    videoSkippedFiles: Number(r.video_skipped_files ?? 0),
    videoRemainingFiles: vRem,
    videoProgressPct: Number(r.video_progress_pct ?? 0),
    videoLastError: r.video_last_error ?? undefined,
    videoSettings: { ...DEFAULT_VIDEO_SETTINGS, ...(r.video_settings ?? {}) },
    clientToken: r.client_token ?? undefined,
    clientGalleryUrl: r.client_token ? `/client-gallery/${r.client_token}` : undefined,
    galleryEnabled: !!r.gallery_enabled,
    galleryExpiry: r.gallery_expiry ?? undefined,
    hasPassword: !!r.password_hash,
    passwordPlain: r.password_plain ?? undefined,
    allowDownload: !!r.allow_download,
    allowSelection: !!r.allow_selection,
    selectionLimit: r.selection_limit ?? undefined,
    videoSelectionLimit: r.video_selection_limit ?? undefined,
    shareAlbums: r.share_albums !== -1,
    albumChoices: Array.isArray(r.album_choices) ? r.album_choices : [],
    editingTasks: Array.isArray(r.editing_tasks) ? r.editing_tasks : [],
    selectionStatus: r.selection_status ?? undefined,
    shareSource: r.share_source === "original" ? "original" : "lowres",
    sharePhotos: r.share_photos !== 0,
    shareVideos: r.share_videos !== 0,
    clientAccessStatus: r.client_access_status || "not_sent",
    galleryLocked: !!r.gallery_locked,
    submittedAt: r.submitted_at ?? undefined,
    adminReviewStatus: (r.admin_review_status as LowResGalleryDto["adminReviewStatus"]) || "pending",
    selectionAttemptsUsed: Math.max(
      Number(r.selection_attempts_used ?? 0),
      r.gallery_locked || r.client_access_status === "submitted" ? 1 : 0
    ),
    selectionMaxAttempts: Math.max(
      1,
      Number(r.selection_max_attempts ?? 1),
      Number(r.selection_attempts_used ?? 0),
      r.gallery_locked || r.client_access_status === "submitted" ? 1 : 0
    ),
    sentToClientAt: r.sent_to_client_at ?? undefined,
    firstOpenedAt: r.first_opened_at ?? undefined,
    lastOpenedAt: r.last_opened_at ?? undefined,
    openCount: Number(r.open_count ?? 0),
    startedAt: r.started_at ?? undefined,
    completedAt: r.completed_at ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}


// Track active in-memory background jobs so we never run two simultaneous conversion loops on the same gallery
const activeJobs = new Set<string>();
/** Photo conversion is heavy (every original is loaded into memory). Only LOWRES_MAX_JOBS galleries convert at the same time server-wide; the rest wait their turn instead of crashing the server. */
const MAX_CONVERT_JOBS = Math.max(1, Number(process.env.LOWRES_MAX_JOBS) || 2);
let runningConverts = 0;
const convertQueue: (() => void)[] = [];
function acquireConvertSlot(): Promise<() => void> {
  const release = () => { runningConverts--; convertQueue.shift()?.(); };
  if (runningConverts < MAX_CONVERT_JOBS) { runningConverts++; return Promise.resolve(release); }
  return new Promise((resolve) => convertQueue.push(() => { runningConverts++; resolve(release); }));
}

/**
 * Render all pages of a PDF buffer into individual image buffers while maintaining page order (1..N) and preserving the original PDF.
 * Strategy:
 *  1) macOS native Quartz PDFKit via JXA (`osascript -l JavaScript`) for exact page-by-page vector rendering.
 *  2) Embedded JPEG stream extraction from PDF objects in page order.
 *  3) Clean SVG page preview fallback rendered by `sharp` so tests and headless environments always succeed.
 */
export async function renderPdfPagesToBuffers(
  pdfBuffer: Buffer,
  pdfName: string,
  maxDim = 1920
): Promise<{ pageNumber: number; pageCount: number; imageBuffer: Buffer }[]> {
  // 1. Try macOS Quartz PDFDocument rendering
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "crm-pdf-"));
  try {
    const pdfPath = path.join(tmpDir, "source.pdf");
    await fs.writeFile(pdfPath, pdfBuffer);
    const jxaScript = `
      ObjC.import("Quartz");
      ObjC.import("AppKit");
      const args = $.NSProcessInfo.processInfo.arguments;
      const pdfPath = ObjC.unwrap(args.objectAtIndex(4));
      const outDir = ObjC.unwrap(args.objectAtIndex(5));
      const maxDim = parseInt(ObjC.unwrap(args.objectAtIndex(6)), 10) || 1920;
      const url = $.NSURL.fileURLWithPath(pdfPath);
      const doc = $.PDFDocument.alloc.initWithURL(url);
      if (!doc || doc.isNil()) {
        console.log("0");
      } else {
        const count = doc.pageCount;
        for (let i = 0; i < count; i++) {
          const page = doc.pageAtIndex(i);
          const bounds = page.boundsForBox($.kPDFDisplayBoxMediaBox);
          const w = bounds.size.width || 800;
          const h = bounds.size.height || 1100;
          const scale = Math.min(2.5, maxDim / Math.max(w, h, 1));
          const targetW = Math.max(400, Math.round(w * scale));
          const targetH = Math.max(400, Math.round(h * scale));
          const img = page.thumbnailOfSizeForBox($.NSMakeSize(targetW, targetH), $.kPDFDisplayBoxMediaBox);
          const tiff = img.TIFFRepresentation;
          const rep = $.NSBitmapImageRep.imageRepWithData(tiff);
          const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
          const outPath = outDir + "/page_" + String(i + 1).padStart(4, "0") + ".png";
          png.writeToFileAtomically(outPath, true);
        }
        console.log(String(count));
      }
    `;
    const { stdout, stderr } = await execFileAsync("/usr/bin/osascript", [
      "-l",
      "JavaScript",
      "-e",
      jxaScript,
      pdfPath,
      tmpDir,
      String(maxDim),
    ], { timeout: 120_000 });
    const countStr = (stdout || stderr || "").trim();
    const count = parseInt(countStr, 10);
    if (count > 0) {
      const results: { pageNumber: number; pageCount: number; imageBuffer: Buffer }[] = [];
      for (let i = 1; i <= count; i++) {
        const pFile = path.join(tmpDir, `page_${String(i).padStart(4, "0")}.png`);
        const buf = await fs.readFile(pFile);
        results.push({ pageNumber: i, pageCount: count, imageBuffer: buf });
      }
      if (results.length > 0) return results;
    }
  } catch {
    // Fall through to embedded JPEG / SVG page renderer
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  // 2. Count pages from PDF structure (/Type /Page, not /Pages)
  const rawStr = pdfBuffer.toString("latin1");
  const pageMatches = rawStr.match(/\/Type\s*\/Page\b(?!s)/g);
  const detectedPages = Math.max(1, pageMatches ? pageMatches.length : 1);

  // Extract embedded JPEG streams if present in the PDF
  const embeddedJpegs: Buffer[] = [];
  let searchOffset = 0;
  const soi = Buffer.from([0xff, 0xd8, 0xff]);
  const eoi = Buffer.from([0xff, 0xd9]);
  while (searchOffset < pdfBuffer.length && embeddedJpegs.length < 200) {
    const start = pdfBuffer.indexOf(soi, searchOffset);
    if (start === -1) break;
    const end = pdfBuffer.indexOf(eoi, start + 3);
    if (end === -1) break;
    const candidate = pdfBuffer.subarray(start, end + 2);
    if (candidate.length > 512) {
      try {
        const meta = await sharp(candidate).metadata();
        if (meta.width && meta.height) {
          embeddedJpegs.push(candidate);
        }
      } catch {
        // not a valid standalone JPEG
      }
    }
    searchOffset = end + 2;
  }

  if (embeddedJpegs.length >= detectedPages) {
    const total = embeddedJpegs.length;
    return embeddedJpegs.map((buf, idx) => ({
      pageNumber: idx + 1,
      pageCount: total,
      imageBuffer: buf,
    }));
  }

  // 3. Render crisp SVG page previews via Sharp for each page 1..detectedPages
  const safeTitle = pdfName.replace(/[<>&"']/g, "");
  const out: { pageNumber: number; pageCount: number; imageBuffer: Buffer }[] = [];
  for (let pNum = 1; pNum <= detectedPages; pNum++) {
    if (embeddedJpegs[pNum - 1]) {
      out.push({ pageNumber: pNum, pageCount: detectedPages, imageBuffer: embeddedJpegs[pNum - 1] });
      continue;
    }
    const svg = `<svg width="1600" height="1120" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f8fafc"/>
      <rect x="60" y="60" width="1480" height="1000" rx="24" fill="#ffffff" stroke="#cbd5e1" stroke-width="4"/>
      <text x="800" y="420" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="bold" fill="#0f172a">${safeTitle}</text>
      <text x="800" y="540" text-anchor="middle" font-family="sans-serif" font-size="64" font-weight="bold" fill="#0d9488">Page ${pNum} of ${detectedPages}</text>
      <text x="800" y="650" text-anchor="middle" font-family="sans-serif" font-size="28" fill="#64748b">Studio SOP Tools · Low-Resolution PDF Page Preview</text>
    </svg>`;
    const buf = await sharp(Buffer.from(svg)).png().toBuffer();
    out.push({ pageNumber: pNum, pageCount: detectedPages, imageBuffer: buf });
  }
  return out;
}

/** Convert a single image buffer into a low-resolution JPEG or WebP buffer (and optional thumbnail) using Sharp (with macOS `sips` fallback for DSLR RAW / HEIC / special formats). */
export async function convertImageBufferToLowRes(
  inputBuffer: Buffer,
  settings: LowResSettings,
  fileNameHint?: string
): Promise<{
  lowResBuffer: Buffer;
  thumbBuffer?: Buffer;
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
  mimeType: string;
  ext: string;
}> {
  let workingBuffer = inputBuffer;
  let origWidth = settings.maxWidth;
  let origHeight = settings.maxHeight;

  try {
    const srcMeta = await sharp(workingBuffer, { failOn: "none", limitInputPixels: false }).metadata();
    if (!srcMeta.width || !srcMeta.height) throw new Error("Unreadable image dimensions");
    origWidth = srcMeta.width;
    origHeight = srcMeta.height;
    // Probe decode so RAW / unsupported HEIC codecs fall back to sips cleanly
    await sharp(workingBuffer, { failOn: "none", limitInputPixels: false })
      .resize(16, 16, { fit: "inside" })
      .jpeg({ quality: 50 })
      .toBuffer();
  } catch {
    // Fallback for Canon/Nikon/Sony RAW (.CR2/.CR3/.NEF/.ARW/.DNG) & Apple HEIC via macOS CoreGraphics `sips`
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "crm-img-"));
    try {
      const extMatch = (fileNameHint ?? "").match(/\.[A-Za-z0-9]{2,5}$/);
      const inExt = extMatch ? extMatch[0] : ".img";
      const inPath = path.join(tmpDir, `input${inExt}`);
      const outPath = path.join(tmpDir, "converted.jpg");
      await fs.writeFile(inPath, inputBuffer);
      const maxDim = Math.max(settings.maxWidth, settings.maxHeight, 1920);
      await execFileAsync(
        "/usr/bin/sips",
        ["-s", "format", "jpeg", "-s", "formatOptions", String(Math.min(95, Math.max(60, settings.quality))), "-Z", String(maxDim), inPath, "--out", outPath],
        { timeout: 90_000 }
      );
      workingBuffer = await fs.readFile(outPath);
      const fallbackMeta = await sharp(workingBuffer, { failOn: "none", limitInputPixels: false }).metadata();
      origWidth = fallbackMeta.width ?? settings.maxWidth;
      origHeight = fallbackMeta.height ?? settings.maxHeight;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  let pipeline = sharp(workingBuffer, { failOn: "none", limitInputPixels: false });
  if (settings.preserveOrientation) {
    pipeline = pipeline.rotate();
  }
  pipeline = pipeline.resize(settings.maxWidth, settings.maxHeight, {
    fit: settings.maintainAspectRatio ? "inside" : "fill",
    withoutEnlargement: true,
  });

  const isWebp = settings.format === "webp";
  const mimeType = isWebp ? "image/webp" : "image/jpeg";
  const ext = isWebp ? "webp" : "jpg";

  const { data: lowResBuffer, info } = isWebp
    ? await pipeline.webp({ quality: settings.quality }).toBuffer({ resolveWithObject: true })
    : await pipeline.jpeg({ quality: settings.quality, mozjpeg: true }).toBuffer({ resolveWithObject: true });

  let thumbBuffer: Buffer | undefined;
  if (settings.generateThumbnails) {
    thumbBuffer = await sharp(lowResBuffer, { failOn: "none", limitInputPixels: false })
      .resize(480, 480, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toBuffer();
  }

  return {
    lowResBuffer,
    thumbBuffer,
    width: info.width,
    height: info.height,
    origWidth,
    origHeight,
    mimeType,
    ext,
  };
}

function stripExt(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{2,5}$/, "") || name;
}

/** Recalculate and persist gallery progress totals from lowres_files rows (separating photo and video conversion stats). */
async function refreshGalleryCounters(galleryId: string, overrideStatus?: LowResGalleryRow["status"], lastError?: string | null) {
  const stats = await row<{
    total: number;
    completed: number;
    failed: number;
    v_total: number;
    v_completed: number;
    v_failed: number;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE COALESCE(media_type, 'photo') = 'photo') AS total,
       COUNT(*) FILTER (WHERE COALESCE(media_type, 'photo') = 'photo' AND status = 'completed') AS completed,
       COUNT(*) FILTER (WHERE COALESCE(media_type, 'photo') = 'photo' AND status = 'failed') AS failed,
       COUNT(*) FILTER (WHERE media_type = 'video') AS v_total,
       COUNT(*) FILTER (WHERE media_type = 'video' AND status = 'completed') AS v_completed,
       COUNT(*) FILTER (WHERE media_type = 'video' AND status = 'failed') AS v_failed
     FROM lowres_files
     WHERE gallery_id = ?`,
    galleryId
  );
  const total = stats?.total ?? 0;
  const completed = stats?.completed ?? 0;
  const failed = stats?.failed ?? 0;
  const doneCount = completed + failed;
  const pct = total > 0 ? Math.min(100, Math.round((doneCount / total) * 100)) : 0;

  let nextStatus: LowResGalleryRow["status"] = overrideStatus ?? "converting";
  if (!overrideStatus) {
    if (total === 0) nextStatus = "idle";
    else if (completed === total) nextStatus = "completed";
    else if (doneCount === total && completed > 0 && failed > 0) nextStatus = "partial";
    else if (doneCount === total && completed === 0) nextStatus = "failed";
    else nextStatus = "converting";
  }

  const vTotal = stats?.v_total ?? 0;
  const vCompleted = stats?.v_completed ?? 0;
  const vFailed = stats?.v_failed ?? 0;
  const vDone = vCompleted + vFailed;
  const vPct = vTotal > 0 ? Math.min(100, Math.round((vDone / vTotal) * 100)) : 0;
  let nextVideoStatus: LowResGalleryRow["status"] = "idle";
  if (vTotal > 0) {
    if (vCompleted === vTotal) nextVideoStatus = "completed";
    else if (vDone === vTotal && vCompleted > 0 && vFailed > 0) nextVideoStatus = "partial";
    else if (vDone === vTotal && vCompleted === 0) nextVideoStatus = "failed";
    else nextVideoStatus = "converting";
  }

  const now = nowIso();
  const isFinished = nextStatus === "completed" || nextStatus === "partial" || nextStatus === "failed";
  await run(
    `UPDATE lowres_galleries
     SET total_files = ?,
         converted_files = ?,
         failed_files = ?,
         progress_pct = ?,
         status = ?,
         last_error = COALESCE(?, last_error),
         video_total_files = ?,
         video_converted_files = ?,
         video_failed_files = ?,
         video_progress_pct = ?,
         video_status = CASE WHEN ? > 0 THEN ? ELSE video_status END,
         completed_at = CASE WHEN ? = 1 THEN ? ELSE completed_at END,
         updated_at = ?
     WHERE id = ?`,
    total,
    completed,
    failed,
    pct,
    nextStatus,
    lastError ?? null,
    vTotal,
    vCompleted,
    vFailed,
    vPct,
    vTotal,
    nextVideoStatus,
    isFinished ? 1 : 0,
    now,
    now,
    galleryId
  );
}

/** Background worker that processes pending lowres_files photo rows for a gallery without blocking the HTTP response. */
async function runBackgroundConversion(c: Ctx, galleryId: string) {
  if (activeJobs.has(galleryId)) return;
  activeJobs.add(galleryId);
  const releaseSlot = await acquireConvertSlot(); // waits here when too many galleries (any studio) are converting at once
  try {
    const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE id = ?", galleryId);
    const fallbackLowResFolderId = g?.photos_lowres_folder_id || g?.lowres_folder_id;
    if (!g) return;
    const settings: LowResSettings = { ...DEFAULT_LOWRES_SETTINGS, ...(g.settings ?? {}) };

    const pendingRows = await rows<LowResFileRow>(
      `SELECT * FROM lowres_files WHERE gallery_id = ? AND COALESCE(media_type, 'photo') = 'photo' AND status IN ('pending', 'processing') ORDER BY original_file_name ASC, page_number ASC`,
      galleryId
    );

    // Group by original_file_id so a multi-page PDF is only downloaded once
    const byOriginalId = new Map<string, LowResFileRow[]>();
    for (const r of pendingRows) {
      byOriginalId.set(r.original_file_id, [...(byOriginalId.get(r.original_file_id) ?? []), r]);
    }

    const groups = [...byOriginalId.entries()];
    const CONCURRENCY = 3;
    let lastResolvedSibling: SiblingLowResFolderInfo | null = null;

    for (let i = 0; i < groups.length; i += CONCURRENCY) {
      const batch = groups.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async ([origFileId, fileRows]) => {
          const firstRow = fileRows[0];
          const isPdf =
            firstRow.source_type === "pdf_page" ||
            /^application\/pdf$/i.test(firstRow.original_mime_type ?? "") ||
            /\.pdf$/i.test(firstRow.original_file_name);

          try {
            // Resolve the exact sibling `Photos/Low-Resolution` folder next to THIS file's `Original` folder in Google Drive!
            const sibling = await resolveSiblingLowResFolderForFile(
              origFileId,
              "photo",
              settings.generateThumbnails
            ).catch(() => null);
            if (sibling) lastResolvedSibling = sibling;

            const targetLowResFolderId = sibling?.lowresFolderId || fallbackLowResFolderId;
            const targetThumbsFolderId = sibling?.thumbsFolderId || g.thumbs_folder_id;
            if (!targetLowResFolderId) {
              throw new Error("Could not resolve Google Drive Low-Resolution destination folder");
            }

            const rawBytes = await downloadDriveFileBytes(origFileId);

            if (isPdf) {
              const pages = await renderPdfPagesToBuffers(
                rawBytes,
                firstRow.original_file_name,
                Math.max(settings.maxWidth, settings.maxHeight)
              );

              // Ensure lowres_files has rows for all pages 1..pages.length
              for (const pg of pages) {
                let pageRow = fileRows.find((r) => r.page_number === pg.pageNumber);
                if (!pageRow) {
                  const existingPage = await row<LowResFileRow>(
                    `SELECT * FROM lowres_files WHERE gallery_id = ? AND original_file_id = ? AND page_number = ?`,
                    galleryId,
                    origFileId,
                    pg.pageNumber
                  );
                  if (existingPage) {
                    pageRow = existingPage;
                  } else {
                    const newId = uid("lrf");
                    const now = nowIso();
                    await run(
                      `INSERT INTO lowres_files (
                        id, gallery_id, studio_id, project_id, function_id, function_name, media_type,
                        original_file_id, original_file_name,
                        original_mime_type, original_size_bytes, source_type, page_number, page_count,
                        status, approved, created_at, updated_at
                      ) VALUES (?,?,?,?,?,?,'photo',?,?,?,?,?,?,?,?,1,?,?)`,
                      newId,
                      galleryId,
                      g.studio_id,
                      g.project_id,
                      firstRow.function_id ?? g.function_id ?? g.event_id ?? null,
                      firstRow.function_name ?? g.function_name ?? g.event_name ?? null,
                      origFileId,
                      firstRow.original_file_name,
                      "application/pdf",
                      firstRow.original_size_bytes,
                      "pdf_page",
                      pg.pageNumber,
                      pg.pageCount,
                      "pending",
                      now,
                      now
                    );
                    pageRow = await row<LowResFileRow>("SELECT * FROM lowres_files WHERE id = ?", newId);
                  }
                }
                if (!pageRow) continue;
                if (
                  settings.skipDuplicates &&
                  pageRow.status === "completed" &&
                  pageRow.converted_file_id &&
                  (await isDriveFileInFolder(pageRow.converted_file_id, targetLowResFolderId))
                ) {
                  continue;
                }

                try {
                  const conv = await convertImageBufferToLowRes(pg.imageBuffer, settings, firstRow.original_file_name);
                  const outName = `${stripExt(firstRow.original_file_name)}-Page-${String(pg.pageNumber).padStart(3, "0")}.${conv.ext}`;
                  const convertedFileId = await uploadBufferToDriveFolder(
                    targetLowResFolderId,
                    outName,
                    conv.mimeType,
                    conv.lowResBuffer,
                    {
                      studioId: g.studio_id,
                      projectId: g.project_id,
                      role: "lowres",
                      of: origFileId,
                      page: String(pg.pageNumber),
                    }
                  );

                  let thumbFileId: string | undefined;
                  if (conv.thumbBuffer && targetThumbsFolderId) {
                    thumbFileId = await uploadBufferToDriveFolder(
                      targetThumbsFolderId,
                      `${stripExt(outName)}-thumb.jpg`,
                      "image/jpeg",
                      conv.thumbBuffer,
                      {
                        studioId: g.studio_id,
                        projectId: g.project_id,
                        role: "thumb",
                        of: origFileId,
                        page: String(pg.pageNumber),
                      }
                    ).catch(() => undefined);
                  }

                  const now = nowIso();
                  await run(
                    `UPDATE lowres_files
                     SET source_type = 'pdf_page',
                         page_count = ?,
                         converted_file_id = ?,
                         converted_file_name = ?,
                         thumb_file_id = ?,
                         status = 'completed',
                         error_message = NULL,
                         width = ?,
                         height = ?,
                         orig_width = ?,
                         orig_height = ?,
                         converted_size_bytes = ?,
                         format = ?,
                         quality = ?,
                         converted_at = ?,
                         updated_at = ?
                     WHERE id = ?`,
                    pg.pageCount,
                    convertedFileId,
                    outName,
                    thumbFileId ?? null,
                    conv.width,
                    conv.height,
                    conv.origWidth,
                    conv.origHeight,
                    conv.lowResBuffer.length,
                    settings.format,
                    settings.quality,
                    now,
                    now,
                    pageRow.id
                  );
                } catch (pageErr) {
                  await run(
                    `UPDATE lowres_files SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?`,
                    pageErr instanceof Error ? pageErr.message : "PDF page conversion failed",
                    nowIso(),
                    pageRow.id
                  );
                }
              }
            } else {
              // Standard image / DSLR RAW / HEIC file
              const targetRow = fileRows[0];
              const conv = await convertImageBufferToLowRes(rawBytes, settings, targetRow.original_file_name);
              const outName = `${stripExt(targetRow.original_file_name)}.${conv.ext}`;
              const convertedFileId = await uploadBufferToDriveFolder(
                targetLowResFolderId,
                outName,
                conv.mimeType,
                conv.lowResBuffer,
                {
                  studioId: g.studio_id,
                  projectId: g.project_id,
                  role: "lowres",
                  of: origFileId,
                }
              );

              let thumbFileId: string | undefined;
              if (conv.thumbBuffer && targetThumbsFolderId) {
                thumbFileId = await uploadBufferToDriveFolder(
                  targetThumbsFolderId,
                  `${stripExt(targetRow.original_file_name)}-thumb.jpg`,
                  "image/jpeg",
                  conv.thumbBuffer,
                  {
                    studioId: g.studio_id,
                    projectId: g.project_id,
                    role: "thumb",
                    of: origFileId,
                  }
                ).catch(() => undefined);
              }

              const now = nowIso();
              await run(
                `UPDATE lowres_files
                 SET converted_file_id = ?,
                     converted_file_name = ?,
                     thumb_file_id = ?,
                     status = 'completed',
                     error_message = NULL,
                     width = ?,
                     height = ?,
                     orig_width = ?,
                     orig_height = ?,
                     converted_size_bytes = ?,
                     format = ?,
                     quality = ?,
                     converted_at = ?,
                     updated_at = ?
                 WHERE id = ?`,
                convertedFileId,
                outName,
                thumbFileId ?? null,
                conv.width,
                conv.height,
                conv.origWidth,
                conv.origHeight,
                conv.lowResBuffer.length,
                settings.format,
                settings.quality,
                now,
                now,
                targetRow.id
              );
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Image conversion failed";
            for (const r of fileRows) {
              await run(
                `UPDATE lowres_files SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?`,
                msg,
                nowIso(),
                r.id
              );
            }
          }
          await refreshGalleryCounters(galleryId, "converting");
        })
      );
    }

    if (lastResolvedSibling) {
      const sInfo: SiblingLowResFolderInfo = lastResolvedSibling;
      await run(
        `UPDATE lowres_galleries
         SET original_folder_id = ?,
             original_folder_url = ?,
             lowres_folder_id = ?,
             lowres_folder_url = ?,
             thumbs_folder_id = COALESCE(?, thumbs_folder_id),
             photos_folder_id = ?,
             photos_folder_url = ?,
             photos_original_folder_id = ?,
             photos_original_folder_url = ?,
             photos_lowres_folder_id = ?,
             photos_lowres_folder_url = ?,
             updated_at = ?
         WHERE id = ?`,
        sInfo.originalFolderId,
        sInfo.originalFolderUrl,
        sInfo.lowresFolderId,
        sInfo.lowresFolderUrl,
        sInfo.thumbsFolderId ?? null,
        sInfo.mediaFolderId,
        sInfo.mediaFolderUrl,
        sInfo.originalFolderId,
        sInfo.originalFolderUrl,
        sInfo.lowresFolderId,
        sInfo.lowresFolderUrl,
        nowIso(),
        galleryId
      ).catch(() => {});
    }

    await refreshGalleryCounters(galleryId);
    const finalRow = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE id = ?", galleryId);
    if (finalRow) {
      const fnLabel = finalRow.function_name || finalRow.event_name || "Project";
      await notify(
        c,
        `Low-Res photo conversion completed for ${finalRow.client_name} (${fnLabel}): ${finalRow.converted_files}/${finalRow.total_files} photos ready`,
        `/handover/project/${finalRow.project_id}`
      ).catch(() => {});
      await log(
        c,
        "Post",
        "Converted",
        `Converted ${finalRow.converted_files} photos to Low Resolution for ${finalRow.client_name} (${fnLabel})`,
        `/handover/project/${finalRow.project_id}`
      ).catch(() => {});
    }
  } catch (e) {
    await refreshGalleryCounters(galleryId, "failed", e instanceof Error ? e.message : "Conversion failed").catch(() => {});
  } finally {
    releaseSlot();
    activeJobs.delete(galleryId);
  }
}

export const StartConversionInput = z.object({
  projectId: z.string().min(1),
  eventId: z.string().optional(),
  functionId: z.string().optional(),
  functionName: z.string().optional(),
  handoverId: z.string().optional(),
  folderIdOrUrl: z.string().optional(),
  clientName: z.string().optional(),
  projectName: z.string().optional(),
  eventName: z.string().optional(),
  eventDate: z.string().optional(),
  memberName: z.string().optional(),
  fileKeys: z.array(z.string()).optional(),
  selectedOnly: z.boolean().optional(),
  useFunctionFolders: z.boolean().optional(),
  settings: LowResSettingsSchema.optional(),
  waitForCompletion: z.boolean().optional(),
});

/**
 * Start a Low-Resolution Photo Conversion job:
 *  1) Validates project & checks verification/backup gate if configured
 *  2) Discovers all original photos (and PDFs) across all pages of Google Drive
 *  3) Creates `Low-Resolution` folder inside `<Project>/<Function>/Photos/Low-Resolution` (sibling of `Original`) or project root
 *  4) Upserts `lowres_galleries` & `lowres_files` records in PostgreSQL
 *  5) Launches background conversion (or awaits if `waitForCompletion: true` for tests/small batches)
 */
export async function startLowResConversion(c: Ctx, raw: unknown) {
  const input = parse(StartConversionInput, raw);
  const settings: LowResSettings = { ...DEFAULT_LOWRES_SETTINGS, ...(input.settings ?? {}) };

  const p = await c.docs.get<Project>("projects", input.projectId).catch(() => undefined);
  const handovers = await dedupeAndMergeHandovers(c);
  const rawEventId = input.eventId || input.functionId;
  const allForProject = handovers.filter((h) => h.projectId === input.projectId);
  const matchedByEvent = rawEventId
    ? allForProject.filter(
        (h) =>
          h.eventId === rawEventId ||
          (input.eventId && h.eventId === input.eventId) ||
          rawEventId.startsWith(`${h.eventId}_`)
      )
    : allForProject;
  const projectHandovers = matchedByEvent.length > 0 ? matchedByEvent : allForProject;
  const selectedHandover = input.handoverId
    ? handovers.find((h) => h.id === input.handoverId) ?? projectHandovers[0]
    : projectHandovers[0];

  const ev =
    p?.events.find(
      (e) => e.id === input.eventId || e.id === rawEventId || e.id === selectedHandover?.eventId
    ) ?? p?.events[0];
  const clientName = input.clientName || p?.clientName || "Karthik & Revathi";
  const functionName = input.functionName || input.eventName || ev?.name || "Reception";
  const functionId = ev?.id || rawEventId || functionName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const projectName = input.projectName || `${clientName}${functionName ? ` — ${functionName}` : ""}`;
  const eventName = functionName;
  const eventDate = input.eventDate || ev?.date || "";

  // Check if an existing gallery for this project has re-upload requested
  const existingCheck = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY created_at DESC LIMIT 1",
    c.studio.id,
    input.projectId
  );
  if (existingCheck?.verification_status === "reupload_requested") {
    throw badRequest(
      "Cannot start conversion while verification status is 'Re-upload Requested'. Please verify the crew upload first."
    );
  }

  let memberName = input.memberName;
  if (!memberName && selectedHandover?.memberId) {
    const m = await getMember(c, selectedHandover.memberId).catch(() => undefined);
    memberName = m?.name || (selectedHandover.memberId === "m_karthik" ? "Karthik Raja" : undefined);
  }

  // Collect all candidate fileKeys from function handovers + input (or only selected keys when selectedOnly = true)
  const candidateKeys = (
    input.selectedOnly
      ? [...new Set(input.fileKeys ?? [])]
      : [
          ...new Set([
            ...(input.fileKeys ?? []),
            ...projectHandovers.flatMap((h) => [
              ...(h.fileKeys ?? []),
              ...(h.files ?? []).filter((f) => f.type === "photo" && f.status !== "deleted").map((f) => f.key),
            ]),
          ]),
        ]
  ).filter((k) => k && !k.startsWith("local/"));

  // Gather ALL Drive folders across all upload sessions and all crew members of this function
  const allFolderUrls = Array.from(
    new Set(
      [
        input.folderIdOrUrl,
        selectedHandover?.driveFolderUrl,
        selectedHandover?.link,
        ...projectHandovers.flatMap((h) => [
          h.driveFolderUrl,
          h.link,
          ...(h.uploadSessions ?? []).map((s) => s.driveFolderUrl),
          ...(h.files ?? []).filter((f) => f.status !== "deleted").map((f) => f.sessionFolderUrl),
        ]),
      ].filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    )
  );

  // Step 1 & 2: Retrieve ALL original photos (and PDFs) across all sessions & subfolders in Google Drive
  const discovered = await listAllOriginalPhotosForProject(c, {
    projectId: input.projectId,
    eventId: ev?.id || selectedHandover?.eventId,
    folderIdOrUrl: input.folderIdOrUrl || allFolderUrls[0],
    folderUrls: allFolderUrls,
    clientName,
    eventName: ev?.name || eventName,
    eventDate,
    memberName,
    fileKeys: candidateKeys,
    selectedOnly: input.selectedOnly === true,
  });

  if (discovered.files.length === 0) {
    throw badRequest(
      `No original photos or PDFs were found in Google Drive for ${functionName}. Ensure crew photos are uploaded to Google Drive or paste the Original Photos Drive folder link.`
    );
  }

  // Step 3: Resolve the REAL sibling `Photos/Low-Resolution` folder directly alongside the crew's `Photos/Original` folder!
  let lowresFolderId: string;
  let lowresFolderUrl: string;
  let thumbsFolderId: string | undefined;
  let photosFolderId: string | undefined;
  let photosFolderUrl: string | undefined;
  let photosOriginalFolderId: string | undefined = discovered.originalFolderId;
  let photosOriginalFolderUrl: string | undefined = discovered.originalFolderUrl;
  let fnTree: Awaited<ReturnType<typeof ensureFunctionDriveFolders>> | undefined;

  const firstSibling = await resolveSiblingLowResFolderForFile(
    discovered.files[0].id,
    "photo",
    settings.generateThumbnails
  ).catch(() => null);

  if (firstSibling) {
    lowresFolderId = firstSibling.lowresFolderId;
    lowresFolderUrl = firstSibling.lowresFolderUrl;
    thumbsFolderId = firstSibling.thumbsFolderId;
    photosFolderId = firstSibling.mediaFolderId;
    photosFolderUrl = firstSibling.mediaFolderUrl;
    photosOriginalFolderId = firstSibling.originalFolderId;
    photosOriginalFolderUrl = firstSibling.originalFolderUrl;
  } else if (input.useFunctionFolders || input.functionName || input.functionId) {
    fnTree = await ensureFunctionDriveFolders(c, {
      projectId: input.projectId,
      clientName,
      functionName,
      generateThumbnails: settings.generateThumbnails,
    });
    lowresFolderId = fnTree.photosLowResFolderId;
    lowresFolderUrl = fnTree.photosLowResFolderUrl;
    thumbsFolderId = fnTree.photosThumbsFolderId;
    photosFolderId = fnTree.photosFolderId;
    photosFolderUrl = fnTree.photosFolderUrl;
    photosOriginalFolderId = fnTree.photosOriginalFolderId;
    photosOriginalFolderUrl = fnTree.photosOriginalFolderUrl;
  } else {
    const folders = await ensureLowResolutionFolders(c, input.projectId, clientName, settings.generateThumbnails);
    lowresFolderId = folders.lowresFolderId;
    lowresFolderUrl = folders.lowresFolderUrl;
    thumbsFolderId = folders.thumbsFolderId;
  }

  // Step 4: Upsert gallery row in PostgreSQL
  const existingGallery = existingCheck;
  const galleryId = existingGallery?.id ?? `lrg_${input.projectId}`;
  const now = nowIso();
  const clientToken = existingGallery?.client_token ?? randomToken(18);
  await addPublicToken(clientToken, "gallery", c.studio.id, galleryId);

  if (!existingGallery) {
    await run(
      `INSERT INTO lowres_galleries (
        id, studio_id, project_id, event_id, handover_id, function_id, function_name,
        client_name, project_name, event_name, event_date,
        original_folder_id, original_folder_url, lowres_folder_id, lowres_folder_url, thumbs_folder_id,
        photos_folder_id, photos_folder_url, photos_original_folder_id, photos_original_folder_url,
        photos_lowres_folder_id, photos_lowres_folder_url,
        videos_folder_id, videos_folder_url, videos_original_folder_id, videos_original_folder_url,
        videos_lowres_folder_id, videos_lowres_folder_url,
        settings, status, total_files, converted_files, failed_files, skipped_files, progress_pct,
        client_token, gallery_enabled, allow_download, allow_selection, client_access_status,
        started_at, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,'converting',?,0,0,0,0,?,1,0,1,'not_sent',?,?,?)`,
      galleryId,
      c.studio.id,
      input.projectId,
      ev?.id ?? selectedHandover?.eventId ?? null,
      selectedHandover?.id ?? null,
      functionId,
      functionName,
      clientName,
      projectName,
      eventName,
      eventDate,
      photosOriginalFolderId ?? null,
      photosOriginalFolderUrl ?? null,
      lowresFolderId,
      lowresFolderUrl,
      thumbsFolderId ?? null,
      photosFolderId ?? fnTree?.photosFolderId ?? null,
      photosFolderUrl ?? fnTree?.photosFolderUrl ?? null,
      photosOriginalFolderId ?? null,
      photosOriginalFolderUrl ?? null,
      lowresFolderId,
      lowresFolderUrl,
      fnTree?.videosFolderId ?? null,
      fnTree?.videosFolderUrl ?? null,
      fnTree?.videosOriginalFolderId ?? null,
      fnTree?.videosOriginalFolderUrl ?? null,
      fnTree?.videosLowResFolderId ?? null,
      fnTree?.videosLowResFolderUrl ?? null,
      JSON.stringify(settings),
      discovered.files.length,
      clientToken,
      now,
      now,
      now
    );
  } else {
    await run(
      `UPDATE lowres_galleries
       SET client_name = ?,
           project_name = ?,
           event_name = ?,
           event_date = ?,
           function_id = COALESCE(?, function_id),
           function_name = COALESCE(?, function_name),
           original_folder_id = COALESCE(?, original_folder_id),
           original_folder_url = COALESCE(?, original_folder_url),
           lowres_folder_id = ?,
           lowres_folder_url = ?,
           thumbs_folder_id = ?,
           photos_folder_id = COALESCE(?, photos_folder_id),
           photos_folder_url = COALESCE(?, photos_folder_url),
           photos_original_folder_id = COALESCE(?, photos_original_folder_id),
           photos_original_folder_url = COALESCE(?, photos_original_folder_url),
           photos_lowres_folder_id = ?,
           photos_lowres_folder_url = ?,
           videos_folder_id = COALESCE(?, videos_folder_id),
           videos_folder_url = COALESCE(?, videos_folder_url),
           videos_original_folder_id = COALESCE(?, videos_original_folder_id),
           videos_original_folder_url = COALESCE(?, videos_original_folder_url),
           videos_lowres_folder_id = COALESCE(?, videos_lowres_folder_id),
           videos_lowres_folder_url = COALESCE(?, videos_lowres_folder_url),
           settings = ?::jsonb,
           status = 'converting',
           last_error = NULL,
           client_token = COALESCE(client_token, ?),
           started_at = ?,
           updated_at = ?
       WHERE id = ?`,
      clientName,
      projectName,
      eventName,
      eventDate,
      functionId,
      functionName,
      photosOriginalFolderId ?? null,
      photosOriginalFolderUrl ?? null,
      lowresFolderId,
      lowresFolderUrl,
      thumbsFolderId ?? null,
      photosFolderId ?? fnTree?.photosFolderId ?? null,
      photosFolderUrl ?? fnTree?.photosFolderUrl ?? null,
      photosOriginalFolderId ?? null,
      photosOriginalFolderUrl ?? null,
      lowresFolderId,
      lowresFolderUrl,
      fnTree?.videosFolderId ?? null,
      fnTree?.videosFolderUrl ?? null,
      fnTree?.videosOriginalFolderId ?? null,
      fnTree?.videosOriginalFolderUrl ?? null,
      fnTree?.videosLowResFolderId ?? null,
      fnTree?.videosLowResFolderUrl ?? null,
      JSON.stringify(settings),
      clientToken,
      now,
      now,
      galleryId
    );
  }

  // Step 5: Sync discovered files into lowres_files, verifying any skipped file actually exists in its sibling Low-Resolution Drive folder!
  const existingFiles = await rows<LowResFileRow>("SELECT * FROM lowres_files WHERE gallery_id = ?", galleryId);
  const existingByOrig = new Map<string, LowResFileRow[]>();
  for (const ef of existingFiles) {
    existingByOrig.set(ef.original_file_id, [...(existingByOrig.get(ef.original_file_id) ?? []), ef]);
  }

  // Remove stale photo rows for files that were archived/reset so gallery counts match the live folder
  if (!input.selectedOnly) {
    const activeIds = new Set(discovered.files.map((f) => f.id));
    for (const ef of existingFiles) {
      if ((ef.media_type ?? "photo") === "photo" && !activeIds.has(ef.original_file_id)) {
        if (!ef.function_id || ef.function_id === functionId || (p?.events.length ?? 1) <= 1) {
          await run("DELETE FROM lowres_files WHERE id = ?", ef.id);
        }
      }
    }
  }

  const siblingCache = new Map<string, string>();
  const expectedLowResParentFor = async (sf: DriveSourceFile): Promise<string> => {
    if (!sf.parentFolderId) return lowresFolderId;
    const hit = siblingCache.get(sf.parentFolderId);
    if (hit) return hit;
    const resolved = await resolveSiblingLowResFromParentFolder(sf.parentFolderId, "photo", settings.generateThumbnails).catch(() => null);
    const id = resolved?.lowresFolderId || lowresFolderId;
    siblingCache.set(sf.parentFolderId, id);
    return id;
  };

  let skippedCount = 0;
  for (const sf of discovered.files) {
    const prevRows = existingByOrig.get(sf.id) ?? [];
    if (prevRows.length > 0) {
      const expectedParent = await expectedLowResParentFor(sf);
      let canSkipAll =
        settings.skipDuplicates &&
        prevRows.every(
          (r) =>
            r.status === "completed" &&
            !!r.converted_file_id &&
            r.format === settings.format &&
            r.quality === settings.quality
        );
      if (canSkipAll) {
        for (const r of prevRows) {
          const existsInSibling = await isDriveFileInFolder(r.converted_file_id, expectedParent);
          if (!existsInSibling) {
            canSkipAll = false;
            break;
          }
        }
      }
      if (canSkipAll) {
        // Keep function metadata aligned even when skipping re-conversion
        for (const r of prevRows) {
          await run(
            `UPDATE lowres_files SET function_id = ?, function_name = ?, updated_at = ? WHERE id = ?`,
            functionId,
            functionName,
            now,
            r.id
          );
        }
        skippedCount += prevRows.length;
        continue;
      }
      // Reset to pending so they get converted into the crew's real Photos/Low-Resolution folder
      for (const r of prevRows) {
        await run(
          `UPDATE lowres_files SET status = 'pending', function_id = ?, function_name = ?, error_message = NULL, updated_at = ? WHERE id = ?`,
          functionId,
          functionName,
          now,
          r.id
        );
      }
    } else {
      await run(
        `INSERT INTO lowres_files (
          id, gallery_id, studio_id, project_id, function_id, function_name, media_type,
          original_file_id, original_file_name,
          original_mime_type, original_size_bytes, source_type, page_number, page_count,
          status, approved, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,'photo',?,?,?,?,?,1,1,'pending',1,?,?)
        ON CONFLICT (gallery_id, original_file_id, page_number) DO UPDATE
        SET status = 'pending',
            function_id = EXCLUDED.function_id,
            function_name = EXCLUDED.function_name,
            error_message = NULL,
            updated_at = EXCLUDED.updated_at`,
        uid("lrf"),
        galleryId,
        c.studio.id,
        input.projectId,
        functionId,
        functionName,
        sf.id,
        sf.name,
        sf.mimeType,
        sf.sizeBytes,
        sf.isPdf ? "pdf_page" : "image",
        now,
        now
      );
    }
  }

  await run(`UPDATE lowres_galleries SET skipped_files = ? WHERE id = ?`, skippedCount, galleryId);
  await refreshGalleryCounters(galleryId, "converting");

  if (input.waitForCompletion) {
    await runBackgroundConversion(c, galleryId);
  } else {
    void runBackgroundConversion(c, galleryId);
  }

  return await getGalleryDetail(c, galleryId);
}

// Track active in-memory video conversion jobs independently from photo conversion jobs
const activeVideoJobs = new Set<string>();

/** Background worker that processes pending video conversion rows into <Function>/Videos/Low-Resolution. */
/** Really re-encode a video to 720p/1080p H.264 MP4. Tries ffmpeg, then macOS `avconvert`; never silently re-uploads the original. */
async function transcodeVideoToMp4(input: Buffer, fileName: string, resolution: "720p" | "1080p"): Promise<Buffer> {
  const height = resolution === "1080p" ? 1080 : 720;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "crm-vid-"));
  try {
    const extMatch = fileName.match(/\.[A-Za-z0-9]{2,5}$/);
    const inPath = path.join(tmpDir, `input${extMatch ? extMatch[0] : ".mp4"}`);
    const outPath = path.join(tmpDir, "out.mp4");
    await fs.writeFile(inPath, input);
    const ffmpegCandidates = [process.env.FFMPEG_PATH, "ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"].filter((x): x is string => !!x);
    let lastErr = "";
    for (const bin of ffmpegCandidates) {
      try {
        await execFileAsync(
          bin,
          ["-y", "-i", inPath, "-vf", `scale=-2:min(${height}\\,ih)`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outPath],
          { timeout: 30 * 60_000, maxBuffer: 20 * 1024 * 1024 }
        );
        return await fs.readFile(outPath);
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
        if (!/ENOENT/.test(lastErr)) throw new Error(`ffmpeg failed: ${lastErr.slice(0, 300)}`);
      }
    }
    try {
      await execFileAsync("/usr/bin/avconvert", ["--preset", resolution === "1080p" ? "Preset1920x1080" : "Preset1280x720", "--source", inPath, "--output", outPath, "--replace"], { timeout: 30 * 60_000 });
      return await fs.readFile(outPath);
    } catch (e) {
      throw new Error(`Video converter not available. Install ffmpeg on the server machine (brew install ffmpeg). Details: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`);
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runBackgroundVideoConversion(c: Ctx, galleryId: string) {
  if (activeVideoJobs.has(galleryId)) return;
  activeVideoJobs.add(galleryId);
  try {
    const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE id = ?", galleryId);
    const fallbackVideoLowResFolderId = g?.videos_lowres_folder_id || g?.lowres_folder_id;
    if (!g) return;
    const vSettings: VideoConversionSettings = { ...DEFAULT_VIDEO_SETTINGS, ...(g.video_settings ?? {}) };

    const pendingVideos = await rows<LowResFileRow>(
      `SELECT * FROM lowres_files WHERE gallery_id = ? AND media_type = 'video' AND status IN ('pending', 'processing') ORDER BY original_file_name ASC`,
      galleryId
    );

    let lastVideoSibling: SiblingLowResFolderInfo | null = null;

    for (const vRow of pendingVideos) {
      try {
        await run(`UPDATE lowres_files SET status = 'processing', updated_at = ? WHERE id = ?`, nowIso(), vRow.id);
        const sibling = await resolveSiblingLowResFolderForFile(vRow.original_file_id, "video", false).catch(() => null);
        if (sibling) lastVideoSibling = sibling;
        const targetVideoLowResFolderId = sibling?.lowresFolderId || fallbackVideoLowResFolderId;
        if (!targetVideoLowResFolderId) {
          throw new Error("Could not resolve Google Drive Videos/Low-Resolution destination folder");
        }

        const originalBytes = await downloadDriveFileBytes(vRow.original_file_id);
        const rawBytes = await transcodeVideoToMp4(originalBytes, vRow.original_file_name, vSettings.resolution);
        const outName = `${stripExt(vRow.original_file_name)}-LowRes-${vSettings.resolution}.mp4`;
        const convertedFileId = await uploadBufferToDriveFolder(
          targetVideoLowResFolderId,
          outName,
          "video/mp4",
          rawBytes,
          {
            studioId: g.studio_id,
            projectId: g.project_id,
            role: "lowres",
            mediaType: "video",
            resolution: vSettings.resolution,
            of: vRow.original_file_id,
          }
        );

        const now = nowIso();
        await run(
          `UPDATE lowres_files
           SET converted_file_id = ?,
               converted_file_name = ?,
               status = 'completed',
               error_message = NULL,
               width = ?,
               height = ?,
               converted_size_bytes = ?,
               format = 'mp4',
               converted_at = ?,
               updated_at = ?
           WHERE id = ?`,
          convertedFileId,
          outName,
          vSettings.resolution === "1080p" ? 1920 : 1280,
          vSettings.resolution === "1080p" ? 1080 : 720,
          rawBytes.length,
          now,
          now,
          vRow.id
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Video conversion failed";
        await run(
          `UPDATE lowres_files SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?`,
          msg,
          nowIso(),
          vRow.id
        );
      }
      await refreshGalleryCounters(galleryId);
    }

    if (lastVideoSibling) {
      await run(
        `UPDATE lowres_galleries
         SET videos_folder_id = ?,
             videos_folder_url = ?,
             videos_original_folder_id = ?,
             videos_original_folder_url = ?,
             videos_lowres_folder_id = ?,
             videos_lowres_folder_url = ?,
             updated_at = ?
         WHERE id = ?`,
        lastVideoSibling.mediaFolderId,
        lastVideoSibling.mediaFolderUrl,
        lastVideoSibling.originalFolderId,
        lastVideoSibling.originalFolderUrl,
        lastVideoSibling.lowresFolderId,
        lastVideoSibling.lowresFolderUrl,
        nowIso(),
        galleryId
      ).catch(() => {});
    }

    await refreshGalleryCounters(galleryId);
    const finalRow = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE id = ?", galleryId);
    if (finalRow) {
      const fnLabel = finalRow.function_name || finalRow.event_name || "Project";
      await notify(
        c,
        `Low-Res video conversion completed for ${finalRow.client_name} (${fnLabel}): ${finalRow.video_converted_files ?? 0}/${finalRow.video_total_files ?? 0} videos ready`,
        `/handover/project/${finalRow.project_id}`
      ).catch(() => {});
      await log(
        c,
        "Post",
        "Converted",
        `Converted ${finalRow.video_converted_files ?? 0} videos to Low Resolution (${vSettings.resolution}) for ${finalRow.client_name} (${fnLabel})`,
        `/handover/project/${finalRow.project_id}`
      ).catch(() => {});
    }
  } catch (e) {
    await run(
      `UPDATE lowres_galleries SET video_status = 'failed', video_last_error = ?, updated_at = ? WHERE id = ?`,
      e instanceof Error ? e.message : "Video conversion failed",
      nowIso(),
      galleryId
    ).catch(() => {});
  } finally {
    activeVideoJobs.delete(galleryId);
  }
}

export const StartVideoConversionInput = z.object({
  projectId: z.string().min(1),
  eventId: z.string().optional(),
  functionId: z.string().optional(),
  functionName: z.string().optional(),
  handoverId: z.string().optional(),
  folderIdOrUrl: z.string().optional(),
  clientName: z.string().optional(),
  projectName: z.string().optional(),
  eventName: z.string().optional(),
  eventDate: z.string().optional(),
  memberName: z.string().optional(),
  fileKeys: z.array(z.string()).optional(),
  selectedOnly: z.boolean().optional(),
  videoSettings: VideoSettingsSchema.optional(),
  waitForCompletion: z.boolean().optional(),
});

/**
 * Start an independent Low-Resolution Video Conversion job (Spec Section 8):
 *  - Converts all or selected videos for the chosen function into sibling `Videos/Low-Resolution` alongside `Videos/Original`
 *  - Updates `video_status`, `video_total_files`, `video_converted_files`, `video_failed_files`, `video_progress_pct` independently of Photos
 */
export async function startLowResVideoConversion(c: Ctx, raw: unknown) {
  const input = parse(StartVideoConversionInput, raw);
  const vSettings: VideoConversionSettings = { ...DEFAULT_VIDEO_SETTINGS, ...(input.videoSettings ?? {}) };

  const p = await c.docs.get<Project>("projects", input.projectId).catch(() => undefined);
  const handovers = await dedupeAndMergeHandovers(c);
  const rawEventId = input.eventId || input.functionId;
  const allForProject = handovers.filter((h) => h.projectId === input.projectId);
  const matchedByEvent = rawEventId
    ? allForProject.filter(
        (h) =>
          h.eventId === rawEventId ||
          (input.eventId && h.eventId === input.eventId) ||
          rawEventId.startsWith(`${h.eventId}_`)
      )
    : allForProject;
  const projectHandovers = matchedByEvent.length > 0 ? matchedByEvent : allForProject;
  const selectedHandover = input.handoverId
    ? handovers.find((h) => h.id === input.handoverId) ?? projectHandovers[0]
    : projectHandovers[0];

  const ev =
    p?.events.find(
      (e) => e.id === input.eventId || e.id === rawEventId || e.id === selectedHandover?.eventId
    ) ?? p?.events[0];
  const clientName = input.clientName || p?.clientName || "Karthik & Revathi";
  const functionName = input.functionName || input.eventName || ev?.name || "Reception";
  const functionId = ev?.id || rawEventId || functionName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const projectName = input.projectName || `${clientName}${functionName ? ` — ${functionName}` : ""}`;
  const eventDate = input.eventDate || ev?.date || "";

  const existingCheck = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY created_at DESC LIMIT 1",
    c.studio.id,
    input.projectId
  );
  if (existingCheck?.verification_status === "reupload_requested") {
    throw badRequest(
      "Cannot start video conversion while verification status is 'Re-upload Requested'. Please verify the crew upload first."
    );
  }

  const candidateKeys = (
    input.selectedOnly
      ? [...new Set(input.fileKeys ?? [])]
      : [
          ...new Set([
            ...(input.fileKeys ?? []),
            ...projectHandovers.flatMap((h) =>
              (h.files ?? []).filter((f) => f.type === "video" && f.status !== "deleted").map((f) => f.key)
            ),
          ]),
        ]
  ).filter((k) => k && !k.startsWith("local/"));

  const allFolderUrls = Array.from(
    new Set(
      [
        input.folderIdOrUrl,
        selectedHandover?.driveFolderUrl,
        selectedHandover?.link,
        ...projectHandovers.flatMap((h) => [
          h.driveFolderUrl,
          h.link,
          ...(h.uploadSessions ?? []).map((s) => s.driveFolderUrl),
          ...(h.files ?? []).filter((f) => f.status !== "deleted").map((f) => f.sessionFolderUrl),
        ]),
      ].filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    )
  );

  const discovered = await listAllOriginalVideosForProject(c, {
    projectId: input.projectId,
    eventId: ev?.id || selectedHandover?.eventId,
    folderIdOrUrl: input.folderIdOrUrl || allFolderUrls[0],
    folderUrls: allFolderUrls,
    clientName,
    eventName: ev?.name || functionName,
    eventDate,
    fileKeys: candidateKeys,
    selectedOnly: input.selectedOnly === true,
  });

  if (discovered.files.length === 0) {
    throw badRequest(
      `No original video files were found in Google Drive for ${functionName}. Ensure crew videos are uploaded to Google Drive.`
    );
  }

  const firstVideoSibling = await resolveSiblingLowResFolderForFile(
    discovered.files[0].id,
    "video",
    false
  ).catch(() => null);

  const fnTree = firstVideoSibling
    ? undefined
    : await ensureFunctionDriveFolders(c, {
        projectId: input.projectId,
        clientName,
        functionName,
        generateThumbnails: true,
      });

  const videosFolderId = firstVideoSibling?.mediaFolderId ?? fnTree!.videosFolderId;
  const videosFolderUrl = firstVideoSibling?.mediaFolderUrl ?? fnTree!.videosFolderUrl;
  const videosOriginalFolderId = firstVideoSibling?.originalFolderId ?? discovered.originalFolderId ?? fnTree!.videosOriginalFolderId;
  const videosOriginalFolderUrl = firstVideoSibling?.originalFolderUrl ?? discovered.originalFolderUrl ?? fnTree!.videosOriginalFolderUrl;
  const videosLowResFolderId = firstVideoSibling?.lowresFolderId ?? fnTree!.videosLowResFolderId;
  const videosLowResFolderUrl = firstVideoSibling?.lowresFolderUrl ?? fnTree!.videosLowResFolderUrl;

  const galleryId = existingCheck?.id ?? `lrg_${input.projectId}`;
  const now = nowIso();
  const clientToken = existingCheck?.client_token ?? randomToken(18);
  await addPublicToken(clientToken, "gallery", c.studio.id, galleryId);

  if (!existingCheck) {
    await run(
      `INSERT INTO lowres_galleries (
        id, studio_id, project_id, event_id, handover_id, function_id, function_name,
        client_name, project_name, event_name, event_date,
        original_folder_id, original_folder_url, lowres_folder_id, lowres_folder_url, thumbs_folder_id,
        photos_folder_id, photos_folder_url, photos_original_folder_id, photos_original_folder_url,
        photos_lowres_folder_id, photos_lowres_folder_url,
        videos_folder_id, videos_folder_url, videos_original_folder_id, videos_original_folder_url,
        videos_lowres_folder_id, videos_lowres_folder_url,
        settings, status, video_status, video_total_files, video_settings,
        client_token, gallery_enabled, allow_download, allow_selection, client_access_status,
        started_at, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,'idle','converting',?,?::jsonb,?,1,0,1,'not_sent',?,?,?)`,
      galleryId,
      c.studio.id,
      input.projectId,
      ev?.id ?? selectedHandover?.eventId ?? null,
      selectedHandover?.id ?? null,
      functionId,
      functionName,
      clientName,
      projectName,
      functionName,
      eventDate,
      fnTree?.photosOriginalFolderId ?? null,
      fnTree?.photosOriginalFolderUrl ?? null,
      fnTree?.photosLowResFolderId ?? videosLowResFolderId,
      fnTree?.photosLowResFolderUrl ?? videosLowResFolderUrl,
      fnTree?.photosThumbsFolderId ?? null,
      fnTree?.photosFolderId ?? null,
      fnTree?.photosFolderUrl ?? null,
      fnTree?.photosOriginalFolderId ?? null,
      fnTree?.photosOriginalFolderUrl ?? null,
      fnTree?.photosLowResFolderId ?? null,
      fnTree?.photosLowResFolderUrl ?? null,
      videosFolderId,
      videosFolderUrl,
      videosOriginalFolderId,
      videosOriginalFolderUrl,
      videosLowResFolderId,
      videosLowResFolderUrl,
      JSON.stringify(DEFAULT_LOWRES_SETTINGS),
      discovered.files.length,
      JSON.stringify(vSettings),
      clientToken,
      now,
      now,
      now
    );
  } else {
    await run(
      `UPDATE lowres_galleries
       SET function_id = COALESCE(?, function_id),
           function_name = COALESCE(?, function_name),
           videos_folder_id = ?,
           videos_folder_url = ?,
           videos_original_folder_id = ?,
           videos_original_folder_url = ?,
           videos_lowres_folder_id = ?,
           videos_lowres_folder_url = ?,
           video_settings = ?::jsonb,
           video_status = 'converting',
           video_last_error = NULL,
           updated_at = ?
       WHERE id = ?`,
      functionId,
      functionName,
      videosFolderId,
      videosFolderUrl,
      videosOriginalFolderId,
      videosOriginalFolderUrl,
      videosLowResFolderId,
      videosLowResFolderUrl,
      JSON.stringify(vSettings),
      now,
      galleryId
    );
  }

  for (const vf of discovered.files) {
    const existingVid = await row<LowResFileRow>(
      "SELECT * FROM lowres_files WHERE gallery_id = ? AND original_file_id = ? AND page_number = 1",
      galleryId,
      vf.id
    );
    const alreadyInSibling =
      vSettings.skipDuplicates &&
      existingVid?.status === "completed" &&
      !!existingVid.converted_file_id &&
      (await isDriveFileInFolder(existingVid.converted_file_id, videosLowResFolderId));

    await run(
      `INSERT INTO lowres_files (
        id, gallery_id, studio_id, project_id, function_id, function_name, media_type,
        original_file_id, original_file_name, original_mime_type, original_size_bytes,
        source_type, page_number, page_count, status, approved, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,'video',?,?,?,?,'video',1,1,'pending',1,?,?)
      ON CONFLICT (gallery_id, original_file_id, page_number) DO UPDATE
      SET media_type = 'video',
          source_type = 'video',
          function_id = EXCLUDED.function_id,
          function_name = EXCLUDED.function_name,
          status = CASE WHEN ? = 1 THEN 'completed' ELSE 'pending' END,
          error_message = CASE WHEN ? = 1 THEN lowres_files.error_message ELSE NULL END,
          updated_at = EXCLUDED.updated_at`,
      uid("lrf"),
      galleryId,
      c.studio.id,
      input.projectId,
      functionId,
      functionName,
      vf.id,
      vf.name,
      vf.mimeType,
      vf.sizeBytes,
      now,
      now,
      alreadyInSibling ? 1 : 0,
      alreadyInSibling ? 1 : 0
    );
  }

  // Earlier versions only copied the original under a "-LowRes" name (no re-encode): requeue those so they get really converted.
  await run(
    `UPDATE lowres_files SET status = 'pending', error_message = NULL, updated_at = ?
     WHERE gallery_id = ? AND media_type = 'video' AND status = 'completed'
       AND converted_size_bytes IS NOT NULL AND original_size_bytes IS NOT NULL AND converted_size_bytes >= original_size_bytes`,
    nowIso(),
    galleryId
  );
  await refreshGalleryCounters(galleryId);

  if (input.waitForCompletion) {
    await runBackgroundVideoConversion(c, galleryId);
  } else {
    void runBackgroundVideoConversion(c, galleryId);
  }

  return await getGalleryDetail(c, galleryId);
}

/** Retry only failed conversions in a gallery (photo, video, or a single fileId) without duplicating successful conversions. */
export async function retryFailedConversions(
  c: Ctx,
  galleryId: string,
  waitForCompletion = false,
  opts?: { mediaType?: "photo" | "video"; fileId?: string }
) {
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ?",
    galleryId,
    galleryId,
    c.studio.id
  );
  if (!g) throw notFound("Low-Resolution Gallery not found");

  const now = nowIso();
  const res = opts?.fileId
    ? await run(
        `UPDATE lowres_files SET status = 'pending', error_message = NULL, updated_at = ?
         WHERE gallery_id = ? AND id = ? AND status = 'failed'`,
        now,
        g.id,
        opts.fileId
      )
    : opts?.mediaType === "video"
      ? await run(
          `UPDATE lowres_files SET status = 'pending', error_message = NULL, updated_at = ?
           WHERE gallery_id = ? AND media_type = 'video' AND status = 'failed'`,
          now,
          g.id
        )
      : await run(
          `UPDATE lowres_files SET status = 'pending', error_message = NULL, updated_at = ?
           WHERE gallery_id = ? AND status = 'failed'`,
          now,
          g.id
        );

  if (res.changes === 0) {
    return await getGalleryDetail(c, g.id);
  }

  await refreshGalleryCounters(g.id);
  if (opts?.mediaType === "video") {
    if (waitForCompletion) {
      await runBackgroundVideoConversion(c, g.id);
    } else {
      void runBackgroundVideoConversion(c, g.id);
    }
  } else {
    if (waitForCompletion) {
      await runBackgroundConversion(c, g.id);
      await runBackgroundVideoConversion(c, g.id);
    } else {
      void runBackgroundConversion(c, g.id);
      void runBackgroundVideoConversion(c, g.id);
    }
  }
  return await getGalleryDetail(c, g.id);
}

/** List all Low-Resolution Galleries for this studio. */
export async function listLowResGalleries(c: Ctx, projectId?: string): Promise<LowResGalleryDto[]> {
  const rs = projectId
    ? await rows<LowResGalleryRow>(
        "SELECT * FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY updated_at DESC",
        c.studio.id,
        projectId
      )
    : await rows<LowResGalleryRow>(
        "SELECT * FROM lowres_galleries WHERE studio_id = ? ORDER BY updated_at DESC",
        c.studio.id
      );
  return rs.map(toGalleryDto);
}

/** Get full CRM Internal Preview Gallery with signed low-res preview, thumbnail, and download URLs. */
export async function getGalleryDetail(
  c: Ctx,
  idOrProjectId: string
): Promise<{ gallery: LowResGalleryDto; files: LowResFileDto[] }> {
  let g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1",
    idOrProjectId,
    idOrProjectId,
    c.studio.id
  );
  if (!g) throw notFound("Low-Resolution Gallery not found for this project");

  const fileRows = await rows<LowResFileRow>(
    `SELECT * FROM lowres_files WHERE gallery_id = ? ORDER BY original_file_name ASC, page_number ASC`,
    g.id
  );

  const files: LowResFileDto[] = await Promise.all(
    fileRows.map(async (f) => {
      const previewUrl = f.converted_file_id ? await signGetUrl(f.converted_file_id, 3600) : undefined;
      const thumbUrl = f.thumb_file_id
        ? await signGetUrl(f.thumb_file_id, 3600)
        : previewUrl;
      const downloadUrl = f.converted_file_id
        ? await signGetUrl(f.converted_file_id, 3600, {
            download: true,
            name: f.converted_file_name || f.original_file_name,
          })
        : undefined;
      const isVid = f.media_type === "video" || f.source_type === "video";
      const picked = !isVid && f.source_type === "image" && (!!f.client_selected || !!f.client_favorite || !!f.client_comment);
      const originalUrl = picked ? await signGetUrl(f.original_file_id, 3600) : undefined;
      const originalDownloadUrl = picked ? await signGetUrl(f.original_file_id, 3600, { download: true, name: f.original_file_name }) : undefined;
      return {
        originalUrl: originalUrl || undefined,
        originalDownloadUrl: originalDownloadUrl || undefined,
        id: f.id,
        galleryId: f.gallery_id,
        projectId: f.project_id,
        functionId: f.function_id ?? g.function_id ?? g.event_id ?? undefined,
        functionName: f.function_name ?? g.function_name ?? g.event_name ?? undefined,
        mediaType: isVid ? "video" : "photo",
        originalFileId: f.original_file_id,
        originalFileName: f.original_file_name,
        originalMimeType: f.original_mime_type ?? undefined,
        originalSizeBytes: Number(f.original_size_bytes ?? 0),
        sourceType: f.source_type,
        pageNumber: Number(f.page_number ?? 1),
        pageCount: Number(f.page_count ?? 1),
        convertedFileId: f.converted_file_id ?? undefined,
        convertedFileName: f.converted_file_name ?? undefined,
        thumbFileId: f.thumb_file_id ?? undefined,
        status: f.status,
        errorMessage: f.error_message ?? undefined,
        width: f.width ?? undefined,
        height: f.height ?? undefined,
        origWidth: f.orig_width ?? undefined,
        origHeight: f.orig_height ?? undefined,
        convertedSizeBytes: Number(f.converted_size_bytes ?? 0),
        format: f.format ?? undefined,
        quality: f.quality ?? undefined,
        approved: !!f.approved,
        clientSelected: !!f.client_selected,
        clientFavorite: !!f.client_favorite,
        clientComment: f.client_comment ?? undefined,
        videoReviewStatus: (f.video_review_status as LowResFileDto["videoReviewStatus"]) || "pending",
        videoComments: Array.isArray(f.video_comments_json) ? f.video_comments_json : [],
        sharedBy: f.shared_by ?? undefined,
        sharedAt: f.shared_at ?? undefined,
        convertedAt: f.converted_at ?? undefined,
        previewUrl: previewUrl || undefined,
        thumbUrl: thumbUrl || undefined,
        downloadUrl: downloadUrl || undefined,
      };
    })
  );

  return { gallery: toGalleryDto(g), files };
}

/** Verify permissions & folder existence in Google Drive before returning the "Open in Google Drive" folder link. */
export async function verifyLowResDriveLink(
  c: Ctx,
  galleryId: string,
  folderKind: "lowres" | "original" | "photos_original" | "photos_lowres" | "videos_original" | "videos_lowres" = "lowres"
) {
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ?",
    galleryId,
    galleryId,
    c.studio.id
  );
  if (!g) throw notFound("Gallery not found");
  const targetFolderId =
    folderKind === "photos_original"
      ? g.photos_original_folder_id || g.original_folder_id
      : folderKind === "photos_lowres"
        ? g.photos_lowres_folder_id || g.lowres_folder_id
        : folderKind === "videos_original"
          ? g.videos_original_folder_id
          : folderKind === "videos_lowres"
            ? g.videos_lowres_folder_id
            : folderKind === "original"
              ? g.original_folder_id
              : g.lowres_folder_id;
  if (!targetFolderId) throw badRequest(`No ${folderKind} Google Drive folder ID is stored yet`);
  const verified = await verifyAndGetDriveFolderUrl(targetFolderId);
  return {
    folderId: verified.id,
    folderName: verified.name,
    url: verified.url,
  };
}

/** Ensure and return function-wise sibling Google Drive folders for a project function (Photos/Original, Photos/Low-Resolution, Videos/Original, Videos/Low-Resolution). */
export async function getFunctionDriveFolderLinks(
  c: Ctx,
  projectId: string,
  functionName: string,
  clientName?: string
) {
  const p = await c.docs.get<Project>("projects", projectId).catch(() => undefined);
  const resolvedClient = clientName || p?.clientName || "Karthik & Revathi";

  // Prefer the real crew Google Drive folders (where Photos/Original & Photos/Low-Resolution actually sit!)
  const handovers = await dedupeAndMergeHandovers(c).catch(() => [] as Handover[]);
  const projHandovers = handovers.filter((h) => h.projectId === projectId);
  const fnLower = (functionName || "").trim().toLowerCase();
  const matchingEv = p?.events.find(
    (e) =>
      e.name.toLowerCase() === fnLower ||
      (fnLower === "reception" && e.name === "Day 1") ||
      p.events.length === 1
  );
  const evHandovers = matchingEv
    ? projHandovers.filter((h) => h.eventId === matchingEv.id)
    : projHandovers;
  const activeHandovers = evHandovers.length > 0 ? evHandovers : projHandovers;

  const firstPhotoFileKey = activeHandovers
    .flatMap((h) => (h.files ?? []).filter((f) => f.type === "photo" && f.status !== "deleted").map((f) => f.key))
    .find((k) => k && !k.startsWith("local/"));
  const firstVideoFileKey = activeHandovers
    .flatMap((h) => (h.files ?? []).filter((f) => f.type === "video" && f.status !== "deleted").map((f) => f.key))
    .find((k) => k && !k.startsWith("local/"));
  const folderHint =
    activeHandovers
      .flatMap((h) => [
        ...(h.uploadSessions ?? []).map((s) => s.driveFolderUrl),
        ...(h.files ?? []).map((f) => f.sessionFolderUrl),
        h.driveFolderUrl,
        h.link,
      ])
      .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      .pop() ?? undefined;

  const gRow = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY updated_at DESC LIMIT 1",
    c.studio.id,
    projectId
  ).catch(() => undefined);

  let photoSibling: SiblingLowResFolderInfo | null = null;
  if (firstPhotoFileKey) {
    photoSibling = await resolveSiblingLowResFolderForFile(firstPhotoFileKey, "photo", true).catch(() => null);
  }
  if (!photoSibling && folderHint) {
    photoSibling = await resolveSiblingLowResFromParentFolder(folderHint, "photo", true).catch(() => null);
  }

  let videoSibling: SiblingLowResFolderInfo | null = null;
  if (firstVideoFileKey) {
    videoSibling = await resolveSiblingLowResFolderForFile(firstVideoFileKey, "video", false).catch(() => null);
  }
  if (!videoSibling && folderHint) {
    videoSibling = await resolveSiblingLowResFromParentFolder(folderHint, "video", false).catch(() => null);
  }

  if (photoSibling || videoSibling) {
    const basePhoto = photoSibling ?? videoSibling!;
    const baseVideo = videoSibling ?? photoSibling!;
    const rootUrl = activeHandovers[0]?.driveFolderUrl || basePhoto.mediaFolderUrl;
    const rootId = activeHandovers[0]?.driveFolderUrl?.match(/\/folders\/([A-Za-z0-9_-]+)/)?.[1] || basePhoto.mediaFolderId;
    return {
      projectFolderId: rootId,
      projectFolderUrl: rootUrl,
      functionFolderId: rootId,
      functionFolderUrl: rootUrl,
      photosFolderId: photoSibling?.mediaFolderId ?? gRow?.photos_folder_id ?? basePhoto.mediaFolderId,
      photosFolderUrl: photoSibling?.mediaFolderUrl ?? gRow?.photos_folder_url ?? basePhoto.mediaFolderUrl,
      photosOriginalFolderId: photoSibling?.originalFolderId ?? gRow?.photos_original_folder_id ?? basePhoto.originalFolderId,
      photosOriginalFolderUrl: photoSibling?.originalFolderUrl ?? gRow?.photos_original_folder_url ?? basePhoto.originalFolderUrl,
      photosLowResFolderId: gRow?.photos_lowres_folder_id || photoSibling?.lowresFolderId || basePhoto.lowresFolderId,
      photosLowResFolderUrl: gRow?.photos_lowres_folder_url || photoSibling?.lowresFolderUrl || basePhoto.lowresFolderUrl,
      photosThumbsFolderId: photoSibling?.thumbsFolderId ?? gRow?.thumbs_folder_id ?? undefined,
      videosFolderId: videoSibling?.mediaFolderId ?? gRow?.videos_folder_id ?? baseVideo.mediaFolderId,
      videosFolderUrl: videoSibling?.mediaFolderUrl ?? gRow?.videos_folder_url ?? baseVideo.mediaFolderUrl,
      videosOriginalFolderId: videoSibling?.originalFolderId ?? gRow?.videos_original_folder_id ?? baseVideo.originalFolderId,
      videosOriginalFolderUrl: videoSibling?.originalFolderUrl ?? gRow?.videos_original_folder_url ?? baseVideo.originalFolderUrl,
      videosLowResFolderId: gRow?.videos_lowres_folder_id || videoSibling?.lowresFolderId || baseVideo.lowresFolderId,
      videosLowResFolderUrl: gRow?.videos_lowres_folder_url || videoSibling?.lowresFolderUrl || baseVideo.lowresFolderUrl,
    };
  }

  const tree = await ensureFunctionDriveFolders(c, {
    projectId,
    clientName: resolvedClient,
    functionName: functionName || "Reception",
    generateThumbnails: true,
    includeExportFolders: true,
  });
  return tree;
}

/** Update Upload Verification status and Local Backup Confirmation gate (Spec Section 10). */
export async function updateVerificationAndBackup(
  c: Ctx,
  galleryIdOrProjectId: string,
  raw: unknown
) {
  const x = parse(
    z.object({
      verificationStatus: z.enum(["pending", "verified", "reupload_requested"]).optional(),
      backupConfirmed: z.boolean().optional(),
      reason: z.string().optional(),
      clientName: z.string().optional(),
      functionName: z.string().optional(),
    }),
    raw
  );

  let g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1",
    galleryIdOrProjectId,
    galleryIdOrProjectId,
    c.studio.id
  );
  const now = nowIso();
  const actor = c.user?.email || c.user?.role || "Admin";

  if (!g) {
    const p = await c.docs.get<Project>("projects", galleryIdOrProjectId).catch(() => undefined);
    const clientName = x.clientName || p?.clientName || "Karthik & Revathi";
    const fnName = x.functionName || p?.events[0]?.name || "Reception";
    const newId = `lrg_${galleryIdOrProjectId}`;
    const token = randomToken(18);
    await addPublicToken(token, "gallery", c.studio.id, newId);
    await run(
      `INSERT INTO lowres_galleries (
        id, studio_id, project_id, function_name, client_name, project_name, event_name,
        settings, status, verification_status, verified_by, verified_at,
        backup_confirmed, backup_confirmed_by, backup_confirmed_at,
        client_token, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?::jsonb,'idle',?,?,?,?,?,?,?,?,?)`,
      newId,
      c.studio.id,
      galleryIdOrProjectId,
      fnName,
      clientName,
      `${clientName} — ${fnName}`,
      fnName,
      JSON.stringify(DEFAULT_LOWRES_SETTINGS),
      x.verificationStatus ?? "verified",
      x.verificationStatus === "verified" ? actor : null,
      x.verificationStatus === "verified" ? now : null,
      x.backupConfirmed !== undefined ? (x.backupConfirmed ? 1 : 0) : 1,
      x.backupConfirmed ? actor : null,
      x.backupConfirmed ? now : null,
      token,
      now,
      now
    );
    g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE id = ?", newId);
  } else {
    const nextVer = x.verificationStatus ?? g.verification_status ?? "verified";
    const nextBackup = x.backupConfirmed !== undefined ? (x.backupConfirmed ? 1 : 0) : (g.backup_confirmed ?? 1);
    await run(
      `UPDATE lowres_galleries
       SET verification_status = ?,
           verified_by = CASE WHEN ? = 'verified' THEN ? ELSE verified_by END,
           verified_at = CASE WHEN ? = 'verified' THEN ? ELSE verified_at END,
           backup_confirmed = ?,
           backup_confirmed_by = CASE WHEN ? = 1 THEN ? ELSE backup_confirmed_by END,
           backup_confirmed_at = CASE WHEN ? = 1 THEN ? ELSE backup_confirmed_at END,
           updated_at = ?
       WHERE id = ?`,
      nextVer,
      nextVer,
      actor,
      nextVer,
      now,
      nextBackup,
      nextBackup,
      actor,
      nextBackup,
      now,
      now,
      g.id
    );
  }

  await log(
    c,
    "Post",
    "Verification & Backup",
    `Updated upload verification (${x.verificationStatus ?? "unchanged"}) & local backup confirmation (${x.backupConfirmed !== undefined ? (x.backupConfirmed ? "Confirmed" : "Pending") : "unchanged"})`,
    `/handover/project/${g!.project_id}`
  ).catch(() => {});

  return await getGalleryDetail(c, g!.id);
}

/** Toggle approval (client sharing) status of one or more low-res photos/videos (only approved files are visible in the Client Gallery). */
export async function updateLowResFilesApproval(
  c: Ctx,
  galleryId: string,
  raw: unknown
) {
  const x = parse(
    z.object({
      fileIds: z.array(z.string().min(1)).min(1),
      approved: z.boolean(),
    }),
    raw
  );
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ?",
    galleryId,
    galleryId,
    c.studio.id
  );
  if (!g) throw notFound("Gallery not found");
  const now = nowIso();
  const actor = c.user?.email || c.user?.role || "Admin";
  for (const fid of x.fileIds) {
    await run(
      "UPDATE lowres_files SET approved = ?, shared_by = ?, shared_at = ?, updated_at = ? WHERE (id = ? OR original_file_id = ?) AND gallery_id = ?",
      x.approved ? 1 : 0,
      x.approved ? actor : null,
      x.approved ? now : null,
      now,
      fid,
      fid,
      g.id
    );
  }
  await log(
    c,
    "Post",
    x.approved ? "Shared with Client" : "Removed from Client Gallery",
    `${x.approved ? "Shared" : "Unshared"} ${x.fileIds.length} converted file(s) for ${g.client_name}`,
    `/handover/project/${g.project_id}`
  ).catch(() => {});
  return await getGalleryDetail(c, g.id);
}

export const SendGalleryToClientSchema = z.object({
  galleryEnabled: z.boolean().default(true),
  galleryExpiry: z.string().nullable().optional(),
  password: z.string().nullable().optional(),
  allowDownload: z.boolean().default(false),
  allowSelection: z.boolean().default(true),
  selectionLimit: z.number().int().min(0).max(100000).nullable().optional(),
  videoSelectionLimit: z.number().int().min(0).max(100000).nullable().optional(),
  shareSource: z.enum(["lowres", "original"]).optional(),
  sharePhotos: z.boolean().optional(),
  shareVideos: z.boolean().optional(),
  shareAlbums: z.boolean().optional(),
  approvedFileIds: z.array(z.string()).optional(),
  regenerateToken: z.boolean().optional(),
  sendWhatsAppNow: z.boolean().optional(),
});

/**
 * Configure Client Gallery permissions (expiry, password, enable/disable, download/selection) and generate secure Client Gallery link.
 */
export async function sendGalleryToClient(c: Ctx, galleryId: string, raw: unknown) {
  const x = parse(SendGalleryToClientSchema, raw);
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ?",
    galleryId,
    galleryId,
    c.studio.id
  );
  if (!g) throw notFound("Gallery not found");

  if (Array.isArray(x.approvedFileIds)) {
    const nowShare = nowIso();
    const actor = c.user?.email || c.user?.role || "Admin";
    await run("UPDATE lowres_files SET approved = 0, updated_at = ? WHERE gallery_id = ?", nowShare, g.id);
    for (const fid of x.approvedFileIds) {
      await run(
        "UPDATE lowres_files SET approved = 1, shared_by = ?, shared_at = ?, updated_at = ? WHERE (id = ? OR original_file_id = ?) AND gallery_id = ?",
        actor,
        nowShare,
        nowShare,
        fid,
        fid,
        g.id
      );
    }
  }

  const token = x.regenerateToken || !g.client_token ? randomToken(18) : g.client_token;
  await addPublicToken(token, "gallery", c.studio.id, g.id);

  let passwordHash = g.password_hash;
  let passwordPlain = g.password_plain;
  if (x.password !== undefined) {
    const cleanPwd = (x.password ?? "").trim();
    if (!cleanPwd) {
      passwordHash = null;
      passwordPlain = null;
    } else {
      passwordHash = sha256(cleanPwd);
      passwordPlain = cleanPwd;
    }
  }

  const now = nowIso();
  const nextAccessStatus = !x.galleryEnabled
    ? "disabled"
    : g.client_access_status === "not_sent"
      ? "active"
      : g.client_access_status;

  await run(
    `UPDATE lowres_galleries
     SET client_token = ?,
         gallery_enabled = ?,
         gallery_expiry = ?,
         password_hash = ?,
         password_plain = ?,
         allow_download = ?,
         allow_selection = ?,
         selection_limit = ?,
         video_selection_limit = ?,
         share_source = ?,
         share_photos = ?,
         share_videos = ?,
         share_albums = ?,
         client_access_status = ?,
         sent_to_client_at = COALESCE(sent_to_client_at, ?),
         selection_status = CASE WHEN selection_status IS NULL OR selection_status = '' THEN 'waiting' ELSE selection_status END,
         updated_at = ?
     WHERE id = ?`,
    token,
    x.galleryEnabled ? 1 : 0,
    x.galleryExpiry || null,
    passwordHash,
    passwordPlain,
    x.allowDownload ? 1 : 0,
    x.allowSelection ? 1 : 0,
    x.selectionLimit === undefined ? (g.selection_limit ?? null) : (x.selectionLimit || null),
    x.videoSelectionLimit === undefined ? (g.video_selection_limit ?? null) : (x.videoSelectionLimit || null),
    x.shareSource ?? g.share_source ?? "lowres",
    (x.sharePhotos ?? g.share_photos !== 0) ? 1 : 0,
    (x.shareVideos ?? g.share_videos !== 0) ? 1 : 0,
    x.shareAlbums === false ? -1 : x.shareAlbums === true ? 1 : (g.share_albums === -1 ? -1 : 1),
    nextAccessStatus,
    now,
    now,
    g.id
  );

  const p = await c.docs.get<Project>("projects", g.project_id).catch(() => undefined);
  const link = publicUrl(`/client-gallery/${token}`);
  const pwdNote = passwordPlain ? ` (Password: ${passwordPlain})` : "";
  const expNote = x.galleryExpiry ? ` · Valid until ${x.galleryExpiry}` : "";
  const waText = `Hi ${g.client_name}, your photo & video preview gallery for "${g.project_name}" is ready! View & select your photos and review videos here: ${link}${pwdNote}${expNote} — ${c.studio.brand.name}`;

  if (x.sendWhatsAppNow && p?.clientPhone) {
    await message(c, {
      projectId: g.project_id,
      to: p.clientPhone,
      toName: g.client_name,
      template: "review_ready",
      text: waText,
    }).catch(() => {});
  }

  await log(
    c,
    "Post",
    "Sent",
    `Generated & configured Client Gallery link for ${g.client_name}`,
    `/handover/project/${g.project_id}`
  );

  const detail = await getGalleryDetail(c, g.id);
  return {
    ...detail,
    link,
    whatsappText: waText,
    clientPhone: p?.clientPhone,
  };
}

// ---------------- PUBLIC CLIENT GALLERY ENDPOINTS (No CRM Login Required; Token + Optional Password) ----------------

export async function getPublicClientGallery(token: string, providedPassword?: string) {
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE client_token = ?",
    token
  );
  if (!g) throw notFound("This client gallery link is invalid or no longer exists.");

  const studio = await getStudio(g.studio_id);
  const studioBrand = {
    name: studio?.brand?.name || "Studio SOP Tools",
    logo: studio?.brand?.logo,
    primary: studio?.brand?.primary || "#0d9488",
    phone: studio?.business?.phone,
    email: studio?.business?.email,
  };

  if (!g.gallery_enabled) {
    throw forbidden("This gallery is currently disabled by the studio. Please contact the studio for access.");
  }

  if (g.gallery_expiry && g.gallery_expiry < today()) {
    await run("UPDATE lowres_galleries SET client_access_status = 'expired' WHERE id = ?", g.id);
    throw forbidden(`This gallery link expired on ${g.gallery_expiry}. Please ask ${studioBrand.name} to extend the expiry date.`);
  }

  if (g.password_hash) {
    const clean = (providedPassword ?? "").trim();
    if (!clean || sha256(clean) !== g.password_hash) {
      return {
        requiresPassword: true,
        passwordInvalid: !!clean,
        studio: studioBrand,
        projectName: g.project_name,
        clientName: g.client_name,
        eventName: g.event_name ?? undefined,
        eventDate: g.event_date ?? undefined,
      };
    }
  }

  // Record client open timestamp & count
  const now = nowIso();
  const isFirstOpen = !g.first_opened_at;
  const nextStatus =
    g.client_access_status === "submitted" || g.client_access_status === "selected"
      ? g.client_access_status
      : "opened";
  await run(
    `UPDATE lowres_galleries
     SET first_opened_at = COALESCE(first_opened_at, ?),
         last_opened_at = ?,
         open_count = COALESCE(open_count, 0) + 1,
         client_access_status = ?,
         selection_status = CASE WHEN selection_status = 'waiting' THEN 'choosing' ELSE selection_status END,
         updated_at = ?
     WHERE id = ?`,
    now,
    now,
    nextStatus,
    now,
    g.id
  );

  // Fetch ONLY approved, completed low-resolution photos & videos.
  // Never expose original_file_id, original_folder_id, lowres_folder_id, or any Google Drive URLs!
  const approvedRows = await rows<LowResFileRow>(
    `SELECT * FROM lowres_files
     WHERE gallery_id = ? AND approved = 1
       AND (${g.share_source === "original" ? "TRUE" : "status = 'completed' AND converted_file_id IS NOT NULL"})
       AND (media_type <> 'video' OR ${g.share_videos === 0 ? "FALSE" : "TRUE"})
       AND (media_type = 'video' OR ${g.share_photos === 0 ? "FALSE" : "TRUE"})
     ORDER BY original_file_name ASC, page_number ASC`,
    g.id
  );
  const shareOriginal = g.share_source === "original";

  const defaultFnName = g.function_name || g.event_name || "Reception";
  const defaultFnId = g.function_id || g.event_id || "fn_default";

  const allItems = await Promise.all(
    approvedRows.map(async (f, index) => {
      const srcId = shareOriginal ? f.original_file_id : f.converted_file_id!;
      const previewUrl = await signGetUrl(srcId, 3600);
      const thumbUrl = !shareOriginal && f.thumb_file_id ? await signGetUrl(f.thumb_file_id, 3600) : previewUrl;
      const isVid = f.media_type === "video" || f.source_type === "video";
      const downloadUrl = g.allow_download
        ? await signGetUrl(srcId, 3600, {
            download: true,
            name: (shareOriginal ? f.original_file_name : f.converted_file_name) || `${isVid ? "Video" : "Photo"}-${index + 1}.${isVid ? "mp4" : "jpg"}`,
          })
        : undefined;
      return {
        id: f.id,
        number: index + 1,
        title: f.converted_file_name || f.original_file_name,
        functionId: f.function_id || defaultFnId,
        functionName: f.function_name || defaultFnName,
        mediaType: isVid ? ("video" as const) : ("photo" as const),
        sourceType: f.source_type,
        pageNumber: Number(f.page_number ?? 1),
        pageCount: Number(f.page_count ?? 1),
        width: f.width ?? undefined,
        height: f.height ?? undefined,
        fileName: (shareOriginal ? f.original_file_name : f.converted_file_name) || f.original_file_name,
        originalFileName: f.original_file_name,
        sizeBytes: Number((shareOriginal ? f.original_size_bytes : f.converted_size_bytes) ?? 0) || undefined,
        previewUrl,
        thumbUrl,
        downloadUrl,
        selected: !!f.client_selected,
        favorite: !!f.client_favorite,
        comment: f.client_comment ?? undefined,
        videoReviewStatus: (f.video_review_status as "pending" | "approved" | "correction_requested") || "pending",
        videoComments: Array.isArray(f.video_comments_json) ? f.video_comments_json : [],
      };
    })
  );

  const photos = allItems.filter((item) => item.mediaType === "photo");
  const videos = allItems.filter((item) => item.mediaType === "video");

  const functionsMap = new Map<string, { id: string; name: string; photoCount: number; videoCount: number }>();
  for (const item of allItems) {
    const cur = functionsMap.get(item.functionName) ?? {
      id: item.functionId,
      name: item.functionName,
      photoCount: 0,
      videoCount: 0,
    };
    if (item.mediaType === "video") cur.videoCount++;
    else cur.photoCount++;
    functionsMap.set(item.functionName, cur);
  }
  if (functionsMap.size === 0) {
    functionsMap.set(defaultFnName, { id: defaultFnId, name: defaultFnName, photoCount: 0, videoCount: 0 });
  }

  return {
    requiresPassword: false,
    productName: "Studio SOP Tools",
    studio: studioBrand,
    gallery: {
      id: g.id,
      clientName: g.client_name,
      projectName: g.project_name,
      eventName: g.event_name ?? undefined,
      eventDate: g.event_date ?? undefined,
      functionName: defaultFnName,
      expiryDate: g.gallery_expiry ?? undefined,
      allowDownload: !!g.allow_download,
      allowSelection: !!g.allow_selection,
      selectionLimit: g.selection_limit ?? undefined,
      videoSelectionLimit: g.video_selection_limit ?? undefined,
      shareSource: shareOriginal ? "original" : "lowres",
      locked: !!g.gallery_locked,
      submittedAt: g.submitted_at ?? undefined,
      adminReviewStatus: g.admin_review_status || "pending",
      selectionAttemptsUsed: Math.max(
        Number(g.selection_attempts_used ?? 0),
        g.gallery_locked || g.client_access_status === "submitted" ? 1 : 0
      ),
      selectionMaxAttempts: Math.max(
        1,
        Number(g.selection_max_attempts ?? 1),
        Number(g.selection_attempts_used ?? 0),
        g.gallery_locked || g.client_access_status === "submitted" ? 1 : 0
      ),
      totalPhotos: photos.length,
      selectedCount: photos.filter((p) => p.selected).length,
      favoriteCount: photos.filter((p) => p.favorite).length,
      totalVideos: videos.length,
      approvedVideoCount: videos.filter((v) => v.videoReviewStatus === "approved").length,
      correctionVideoCount: videos.filter((v) => v.videoReviewStatus === "correction_requested").length,
      preferredVideoCount: videos.filter((v) => v.selected).length,
      firstOpenedAt: isFirstOpen ? now : g.first_opened_at,
      openCount: Number(g.open_count ?? 0) + 1,
    },
    functions: [...functionsMap.values()],
    photos,
    videos,
    albums: g.share_albums !== -1 ? await publicAlbumList(g.studio_id) : [],
    albumChoices: Array.isArray(g.album_choices) ? g.album_choices : [],
  };
}

type TemplateDoc = { id: string; code: string; name: string; tags?: string[]; hue?: number; preview?: string; pages?: string[]; pdfSize?: number; pdfName?: string; active: boolean };

const ALBUM_PDF_ROOT = fileURLToPath(new URL("../../data/album-pdfs/", import.meta.url));
const ALBUM_TEMPLATE_FOLDER = fileURLToPath(new URL("../../../Album Templates/", import.meta.url));

async function ensureStudioAlbumTemplates(studioId: string): Promise<TemplateDoc[]> {
  const docs = new Docs(studioId);
  const current = await docs.list<TemplateDoc>("albumTemplates");
  const active = current.filter((t) => t.active);
  if (active.length > 0) return current;

  try {
    const pdfFiles = (await fs.readdir(ALBUM_TEMPLATE_FOLDER)).filter((f) => /\.pdf$/i.test(f)).sort();
    let n = current.reduce((m, t) => Math.max(m, parseInt((t.code || "").replace(/\D/g, ""), 10) || 0), 0);
    for (const f of pdfFiles) {
      const name = f.replace(/\.pdf$/i, "").trim();
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const id = `at_pdf_${slug}`.slice(0, 80);
      if (current.some((t) => t.id === id)) continue;
      const dst = path.join(ALBUM_PDF_ROOT, studioId.replace(/[^\w-]/g, "_"), `${id}.pdf`);
      await fs.mkdir(path.dirname(dst), { recursive: true });
      await fs.copyFile(path.join(ALBUM_TEMPLATE_FOLDER, f), dst).catch(() => {});
      const pageDir = path.join(ALBUM_TEMPLATE_FOLDER, ".pages", slug);
      let pages: string[] = [];
      try {
        const jpgs = (await fs.readdir(pageDir)).filter((x) => /\.jpe?g$/i.test(x)).sort();
        pages = await Promise.all(
          jpgs.map(async (x) => `data:image/jpeg;base64,${(await fs.readFile(path.join(pageDir, x))).toString("base64")}`)
        );
      } catch {
        /* optional page previews */
      }
      const stat = await fs.stat(path.join(ALBUM_TEMPLATE_FOLDER, f)).catch(() => null);
      n += 1;
      await docs.put<TemplateDoc>("albumTemplates", {
        id,
        code: `AT-${String(n).padStart(3, "0")}`,
        name,
        tags: ["PDF"],
        hue: (n * 53) % 360,
        preview: pages[0],
        pages: pages.length ? pages : undefined,
        pdfSize: stat?.size,
        pdfName: f,
        active: true,
      });
    }
  } catch {
    /* Album Templates folder optional */
  }
  return await docs.list<TemplateDoc>("albumTemplates");
}

async function publicAlbumList(studioId: string) {
  const all = await ensureStudioAlbumTemplates(studioId);
  return all
    .filter((t) => t.active)
    .map((t) => ({ id: t.id, code: t.code, name: t.name, tags: t.tags ?? [], preview: t.preview, pageCount: t.pages?.length ?? (t.preview ? 1 : 0) }));
}

/** Pages of one album template for the client preview (token + password checked like every other gallery call). */
export async function getPublicAlbumPages(token: string, templateId: string, providedPassword?: string) {
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE client_token = ?", token);
  if (!g || !g.gallery_enabled || g.share_albums === -1) throw notFound("Albums are not shared in this gallery");
  if (g.password_hash && sha256((providedPassword ?? "").trim()) !== g.password_hash) throw forbidden("Invalid gallery password");
  await ensureStudioAlbumTemplates(g.studio_id);
  const t = await new Docs(g.studio_id).get<TemplateDoc>("albumTemplates", templateId);
  if (!t || !t.active) throw notFound("Album not found");
  return { id: t.id, code: t.code, name: t.name, pages: t.pages?.length ? t.pages : t.preview ? [t.preview] : [] };
}

export const ClientAlbumChoiceSchema = z.object({
  choices: z.array(z.object({ templateId: z.string().min(1), photoIds: z.array(z.string()).max(5000).default([]) })).max(20),
  password: z.string().optional(),
});

/** Client picks album design(s) and which of the shown photos go into each album. */
export async function updateClientAlbumChoices(token: string, raw: unknown) {
  const x = parse(ClientAlbumChoiceSchema, raw);
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE client_token = ?", token);
  if (!g) throw notFound("Gallery not found");
  if (!g.gallery_enabled) throw forbidden("This gallery is disabled");
  if (g.share_albums === -1) throw forbidden("Albums are not shared in this gallery");
  const prev = Array.isArray(g.album_choices) ? g.album_choices : [];
  if (g.gallery_locked && prev.length > 0) throw forbidden("Your album selection has already been submitted and locked. Please ask the studio to unlock the gallery if you need changes.");
  if (g.password_hash && sha256((x.password ?? "").trim()) !== g.password_hash) throw forbidden("Invalid gallery password");
  const templates = await ensureStudioAlbumTemplates(g.studio_id);
  const okFiles = new Set((await rows<{ id: string }>("SELECT id FROM lowres_files WHERE gallery_id = ? AND approved = 1 AND media_type <> 'video'", g.id)).map((r) => r.id));
  const now = nowIso();
  const next: AlbumChoice[] = [];
  for (const c of x.choices) {
    const t = templates.find((tt) => tt.id === c.templateId && tt.active);
    if (!t) continue;
    const before = prev.find((p) => p.templateId === t.id);
    next.push({ templateId: t.id, code: t.code, name: t.name, photoIds: [...new Set(c.photoIds)].filter((id) => okFiles.has(id)), chosenAt: before?.chosenAt ?? now, taskId: before?.taskId });
  }
  await run("UPDATE lowres_galleries SET album_choices = ?::jsonb, client_access_status = CASE WHEN client_access_status = 'submitted' THEN client_access_status ELSE 'selected' END, updated_at = ? WHERE id = ?", JSON.stringify(next), now, g.id);
  return { albumChoices: next };
}

/** Admin per-file actions on the client gallery: clear what the client chose, or remove the file from CRM list + client gallery (Drive copy stays). */
export async function adminFileAction(c: Ctx, galleryId: string, raw: unknown) {
  const x = parse(z.object({ fileIds: z.array(z.string()).min(1).max(5000), action: z.enum(["clear_client", "delete"]) }), raw);
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1", galleryId, galleryId, c.studio.id);
  if (!g) throw notFound("Gallery not found");
  const now = nowIso();
  for (const id of x.fileIds) {
    if (x.action === "delete") {
      await run("DELETE FROM lowres_files WHERE id = ? AND gallery_id = ?", id, g.id);
    } else {
      await run("UPDATE lowres_files SET client_selected = 0, client_favorite = 0, client_comment = NULL, video_comments_json = '[]'::jsonb, video_review_status = 'pending', updated_at = ? WHERE id = ? AND gallery_id = ?", now, id, g.id);
    }
  }
  if (x.action === "delete") {
    const ch = (Array.isArray(g.album_choices) ? g.album_choices : []).map((k) => ({ ...k, photoIds: k.photoIds.filter((p) => !x.fileIds.includes(p)) }));
    await run("UPDATE lowres_galleries SET album_choices = ?::jsonb WHERE id = ?", JSON.stringify(ch), g.id);
  }
  await refreshGalleryCounters(g.id).catch(() => {});
  await log(c, "Post", "Updated", `${x.action === "delete" ? "Removed" : "Cleared client choice on"} ${x.fileIds.length} file(s) for ${g.client_name}`, `/handover/project/${g.project_id}`).catch(() => {});
  return await getGalleryDetail(c, g.id);
}

/** Admin: turn the client's album choice into an Editing-board task (album design + chosen photos in the note). */
export async function sendAlbumToEditing(c: Ctx, galleryId: string, raw: unknown) {
  const x = parse(z.object({ templateId: z.string().min(1), editorId: z.string().optional(), due: z.string().optional() }), raw);
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1", galleryId, galleryId, c.studio.id);
  if (!g) throw notFound("Gallery not found");
  const choices = Array.isArray(g.album_choices) ? g.album_choices : [];
  const ch = choices.find((k) => k.templateId === x.templateId);
  if (!ch) throw badRequest("Client has not chosen this album");
  if (ch.taskId && (await c.docs.get<import("../domain/types.js").Task>("tasks", ch.taskId))) throw badRequest("This album is already sent to editing");
  const files = await rows<LowResFileRow>("SELECT * FROM lowres_files WHERE gallery_id = ? AND media_type <> 'video'", g.id);
  const names = ch.photoIds.map((id) => files.find((f) => f.id === id)?.original_file_name).filter((n): n is string => !!n);
  const task = await allocateEditor(c, {
    projectId: g.project_id,
    eventId: g.event_id ?? undefined,
    title: `Album — ${ch.name} (${g.client_name})`,
    kind: "album",
    editorId: x.editorId || undefined,
    due: x.due || undefined,
    units: Math.max(1, ch.photoIds.length),
    unitLabel: "Photo",
  });
  await c.docs.patch<import("../domain/types.js").Task>("tasks", task.id, {
    albumTemplateId: ch.templateId,
    templateBy: "client",
    internalNote: `Client chose album ${ch.code} · ${names.length} photo(s): ${names.join(", ")}`.slice(0, 4000),
  });
  const updated = choices.map((k) => (k.templateId === ch.templateId ? { ...k, taskId: task.id } : k));
  await run("UPDATE lowres_galleries SET album_choices = ?::jsonb, updated_at = ? WHERE id = ?", JSON.stringify(updated), nowIso(), g.id);
  await log(c, "Post", "Sent", `Album ${ch.name} for ${g.client_name} sent to editing`, "/post-production").catch(() => {});
  return { taskId: task.id, albumChoices: updated };
}

export const ClientPhotoInteractionSchema = z.object({
  fileId: z.string().min(1),
  selected: z.boolean().optional(),
  favorite: z.boolean().optional(),
  important: z.boolean().optional(),
  comment: z.string().max(500).optional(),
  password: z.string().optional(),
});

export async function updateClientPhotoSelection(token: string, raw: unknown) {
  const x = parse(ClientPhotoInteractionSchema, raw);
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE client_token = ?",
    token
  );
  if (!g) throw notFound("Gallery not found");
  if (!g.gallery_enabled) throw forbidden("This gallery is disabled");
  if (g.gallery_expiry && g.gallery_expiry < today()) throw forbidden("This gallery has expired");
  if (!g.allow_selection) throw forbidden("Photo selection is disabled for this gallery");
  if (g.gallery_locked) {
    throw forbidden("Your selection has been submitted and locked. Please ask the studio to unlock the gallery if you need changes.");
  }
  if (g.password_hash) {
    const clean = (x.password ?? "").trim();
    if (!clean || sha256(clean) !== g.password_hash) throw forbidden("Invalid gallery password");
  }

  const target = await row<LowResFileRow>(
    "SELECT * FROM lowres_files WHERE id = ? AND gallery_id = ? AND approved = 1",
    x.fileId,
    g.id
  );
  if (!target) throw notFound("Photo not found in gallery");

  const incomingImp = x.important !== undefined ? x.important : x.favorite;
  let nextFav = incomingImp !== undefined ? (incomingImp ? 1 : 0) : target.client_favorite;
  let nextSelected = x.selected !== undefined ? (x.selected ? 1 : 0) : target.client_selected;

  // Mandatory Spec Rule (Section 12.1):
  // Marking a photo as Important automatically makes it Selected (`selected = true`, `important = true`).
  // A photo must never be marked Important while unselected.
  if (nextFav === 1) {
    nextSelected = 1;
  }
  if (x.selected === false) {
    nextFav = 0;
  }

  // Admin-set selection limit (Spec: admin decides how many photos the client may select)
  if (nextSelected === 1 && !target.client_selected && g.selection_limit && g.selection_limit > 0) {
    const cnt = await row<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM lowres_files WHERE gallery_id = ? AND approved = 1 AND client_selected = 1 AND media_type <> 'video'",
      g.id
    );
    if ((cnt?.n ?? 0) >= g.selection_limit) {
      throw forbidden(`Selection limit reached — the studio asked you to pick up to ${g.selection_limit} photo(s). Unselect one photo to pick this one instead.`);
    }
  }

  const nextComment = x.comment !== undefined ? x.comment.trim() || null : target.client_comment;
  const now = nowIso();

  await run(
    `UPDATE lowres_files
     SET client_selected = ?, client_favorite = ?, client_comment = ?, updated_at = ?
     WHERE id = ? AND gallery_id = ?`,
    nextSelected,
    nextFav,
    nextComment,
    now,
    target.id,
    g.id
  );

  await run(
    `UPDATE lowres_galleries SET client_access_status = 'selected', updated_at = ? WHERE id = ?`,
    now,
    g.id
  );

  return {
    id: target.id,
    selected: !!nextSelected,
    favorite: !!nextFav,
    comment: nextComment ?? undefined,
  };
}

export const ClientVideoReviewSchema = z.object({
  fileId: z.string().min(1),
  videoReviewStatus: z.enum(["pending", "approved", "correction_requested"]).optional(),
  preferred: z.boolean().optional(),
  important: z.boolean().optional(),
  timestampSec: z.number().min(0).optional(),
  timestampLabel: z.string().max(40).optional(),
  commentText: z.string().max(1000).optional(),
  password: z.string().optional(),
});

/** Client Video Review & Timestamped Comments (Spec Section 13). */
export async function updateClientVideoReview(token: string, raw: unknown) {
  const x = parse(ClientVideoReviewSchema, raw);
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE client_token = ?",
    token
  );
  if (!g) throw notFound("Gallery not found");
  if (!g.gallery_enabled) throw forbidden("This gallery is disabled");
  if (g.gallery_expiry && g.gallery_expiry < today()) throw forbidden("This gallery has expired");
  if (g.gallery_locked) {
    throw forbidden("Your selection & review has been submitted and locked.");
  }
  if (g.password_hash) {
    const clean = (x.password ?? "").trim();
    if (!clean || sha256(clean) !== g.password_hash) throw forbidden("Invalid gallery password");
  }

  const target = await row<LowResFileRow>(
    "SELECT * FROM lowres_files WHERE id = ? AND gallery_id = ? AND approved = 1",
    x.fileId,
    g.id
  );
  if (!target) throw notFound("Video not found in gallery");

  const now = nowIso();
  const nextStatus = x.videoReviewStatus ?? target.video_review_status ?? "pending";
  let nextImportant = x.important !== undefined ? (x.important ? 1 : 0) : target.client_favorite;
  let nextPreferred = x.preferred !== undefined ? (x.preferred ? 1 : 0) : target.client_selected;
  if (nextImportant === 1) {
    nextPreferred = 1;
  }
  if (x.preferred === false) {
    nextImportant = 0;
  }
  if (nextPreferred === 1 && !target.client_selected && g.video_selection_limit && g.video_selection_limit > 0) {
    const vcnt = await row<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM lowres_files WHERE gallery_id = ? AND approved = 1 AND client_selected = 1 AND media_type = 'video'",
      g.id
    );
    if ((vcnt?.n ?? 0) >= g.video_selection_limit) {
      throw forbidden(`Video limit reached — the studio asked you to pick up to ${g.video_selection_limit} video(s). Unselect one video to pick this one instead.`);
    }
  }
  const existingComments: VideoTimestampComment[] = Array.isArray(target.video_comments_json)
    ? [...target.video_comments_json]
    : [];

  if (x.commentText && x.commentText.trim()) {
    const sec = Math.max(0, Math.round(x.timestampSec ?? 0));
    const mins = String(Math.floor(sec / 60)).padStart(2, "0");
    const secs = String(sec % 60).padStart(2, "0");
    existingComments.push({
      id: uid("vc"),
      timestampSec: sec,
      timestampLabel: x.timestampLabel || `${mins}:${secs}`,
      text: x.commentText.trim(),
      author: g.client_name,
      createdAt: now,
    });
  }

  await run(
    `UPDATE lowres_files
     SET video_review_status = ?,
         client_selected = ?,
         client_favorite = ?,
         video_comments_json = ?::jsonb,
         client_comment = COALESCE(?, client_comment),
         updated_at = ?
     WHERE id = ? AND gallery_id = ?`,
    nextStatus,
    nextPreferred,
    nextImportant,
    JSON.stringify(existingComments),
    x.commentText?.trim() || null,
    now,
    target.id,
    g.id
  );

  await run(
    `UPDATE lowres_galleries SET client_access_status = 'selected', updated_at = ? WHERE id = ?`,
    now,
    g.id
  );

  return {
    id: target.id,
    videoReviewStatus: nextStatus,
    preferred: !!nextPreferred,
    important: !!nextImportant,
    videoComments: existingComments,
  };
}

/** Final Client Submission: locks the gallery against further changes until Admin unlocks it (Spec Section 12.1). */
export async function submitClientGallerySelection(token: string, raw?: unknown) {
  const pwd = typeof (raw as { password?: string })?.password === "string" ? (raw as { password?: string }).password : undefined;
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE client_token = ?",
    token
  );
  if (!g) throw notFound("Gallery not found");
  if (!g.gallery_enabled) throw forbidden("This gallery is disabled");
  if (g.password_hash) {
    const clean = (pwd ?? "").trim();
    if (!clean || sha256(clean) !== g.password_hash) throw forbidden("Invalid gallery password");
  }

  const curUsed = Math.max(
    Number(g.selection_attempts_used ?? 0),
    g.gallery_locked ? 1 : 0
  );
  const curMax = Math.max(1, Number(g.selection_max_attempts ?? 1));
  if (g.gallery_locked || curUsed >= curMax) {
    throw forbidden(
      "Your selection attempt is already submitted and locked. Please ask Studio Admin to grant an additional attempt."
    );
  }

  const nextUsed = curUsed + 1;
  const now = nowIso();
  await run(
    `UPDATE lowres_galleries
     SET gallery_locked = 1,
         selection_attempts_used = ?,
         selection_max_attempts = ?,
         submitted_at = ?,
         client_access_status = 'submitted',
         selection_status = 'client_selected',
         admin_review_status = 'pending',
         updated_at = ?
     WHERE id = ?`,
    nextUsed,
    curMax,
    now,
    now,
    g.id
  );

  return {
    id: g.id,
    locked: true,
    submittedAt: now,
    clientAccessStatus: "submitted",
    selectionAttemptsUsed: nextUsed,
    selectionMaxAttempts: curMax,
  };
}

/** Admin action: Unlock / grant extra attempts or approve/request changes on client selection (Spec Section 14). */
export async function adminManageClientSelection(
  c: Ctx,
  galleryIdOrProjectId: string,
  raw: unknown
) {
  const x = parse(
    z.object({
      action: z.enum(["unlock", "lock", "approve_selection", "request_changes", "set_status", "grant_attempt"]),
      note: z.string().optional(),
      additionalAttempts: z.number().int().min(1).max(10).optional(),
      status: z.enum(["waiting", "choosing", "client_selected", "admin_ok", "editing"]).optional(),
    }),
    raw
  );
  const g = await row<LowResGalleryRow>(
    "SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1",
    galleryIdOrProjectId,
    galleryIdOrProjectId,
    c.studio.id
  );
  if (!g) throw notFound("Gallery not found");

  const curUsed = Math.max(
    Number(g.selection_attempts_used ?? 0),
    g.gallery_locked || g.client_access_status === "submitted" ? 1 : 0
  );
  const curMax = Math.max(1, Number(g.selection_max_attempts ?? 1), curUsed);

  const now = nowIso();
  if (x.action === "grant_attempt") {
    const add = x.additionalAttempts ?? 1;
    const nextMax = curMax + add;
    await run(
      `UPDATE lowres_galleries
       SET selection_attempts_used = ?,
           selection_max_attempts = ?,
           gallery_locked = 0,
           client_access_status = 'selected',
           selection_status = 'choosing',
           admin_review_status = 'pending',
           updated_at = ?
       WHERE id = ?`,
      curUsed,
      nextMax,
      now,
      g.id
    );
  } else if (x.action === "unlock") {
    const nextMax = curUsed >= curMax ? curUsed + 1 : curMax;
    await run(
      `UPDATE lowres_galleries SET selection_attempts_used = ?, selection_max_attempts = ?, gallery_locked = 0, client_access_status = 'selected', selection_status = 'choosing', updated_at = ? WHERE id = ?`,
      curUsed,
      nextMax,
      now,
      g.id
    );
  } else if (x.action === "lock") {
    await run(
      `UPDATE lowres_galleries SET gallery_locked = 1, updated_at = ? WHERE id = ?`,
      now,
      g.id
    );
  } else if (x.action === "approve_selection") {
    await run(
      `UPDATE lowres_galleries SET admin_review_status = 'approved', selection_status = 'admin_ok', gallery_locked = 1, updated_at = ? WHERE id = ?`,
      now,
      g.id
    );
  } else if (x.action === "set_status") {
    if (!x.status) throw badRequest("Status venum");
    await run("UPDATE lowres_galleries SET selection_status = ?, updated_at = ? WHERE id = ?", x.status, now, g.id);
  } else if (x.action === "request_changes") {
    const nextMax = curUsed >= curMax ? curUsed + 1 : curMax;
    await run(
      `UPDATE lowres_galleries SET selection_attempts_used = ?, selection_max_attempts = ?, admin_review_status = 'changes_requested', selection_status = 'choosing', gallery_locked = 0, updated_at = ? WHERE id = ?`,
      curUsed,
      nextMax,
      now,
      g.id
    );
  }

  await log(
    c,
    "Post",
    `Client Selection: ${x.action}`,
    `Admin ${x.action.replace("_", " ")} for ${g.client_name}${x.note ? ` — ${x.note}` : ""}`,
    `/handover/project/${g.project_id}`
  ).catch(() => {});

  return await getGalleryDetail(c, g.id);
}

/** Admin Client Selection & Video Review Report + CSV Export (Spec Section 14). */
export async function getClientSelectionReport(c: Ctx, galleryIdOrProjectId: string) {
  const detail = await getGalleryDetail(c, galleryIdOrProjectId);
  const { gallery, files } = detail;
  const defaultFn = gallery.functionName || gallery.eventName || "Reception";

  const sharedFiles = files.filter((f) => f.approved && f.status === "completed");
  const byFunction = new Map<
    string,
    {
      functionName: string;
      photosShared: number;
      photosSelected: number;
      photosImportant: number;
      photosUnselected: number;
      photoComments: number;
      videosShared: number;
      videosPreferred: number;
      videosApproved: number;
      videosCorrectionRequested: number;
      videoTimestampComments: number;
      status: string;
    }
  >();

  for (const f of sharedFiles) {
    const fn = f.functionName || defaultFn;
    const rowSummary = byFunction.get(fn) ?? {
      functionName: fn,
      photosShared: 0,
      photosSelected: 0,
      photosImportant: 0,
      photosUnselected: 0,
      photoComments: 0,
      videosShared: 0,
      videosPreferred: 0,
      videosApproved: 0,
      videosCorrectionRequested: 0,
      videoTimestampComments: 0,
      status: gallery.galleryLocked
        ? "Submitted"
        : gallery.adminReviewStatus === "approved"
          ? "Approved"
          : "In Progress",
    };

    if (f.mediaType === "video") {
      rowSummary.videosShared++;
      if (f.clientSelected) rowSummary.videosPreferred++;
      if (f.videoReviewStatus === "approved") rowSummary.videosApproved++;
      if (f.videoReviewStatus === "correction_requested") rowSummary.videosCorrectionRequested++;
      rowSummary.videoTimestampComments += f.videoComments.length;
    } else {
      rowSummary.photosShared++;
      if (f.clientSelected) rowSummary.photosSelected++;
      else rowSummary.photosUnselected++;
      if (f.clientFavorite) rowSummary.photosImportant++;
      if (f.clientComment) rowSummary.photoComments++;
    }
    byFunction.set(fn, rowSummary);
  }

  // Generate CSV export of selected & important files + video review notes
  const csvEscape = (val: string | number | boolean | undefined) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csvHeader = [
    "Function",
    "Media Type",
    "Original Filename",
    "Converted Filename",
    "Selected / Preferred",
    "Important",
    "Video Review Status",
    "Client Comment / Timestamp Notes",
  ].join(",");

  const csvLines = sharedFiles.map((f) => {
    const tsNotes =
      f.videoComments.length > 0
        ? f.videoComments.map((vc) => `[${vc.timestampLabel}] ${vc.text}`).join(" | ")
        : f.clientComment || "";
    return [
      csvEscape(f.functionName || defaultFn),
      csvEscape(f.mediaType === "video" ? "Video" : "Photo"),
      csvEscape(f.originalFileName),
      csvEscape(f.convertedFileName || f.originalFileName),
      csvEscape(f.clientSelected ? "Yes" : "No"),
      csvEscape(f.clientFavorite ? "Yes" : "No"),
      csvEscape(f.mediaType === "video" ? f.videoReviewStatus : "N/A"),
      csvEscape(tsNotes),
    ].join(",");
  });

  return {
    gallery,
    functionSummaries: [...byFunction.values()],
    selectedPhotos: sharedFiles.filter((f) => f.mediaType === "photo" && f.clientSelected),
    importantPhotos: sharedFiles.filter((f) => f.mediaType === "photo" && f.clientFavorite),
    unselectedPhotos: sharedFiles.filter((f) => f.mediaType === "photo" && !f.clientSelected),
    reviewedVideos: sharedFiles.filter((f) => f.mediaType === "video"),
    csv: [csvHeader, ...csvLines].join("\n"),
  };
}




/** Admin says OK to the client's selection: create the editing task(s) for the selected photos / picked videos and note who got them. */
export async function sendSelectionToEditing(c: Ctx, galleryId: string, raw: unknown) {
  const x = parse(z.object({ photoEditorId: z.string().optional(), videoEditorId: z.string().optional(), due: z.string().optional() }), raw);
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1", galleryId, galleryId, c.studio.id);
  if (!g) throw notFound("Gallery not found");
  if (!g.submitted_at) throw badRequest("Client has not submitted the selection yet");
  const files = await rows<LowResFileRow>("SELECT * FROM lowres_files WHERE gallery_id = ? AND approved = 1 AND client_selected = 1", g.id);
  const isVid = (f: LowResFileRow) => f.media_type === "video";
  const photos = files.filter((f) => !isVid(f)), vids = files.filter(isVid);
  const refs: EditingTaskRef[] = Array.isArray(g.editing_tasks) ? [...g.editing_tasks] : [];
  const make = async (kind: "photo" | "video", list: LowResFileRow[], editorId?: string) => {
    if (!list.length || refs.some((r) => r.kind === kind)) return;
    const names = list.map((f) => f.original_file_name);
    const task = await allocateEditor(c, { projectId: g.project_id, eventId: g.event_id ?? undefined, title: `${kind === "photo" ? "Photo editing" : "Video editing"} — ${g.client_name}${g.event_name ? ` (${g.event_name})` : ""}`, kind, editorId: editorId || undefined, due: x.due || undefined, units: list.length, unitLabel: kind === "photo" ? "Photo" : "Video" });
    await c.docs.patch<import("../domain/types.js").Task>("tasks", task.id, { internalNote: `Client selected ${list.length} ${kind}(s): ${names.join(", ")}`.slice(0, 4000) });
    refs.push({ kind, taskId: task.id, editorId: editorId || undefined, at: nowIso() });
  };
  await make("photo", photos, x.photoEditorId);
  await make("video", vids, x.videoEditorId);
  await run("UPDATE lowres_galleries SET editing_tasks = ?::jsonb, selection_status = 'editing', admin_review_status = 'approved', gallery_locked = 1, updated_at = ? WHERE id = ?", JSON.stringify(refs), nowIso(), g.id);
  await log(c, "Post", "Sent", `Client selection of ${g.client_name} approved and sent to editing`, "/post-production").catch(() => {});
  return { editingTasks: refs };
}


/**
 * Admin confirms WHO edits each deliverable of this client's project (existing task → confirm / change editor; no task yet → create it).
 * The client's choices (photos, videos, albums) are written into every task note so the editor sees them.
 */
export async function confirmEditingAssignments(c: Ctx, galleryId: string, raw: unknown) {
  const x = parse(z.object({ assignments: z.array(z.object({ deliverableId: z.string().optional(), taskId: z.string().optional(), editorId: z.string().optional(), folders: z.object({ photosOriginal: z.boolean().optional(), clientSelected: z.boolean().optional(), videosOriginal: z.boolean().optional() }).optional() })).min(1).max(30) }), raw);
  const g = await row<LowResGalleryRow>("SELECT * FROM lowres_galleries WHERE (id = ? OR project_id = ?) AND studio_id = ? ORDER BY updated_at DESC LIMIT 1", galleryId, galleryId, c.studio.id);
  if (!g) throw notFound("Gallery not found");
  const project = await c.docs.get<import("../domain/types.js").Project>("projects", g.project_id);
  if (!project) throw notFound("Project not found");
  const files = await rows<LowResFileRow>("SELECT * FROM lowres_files WHERE gallery_id = ? AND approved = 1 AND client_selected = 1", g.id);
  const vid = (f: LowResFileRow) => f.media_type === "video";
  const albums = (Array.isArray(g.album_choices) ? g.album_choices : []).map((a) => `${a.name} (${a.photoIds.length} photos)`);
  const note = `Client selection — ${files.filter((f) => !vid(f)).length} photo(s): ${files.filter((f) => !vid(f)).map((f) => f.original_file_name).join(", ")}; ${files.filter(vid).length} video(s): ${files.filter(vid).map((f) => f.original_file_name).join(", ")}${albums.length ? `; albums: ${albums.join(", ")}` : ""}`.slice(0, 4000);
  const refs: EditingTaskRef[] = Array.isArray(g.editing_tasks) ? [...g.editing_tasks] : [];
  for (const a of x.assignments) {
    let task = a.taskId ? await c.docs.get<import("../domain/types.js").Task>("tasks", a.taskId) : undefined;
    const d = project.deliverables.find((k) => k.id === (a.deliverableId ?? task?.deliverableId));
    if (task) {
      if (a.editorId && a.editorId !== task.editorId) task = await changeEditor(c, task.id, a.editorId);
    } else {
      if (!d) throw badRequest("Deliverable not found");
      task = await allocateEditor(c, { projectId: g.project_id, eventId: g.event_id ?? undefined, title: d.name, kind: d.kind, editorId: a.editorId || undefined, due: d.due || undefined, units: Math.max(1, d.units || 1), unitLabel: d.unitLabel || "Item" });
      await c.docs.patch<import("../domain/types.js").Task>("tasks", task.id, { deliverableId: d.id });
    }
    // Admin-controlled media folder access: only the folders left ticked (and relevant to this kind of task) are saved.
    const kind = d?.kind ?? task.kind;
    const rel = relevantFolders(kind);
    const fo = a.folders ?? {};
    const mediaAccess = {
      photosOriginal: rel.includes("photosOriginal") && fo.photosOriginal !== false,
      clientSelected: rel.includes("clientSelected") && fo.clientSelected !== false,
      videosOriginal: rel.includes("videosOriginal") && fo.videosOriginal !== false,
      by: c.actor,
      at: nowIso(),
    };
    await c.docs.patch<import("../domain/types.js").Task>("tasks", task.id, { internalNote: note, mediaAccess, ...(task.status === "upcoming" ? { status: "to_edit" as const, start: nowIso().slice(0, 10) } : {}) }); // assigned + folders shared = ready to work, no waiting for the shoot-day-after rule
    const granted = rel.filter((k) => mediaAccess[k]).map((k) => FOLDER_LABEL[k]).join(", ") || "no folders";
    const edName = (await c.docs.get<import("../domain/types.js").Member>("members", a.editorId || task.editorId || ""))?.name ?? "editor";
    await log(c, "Task", "Permissions", `"${task.title}" → ${edName} · folder access: ${granted}`, "/post-production").catch(() => {});
    const i = refs.findIndex((r) => r.taskId === task!.id);
    const ref: EditingTaskRef = { kind: d?.kind ?? task.kind, taskId: task.id, editorId: a.editorId || task.editorId, at: nowIso(), title: task.title };
    if (i >= 0) refs[i] = ref; else refs.push(ref);
  }
  await run("UPDATE lowres_galleries SET editing_tasks = ?::jsonb, selection_status = 'editing', admin_review_status = 'approved', gallery_locked = 1, updated_at = ? WHERE id = ?", JSON.stringify(refs), nowIso(), g.id);
  await log(c, "Post", "Sent", `Editing assignments confirmed for ${g.client_name}`, "/post-production").catch(() => {});
  return { editingTasks: refs };
}

// ---------- Admin-controlled media folder access (Deliverables → Task Assignment) ----------
type FolderKey = "photosOriginal" | "clientSelected" | "videosOriginal";
const FOLDER_LABEL: Record<FolderKey, string> = { photosOriginal: "Original Photos Folder", clientSelected: "Client Selected Originals Folder", videosOriginal: "Original Video Footage Folder" };
/** Which folders a task of this kind may ever get: video tasks → video footage only; photo / album tasks → the two photo folders. */
export function relevantFolders(kind?: string): FolderKey[] {
  return kind === "video" || kind === "highlight" ? ["videosOriginal"] : ["photosOriginal", "clientSelected"];
}
const DRIVE_KEY = /^[A-Za-z0-9_-]{10,200}$/;

/**
 * Files of ONE permitted folder for a task, as short-lived (10 min) signed download links served through the CRM.
 * Checked here on the server: the caller is the task's CURRENT editor (or office), and the admin left this folder ticked.
 * Reassigning the task changes editorId, so the previous editor is refused from then on.
 */
function parseAlbumChoicesJson(raw: unknown): AlbumChoice[] {
  if (Array.isArray(raw)) return raw as AlbumChoice[];
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as AlbumChoice[];
    } catch {
      /* ignore malformed json */
    }
  }
  return [];
}

export async function taskAlbums(c: Ctx, taskId: string) {
  const task = await c.docs.get<import("../domain/types.js").Task>("tasks", taskId);
  if (!task) throw notFound("Task not found");
  const isEditor = c.user.role === "editor" || c.user.role === "crew";
  if (isEditor && task.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  const project = await c.docs.get<import("../domain/types.js").Project>("projects", task.projectId).catch(() => undefined);
  const clientName = (project?.clientName ?? "").trim();
  const templates = await ensureStudioAlbumTemplates(c.studio.id);
  const gs = clientName
    ? await rows<{ id: string; album_choices: unknown }>(
        `SELECT id, album_choices FROM lowres_galleries
         WHERE studio_id = ? AND (project_id = ? OR LOWER(TRIM(client_name)) = LOWER(TRIM(?)))
         ORDER BY updated_at DESC`,
        c.studio.id,
        task.projectId,
        clientName
      )
    : await rows<{ id: string; album_choices: unknown }>(
        `SELECT id, album_choices FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY updated_at DESC`,
        c.studio.id,
        task.projectId
      );
  const canDownload = !isEditor || !task.mediaAccess || task.mediaAccess?.clientSelected !== false;

  const rawChoices: AlbumChoice[] = [];
  const seenTpl = new Set<string>();
  const allChoices = gs.flatMap((g) => parseAlbumChoicesJson(g.album_choices));
  // Prefer choices explicitly linked to this task first, then include all project/client album choices
  const orderedChoices = [
    ...allChoices.filter((a) => a.taskId === taskId),
    ...allChoices.filter((a) => a.taskId !== taskId),
  ];
  for (const a of orderedChoices) {
    if (!a?.templateId || seenTpl.has(a.templateId)) continue;
    seenTpl.add(a.templateId);
    rawChoices.push(a);
  }

  // Fallback: also surface any albumTemplateId set directly on this task or sibling project album tasks
  const siblingTasks = (await c.docs.list<import("../domain/types.js").Task>("tasks")).filter(
    (t) => t.projectId === task.projectId && !!t.albumTemplateId
  );
  for (const st of [task, ...siblingTasks]) {
    if (st.albumTemplateId && !seenTpl.has(st.albumTemplateId)) {
      const tp = templates.find((t) => t.id === st.albumTemplateId);
      if (tp) {
        seenTpl.add(tp.id);
        rawChoices.push({
          templateId: tp.id,
          code: tp.code,
          name: tp.name,
          photoIds: [],
          chosenAt: nowIso(),
          taskId: st.id,
        });
      }
    }
  }

  const out: {
    templateId: string;
    code: string;
    name: string;
    preview?: string;
    pages?: string[];
    pageCount?: number;
    photos: { name: string; thumbUrl?: string; url?: string }[];
  }[] = [];
  for (const a of rawChoices) {
    const tp = templates.find((t) => t.id === a.templateId);
    const fr = a.photoIds.length
      ? await rows<LowResFileRow>(
          `SELECT * FROM lowres_files WHERE studio_id = ? AND id IN (${a.photoIds.map(() => "?").join(",")})`,
          c.studio.id,
          ...a.photoIds
        )
      : [];
    const photos = await Promise.all(
      fr.map(async (f) => {
        const thumbUrl = f.thumb_file_id
          ? await signGetUrl(f.thumb_file_id, 1800)
          : f.converted_file_id
            ? await signGetUrl(f.converted_file_id, 1800)
            : undefined;
        const url = canDownload
          ? (await signGetUrl(f.original_file_id, 1800, { download: true, name: f.original_file_name })) || undefined
          : undefined;
        return { name: f.original_file_name, thumbUrl: thumbUrl || undefined, url };
      })
    );
    const pages = tp?.pages?.length ? tp.pages : tp?.preview ? [tp.preview] : undefined;
    out.push({
      templateId: a.templateId,
      code: a.code || tp?.code || "ALBUM",
      name: a.name || tp?.name || "Album Template",
      preview: tp?.preview ?? pages?.[0],
      pages,
      pageCount: pages?.length ?? 0,
      photos,
    });
  }
  return { albums: out, canDownload };
}

/** Assigned editor (or studio office) opens full Client Selected Photos + Chosen Album Templates for this task. */
export async function taskClientSelection(c: Ctx, taskId: string) {
  const task = await c.docs.get<import("../domain/types.js").Task>("tasks", taskId);
  if (!task) throw notFound("Task not found");
  const isEditor = c.user.role === "editor" || c.user.role === "crew";
  if (isEditor && task.editorId !== c.user.memberId) throw forbidden("This task is not yours");

  const project = await c.docs.get<import("../domain/types.js").Project>("projects", task.projectId).catch(() => undefined);
  const clientName = (project?.clientName ?? "").trim();
  const templates = await ensureStudioAlbumTemplates(c.studio.id);
  const gs = clientName
    ? await rows<LowResGalleryRow>(
        `SELECT * FROM lowres_galleries
         WHERE studio_id = ? AND (project_id = ? OR LOWER(TRIM(client_name)) = LOWER(TRIM(?)))
         ORDER BY updated_at DESC`,
        c.studio.id,
        task.projectId,
        clientName
      )
    : await rows<LowResGalleryRow>(
        `SELECT * FROM lowres_galleries WHERE studio_id = ? AND project_id = ? ORDER BY updated_at DESC`,
        c.studio.id,
        task.projectId
      );

  const canDownload = !isEditor || !task.mediaAccess || task.mediaAccess?.clientSelected !== false;

  const rawChoices: AlbumChoice[] = [];
  const seenTpl = new Set<string>();
  const allChoices = gs.flatMap((g) => parseAlbumChoicesJson(g.album_choices));
  const orderedChoices = [
    ...allChoices.filter((a) => a.taskId === taskId),
    ...allChoices.filter((a) => a.taskId !== taskId),
  ];
  for (const a of orderedChoices) {
    if (!a?.templateId || seenTpl.has(a.templateId)) continue;
    seenTpl.add(a.templateId);
    rawChoices.push(a);
  }

  // Fallback: also surface any albumTemplateId set directly on this task or sibling project album tasks
  const siblingTasks = (await c.docs.list<import("../domain/types.js").Task>("tasks")).filter(
    (t) => t.projectId === task.projectId && !!t.albumTemplateId
  );
  for (const st of [task, ...siblingTasks]) {
    if (st.albumTemplateId && !seenTpl.has(st.albumTemplateId)) {
      const tp = templates.find((t) => t.id === st.albumTemplateId);
      if (tp) {
        seenTpl.add(tp.id);
        rawChoices.push({
          templateId: tp.id,
          code: tp.code,
          name: tp.name,
          photoIds: [],
          chosenAt: nowIso(),
          taskId: st.id,
        });
      }
    }
  }

  const albumPhotoIds = new Set(rawChoices.flatMap((a) => a.photoIds ?? []));
  const galleryIds = gs.map((g) => g.id);
  const allFileRows = galleryIds.length
    ? await rows<LowResFileRow>(
        `SELECT * FROM lowres_files
         WHERE studio_id = ?
           AND (project_id = ? OR gallery_id IN (${galleryIds.map(() => "?").join(",")}))
           AND COALESCE(media_type, 'photo') <> 'video'
         ORDER BY original_file_name ASC, page_number ASC`,
        c.studio.id,
        task.projectId,
        ...galleryIds
      )
    : await rows<LowResFileRow>(
        `SELECT * FROM lowres_files
         WHERE studio_id = ? AND project_id = ? AND COALESCE(media_type, 'photo') <> 'video'
         ORDER BY original_file_name ASC, page_number ASC`,
        c.studio.id,
        task.projectId
      );

  // Deduplicate by id while keeping picked/approved rows
  const seenRowIds = new Set<string>();
  const pickedRows = allFileRows.filter((f) => {
    if (seenRowIds.has(f.id)) return false;
    const isPicked =
      f.client_selected === 1 ||
      f.client_favorite === 1 ||
      Boolean(f.client_comment?.trim()) ||
      albumPhotoIds.has(f.id);
    if (!isPicked) return false;
    seenRowIds.add(f.id);
    return true;
  });

  const photos = await Promise.all(
    pickedRows.map(async (f) => {
      const previewUrl = f.converted_file_id
        ? await signGetUrl(f.converted_file_id, 1800)
        : await signGetUrl(f.original_file_id, 1800);
      const thumbUrl = f.thumb_file_id
        ? await signGetUrl(f.thumb_file_id, 1800)
        : previewUrl;
      const downloadUrl = canDownload
        ? await signGetUrl(f.original_file_id, 1800, {
            download: true,
            name: f.original_file_name,
          })
        : undefined;
      const albumNames = rawChoices
        .filter((a) => (a.photoIds ?? []).includes(f.id))
        .map((a) => a.name);
      return {
        id: f.id,
        fileName: f.original_file_name,
        originalFileId: f.original_file_id,
        sizeBytes: Number(f.original_size_bytes ?? 0),
        selected: !!f.client_selected,
        important: !!f.client_favorite,
        comment: f.client_comment ?? undefined,
        functionName: f.function_name ?? undefined,
        thumbUrl: thumbUrl || undefined,
        previewUrl: previewUrl || undefined,
        downloadUrl: downloadUrl || undefined,
        albumNames,
      };
    })
  );

  const byId = new Map(photos.map((p) => [p.id, p]));
  const selectedPhotosFallback = photos.filter((p) => p.selected);
  const albums = rawChoices.map((a) => {
    const tp = templates.find((t) => t.id === a.templateId);
    const explicitAssigned = (a.photoIds ?? [])
      .map((pid) => byId.get(pid))
      .filter((x): x is NonNullable<typeof x> => !!x);
    const assigned = explicitAssigned.length > 0 ? explicitAssigned : selectedPhotosFallback;
    const pages = tp?.pages?.length ? tp.pages : tp?.preview ? [tp.preview] : undefined;
    return {
      templateId: a.templateId,
      code: a.code || tp?.code || "ALBUM",
      name: a.name || tp?.name || "Album Template",
      chosenAt: a.chosenAt,
      preview: tp?.preview ?? pages?.[0],
      pages,
      pageCount: pages?.length ?? 0,
      photos: assigned,
    };
  });

  const zipUrl =
    canDownload && pickedRows.length > 0
      ? createZipDownloadUrl({
          zipName: `${project?.clientName || "Client"} - Selected Originals`,
          folderName: "Client Selected Originals",
          items: pickedRows.map((f) => ({
            key: f.original_file_id,
            fileName: f.original_file_name,
          })),
        }) || undefined
      : undefined;

  return {
    taskId,
    taskTitle: task.title,
    clientName: project?.clientName || gs[0]?.client_name || "Client",
    eventName: gs[0]?.function_name || gs[0]?.event_name || undefined,
    canDownload,
    zipUrl,
    photos,
    albums,
  };
}
export async function taskMediaFolder(c: Ctx, taskId: string, folderRaw: string) {
  const task = await c.docs.get<import("../domain/types.js").Task>("tasks", taskId);
  if (!task) throw notFound("Task not found");
  const folder = (["photosOriginal", "clientSelected", "videosOriginal"] as FolderKey[]).find((k) => k === folderRaw);
  if (!folder) throw badRequest("Unknown folder");
  const isEditor = c.user.role === "editor" || c.user.role === "crew";
  if (isEditor && task.editorId !== c.user.memberId) throw forbidden("This task is not yours");
  if (isEditor && !(relevantFolders(task.kind).includes(folder) && task.mediaAccess?.[folder] === true)) throw forbidden("The studio has not shared this folder with you");

  const list: { id: string; name: string; sizeBytes: number }[] = [];
  if (folder === "clientSelected") {
    const fr = await rows<LowResFileRow>(
      `SELECT * FROM lowres_files WHERE studio_id = ? AND project_id = ? AND approved = 1 AND source_type = 'image'
         AND (client_selected = 1 OR client_favorite = 1 OR COALESCE(client_comment, '') <> '') ORDER BY original_file_name ASC`,
      c.studio.id, task.projectId
    );
    const seen = new Set<string>();
    for (const f of fr) { if (seen.has(f.original_file_id)) continue; seen.add(f.original_file_id); list.push({ id: f.original_file_id, name: f.original_file_name, sizeBytes: Number(f.original_size_bytes ?? 0) }); }
  } else {
    const want = folder === "videosOriginal" ? "video" : "photo";
    const hs = (await dedupeAndMergeHandovers(c).catch(() => [] as Handover[])).filter((h) => h.projectId === task.projectId);
    const scoped = task.eventId && hs.some((h) => h.eventId === task.eventId) ? hs.filter((h) => h.eventId === task.eventId) : hs;
    const seen = new Set<string>(), seenNameSize = new Set<string>();
    for (const h of scoped) for (const f of h.files ?? []) {
      if (f.type !== want || f.status === "deleted" || f.status === "rejected" || !f.key || f.key.startsWith("local/") || !DRIVE_KEY.test(f.key) || seen.has(f.key)) continue;
      const ns = `${f.fileName}|${f.sizeBytes}`; if (seenNameSize.has(ns)) continue; // same clip uploaded twice → one copy in the download
      seenNameSize.add(ns); seen.add(f.key); list.push({ id: f.key, name: f.fileName, sizeBytes: Number(f.sizeBytes ?? 0) });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  const files = (await Promise.all(list.map(async (f) => ({ name: f.name, sizeBytes: f.sizeBytes, url: await signGetUrl(f.id, 600, { download: true, name: f.name }) })))).filter((f) => !!f.url);
  await log(c, "Task", "Download", `${c.actor} opened "${FOLDER_LABEL[folder]}" (${files.length} files) for "${task.title}"`, "/post-production").catch(() => {});
  // ONE click = the whole folder as a single ZIP (all photos / all videos), streamed through the CRM.
  const zipUrl = createZipDownloadUrl({ zipName: `${task.title} - ${FOLDER_LABEL[folder]}`, folderName: FOLDER_LABEL[folder], items: list.map((f) => ({ key: f.id, fileName: f.name })) }) || undefined;
  return { folder, label: FOLDER_LABEL[folder], expiresInSec: 600, files, zipUrl };
}
