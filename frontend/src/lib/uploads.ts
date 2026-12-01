// Real photo/video upload to the studio's Google Drive: ask the API for a Drive "resumable upload" address → send the file straight
// to Google Drive in 8 MB pieces (with retries) → tell the API it finished. File bytes never pass through our server.
// Needs GOOGLE_* set in backend/.env — see .env.example.
import { api, apiFetch, API_BASE, getToken } from "./api";

export type UploadProgress = { done: number; total: number; fileName: string };

const CHUNK = 8 * 1024 * 1024; // must be a multiple of 256 KB
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Server-side chunk proxy fallback when browser CORS or an extension blocks direct Google Drive PUT responses. */
function proxyDriveRequest(uploadUrl: string, body: Blob | null, contentRange: string, onBytes?: (loaded: number) => void) {
  return new Promise<{ status: number; range: string | null; text: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `${API_BASE}/handovers/footage/chunk`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Upload-Url", uploadUrl);
    xhr.setRequestHeader("X-Content-Range", contentRange);
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    if (onBytes) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onBytes(e.loaded); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { status: number; range: string | null; text: string };
          if (typeof parsed.status === "number") {
            resolve(parsed);
            return;
          }
        } catch {
          // fall through
        }
      }
      reject(new Error("network"));
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("network"));
    xhr.send(body);
  });
}

/** One request to the Drive upload address; uses the backend chunk proxy first so browser CORS / Range header blocks never happen, with direct XHR fallback. */
async function driveRequest(uploadUrl: string, body: Blob | null, contentRange: string, onBytes?: (loaded: number) => void) {
  try {
    return await proxyDriveRequest(uploadUrl, body, contentRange, onBytes);
  } catch {
    return await new Promise<{ status: number; range: string | null; text: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("Content-Range", contentRange);
      if (onBytes) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onBytes(e.loaded); };
      xhr.onload = () => resolve({ status: xhr.status, range: xhr.getResponseHeader("Range"), text: xhr.responseText });
      xhr.onerror = () => reject(new Error("network"));
      xhr.ontimeout = () => reject(new Error("network"));
      xhr.send(body);
    });
  }
}
/** How many bytes Drive already has (asks it directly, so a dropped connection can resume instead of restarting). */
async function confirmedBytes(uploadUrl: string, total: number) {
  const r = await driveRequest(uploadUrl, null, `bytes */${total}`);
  if (r.status === 200 || r.status === 201) return { done: true as const, text: r.text };
  const m = /bytes=0-(\d+)/.exec(r.range ?? "");
  return { done: false as const, offset: m ? Number(m[1]) + 1 : 0 };
}
/** Resumable chunked upload straight to Google Drive. Returns the new Drive file id. Retries each chunk with backoff. */
async function putToDrive(uploadUrl: string, file: File, onPct?: (pct: number) => void): Promise<string> {
  const total = file.size;
  let offset = 0;
  let fails = 0;
  while (true) {
    const end = Math.min(offset + CHUNK, total);
    try {
      const r = await driveRequest(uploadUrl, file.slice(offset, end), `bytes ${offset}-${end - 1}/${total}`, (loaded) => onPct?.(Math.min(99, Math.round(((offset + loaded) / total) * 100))));
      if (r.status === 200 || r.status === 201) { onPct?.(100); return (JSON.parse(r.text) as { id: string }).id; }
      if (r.status === 308) { const m = /bytes=0-(\d+)/.exec(r.range ?? ""); offset = m ? Number(m[1]) + 1 : end; fails = 0; continue; }
      if (r.status === 404 || r.status === 410) throw new Error(`Upload session expired for ${file.name} — please upload it again`);
      throw new Error("retry");
    } catch (e) {
      if (e instanceof Error && /expired/.test(e.message)) throw e;
      if (++fails > 5) throw new Error(`Upload failed for ${file.name} — check your internet and try again`);
      await sleep(Math.min(1000 * 2 ** fails, 15000));
      try {
        const c = await confirmedBytes(uploadUrl, total);
        if (c.done) { onPct?.(100); return (JSON.parse(c.text) as { id: string }).id; }
        offset = c.offset;
      } catch { /* still offline — loop retries */ }
    }
  }
}

export interface HandoverViewFile {
  key: string;
  thumbKey?: string;
  fileName: string;
  type: "photo" | "video" | "screenshot";
  sizeBytes?: number;
  durationSec?: number;
  uploadedAt?: string;
  uploadedBy?: string;
  status?: "active" | "approved" | "rejected" | "deleted";
  rejectedReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  batchNumber?: number;
  uploadReason?: string;
  sessionFolderUrl?: string;
  url?: string;
  downloadUrl?: string;
  driveUrl?: string;
}

export interface HandoverViewScreenshot {
  id: string;
  key: string;
  fileName: string;
  sizeBytes?: number;
  declaredFiles?: number;
  declaredGb?: number;
  note?: string;
  uploadedAt: string;
  uploadedBy?: string;
  status?: "pending" | "approved" | "rejected";
  rejectedReason?: string;
  url?: string;
  downloadUrl?: string;
  driveUrl?: string;
}

export interface HandoverFileLookupHints {
  projectId?: string;
  eventId?: string;
  memberId?: string;
  memberName?: string;
  clientName?: string;
  eventName?: string;
  eventDate?: string;
  fileKeys?: string[];
}

/** Admin & Crew media viewer: fresh signed URLs for every file under one handover, plus downloadUrl and driveUrl. */
export async function getHandoverFileUrls(
  handoverId: string,
  light = false,
  page?: { offset: number; limit: number },
  hints?: HandoverFileLookupHints
) {
  const q = new URLSearchParams();
  if (light) q.set("light", "1");
  if (page) {
    q.set("view", "1");
    q.set("offset", String(page.offset));
    q.set("limit", String(page.limit));
  }
  if (hints?.projectId) q.set("projectId", hints.projectId);
  if (hints?.eventId) q.set("eventId", hints.eventId);
  if (hints?.memberId) q.set("memberId", hints.memberId);
  if (hints?.memberName) q.set("memberName", hints.memberName);
  if (hints?.clientName) q.set("clientName", hints.clientName);
  if (hints?.eventName) q.set("eventName", hints.eventName);
  if (hints?.eventDate) q.set("eventDate", hints.eventDate);
  if (hints?.fileKeys?.length) q.set("fileKeys", hints.fileKeys.slice(0, 100).join(","));
  const qs = q.toString();
  return await apiFetch<{
    total: number;
    files: HandoverViewFile[];
    proof?: { key?: string; name: string; url: string; downloadUrl?: string; driveUrl?: string };
    screenshots?: HandoverViewScreenshot[];
    driveFolderUrl?: string;
    uploadSessions?: import("./types").HandoverUploadSession[];
    handover?: import("./types").Handover;
  }>(`/handovers/${handoverId}/files${qs ? `?${qs}` : ""}`);
}

export async function getHandoverFolderZipUrl(
  handoverId: string,
  opts: {
    category: "photo" | "video" | "screenshot" | "all";
    batch?: "all" | number;
    projectId?: string;
    eventId?: string;
    memberId?: string;
    memberName?: string;
    clientName?: string;
    eventName?: string;
    eventDate?: string;
  }
) {
  await api.ensureAdminSession();
  return await apiFetch<{ url: string; folderName: string; zipName: string; count: number }>(
    `/handovers/${handoverId}/zip-url`,
    {
      method: "POST",
      body: JSON.stringify(opts),
    }
  );
}

export async function updateHandoverSessionReasonApi(handoverId: string, sessionNumber: number, reason: string) {
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/sessions/${sessionNumber}`, {
    method: "PUT",
    body: JSON.stringify({ reason }),
  });
}

export async function lockHandoverApi(handoverId: string) {
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/lock`, { method: "POST" });
}

export async function unlockHandoverApi(handoverId: string, note?: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/unlock`, {
    method: "POST",
    body: JSON.stringify({ note }),
  });
}

export async function grantHandoverAttemptsApi(handoverId: string, category: "photo" | "video", additionalAttempts = 1, note?: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/grant-attempts`, {
    method: "POST",
    body: JSON.stringify({ category, additionalAttempts, note }),
  });
}

export async function requestHandoverPermissionApi(
  handoverId: string,
  category: "photo" | "video" | "unlock",
  reason: string,
  meta?: { projectId?: string; eventId?: string; memberId?: string }
) {
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/request-permission`, {
    method: "POST",
    body: JSON.stringify({ category, reason, ...meta }),
  });
}

export async function switchStudioPlanApi(planId: "studio" | "pro" | "business" | "trial") {
  return await apiFetch<{ planId: string; started: string; ends: string; storageLimitMb?: number }>("/billing/switch-plan", {
    method: "POST",
    body: JSON.stringify({ planId }),
  });
}

export async function reviewHandoverCategoryApi(
  handoverId: string,
  category: "photo" | "video" | "screenshot" | "all",
  decision: "approved" | "rejected",
  reason?: string
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/review-category`, {
    method: "POST",
    body: JSON.stringify({ category, decision, reason }),
  });
}

export async function rejectHandoverFileApi(handoverId: string, fileKey: string, reason: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<import("./types").Handover>(`/handovers/${handoverId}/files/reject`, {
    method: "POST",
    body: JSON.stringify({ fileKey, reason }),
  });
}

export async function deleteHandoverFileApi(handoverId: string, fileKey: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ handover: import("./types").Handover; deletedKey: string; fileName: string }>(
    `/handovers/${handoverId}/files/${encodeURIComponent(fileKey)}`,
    { method: "DELETE" }
  );
}

export async function linkHandoverToPostApi(handoverId: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ handover: import("./types").Handover; linkedTasks: number }>(
    `/handovers/${handoverId}/link-post`,
    { method: "POST" }
  );
}

export async function getStorageUsage() {
  return await apiFetch<{ usedBytes: number; limitBytes: number; pct: number }>("/storage/usage");
}

/** R10: fetch one past version's real page/video URLs (freshly signed) for the side-by-side compare view. */
export async function getTaskVersion(taskId: string, v: number) {
  return await apiFetch<{ v: number; at: string; link?: string; unitUrls?: string[]; videoUrl?: string; videoUrls?: string[]; pdfUrl?: string }>(`/tasks/${taskId}/versions/${v}`);
}

/** F10: editor/designer uploads one real album-page image for a given unit (page number). Returns the updated task. */
export async function uploadTaskUnitPhoto(taskId: string, unit: number, file: File, onProgress?: (pct: number) => void) {
  const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(`/tasks/${taskId}/units/${unit}/photo/presign`, {
    method: "POST", body: JSON.stringify({ fileName: file.name, contentType: file.type || "image/jpeg" }),
  });
  const driveId = await putToDrive(uploadUrl, file, onProgress);
  return await apiFetch(`/tasks/${taskId}/units/${unit}/photo/confirm`, { method: "POST", body: JSON.stringify({ key, sizeBytes: file.size, driveId }) });
}

/** Editor uploads the finished album as one PDF. */
export async function uploadTaskPdf(taskId: string, file: File, onProgress?: (pct: number) => void) {
  const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(`/tasks/${taskId}/pdf/presign`, {
    method: "POST", body: JSON.stringify({ fileName: file.name, contentType: "application/pdf" }),
  });
  const driveId = await putToDrive(uploadUrl, file, onProgress);
  return await apiFetch(`/tasks/${taskId}/pdf/confirm`, { method: "POST", body: JSON.stringify({ key, sizeBytes: file.size, driveId }) });
}
export interface TaskAlbumDto {
  templateId: string;
  code: string;
  name: string;
  preview?: string;
  pages?: string[];
  pageCount?: number;
  photos: { name: string; thumbUrl?: string; url?: string }[];
}
/** Albums the client chose for this task (template + the photos in it). */
export async function taskAlbumsApi(taskId: string, memberId?: string) {
  if (!getToken() && memberId) {
    await api.crewQuick(memberId).catch(() => {});
  }
  try {
    return await apiFetch<{ albums: TaskAlbumDto[]; canDownload: boolean }>(`/tasks/${encodeURIComponent(taskId)}/albums`);
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if ((status === 401 || status === 403) && memberId) {
      await api.crewQuick(memberId).catch(() => {});
      return await apiFetch<{ albums: TaskAlbumDto[]; canDownload: boolean }>(`/tasks/${encodeURIComponent(taskId)}/albums`);
    }
    throw err;
  }
}

export interface TaskClientSelectionPhotoDto {
  id: string;
  fileName: string;
  originalFileId: string;
  sizeBytes: number;
  selected: boolean;
  important: boolean;
  comment?: string;
  functionName?: string;
  thumbUrl?: string;
  previewUrl?: string;
  downloadUrl?: string;
  albumNames: string[];
}

export interface TaskClientSelectionDto {
  taskId: string;
  taskTitle: string;
  clientName: string;
  eventName?: string;
  canDownload: boolean;
  zipUrl?: string;
  photos: TaskClientSelectionPhotoDto[];
  albums: {
    templateId: string;
    code: string;
    name: string;
    chosenAt?: string;
    preview?: string;
    pages?: string[];
    pageCount?: number;
    photos: TaskClientSelectionPhotoDto[];
  }[];
}

export async function taskClientSelectionApi(taskId: string, memberId?: string) {
  if (!getToken() && memberId) {
    await api.crewQuick(memberId).catch(() => {});
  }
  try {
    return await apiFetch<TaskClientSelectionDto>(
      `/tasks/${encodeURIComponent(taskId)}/client-selection`
    );
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if ((status === 401 || status === 403) && memberId) {
      await api.crewQuick(memberId).catch(() => {});
      return await apiFetch<TaskClientSelectionDto>(
        `/tasks/${encodeURIComponent(taskId)}/client-selection`
      );
    }
    throw err;
  }
}

/** Fetches the stored Album Template PDF with Bearer auth and opens it cleanly in a new browser tab. */
export async function openAlbumTemplatePdf(templateId: string, memberId?: string): Promise<boolean> {
  if (!getToken() && memberId) {
    await api.crewQuick(memberId).catch(() => {});
  }
  const doFetch = async () => {
    const token = getToken();
    return await fetch(`${API_BASE}/album-templates/${encodeURIComponent(templateId)}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };
  let res = await doFetch();
  if ((res.status === 401 || res.status === 403) && memberId) {
    await api.crewQuick(memberId).catch(() => {});
    res = await doFetch();
  }
  if (!res.ok) return false;
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return true;
}
export interface TaskEditedFile { label: string; type: "pdf" | "video" | "image"; driveUrl?: string; viewUrl?: string; downloadUrl?: string }
/** Admin: create the client review link without sending a WhatsApp message (copy & share it yourself). */
export async function createReviewLinkApi(taskId: string) { return await apiFetch<{ link: string }>(`/tasks/${taskId}/review-link`, { method: "POST" }); }
/** Admin: what the editor delivered with open-in-Drive / open-in-gallery links. */
export async function taskEditedApi(taskId: string) { return await apiFetch<{ taskId: string; title: string; kind: string; outputLink?: string; files: TaskEditedFile[] }>(`/tasks/${taskId}/edited`); }

/** F11: editor uploads the real review video for a task. Returns the updated task. */
export async function uploadTaskVideo(taskId: string, file: File, onProgress?: (pct: number) => void, part = 1) {
  const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(`/tasks/${taskId}/video/presign`, {
    method: "POST", body: JSON.stringify({ fileName: file.name, contentType: file.type || "video/mp4", part }),
  });
  const driveId = await putToDrive(uploadUrl, file, onProgress);
  return await apiFetch(`/tasks/${taskId}/video/confirm`, { method: "POST", body: JSON.stringify({ key, sizeBytes: file.size, driveId, part }) });
}

/** Crew "Uploaded in app" mode: photos AND videos go straight to the studio's Google Drive (Photos / Photo by <name>, Video / Video by <name>). Returns the Drive file id (key) and the small preview id (photos only). */
export async function uploadFootagePhoto(projectId: string, eventId: string, file: File, onBytes?: (pct: number) => void, memberId?: string, sessionNumber?: number) {
  const contentType = file.type || (/\.(mp4|mov|mxf|avi|mkv|m4v)$/i.test(file.name) ? "video/mp4" : "image/jpeg");
  let presigned: { uploadUrl: string; key: string };
  try {
    presigned = await apiFetch<{ uploadUrl: string; key: string }>("/handovers/footage/presign", {
      method: "POST", body: JSON.stringify({ projectId, eventId, fileName: file.name, contentType, memberId, sessionNumber }),
    });
  } catch (err: any) {
    const status = err?.status;
    if (status === 401 || status === 403 || !getToken()) {
      await api.crewQuick(memberId || "m_karthik");
      presigned = await apiFetch<{ uploadUrl: string; key: string }>("/handovers/footage/presign", {
        method: "POST", body: JSON.stringify({ projectId, eventId, fileName: file.name, contentType, memberId, sessionNumber }),
      });
    } else {
      throw err;
    }
  }
  const { uploadUrl, key } = presigned;
  let driveId: string | undefined;
  try {
    driveId = await putToDrive(uploadUrl, file, onBytes);
  } catch (err) {
    const recovered = await apiFetch<{ key: string; thumbKey?: string }>("/handovers/footage/confirm", {
      method: "POST",
      body: JSON.stringify({ key, sizeBytes: file.size, contentType }),
    }).catch(() => null);
    if (recovered?.key) {
      onBytes?.(100);
      return { key: recovered.key, thumbKey: recovered.thumbKey };
    }
    throw err;
  }
  const done = await apiFetch<{ key: string; thumbKey?: string }>("/handovers/footage/confirm", { method: "POST", body: JSON.stringify({ key, sizeBytes: file.size, contentType, driveId }) });
  return { key: done.key, thumbKey: done.thumbKey };
}

export async function uploadFootagePhotos(projectId: string, eventId: string, files: File[], onProgress?: (p: UploadProgress) => void) {
  const out: { key: string; thumbKey?: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    onProgress?.({ done: i, total: files.length, fileName: files[i].name });
    out.push(await uploadFootagePhoto(projectId, eventId, files[i], (pct) => onProgress?.({ done: i, total: files.length, fileName: `${files[i].name} (${pct}%)` })));
  }
  onProgress?.({ done: files.length, total: files.length, fileName: "" });
  return out;
}

/** F5: the folder-properties screenshot goes to the member's own Drive folder (…/<event>/Verification). Returns the Drive file id. */
export async function uploadProof(projectId: string, eventId: string, file: File, onPct?: (pct: number) => void, memberId?: string) {
  const contentType = file.type || "image/png";
  const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>("/handovers/proof/presign", {
    method: "POST", body: JSON.stringify({ projectId, eventId, fileName: file.name, contentType, memberId }),
  });
  const driveId = await putToDrive(uploadUrl, file, onPct);
  const done = await apiFetch<{ key: string }>("/handovers/proof/confirm", { method: "POST", body: JSON.stringify({ key, sizeBytes: file.size, contentType, driveId }) });
  return done.key;
}

// ───────────────────────── Crew batch uploader (F2/F4): many files, live numbers, resume, retry ─────────────────────────
export type BatchKind = "photo" | "video";
export type ItemState = "queued" | "uploading" | "done" | "failed";
export interface BatchItem { id: string; file: File; kind: BatchKind; state: ItemState; pct: number; error?: string; key?: string }
export interface BatchSnapshot {
  total: number; done: number; failed: number; uploading: number; queued: number;
  bytesTotal: number; bytesDone: number; pct: number;
  speed: number;          // bytes / second, smoothed over the last few seconds
  etaSec: number | null;  // null while the speed is still unknown
  waitingForNetwork: boolean;
  current: { name: string; pct: number }[];
  failedItems: { id: string; name: string; error: string }[];
}
export const kindOf = (f: File): BatchKind | null =>
  f.type.startsWith("video/") || /\.(mp4|mov|mxf|avi|mkv|m4v|mts|r3d|braw)$/i.test(f.name) ? "video"
  : f.type.startsWith("image/") || /\.(jpe?g|png|heic|tiff?|cr2|cr3|nef|arw|raf|orf|dng|rw2|webp)$/i.test(f.name) ? "photo" : null;
export const fileSig = (f: { name: string; size?: number; sizeBytes?: number }) => `${f.name}::${f.size ?? f.sizeBytes ?? 0}`;

/** Runs the uploads 3 at a time. Every file keeps its own state, so a failed one can be retried without touching the rest. */
export class UploadBatch {
  items: BatchItem[] = [];
  private samples: { t: number; b: number }[] = [];
  private running = false;
  private waiting = false;
  private simulate = false;
  constructor(private projectId: string, private eventId: string, private onUpdate: (s: BatchSnapshot) => void, private concurrency = 3, forceSimulate = false, private memberId?: string, private sessionNumber?: number) { this.simulate = forceSimulate; }

  add(files: { file: File; kind: BatchKind }[]) {
    for (const f of files) this.items.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, file: f.file, kind: f.kind, state: "queued", pct: 0 });
    this.emit();
  }
  snapshot(): BatchSnapshot {
    const it = this.items;
    const bytesTotal = it.reduce((a, x) => a + x.file.size, 0);
    const bytesDone = it.reduce((a, x) => a + (x.state === "done" ? x.file.size : x.state === "uploading" ? x.file.size * x.pct / 100 : 0), 0);
    const now = Date.now();
    this.samples = this.samples.filter((s) => now - s.t < 8000);
    const first = this.samples[0];
    const speed = first && now - first.t > 1000 ? Math.max(0, (bytesDone - first.b) / ((now - first.t) / 1000)) : 0;
    const remaining = bytesTotal - bytesDone;
    return {
      total: it.length, done: it.filter((x) => x.state === "done").length, failed: it.filter((x) => x.state === "failed").length,
      uploading: it.filter((x) => x.state === "uploading").length, queued: it.filter((x) => x.state === "queued").length,
      bytesTotal, bytesDone, pct: bytesTotal ? Math.min(100, Math.floor(bytesDone / bytesTotal * 100)) : 0,
      speed, etaSec: speed > 50_000 && remaining > 0 ? Math.round(remaining / speed) : null, waitingForNetwork: this.waiting,
      current: it.filter((x) => x.state === "uploading").map((x) => ({ name: x.file.name, pct: x.pct })),
      failedItems: it.filter((x) => x.state === "failed").map((x) => ({ id: x.id, name: x.file.name, error: x.error ?? "Upload failed" })),
    };
  }
  private emit() { this.samples.push({ t: Date.now(), b: this.snapshot().bytesDone }); this.onUpdate(this.snapshot()); }

  /** Start (or continue) — resolves when nothing is queued any more (done or failed). */
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      await Promise.all(Array.from({ length: this.concurrency }, () => this.worker()));
    } finally { this.running = false; this.emit(); }
  }
  /** Put every failed file back in the queue and go again. */
  async retryFailed() {
    for (const x of this.items) if (x.state === "failed") { x.state = "queued"; x.pct = 0; x.error = undefined; }
    this.emit();
    await this.run();
  }
  private async worker() {
    while (true) {
      const next = this.items.find((x) => x.state === "queued");
      if (!next) return;
      next.state = "uploading"; next.pct = 0;
      this.emit();
      await this.waitOnline();
      try {
        if (this.simulate) await this.fake(next);
        else {
          const r = await uploadFootagePhoto(this.projectId, this.eventId, next.file, (pct) => { next.pct = pct; this.emit(); }, this.memberId, this.sessionNumber);
          next.key = r.key;
        }
        next.state = "done"; next.pct = 100;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Upload failed";
        if (/not set up yet|storage isn.t set up/i.test(msg) && !this.simulate) { this.simulate = true; next.state = "queued"; this.emit(); continue; } // no Drive on this server: demo mode
        next.state = "failed"; next.error = msg;
      }
      this.emit();
    }
  }
  private async waitOnline() {
    if (typeof navigator === "undefined" || navigator.onLine) return;
    this.waiting = true; this.emit();
    await new Promise<void>((res) => { const f = () => { window.removeEventListener("online", f); res(); }; window.addEventListener("online", f); });
    this.waiting = false;
  }
  /** Demo mode (not signed in / no Drive configured): shows the same progress without sending anything. */
  private async fake(x: BatchItem) {
    const steps = 8;
    for (let i = 1; i <= steps; i++) { await sleep(60 + Math.min(240, x.file.size / 4_000_000)); x.pct = Math.round(i / steps * 100); this.emit(); }
    x.key = `local/${this.projectId}/${this.eventId}/${x.file.name}`;
  }
  get isSimulated() { return this.simulate; }
}

// ───────────────────────── Studio SOP Tools: Function-wise Low-Resolution Photo & Video Conversion & Client Gallery API ─────────────────────────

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

export interface VideoTimestampComment {
  id: string;
  timestampSec: number;
  timestampLabel: string;
  text: string;
  author?: string;
  createdAt: string;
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
  verificationStatus?: "pending" | "verified" | "reupload_requested";
  verifiedBy?: string;
  verifiedAt?: string;
  backupConfirmed?: boolean;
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
  videoStatus?: "idle" | "scanning" | "converting" | "completed" | "partial" | "failed";
  videoTotalFiles?: number;
  videoConvertedFiles?: number;
  videoFailedFiles?: number;
  videoSkippedFiles?: number;
  videoRemainingFiles?: number;
  videoProgressPct?: number;
  videoLastError?: string;
  videoSettings?: VideoConversionSettings;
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
  albumChoices?: AlbumChoiceDto[];
  editingTasks?: { kind: string; taskId: string; editorId?: string; at: string; title?: string }[];
  selectionStatus?: string;
  shareSource?: "lowres" | "original";
  sharePhotos?: boolean;
  shareVideos?: boolean;
  clientAccessStatus: string;
  galleryLocked?: boolean;
  submittedAt?: string;
  adminReviewStatus?: "pending" | "approved" | "changes_requested";
  selectionAttemptsUsed?: number;
  selectionMaxAttempts?: number;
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
  mediaType?: "photo" | "video";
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
  videoReviewStatus?: "pending" | "approved" | "correction_requested";
  videoComments?: VideoTimestampComment[];
  sharedBy?: string;
  sharedAt?: string;
  convertedAt?: string;
  previewUrl?: string;
  thumbUrl?: string;
  downloadUrl?: string;
  originalUrl?: string;
  originalDownloadUrl?: string;
}

export async function listLowResGalleriesApi(projectId?: string) {
  await api.ensureAdminSession().catch(() => false);
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
  return await apiFetch<LowResGalleryDto[]>(`/lowres/galleries${qs}`);
}

export async function getLowResGalleryDetailApi(idOrProjectId: string, functionId?: string) {
  await api.ensureAdminSession().catch(() => false);
  const qs = functionId ? `?functionId=${encodeURIComponent(functionId)}` : "";
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(
    `/lowres/galleries/${encodeURIComponent(idOrProjectId)}${qs}`
  );
}

export async function startLowResConversionApi(input: {
  projectId: string;
  eventId?: string;
  functionId?: string;
  functionName?: string;
  handoverId?: string;
  folderIdOrUrl?: string;
  clientName?: string;
  projectName?: string;
  eventName?: string;
  eventDate?: string;
  memberName?: string;
  fileKeys?: string[];
  selectedOnly?: boolean;
  useFunctionFolders?: boolean;
  settings?: Partial<LowResSettings>;
  waitForCompletion?: boolean;
}) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>("/lowres/convert", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function startLowResVideoConversionApi(input: {
  projectId: string;
  eventId?: string;
  functionId?: string;
  functionName?: string;
  handoverId?: string;
  folderIdOrUrl?: string;
  clientName?: string;
  projectName?: string;
  eventName?: string;
  eventDate?: string;
  memberName?: string;
  fileKeys?: string[];
  selectedOnly?: boolean;
  videoSettings?: Partial<VideoConversionSettings>;
  waitForCompletion?: boolean;
}) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>("/lowres/convert-videos", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function retryFailedLowResConversionsApi(
  galleryId: string,
  waitForCompletion = false,
  opts?: { mediaType?: "photo" | "video"; fileId?: string }
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(
    `/lowres/galleries/${encodeURIComponent(galleryId)}/retry-failed`,
    {
      method: "POST",
      body: JSON.stringify({ waitForCompletion, ...opts }),
    }
  );
}

export async function verifyLowResDriveLinkApi(
  galleryId: string,
  folder: "lowres" | "original" | "photos_original" | "photos_lowres" | "videos_original" | "videos_lowres" = "lowres"
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ folderId: string; folderName: string; url: string }>(
    `/lowres/galleries/${encodeURIComponent(galleryId)}/drive-link?folder=${folder}`
  );
}

export async function getFunctionDriveFolderLinksApi(
  projectId: string,
  functionName: string,
  clientName?: string
) {
  await api.ensureAdminSession().catch(() => false);
  const qs = new URLSearchParams({ functionName });
  if (clientName) qs.set("clientName", clientName);
  return await apiFetch<{
    projectFolderId: string;
    projectFolderUrl: string;
    functionFolderId: string;
    functionFolderUrl: string;
    photosFolderId: string;
    photosFolderUrl: string;
    photosOriginalFolderId: string;
    photosOriginalFolderUrl: string;
    photosLowResFolderId: string;
    photosLowResFolderUrl: string;
    videosFolderId: string;
    videosFolderUrl: string;
    videosOriginalFolderId: string;
    videosOriginalFolderUrl: string;
    videosLowResFolderId: string;
    videosLowResFolderUrl: string;
  }>(`/lowres/function-folders/${encodeURIComponent(projectId)}?${qs.toString()}`);
}

export async function updateLowResVerificationBackupApi(
  galleryIdOrProjectId: string,
  payload: {
    verificationStatus?: "pending" | "verified" | "reupload_requested";
    backupConfirmed?: boolean;
    reason?: string;
    clientName?: string;
    functionName?: string;
  }
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(
    `/lowres/galleries/${encodeURIComponent(galleryIdOrProjectId)}/verify-backup`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateLowResApprovalApi(galleryId: string, fileIds: string[], approved: boolean) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(
    `/lowres/galleries/${encodeURIComponent(galleryId)}/approval`,
    {
      method: "POST",
      body: JSON.stringify({ fileIds, approved }),
    }
  );
}

export async function adminManageClientSelectionApi(
  galleryIdOrProjectId: string,
  payload: {
    action: "unlock" | "lock" | "approve_selection" | "request_changes" | "set_status" | "grant_attempt";
    note?: string;
    additionalAttempts?: number;
    status?: "waiting" | "choosing" | "client_selected" | "admin_ok" | "editing";
  }
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(
    `/lowres/galleries/${encodeURIComponent(galleryIdOrProjectId)}/client-selection-action`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function getClientSelectionReportApi(galleryIdOrProjectId: string) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{
    gallery: LowResGalleryDto;
    functionSummaries: {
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
    }[];
    selectedPhotos: LowResFileDto[];
    importantPhotos: LowResFileDto[];
    unselectedPhotos: LowResFileDto[];
    reviewedVideos: LowResFileDto[];
    csv: string;
  }>(`/lowres/galleries/${encodeURIComponent(galleryIdOrProjectId)}/report`);
}

export async function sendGalleryToClientApi(
  galleryId: string,
  config: {
    galleryEnabled: boolean;
    galleryExpiry?: string | null;
    password?: string | null;
    allowDownload: boolean;
    allowSelection: boolean;
    selectionLimit?: number | null;
    videoSelectionLimit?: number | null;
    shareAlbums?: boolean;
    shareSource?: "lowres" | "original";
    sharePhotos?: boolean;
    shareVideos?: boolean;
    approvedFileIds?: string[];
    regenerateToken?: boolean;
    sendWhatsAppNow?: boolean;
  }
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{
    gallery: LowResGalleryDto;
    files: LowResFileDto[];
    link: string;
    whatsappText: string;
    clientPhone?: string;
  }>(`/lowres/galleries/${encodeURIComponent(galleryId)}/send-to-client`, {
    method: "POST",
    body: JSON.stringify(config),
  });
}

export interface PublicGalleryMediaItem {
  id: string;
  number: number;
  title: string;
  functionId?: string;
  functionName?: string;
  mediaType?: "photo" | "video";
  sourceType: "image" | "pdf_page" | "video";
  pageNumber: number;
  pageCount: number;
  width?: number;
  height?: number;
  fileName?: string;
  originalFileName?: string;
  sizeBytes?: number;
  previewUrl: string;
  thumbUrl: string;
  downloadUrl?: string;
  selected: boolean;
  favorite: boolean;
  important?: boolean;
  preferred?: boolean;
  comment?: string;
  videoReviewStatus?: "pending" | "approved" | "correction_requested";
  videoComments?: VideoTimestampComment[];
}

export type PublicClientGalleryVideo = PublicGalleryMediaItem;

export interface PublicClientGalleryResponse {
  requiresPassword: boolean;
  passwordInvalid?: boolean;
  productName?: string;
  studio: {
    name: string;
    logo?: string;
    primary?: string;
    phone?: string;
    email?: string;
  };
  projectName?: string;
  clientName?: string;
  eventName?: string;
  eventDate?: string;
  gallery?: {
    id: string;
    clientName: string;
    projectName: string;
    eventName?: string;
    eventDate?: string;
    functionName?: string;
    expiryDate?: string;
    allowDownload: boolean;
    allowSelection: boolean;
    selectionLimit?: number;
    locked?: boolean;
    galleryLocked?: boolean;
    submittedAt?: string;
    adminReviewStatus?: string;
    selectionAttemptsUsed?: number;
    selectionMaxAttempts?: number;
    totalPhotos: number;
    selectedCount: number;
    favoriteCount: number;
    importantCount?: number;
    totalVideos?: number;
    approvedVideoCount?: number;
    correctionVideoCount?: number;
    preferredVideoCount?: number;
    firstOpenedAt?: string;
    openCount: number;
  };
  functions?: {
    id: string;
    name: string;
    photoCount: number;
    videoCount: number;
  }[];
  photos?: PublicGalleryMediaItem[];
  videos?: PublicGalleryMediaItem[];
  albums?: PublicAlbumTemplate[];
  albumChoices?: AlbumChoiceDto[];
}

export interface PublicAlbumTemplate { id: string; code: string; name: string; tags: string[]; preview?: string; pageCount: number }
export interface AlbumChoiceDto { templateId: string; code: string; name: string; photoIds: string[]; chosenAt: string; taskId?: string }

export async function fetchPublicAlbumPagesApi(token: string, templateId: string, password?: string) {
  const qs = password ? `?password=${encodeURIComponent(password)}` : "";
  return await apiFetch<{ id: string; code: string; name: string; pages: string[] }>(
    `/public/client-gallery/${encodeURIComponent(token)}/albums/${encodeURIComponent(templateId)}${qs}`
  );
}

export async function savePublicAlbumChoicesApi(token: string, choices: { templateId: string; photoIds: string[] }[], password?: string) {
  return await apiFetch<{ albumChoices: AlbumChoiceDto[] }>(`/public/client-gallery/${encodeURIComponent(token)}/albums`, {
    method: "POST",
    body: JSON.stringify({ choices, password }),
  });
}

export async function adminFileActionApi(galleryId: string, fileIds: string[], action: "clear_client" | "delete") {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ gallery: LowResGalleryDto; files: LowResFileDto[] }>(`/lowres/galleries/${encodeURIComponent(galleryId)}/file-action`, {
    method: "POST",
    body: JSON.stringify({ fileIds, action }),
  });
}

export async function sendAlbumToEditingApi(galleryId: string, body: { templateId: string; editorId?: string; due?: string }) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ taskId: string; albumChoices: AlbumChoiceDto[] }>(`/lowres/galleries/${encodeURIComponent(galleryId)}/send-album-to-editing`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function sendSelectionToEditingApi(galleryId: string, body: { photoEditorId?: string; videoEditorId?: string; due?: string }) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ editingTasks: { kind: "photo" | "video"; taskId: string; editorId?: string; at: string }[] }>(`/lowres/galleries/${encodeURIComponent(galleryId)}/send-selection-to-editing`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type TaskFolderKey = "photosOriginal" | "clientSelected" | "videosOriginal";
/** Editor / office: files of one admin-permitted folder for a task — short-lived download links through the CRM. */
export async function taskMediaFolderApi(taskId: string, folder: TaskFolderKey) {
  return await apiFetch<{ folder: TaskFolderKey; label: string; expiresInSec: number; files: { name: string; sizeBytes: number; url: string }[]; zipUrl?: string }>(`/tasks/${encodeURIComponent(taskId)}/media/${folder}`);
}
export async function confirmEditingApi(galleryId: string, assignments: { deliverableId?: string; taskId?: string; editorId?: string; folders?: Partial<Record<TaskFolderKey, boolean>> }[]) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<{ editingTasks: NonNullable<LowResGalleryDto["editingTasks"]> }>(`/lowres/galleries/${encodeURIComponent(galleryId)}/confirm-editing`, {
    method: "POST",
    body: JSON.stringify({ assignments }),
  });
}

export async function fetchPublicClientGalleryApi(token: string, password?: string) {
  if (password) {
    return await apiFetch<PublicClientGalleryResponse>(
      `/public/client-gallery/${encodeURIComponent(token)}/unlock`,
      {
        method: "POST",
        body: JSON.stringify({ password }),
      }
    );
  }
  return await apiFetch<PublicClientGalleryResponse>(
    `/public/client-gallery/${encodeURIComponent(token)}`
  );
}

export async function selectPublicGalleryPhotoApi(
  token: string,
  payload: { fileId: string; selected?: boolean; favorite?: boolean; important?: boolean; comment?: string; password?: string }
) {
  return await apiFetch<{ id: string; selected: boolean; favorite: boolean; important?: boolean; comment?: string }>(
    `/public/client-gallery/${encodeURIComponent(token)}/select`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function reviewPublicGalleryVideoApi(
  token: string,
  payload: {
    fileId: string;
    videoReviewStatus?: "pending" | "approved" | "correction_requested";
    preferred?: boolean;
    important?: boolean;
    timestampSec?: number;
    timestampLabel?: string;
    commentText?: string;
    password?: string;
  }
) {
  return await apiFetch<{
    id: string;
    videoReviewStatus: "pending" | "approved" | "correction_requested";
    preferred: boolean;
    important?: boolean;
    videoComments: VideoTimestampComment[];
  }>(`/public/client-gallery/${encodeURIComponent(token)}/video-review`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function submitPublicClientGalleryApi(token: string, password?: string) {
  return await apiFetch<{ id: string; locked: boolean; submittedAt: string; clientAccessStatus: string }>(
    `/public/client-gallery/${encodeURIComponent(token)}/submit`,
    {
      method: "POST",
      body: JSON.stringify({ password }),
    }
  );
}

/** Admin: clear one crew member's upload for one event so they can upload again from scratch (Drive files are archived, not deleted). */
export async function resetHandoverApi(
  handoverId: string,
  reason?: string,
  hints?: { projectId?: string; eventId?: string; memberId?: string }
) {
  await api.ensureAdminSession().catch(() => false);
  return await apiFetch<import("./types").Handover>(`/handovers/${encodeURIComponent(handoverId)}/reset`, {
    method: "POST",
    body: JSON.stringify({
      reason,
      projectId: hints?.projectId,
      eventId: hints?.eventId,
      memberId: hints?.memberId,
    }),
  });
}
