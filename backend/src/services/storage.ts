// Photo & video storage on Google Drive (Studio CRM PDF, F2/F3/F6/F12).
//  - The browser uploads straight to a Drive "resumable upload" session this server opens, so file bytes never pass through the API.
//  - Drive folders are created automatically:  All Projects / <YYYY-MM> <Client> / Photos / Photo by <Crew> , Low-Res , Thumbs , Selected , Important , Album , Video.
//  - The studio's Drive stays private. Clients and admins view files through short-lived signed /media links that this server streams from Drive (F12).
// One Google account (CCM's) is connected through backend/.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN (see scripts/drive-auth.mjs).
import crypto from "node:crypto";
import fs from "node:fs";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { Request as ExpressRequest, Response as ExpressResponse } from "express";
import sharp from "sharp";
import { config } from "../config.js";
import { badRequest, notFound } from "../lib/errors.js";
import type { Project } from "../domain/types.js";
import type { Ctx } from "./ctx.js";
import { driveStudioId } from "./drive-ctx.js";
import { getOwnToken, ownTokenCached, primeDriveStudio, requireOwn } from "./drive-accounts.js";

function readLiveEnvKey(key: string): string {
  try {
    const raw = fs.readFileSync(new URL("../../.env", import.meta.url), "utf8");
    const m = new RegExp(`^${key}=(.*)$`, "m").exec(raw);
    if (m) {
      const val = m[1].replace(/#.*$/, "").trim();
      if (val) process.env[key] = val;
    }
  } catch {
    // ignore if .env is absent (e.g. automated tests)
  }
  return process.env[key] ?? "";
}

const getClientId = () => process.env.GOOGLE_CLIENT_ID || readLiveEnvKey("GOOGLE_CLIENT_ID");
const getClientSecret = () => process.env.GOOGLE_CLIENT_SECRET || readLiveEnvKey("GOOGLE_CLIENT_SECRET");
const getRefreshToken = () => (process.env.GOOGLE_API_BASE ? (process.env.GOOGLE_REFRESH_TOKEN ?? "") : readLiveEnvKey("GOOGLE_REFRESH_TOKEN"));
/** Optional: put "All Projects" inside an existing Drive folder instead of the Drive root. */
const getRootParent = () => process.env.DRIVE_ROOT_FOLDER_ID ?? "";
/** Ceiling shown in the dashboard (Google gives 15 GB free per account; raise it after buying Google One storage). */
export const STORAGE_LIMIT_GB = Number(process.env.STORAGE_LIMIT_GB) || 15;
export const STORAGE_LIMIT_BYTES = STORAGE_LIMIT_GB * 1024 * 1024 * 1024;

// GOOGLE_API_BASE only exists so the automated tests can point at a local mock Drive; leave it unset in real use.
const getGoogleBase = () => (process.env.GOOGLE_API_BASE ?? "https://www.googleapis.com").replace(/\/$/, "");
const getTokenUrl = () => (process.env.GOOGLE_API_BASE ? `${getGoogleBase()}/token` : "https://oauth2.googleapis.com/token");
const getDriveApi = () => `${getGoogleBase()}/drive/v3`;
const getDriveUpload = () => `${getGoogleBase()}/upload/drive/v3`;
const FOLDER = "application/vnd.google-apps.folder";
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const UPLOAD_TOKEN = /^up_[a-f0-9]{24}$/;

/** True when Google sign-in is set up AND either this studio connected its own Drive or the shared (.env) Drive may be used. */
export const storageConfigured = () => {
  if (!(getClientId() && getClientSecret())) return false;
  const sid = driveStudioId();
  return ownTokenCached(sid) || !!getRefreshToken();
};
/** Forget every cached Drive token / folder id of a studio (after it connects or disconnects its Drive). */
export function forgetStudioDrive(studioId: string): void {
  accessCache.delete(studioId);
  for (const k of [...folderCache.keys()]) if (k.startsWith(`${studioId}|`)) folderCache.delete(k);
}

export function sessionFolderLabel(sessionNumber: number): string {
  const n = Math.max(1, Math.floor(sessionNumber || 1));
  const numStr = String(n).padStart(2, "0");
  if (n === 1) return `Upload ${numStr} – First Upload`;
  if (n === 2) return `Upload ${numStr} – Second Upload`;
  return `Upload ${numStr} – Additional Upload`;
}

export function sessionDisplayLabel(sessionNumber: number): string {
  const n = Math.max(1, Math.floor(sessionNumber || 1));
  const numStr = String(n).padStart(2, "0");
  if (n === 1) return `Upload Session ${numStr} – First Upload`;
  if (n === 2) return `Upload Session ${numStr} – Second Upload`;
  return `Upload Session ${numStr} – Additional Upload`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------- Google sign-in (refresh token -> short-lived access token) ----------------
// Each studio uses ITS OWN Drive (connected in Settings → Storage). Studios that have not connected use the shared .env Drive,
// unless DRIVE_REQUIRE_OWN=1 (then they must connect first; studios listed in DRIVE_CCM_STUDIOS keep the shared Drive).
const accessCache = new Map<string, { value: string; exp: number }>();
const tenant = () => driveStudioId() ?? "env";
async function resolveToken(): Promise<{ key: string; token: string; own: boolean }> {
  const sid = driveStudioId();
  if (sid) {
    const own = await getOwnToken(sid);
    if (own) return { key: sid, token: own, own: true };
    if (requireOwn(sid)) throw badRequest("Google Drive is not connected for this studio. Open Settings → Storage and click “Connect Google Drive” first.");
  }
  if (!getClientId() || !getClientSecret() || !getRefreshToken()) throw badRequest("Photo storage is not set up yet. Open Settings → Storage and click “Connect Google Drive” (or, for the shared Drive, add GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN to backend/.env).");
  return { key: "env", token: getRefreshToken(), own: false };
}
async function accessToken(force = false): Promise<string> {
  const { key, token, own } = await resolveToken();
  const hit = accessCache.get(key);
  if (!force && hit && hit.exp > Date.now() + 60_000) return hit.value;
  const r = await fetch(getTokenUrl(), {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: getClientId(), client_secret: getClientSecret(), refresh_token: token, grant_type: "refresh_token" }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    throw badRequest(own
      ? `Your Google Drive connection stopped working (${j.error ?? r.status}). Open Settings → Storage and connect Google Drive again.`
      : `Google Drive sign-in failed (${j.error ?? r.status}). Run scripts/drive-auth.mjs again and update GOOGLE_REFRESH_TOKEN in backend/.env.`);
  }
  accessCache.set(key, { value: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

/** fetch() with the Drive access token; one retry on an expired token, backoff retries on 429 / 5xx. */
async function dfetch(url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const token = await accessToken(attempt > 0 && attempt === 1);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const r = await fetch(url, { ...init, headers });
  if (r.status === 401 && attempt < 1) { accessCache.delete(tenant()); return dfetch(url, init, attempt + 1); }
  if ((r.status === 429 || r.status >= 500) && attempt < 3) { await sleep(500 * 2 ** attempt); return dfetch(url, init, attempt + 1); }
  return r;
}
async function driveError(r: Response): Promise<Error> {
  const body = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
  const e = badRequest(`Google Drive error (${r.status}): ${(body.error?.message ?? r.statusText ?? "request failed").slice(0, 160)}`);
  (e as Error & { driveStatus?: number }).driveStatus = r.status;
  return e;
}
async function dj<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await dfetch(url, init);
  if (!r.ok) throw await driveError(r);
  return (await r.json()) as T;
}

interface DriveFile { id: string; name?: string; size?: string; mimeType?: string; parents?: string[]; appProperties?: Record<string, string>; webViewLink?: string; createdTime?: string; trashed?: boolean }
const FIELDS = "id,name,size,mimeType,parents,appProperties,webViewLink,createdTime,trashed";
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const getFile = (id: string) => dj<DriveFile>(`${getDriveApi()}/files/${id}?fields=${FIELDS}`);
async function findOne(q: string): Promise<DriveFile | undefined> {
  const u = new URL(`${getDriveApi()}/files`);
  u.searchParams.set("q", q); u.searchParams.set("fields", `files(${FIELDS})`); u.searchParams.set("pageSize", "1"); u.searchParams.set("spaces", "drive");
  return (await dj<{ files: DriveFile[] }>(u.toString())).files[0];
}
const cleanName = (s: string, max = 120) => (s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)) || "Untitled";

// ---------------- folders (find-or-create, no duplicates even when many uploads start at once) ----------------
const folderCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();
function once(key: string, fn: () => Promise<string>): Promise<string> {
  const running = inflight.get(key);
  if (running) return running;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
async function createFolder(name: string, parentId: string, props: Record<string, string> = {}): Promise<DriveFile> {
  return await dj<DriveFile>(`${getDriveApi()}/files?fields=${FIELDS}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId], appProperties: props }),
  });
}
async function childFolder(parentId: string, name: string): Promise<string> {
  const key = `${tenant()}|${parentId}/${name}`;
  const hit = folderCache.get(key);
  if (hit) return hit;
  return await once(`c|${key}`, async () => {
    const found = await findOne(`mimeType='${FOLDER}' and trashed=false and name='${esc(name)}' and '${esc(parentId)}' in parents`);
    const id = found?.id ?? (await createFolder(name, parentId)).id;
    folderCache.set(key, id);
    return id;
  });
}
const rootFolder = async () => childFolder((driveStudioId() && (await getOwnToken(driveStudioId()!))) ? "root" : getRootParent() || "root", "All Projects");
const projectLabel = (p: Project) => {
  const first = [...(p.events ?? [])].map((e) => e.date).filter(Boolean).sort()[0];
  const ym = (first ?? new Date().toISOString()).slice(0, 7);
  return cleanName(`${ym} ${p.clientName}`);
};
/** The project's own folder, found by the projectId stored on it (so renaming it in Drive never creates a duplicate). */
async function projectFolder(c: Ctx, projectId: string): Promise<string> {
  const key = `${c.studio.id}|${projectId}`;
  const hit = folderCache.get(key);
  if (hit) return hit;
  return await once(`p|${key}`, async () => {
    let f = await findOne(`mimeType='${FOLDER}' and trashed=false and appProperties has { key='projectId' and value='${esc(projectId)}' } and appProperties has { key='studioId' and value='${esc(c.studio.id)}' } and appProperties has { key='role' and value='project' }`);
    if (!f) {
      const p = await c.docs.get<Project>("projects", projectId);
      if (!p) throw notFound("Project not found");
      f = await createFolder(projectLabel(p), await rootFolder(), { projectId, studioId: c.studio.id, role: "project" });
    }
    folderCache.set(key, f.id);
    return f.id;
  });
}
export interface DriveTarget {
  projectId: string;
  /** folders to walk through, e.g. ["Karthik Raja", "2026-11-08 · Abhi Naveen · Wedding", "Photos"] */
  path: string[];
  /** crew uploads: stamped on the Drive file so it can never be confused with another event of the same client. */
  eventId?: string;
  /** true = start the path under "All Projects" (crew uploads: member / event / Photos). Default = start inside the project's own folder. */
  fromRoot?: boolean;
}
async function folderFor(c: Ctx, t: DriveTarget): Promise<string> {
  let id = t.fromRoot ? await rootFolder() : await projectFolder(c, t.projectId);
  for (const seg of t.path) id = await childFolder(id, cleanName(seg, 80));
  return id;
}
/** If the studio deleted a folder in Drive, our cached id is dead — forget the cache and try once more. */
async function withFolderRetry<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (e) {
    if ((e as { driveStatus?: number }).driveStatus === 404) { folderCache.clear(); return await fn(); }
    throw e;
  }
}
const assertOwn = (c: Ctx, f: DriveFile) => { if (f.appProperties?.studioId !== c.studio.id) throw badRequest("That file does not belong to your studio"); };

/** Folder id + "Open in Google Drive" link + readable path for any target (creates the folders if they do not exist yet). */
export async function folderInfo(c: Ctx, t: DriveTarget): Promise<{ url?: string; path: string }> {
  const id = await withFolderRetry(() => folderFor(c, t));
  const f = await getFile(id);
  return { url: f.webViewLink, path: [t.fromRoot ? "All Projects" : f.name ?? "Project", ...t.path.map((x) => cleanName(x, 80))].join(" / ") };
}
/** "Open in Google Drive" link for a project's folder — the admin can download it as a zip or sync it with Drive desktop (PDF F6 step 1). */
export async function projectFolderLink(c: Ctx, projectId: string): Promise<{ url?: string; name?: string }> {
  const id = await withFolderRetry(() => projectFolder(c, projectId));
  const f = await getFile(id);
  return { url: f.webViewLink, name: f.name };
}

// ---------------- upload: step 1 — open a resumable session, the browser PUTs the file to it ----------------
const RAW_EXT = /\.(cr2|cr3|nef|arw|raf|rw2|dng|orf)$/i;
async function openSession(c: Ctx, target: DriveTarget, fileName: string, contentType: string, role: "original") {
  return await withFolderRetry(async () => {
    const parent = await folderFor(c, target);
    // Crew tree: crew uploads land inside Photos/Original or Videos/Original, with Low-Resolution, Selected & Important alongside Original.
    const pathLen = target.path?.length ?? 0;
    const leaf = pathLen > 0 ? target.path[pathLen - 1] : undefined;
    const prevSeg = pathLen > 1 ? target.path[pathLen - 2] : undefined;
    if (leaf === "Original" && (prevSeg === "Photos" || prevSeg === "Videos")) {
      const mediaParent = await folderFor(c, { ...target, path: target.path.slice(0, -1) });
      for (const name of ["Low-Resolution", "Selected", "Important"]) await childFolder(mediaParent, name).catch(() => undefined);
    } else if (leaf === "Photos" || leaf === "Videos") {
      for (const name of ["Original", "Low-Resolution", "Selected", "Important"]) await childFolder(parent, name).catch(() => undefined);
    }
    const token = `up_${crypto.randomBytes(12).toString("hex")}`;
    const r = await dfetch(`${getDriveUpload()}/files?uploadType=resumable&fields=id`, {
      method: "POST",
      // Origin makes Drive answer the browser's chunk uploads with the CORS headers it needs.
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": contentType || "application/octet-stream", Origin: c.origin || config.appUrl },
      body: JSON.stringify({ name: cleanName(fileName, 200), parents: [parent], appProperties: { studioId: c.studio.id, projectId: target.projectId, ...(target.eventId ? { eventId: target.eventId } : {}), uploadToken: token, role } }),
    });
    if (!r.ok) throw await driveError(r);
    const uploadUrl = r.headers.get("location");
    if (!uploadUrl) throw badRequest("Google Drive did not return an upload address");
    return { uploadUrl, key: token };
  });
}

/** Server-side chunk proxy fallback when browser CORS/network blocks direct Google Drive PUT responses. */
export async function proxyDriveChunk(uploadUrl: string, contentRange: string, body: Buffer): Promise<{ status: number; range: string | null; text: string }> {
  const cleanUrl = uploadUrl.trim();
  if (!cleanUrl.startsWith("https://www.googleapis.com/upload/drive/") && !cleanUrl.startsWith(getDriveUpload())) {
    throw badRequest("Invalid Google Drive upload session URL");
  }
  const r = await fetch(cleanUrl, {
    method: "PUT",
    headers: {
      "Content-Range": contentRange,
      "Content-Length": String(body.length),
    },
    body: body.length > 0 ? new Uint8Array(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, range: r.headers.get("range"), text };
}
export async function presignUpload(c: Ctx, target: DriveTarget, fileName: string, contentType: string) {
  if (!/^image\//.test(contentType) && !RAW_EXT.test(fileName)) throw badRequest("Only image / RAW photo files can be uploaded here");
  return await openSession(c, target, fileName, contentType, "original");
}
/** Editor's finished album as ONE PDF. */
export async function presignPdfUpload(c: Ctx, target: DriveTarget, fileName: string, contentType: string) {
  if (contentType !== "application/pdf" && !/\.pdf$/i.test(fileName)) throw badRequest("Only a PDF file can be uploaded here");
  return await openSession(c, target, fileName, "application/pdf", "original");
}
/** Same for video (crew footage, editor review video) — no thumbnail is made for video. */
export async function presignVideoUpload(c: Ctx, target: DriveTarget, fileName: string, contentType: string) {
  if (!/^video\//.test(contentType)) throw badRequest("Only video files can be uploaded here");
  return await openSession(c, target, fileName, contentType, "original");
}

/** Find the Drive file behind an upload token. The browser usually sends the Drive id too; otherwise search by the token we stamped on the session. */
async function resolveUpload(c: Ctx, key: string, driveId?: string): Promise<DriveFile> {
  let f: DriveFile | undefined;
  if (UPLOAD_TOKEN.test(key)) {
    if (driveId && DRIVE_ID.test(driveId)) {
      const g = await getFile(driveId).catch(() => undefined);
      if (g?.appProperties?.uploadToken === key) f = g;
    }
    for (let i = 0; !f && i < 8; i++) {
      f = await findOne(`trashed=false and appProperties has { key='uploadToken' and value='${key}' }`);
      if (!f) await sleep(600 * (i + 1)); // Drive's search index can lag a few seconds behind a fresh upload
    }
    if (!f) throw badRequest("The file did not reach Google Drive — please upload it again");
  } else if (DRIVE_ID.test(key)) {
    f = await getFile(key).catch(() => undefined);
    if (!f) throw notFound("File not found in Google Drive");
  } else throw badRequest("Unknown upload key");
  assertOwn(c, f);
  return f;
}

async function downloadBytes(id: string): Promise<Buffer> {
  const r = await dfetch(`${getDriveApi()}/files/${id}?alt=media`);
  if (!r.ok) throw await driveError(r);
  return Buffer.from(await r.arrayBuffer());
}
/** Small files (thumbnails, low-res copies) go up in one multipart request. */
async function uploadSmall(parentId: string, name: string, mime: string, bytes: Buffer, props: Record<string, string>): Promise<string> {
  const b = `crm${crypto.randomBytes(8).toString("hex")}`;
  const meta = JSON.stringify({ name, parents: [parentId], appProperties: props });
  const body = Buffer.concat([
    Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`),
    bytes, Buffer.from(`\r\n--${b}--`),
  ]);
  const j = await dj<{ id: string }>(`${getDriveUpload()}/files?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body });
  return j.id;
}
const baseName = (n: string) => n.replace(/\.[A-Za-z0-9]{2,5}$/, "") || n;

/** Step 2: the browser says the upload finished. We confirm it in Drive, check it is this studio's, count the bytes, and make a small preview for the admin grid. */
export async function finalizeUpload(c: Ctx, key: string, _clientSize: number, opts?: { skipThumb?: boolean; driveId?: string }): Promise<{ key: string; thumbKey?: string; sizeBytes: number }> {
  const f = await resolveUpload(c, key, opts?.driveId);
  const sizeBytes = Number(f.size ?? 0);
  if (!sizeBytes) throw badRequest("The uploaded file is empty");
  const usage = await getUsage(c);
  if (usage.usedBytes + sizeBytes > STORAGE_LIMIT_BYTES) throw badRequest(`This upload would go over your ${STORAGE_LIMIT_GB} GB storage limit. Delete unused files, or buy more Google Drive storage and raise STORAGE_LIMIT_GB.`);
  let thumbKey: string | undefined;
  if (!opts?.skipThumb && /^image\//.test(f.mimeType ?? "")) {
    try {
      const thumb = await sharp(await downloadBytes(f.id)).rotate().resize(480, 480, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
      const projectId = f.appProperties?.projectId ?? "";
      const parent = await withFolderRetry(() => folderFor(c, { projectId, path: ["Thumbs"] }));
      thumbKey = await uploadSmall(parent, `${baseName(f.name ?? f.id)}.jpg`, "image/jpeg", thumb, { studioId: c.studio.id, projectId, role: "thumb", of: f.id });
    } catch { /* a preview is best-effort — the photo itself still works without it (RAW files cannot be previewed here) */ }
  }
  await bumpUsage(c, sizeBytes);
  return { key: f.id, thumbKey, sizeBytes };
}

// ---------------- viewing: short-lived signed links that this server streams from Drive (F12) ----------------
const signingKey = () => crypto.createHash("sha256").update(`media|${getClientSecret()}|${getRefreshToken()}`).digest();
const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (payload: string) => crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
export interface MediaOpts { download?: boolean; name?: string }
/** A fresh link that works for `expiresInSec` seconds. Cheap: no Drive call, just a signature. */
export async function signGetUrl(key: string, expiresInSec = 600, opts?: MediaOpts): Promise<string> {
  if (!storageConfigured() || !DRIVE_ID.test(key)) return "";
  const payload = b64u(JSON.stringify({ k: key, s: driveStudioId(), e: Math.floor(Date.now() / 1000) + expiresInSec, ...(opts?.download ? { d: 1, n: opts.name } : {}) }));
  return `${config.apiUrl}/api/v1/media/${payload}.${mac(payload)}`;
}
export async function signGetUrls(keys: { key?: string; thumbKey?: string }[], expiresInSec = 600): Promise<{ url?: string; thumbUrl?: string }[]> {
  return await Promise.all(keys.map(async ({ key, thumbKey }) => ({
    url: key ? (await signGetUrl(key, expiresInSec)) || undefined : undefined,
    thumbUrl: thumbKey ? (await signGetUrl(thumbKey, expiresInSec)) || undefined : undefined,
  })));
}
/** GET /api/v1/media/:token — no login (the signed, expiring token is the key). Supports Range so video can seek. */
export async function serveMedia(req: ExpressRequest, res: ExpressResponse): Promise<void> {
  const token = String(req.params.token ?? "");
  const [payload, sig] = token.split(".");
  const ok = !!payload && !!sig && sig.length === mac(payload).length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(mac(payload)));
  let data: { k?: string; s?: string; e?: number; d?: number; n?: string } = {};
  try { data = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")); } catch { /* handled below */ }
  if (!ok || !data.k || !DRIVE_ID.test(data.k) || !data.e || data.e < Date.now() / 1000) { res.status(403).json({ error: "This link has expired — reload the page", code: "link_expired" }); return; }
  try {
    if (data.s) await primeDriveStudio(data.s);
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === "string") headers.Range = req.headers.range;
    const r = await dfetch(`${getDriveApi()}/files/${data.k}?alt=media`, { headers });
    if (r.status === 404) { res.status(404).json({ error: "File not found", code: "not_found" }); return; }
    if (!r.ok && r.status !== 206) { res.status(502).json({ error: "Could not load the file from storage", code: "storage_error" }); return; }
    res.status(r.status);
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) { const v = r.headers.get(h); if (v) res.setHeader(h, v); }
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("Content-Disposition", data.d ? `attachment; filename*=UTF-8''${encodeURIComponent(data.n ?? "file")}` : "inline");
    if (!r.body) { res.end(); return; }
    const stream = Readable.fromWeb(r.body as unknown as WebReadableStream);
    res.on("close", () => stream.destroy());
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  } catch (e) {
    if (!res.headersSent) res.status(502).json({ error: e instanceof Error ? e.message : "Could not load the file", code: "storage_error" });
  }
}

// ---------------- full folder (.zip) streaming download from Google Drive ----------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32Update(crc: number, buf: Uint8Array): number {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = (CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipJob {
  exp: number;
  zipName: string;
  folderName: string;
  studioId?: string;
  items: { key: string; fileName: string }[];
}
const zipJobs = new Map<string, ZipJob>();

export function createZipDownloadUrl(opts: { zipName: string; folderName: string; items: { key: string; fileName: string }[] }): string {
  const nowMs = Date.now();
  for (const [k, v] of zipJobs) {
    if (v.exp < nowMs) zipJobs.delete(k);
  }
  const validItems = opts.items.filter((it) => DRIVE_ID.test(it.key));
  if (!storageConfigured() || validItems.length === 0) return "";
  const token = crypto.randomBytes(18).toString("base64url");
  zipJobs.set(token, {
    exp: nowMs + 15 * 60_000,
    zipName: cleanName(opts.zipName.replace(/\.zip$/i, ""), 120) + ".zip",
    folderName: cleanName(opts.folderName, 100),
    studioId: driveStudioId(),
    items: validItems,
  });
  return `${config.apiUrl}/api/v1/media-zip/${token}`;
}

export async function serveZipArchive(req: ExpressRequest, res: ExpressResponse): Promise<void> {
  const token = String(req.params.token ?? "");
  const job = zipJobs.get(token);
  if (!job || job.exp < Date.now()) {
    res.status(403).json({ error: "This folder download link has expired — click Download again", code: "link_expired" });
    return;
  }
  if (job.studioId) await primeDriveStudio(job.studioId);

  res.status(200);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(job.zipName)}`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");

  let aborted = false;
  res.on("close", () => { aborted = true; });

  const writeChunk = (buf: Buffer) =>
    new Promise<void>((resolve, reject) => {
      if (aborted) { resolve(); return; }
      const ok = res.write(buf, (err) => (err ? reject(err) : undefined));
      if (ok) resolve();
      else res.once("drain", resolve);
    });

  const nowDate = new Date();
  const dosTime = ((nowDate.getHours() & 0x1f) << 11) | ((nowDate.getMinutes() & 0x3f) << 5) | ((nowDate.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, nowDate.getFullYear()) - 1980) & 0x7f) << 9) | (((nowDate.getMonth() + 1) & 0x0f) << 5) | (nowDate.getDate() & 0x1f);

  const usedNames = new Map<string, number>();
  const centralEntries: { nameBuf: Buffer; crc: number; size: number; localOffset: number }[] = [];
  let offset = 0;

  try {
    for (const item of job.items) {
      if (aborted) return;
      const r = await dfetch(`${getDriveApi()}/files/${item.key}?alt=media`).catch(() => null);
      if (!r || !r.ok || !r.body) continue;

      const rawFile = cleanName(item.fileName || item.key, 160);
      const count = usedNames.get(rawFile.toLowerCase()) ?? 0;
      usedNames.set(rawFile.toLowerCase(), count + 1);
      const uniqueFile =
        count === 0
          ? rawFile
          : rawFile.replace(/(\.[A-Za-z0-9]{1,6})?$/, (_m, ext) => ` (${count + 1})${ext ?? ""}`);
      const entryPath = `${job.folderName}/${uniqueFile}`;
      const nameBuf = Buffer.from(entryPath, "utf8");

      const localOffset = offset;
      const lfh = Buffer.alloc(30);
      lfh.writeUInt32LE(0x04034b50, 0);
      lfh.writeUInt16LE(20, 4);
      lfh.writeUInt16LE(0x0808, 6); // bit 3 (data descriptor) + bit 11 (UTF-8 filename)
      lfh.writeUInt16LE(0, 8);      // Store (no recompression of RAW/JPEG/video)
      lfh.writeUInt16LE(dosTime, 10);
      lfh.writeUInt16LE(dosDate, 12);
      lfh.writeUInt32LE(0, 14);
      lfh.writeUInt32LE(0, 18);
      lfh.writeUInt32LE(0, 22);
      lfh.writeUInt16LE(nameBuf.length, 26);
      lfh.writeUInt16LE(0, 28);

      await writeChunk(lfh);
      await writeChunk(nameBuf);
      offset += 30 + nameBuf.length;

      let crc = 0;
      let size = 0;
      const reader = Readable.fromWeb(r.body as unknown as WebReadableStream);
      for await (const chunk of reader) {
        if (aborted) { reader.destroy(); return; }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        crc = crc32Update(crc, buf);
        size += buf.length;
        offset += buf.length;
        await writeChunk(buf);
      }

      const dd = Buffer.alloc(16);
      dd.writeUInt32LE(0x08074b50, 0);
      dd.writeUInt32LE(crc >>> 0, 4);
      dd.writeUInt32LE(size >>> 0, 8);
      dd.writeUInt32LE(size >>> 0, 12);
      await writeChunk(dd);
      offset += 16;

      centralEntries.push({ nameBuf, crc: crc >>> 0, size: size >>> 0, localOffset });
    }

    const centralDirOffset = offset;
    let centralDirSize = 0;
    for (const e of centralEntries) {
      const cdfh = Buffer.alloc(46);
      cdfh.writeUInt32LE(0x02014b50, 0);
      cdfh.writeUInt16LE(20, 4);
      cdfh.writeUInt16LE(20, 6);
      cdfh.writeUInt16LE(0x0808, 8);
      cdfh.writeUInt16LE(0, 10);
      cdfh.writeUInt16LE(dosTime, 12);
      cdfh.writeUInt16LE(dosDate, 14);
      cdfh.writeUInt32LE(e.crc, 16);
      cdfh.writeUInt32LE(e.size, 20);
      cdfh.writeUInt32LE(e.size, 24);
      cdfh.writeUInt16LE(e.nameBuf.length, 28);
      cdfh.writeUInt16LE(0, 30);
      cdfh.writeUInt16LE(0, 32);
      cdfh.writeUInt16LE(0, 34);
      cdfh.writeUInt16LE(0, 36);
      cdfh.writeUInt32LE(0, 38);
      cdfh.writeUInt32LE(e.localOffset >>> 0, 42);
      await writeChunk(cdfh);
      await writeChunk(e.nameBuf);
      centralDirSize += 46 + e.nameBuf.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(centralEntries.length, 8);
    eocd.writeUInt16LE(centralEntries.length, 10);
    eocd.writeUInt32LE(centralDirSize >>> 0, 12);
    eocd.writeUInt32LE(centralDirOffset >>> 0, 16);
    eocd.writeUInt16LE(0, 20);
    await writeChunk(eocd);
    res.end();
  } catch {
    if (!res.headersSent) res.status(502).json({ error: "Could not stream folder zip from Drive", code: "storage_error" });
    else res.end();
  }
}

export function driveWebViewUrl(key?: string): string | undefined {
  if (!key || !DRIVE_ID.test(key)) return undefined;
  return `https://drive.google.com/file/d/${key}/view`;
}

export interface DiscoveredDriveFile {
  key: string;
  fileName: string;
  sizeBytes: number;
  type: "photo" | "video";
  uploadedAt?: string;
  driveWebUrl?: string;
  batchNumber?: number;
  sessionFolderUrl?: string;
}

export interface DiscoveredSessionFolder {
  sessionNumber: number;
  label: string;
  folderId: string;
  folderUrl: string;
}

function assignBatchNumbersByTime<T extends { uploadedAt?: string; batchNumber?: number }>(items: T[]): T[] {
  if (items.length === 0) return items;
  const sorted = [...items].sort((a, b) => (a.uploadedAt ?? "").localeCompare(b.uploadedAt ?? ""));
  let currentBatch = 1;
  let lastTimeMs: number | null = null;
  for (const item of sorted) {
    if (item.batchNumber && item.batchNumber >= 1) {
      currentBatch = Math.max(currentBatch, item.batchNumber);
      if (item.uploadedAt) {
        const ms = Date.parse(item.uploadedAt);
        if (!Number.isNaN(ms)) lastTimeMs = ms;
      }
      continue;
    }
    if (item.uploadedAt) {
      const ms = Date.parse(item.uploadedAt);
      if (!Number.isNaN(ms)) {
        // If separated by more than 90 seconds from the previous file upload, treat as next upload batch (Upload #2, Upload #3, etc.)
        if (lastTimeMs !== null && ms - lastTimeMs > 90_000) {
          currentBatch += 1;
        }
        lastTimeMs = ms;
      }
    }
    item.batchNumber = currentBatch;
  }
  return sorted;
}

/** Hydrate legacy fileKeys (Google Drive file IDs) into full file metadata objects. */
export async function inspectDriveFileIds(keys: string[]): Promise<DiscoveredDriveFile[]> {
  if (!storageConfigured()) return [];
  const validKeys = keys.filter((k) => DRIVE_ID.test(k) && !k.startsWith("local/") && !UPLOAD_TOKEN.test(k));
  if (validKeys.length === 0) return [];
  const out: DiscoveredDriveFile[] = [];
  await Promise.all(
    validKeys.map(async (k, idx) => {
      try {
        const f = await getFile(k);
        const isVideo = /^video\//i.test(f.mimeType ?? "") || /\.(mp4|mov|mxf|avi|mkv|m4v|mts)$/i.test(f.name ?? "");
        out.push({
          key: f.id,
          fileName: f.name ?? `File-${idx + 1}.jpg`,
          sizeBytes: Number(f.size ?? 0),
          type: isVideo ? "video" : "photo",
          uploadedAt: f.createdTime,
          driveWebUrl: f.webViewLink ?? driveWebViewUrl(f.id),
        });
      } catch {
        // Even if metadata fetch fails, still return a playable/viewable entry so signGetUrl works
        out.push({
          key: k,
          fileName: `Photo-${idx + 1}.jpg`,
          sizeBytes: 0,
          type: "photo",
          driveWebUrl: driveWebViewUrl(k),
        });
      }
    })
  );
  return assignBatchNumbersByTime(out);
}

async function queryAllDriveFilesPaginated(q: string, maxPages = 100): Promise<DriveFile[]> {
  const all: DriveFile[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const u = new URL(`${getDriveApi()}/files`);
    u.searchParams.set("q", q);
    u.searchParams.set("fields", `nextPageToken,files(${FIELDS})`);
    u.searchParams.set("pageSize", "1000");
    u.searchParams.set("spaces", "drive");
    if (pageToken) u.searchParams.set("pageToken", pageToken);
    const res = await dj<{ nextPageToken?: string; files?: DriveFile[] }>(u.toString());
    if (res.files?.length) all.push(...res.files);
    pageToken = res.nextPageToken || undefined;
    pages += 1;
  } while (pageToken && pages < maxPages);
  return all;
}

async function listSubfolders(parentId: string): Promise<DriveFile[]> {
  return await queryAllDriveFilesPaginated(`'${esc(parentId)}' in parents and trashed=false and mimeType='${FOLDER}'`, 20);
}

async function listFilesInFolder(folderId: string): Promise<DriveFile[]> {
  return await queryAllDriveFilesPaginated(`'${esc(folderId)}' in parents and trashed=false and mimeType!='${FOLDER}'`, 100);
}

/** Admin "Reset upload": sends the given Drive files to the Drive trash (recoverable for 30 days from Drive's Trash). Returns how many were removed. */
export async function archiveDriveFiles(c: Ctx, target: DriveTarget, fileIds: string[], onlyEventId?: string): Promise<number> {
  void target;
  const ids = [...new Set(fileIds.filter((x) => DRIVE_ID.test(x)))];
  let removed = 0;
  for (const id of ids) {
    let f: { appProperties?: Record<string, string>; size?: string } | undefined;
    try {
      f = await dj<{ appProperties?: Record<string, string>; size?: string }>(`${getDriveApi()}/files/${id}?fields=appProperties,size`);
    } catch (e) {
      if ((e as { driveStatus?: number }).driveStatus === 404) continue; // already gone
      throw e; // Drive login / network problem: stop, so nothing is half-reset
    }
    if (onlyEventId && f.appProperties?.eventId && f.appProperties.eventId !== onlyEventId) continue;
    await dj(`${getDriveApi()}/files/${id}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
    removed++;
    const bytes = Number(f.size ?? 0);
    if (bytes > 0) await bumpUsage(c, -bytes).catch(() => undefined);
  }
  return removed;
}

type TaggedDriveFile = DriveFile & { _sessionNumber?: number; _sessionFolderUrl?: string };

/** List all files inside a crew member's event folder in Google Drive (Photos, Videos, Verification, and Upload 01/02/03 Session subfolders) with fuzzy folder & projectId discovery. */
export async function listCrewDriveFolderFiles(
  memberName: string,
  eventLabel: string,
  hints?: { projectId?: string; eventId?: string; clientName?: string; eventName?: string; afterIso?: string }
): Promise<{
  folderUrl?: string;
  folderPath?: string;
  photos: DiscoveredDriveFile[];
  videos: DiscoveredDriveFile[];
  proofs: { key: string; fileName: string; sizeBytes: number; uploadedAt?: string; driveWebUrl?: string }[];
  sessionFolders: DiscoveredSessionFolder[];
} | null> {
  if (!storageConfigured()) return null;
  try {
    const rootId = await findOne(`mimeType='${FOLDER}' and trashed=false and name='All Projects' and '${esc(getRootParent() || "root")}' in parents`);
    const memClean = cleanName(memberName, 80);
    const evClean = cleanName(eventLabel, 80);

    let evFolder: DriveFile | undefined;
    let chosenMemName = memClean;

    if (rootId) {
      const crewFolders = await listSubfolders(rootId.id);
      // Prioritize exact memberName match, then "Karthik Raja", then "Team", then any crew folder
      const orderedCrewFolders = [
        ...crewFolders.filter((f) => (f.name ?? "").toLowerCase() === memClean.toLowerCase()),
        ...crewFolders.filter((f) => /karthik/i.test(f.name ?? "") && (f.name ?? "").toLowerCase() !== memClean.toLowerCase()),
        ...crewFolders.filter((f) => (f.name ?? "").toLowerCase() === "team"),
        ...crewFolders,
      ];
      const seenCrewIds = new Set<string>();
      for (const cf of orderedCrewFolders) {
        if (seenCrewIds.has(cf.id)) continue;
        seenCrewIds.add(cf.id);
        const shootFolders = await listSubfolders(cf.id);
        // 1. Exact match on eventLabel
        let match = shootFolders.find((sf) => (sf.name ?? "").toLowerCase() === evClean.toLowerCase());
        // 2. Partial match on clientName + eventName
        if (!match && hints?.clientName && hints?.eventName) {
          const cLower = hints.clientName.toLowerCase();
          const eLower = hints.eventName.toLowerCase();
          match = shootFolders.find(
            (sf) => (sf.name ?? "").toLowerCase().includes(cLower) && (sf.name ?? "").toLowerCase().includes(eLower)
          );
        }
        // (No looser matches: a different event of the same client, or the crew member's only other shoot, must never be mistaken for this event.)
        if (match) {
          evFolder = match;
          chosenMemName = cf.name ?? memClean;
          break;
        }
      }
    }

    const afterMs = hints?.afterIso ? Date.parse(hints.afterIso) : NaN;
    const isSkippedFile = (f: DriveFile): boolean => {
      const role = f.appProperties?.role;
      if (role === "thumb" || role === "lowres" || role === "archived") return true;
      if (f.appProperties?.archived === "1") return true;
      if (!Number.isNaN(afterMs)) {
        const createdMs = f.createdTime ? Date.parse(f.createdTime) : NaN;
        if (Number.isNaN(createdMs) || createdMs <= afterMs + 1000) return true;
      }
      return false;
    };

    const dedupeDriveFiles = (rawFiles: TaggedDriveFile[], defaultType: "photo" | "video") => {
      const seen = new Map<string, DiscoveredDriveFile>();
      // Sort oldest first so chronological batch numbers are assigned accurately
      const chronological = [...rawFiles].sort((a, b) => (a.createdTime ?? "").localeCompare(b.createdTime ?? ""));
      for (const f of chronological) {
        if (isSkippedFile(f)) continue;
        const sizeBytes = Number(f.size ?? 0);
        const fileName = f.name ?? f.id;
        const isVideo =
          defaultType === "video" ||
          /^video\//i.test(f.mimeType ?? "") ||
          /\.(mp4|mov|mxf|avi|mkv|m4v|mts)$/i.test(fileName);
        const sig = `${fileName.toLowerCase()}::${sizeBytes}`;
        const prev = seen.get(sig);
        seen.set(sig, {
          key: f.id,
          fileName,
          sizeBytes,
          type: isVideo ? "video" : "photo",
          uploadedAt: f.createdTime,
          driveWebUrl: f.webViewLink ?? driveWebViewUrl(f.id),
          batchNumber: f._sessionNumber ?? prev?.batchNumber,
          sessionFolderUrl: f._sessionFolderUrl ?? prev?.sessionFolderUrl,
        });
      }
      return [...seen.values()];
    };

    let rawPhotos: TaggedDriveFile[] = [];
    let rawVideos: TaggedDriveFile[] = [];
    let rawProofs: DriveFile[] = [];
    const sessionFolders: DiscoveredSessionFolder[] = [];

    // Reads files directly in Photos/ or Videos/ AND inside their Original/ (or RAW/) child folder
    const listMediaBranchFiles = async (mediaFolderId: string): Promise<DriveFile[]> => {
      const [direct, innerSubs] = await Promise.all([
        listFilesInFolder(mediaFolderId),
        listSubfolders(mediaFolderId),
      ]);
      const origSubs = innerSubs.filter((s) => /^(original|raw)s?$/i.test(s.name ?? ""));
      if (origSubs.length === 0) return direct;
      const nested = await Promise.all(origSubs.map((os) => listFilesInFolder(os.id)));
      return [...direct, ...nested.flat()];
    };

    if (evFolder) {
      const subFolders = await listSubfolders(evFolder.id);
      const photosSub = subFolders.find((s) => /^photos?$/i.test(s.name ?? ""));
      const videosSub = subFolders.find((s) => /^videos?$/i.test(s.name ?? ""));
      const origSub = subFolders.find((s) => /^originals?$/i.test(s.name ?? ""));
      const verifSub = subFolders.find((s) => /^verification$/i.test(s.name ?? ""));
      const directFiles = await listFilesInFolder(evFolder.id);

      const [pList, vList, oList, prList] = await Promise.all([
        photosSub ? listMediaBranchFiles(photosSub.id) : Promise.resolve([]),
        videosSub ? listMediaBranchFiles(videosSub.id) : Promise.resolve([]),
        origSub ? listMediaBranchFiles(origSub.id) : Promise.resolve([]),
        verifSub ? listFilesInFolder(verifSub.id) : Promise.resolve([]),
      ]);
      rawPhotos = [
        ...pList,
        ...oList.filter((f) => !/^video\//i.test(f.mimeType ?? "")),
        ...directFiles.filter((f) => !/^video\//i.test(f.mimeType ?? "")),
      ];
      rawVideos = [
        ...vList,
        ...oList.filter((f) => /^video\//i.test(f.mimeType ?? "")),
        ...directFiles.filter((f) => /^video\//i.test(f.mimeType ?? "")),
      ];
      rawProofs = prList.filter((f) => !isSkippedFile(f));

      // Also scan Session subfolders ("Upload 01 – First Upload", "Upload 02 – Second Upload", "Upload 03 – Additional Upload", etc.)
      const sessSubs = subFolders.filter((s) => /^upload\s*(session\s*)?0?\d+/i.test(s.name ?? ""));
      for (const sSub of sessSubs) {
        const m = /^upload\s*(?:session\s*)?0?(\d+)/i.exec(sSub.name ?? "");
        const sNum = m ? Math.max(1, parseInt(m[1], 10)) : 1;
        const sUrl = sSub.webViewLink ?? `https://drive.google.com/drive/folders/${sSub.id}`;
        sessionFolders.push({
          sessionNumber: sNum,
          label: sSub.name ?? sessionFolderLabel(sNum),
          folderId: sSub.id,
          folderUrl: sUrl,
        });
        const [sDirect, sInnerSubs] = await Promise.all([
          listFilesInFolder(sSub.id),
          listSubfolders(sSub.id),
        ]);
        const sPhotosSub = sInnerSubs.find((s) => /^photos?$/i.test(s.name ?? ""));
        const sVideosSub = sInnerSubs.find((s) => /^videos?$/i.test(s.name ?? ""));
        const sOrigSub = sInnerSubs.find((s) => /^originals?$/i.test(s.name ?? ""));
        const [spList, svList, soList] = await Promise.all([
          sPhotosSub ? listMediaBranchFiles(sPhotosSub.id) : Promise.resolve([]),
          sVideosSub ? listMediaBranchFiles(sVideosSub.id) : Promise.resolve([]),
          sOrigSub ? listMediaBranchFiles(sOrigSub.id) : Promise.resolve([]),
        ]);
        for (const f of [
          ...spList,
          ...soList.filter((df) => !/^video\//i.test(df.mimeType ?? "")),
          ...sDirect.filter((df) => !/^video\//i.test(df.mimeType ?? "")),
        ]) {
          rawPhotos.push({ ...f, _sessionNumber: sNum, _sessionFolderUrl: sUrl });
        }
        for (const f of [
          ...svList,
          ...soList.filter((df) => /^video\//i.test(df.mimeType ?? "")),
          ...sDirect.filter((df) => /^video\//i.test(df.mimeType ?? "")),
        ]) {
          rawVideos.push({ ...f, _sessionNumber: sNum, _sessionFolderUrl: sUrl });
        }
      }
      sessionFolders.sort((a, b) => a.sessionNumber - b.sessionNumber);
    }

    // Also search by appProperties.projectId in case files were uploaded under another folder path
    if (hints?.projectId && hints?.eventId && rawPhotos.length === 0 && rawVideos.length === 0) {
      const byProj = await queryAllDriveFilesPaginated(
        `trashed=false and mimeType!='${FOLDER}' and appProperties has { key='projectId' and value='${esc(hints.projectId)}' }`
      );
      for (const f of byProj) {
        if (isSkippedFile(f)) continue;
        if (f.appProperties?.eventId !== hints.eventId) continue; // only files stamped with this exact event
        if (/^video\//i.test(f.mimeType ?? "") || /\.(mp4|mov|mxf|avi|mkv|m4v|mts)$/i.test(f.name ?? "")) {
          rawVideos.push(f);
        } else {
          rawPhotos.push(f);
        }
      }
    }

    const photos = assignBatchNumbersByTime(dedupeDriveFiles(rawPhotos, "photo"));
    const videos = assignBatchNumbersByTime(dedupeDriveFiles(rawVideos, "video"));
    const proofs = rawProofs.map((f) => ({
      key: f.id,
      fileName: f.name ?? f.id,
      sizeBytes: Number(f.size ?? 0),
      uploadedAt: f.createdTime,
      driveWebUrl: f.webViewLink ?? driveWebViewUrl(f.id),
    }));

    if (!evFolder && photos.length === 0 && videos.length === 0 && proofs.length === 0) {
      return null;
    }

    return {
      folderUrl: evFolder ? (evFolder.webViewLink ?? `https://drive.google.com/drive/folders/${evFolder.id}`) : undefined,
      folderPath: evFolder ? `All Projects / ${chosenMemName} / ${evFolder.name ?? evClean}` : undefined,
      photos,
      videos,
      proofs,
      sessionFolders,
    };
  } catch {
    return null;
  }
}

/** Delete a photo/video (and its preview / low-res copy) from Drive and give the bytes back to the usage counter. */
export async function deletePhoto(c: Ctx, key: string, sizeBytes: number, extraKeys: (string | undefined)[] = []) {
  if (!DRIVE_ID.test(key)) {
    if (sizeBytes > 0) await bumpUsage(c, -sizeBytes);
    return { deletedFromDrive: false, freedBytes: sizeBytes };
  }
  let actualBytes = sizeBytes;
  let exists = true;
  try {
    const f = await getFile(key);
    assertOwn(c, f);
    if (!actualBytes && f.size) actualBytes = Number(f.size) || 0;
  } catch (e) {
    if ((e as { driveStatus?: number }).driveStatus === 404) {
      exists = false;
    } else {
      throw e;
    }
  }
  const del = async (id: string) => {
    const r = await dfetch(`${getDriveApi()}/files/${id}`, { method: "DELETE" });
    if (!r.ok && r.status !== 404) throw await driveError(r);
  };
  if (exists) await del(key);
  for (const k of extraKeys) if (k && DRIVE_ID.test(k)) await del(k).catch(() => {});
  if (actualBytes > 0) await bumpUsage(c, -actualBytes);
  return { deletedFromDrive: true, freedBytes: actualBytes };
}

export async function checkStorageReachable(): Promise<{ ok: boolean; error?: string }> {
  try { await dj(`${getDriveApi()}/about?fields=user`); return { ok: true }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "unreachable" }; }
}

// ---------------- per-studio usage counter (stored as a doc, like everything else in this app) ----------------
interface StorageUsageDoc { id: "usage"; usedBytes: number; limitBytes: number; lastAlertAt?: string }

export async function getUsage(c: Ctx): Promise<{ usedBytes: number; limitBytes: number; pct: number }> {
  const doc = await c.docs.get<StorageUsageDoc>("storageUsage", "usage");
  const usedBytes = doc?.usedBytes ?? 0;
  return { usedBytes, limitBytes: STORAGE_LIMIT_BYTES, pct: Math.min(100, Math.round((usedBytes / STORAGE_LIMIT_BYTES) * 1000) / 10) };
}
let usageLock: Promise<unknown> = Promise.resolve();
/** Parallel uploads confirm at the same moment — queue the counter updates so none is lost. */
function bumpUsage(c: Ctx, deltaBytes: number): Promise<void> {
  const run = usageLock.then(() => bumpUsageNow(c, deltaBytes));
  usageLock = run.catch(() => {});
  return run;
}
async function bumpUsageNow(c: Ctx, deltaBytes: number) {
  const doc = await c.docs.get<StorageUsageDoc>("storageUsage", "usage");
  const usedBytes = Math.max(0, (doc?.usedBytes ?? 0) + deltaBytes);
  await c.docs.put("storageUsage", { id: "usage", usedBytes, limitBytes: STORAGE_LIMIT_BYTES, lastAlertAt: doc?.lastAlertAt });
}
/** 80% / 95% thresholds — never auto-upgrades, just flags so the admin decides. Call after any upload. */
export async function alertIfNeeded(c: Ctx): Promise<{ level: "ok" | "warn" | "critical"; pct: number } | null> {
  const { usedBytes, pct } = await getUsage(c);
  const level = pct >= 95 ? "critical" : pct >= 80 ? "warn" : "ok";
  if (level === "ok") return null;
  const doc = await c.docs.get<StorageUsageDoc>("storageUsage", "usage");
  await c.docs.put("storageUsage", { id: "usage", usedBytes, limitBytes: STORAGE_LIMIT_BYTES, lastAlertAt: new Date().toISOString() });
  return { level, pct };
}

// ---------------- Studio SOP: Low-Resolution Photo Conversion & Client Gallery Drive Helpers ----------------

const IMAGE_OR_PDF_EXT = /\.(jpe?g|jfif|png|webp|tiff?|avif|gif|bmp|heic|heif|cr2|cr3|nef|arw|dng|raf|rw2|orf|pef|srw|pdf)$/i;
const IMAGE_OR_PDF_MIME = /^(image\/|application\/pdf$)/i;

export interface DriveSourceFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdTime?: string;
  parentFolderId?: string;
  isPdf: boolean;
}

/** Extract a clean Google Drive Folder/File ID from a Drive URL or raw ID. */
export function extractDriveFolderId(urlOrId?: string): string | undefined {
  if (!urlOrId) return undefined;
  const s = urlOrId.trim();
  const folderMatch = s.match(/\/folders\/([A-Za-z0-9_-]{10,200})/);
  if (folderMatch) return folderMatch[1];
  const fileMatch = s.match(/\/d\/([A-Za-z0-9_-]{10,200})/);
  if (fileMatch) return fileMatch[1];
  const idParam = s.match(/[?&]id=([A-Za-z0-9_-]{10,200})/);
  if (idParam) return idParam[1];
  if (DRIVE_ID.test(s) && !s.startsWith("local/") && !UPLOAD_TOKEN.test(s)) return s;
  return undefined;
}

function toDriveSourceFile(f: DriveFile): DriveSourceFile | null {
  if (f.trashed || f.mimeType === FOLDER) return null;
  const role = f.appProperties?.role;
  if (role === "thumb" || role === "lowres" || role === "archived" || f.appProperties?.archived === "1") return null;
  const name = f.name ?? f.id;
  const mime = f.mimeType ?? "image/jpeg";
  // Exclude video files
  if (/^video\//i.test(mime) || /\.(mp4|mov|mxf|avi|mkv|m4v|mts|webm|3gp|r3d|braw)$/i.test(name)) return null;
  const isPdf = /^application\/pdf$/i.test(mime) || /\.pdf$/i.test(name);
  const isImg = /^image\//i.test(mime) || IMAGE_OR_PDF_EXT.test(name);
  if (!isPdf && !isImg) return null;
  return {
    id: f.id,
    name,
    mimeType: isPdf ? "application/pdf" : mime,
    sizeBytes: Number(f.size ?? 0),
    createdTime: f.createdTime,
    parentFolderId: f.parents?.[0],
    isPdf,
  };
}

export interface SiblingLowResFolderInfo {
  mediaFolderId: string;
  mediaFolderUrl: string;
  originalFolderId: string;
  originalFolderUrl: string;
  lowresFolderId: string;
  lowresFolderUrl: string;
  thumbsFolderId?: string;
}

/**
 * Resolve and ensure the sibling `Low-Resolution` folder directly alongside an original file's `Original` folder
 * (e.g. `<Crew>/<Shoot>/Upload 01 – First Upload/Photos/Original` -> `<Crew>/<Shoot>/Upload 01 – First Upload/Photos/Low-Resolution`).
 * Guarantees converted Low-Res files always appear right inside the same Google Drive tree where the crew uploaded!
 */
export async function resolveSiblingLowResFolderForFile(
  origFileId: string,
  mediaType: "photo" | "video",
  generateThumbnails = true
): Promise<SiblingLowResFolderInfo> {
  return await withFolderRetry(async () => {
    const origFile = await getFile(origFileId);
    const parentId = origFile.parents?.[0];
    if (!parentId) throw badRequest("Original file has no parent folder in Google Drive");
    return await resolveSiblingLowResFromParentFolder(parentId, mediaType, generateThumbnails);
  });
}

/**
 * Resolve and ensure the sibling `Low-Resolution` folder starting from an original parent folder ID
 * (`Original`, `Photos`/`Videos`, `Upload XX`, or shoot root folder).
 */
export async function resolveSiblingLowResFromParentFolder(
  folderIdOrUrl: string,
  mediaType: "photo" | "video",
  generateThumbnails = true
): Promise<SiblingLowResFolderInfo> {
  const startId = extractDriveFolderId(folderIdOrUrl);
  if (!startId) throw badRequest("Invalid Google Drive folder link or ID");
  return await withFolderRetry(async () => {
    let pFolder = await getFile(startId);
    if (pFolder.mimeType !== FOLDER && pFolder.parents?.[0]) {
      pFolder = await getFile(pFolder.parents[0]);
    }
    const branchLabel = mediaType === "video" ? "Videos" : "Photos";

    // If caller passed a shoot root folder that contains `Upload 01...` session folders, descend into the latest session folder
    const startName = (pFolder.name ?? "").trim();
    if (!/^(original|raw)s?$/i.test(startName) && !/^(photos?|videos?)$/i.test(startName) && !/^upload\s*(session\s*)?0?\d+/i.test(startName)) {
      const subs = await listSubfolders(pFolder.id);
      const branchMatch = subs.find((s) => (s.name ?? "").toLowerCase() === branchLabel.toLowerCase());
      const sessionSubs = subs
        .filter((s) => /^upload\s*(session\s*)?0?\d+/i.test(s.name ?? ""))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", undefined, { numeric: true }));
      if (!branchMatch && sessionSubs.length > 0) {
        pFolder = sessionSubs[sessionSubs.length - 1];
      }
    }

    const pName = (pFolder.name ?? "").trim();
    let mediaFolderId: string;
    let mediaFolderUrl: string;
    let originalFolderId: string;
    let originalFolderUrl: string;

    if (/^(original|raw)s?$/i.test(pName) && pFolder.parents?.[0]) {
      // Crew structure: .../Photos/Original -> sibling .../Photos/Low-Resolution
      mediaFolderId = pFolder.parents[0];
      const mediaMeta = await getFile(mediaFolderId);
      mediaFolderUrl = mediaMeta.webViewLink ?? `https://drive.google.com/drive/folders/${mediaFolderId}`;
      originalFolderId = pFolder.id;
      originalFolderUrl = pFolder.webViewLink ?? `https://drive.google.com/drive/folders/${pFolder.id}`;
    } else if (/^(photos?|videos?)$/i.test(pName)) {
      // Legacy crew structure: .../Photos -> Original (if exists) & sibling .../Photos/Low-Resolution
      mediaFolderId = pFolder.id;
      mediaFolderUrl = pFolder.webViewLink ?? `https://drive.google.com/drive/folders/${pFolder.id}`;
      const subs = await listSubfolders(mediaFolderId);
      const origSub = subs.find((s) => /^(original|raw)s?$/i.test(s.name ?? ""));
      originalFolderId = origSub?.id ?? mediaFolderId;
      originalFolderUrl = origSub?.webViewLink ?? `https://drive.google.com/drive/folders/${originalFolderId}`;
    } else {
      // Session or shoot folder: ensure <Photos|Videos>/Original and <Photos|Videos>/Low-Resolution
      mediaFolderId = await childFolder(pFolder.id, branchLabel);
      const mediaMeta = await getFile(mediaFolderId);
      mediaFolderUrl = mediaMeta.webViewLink ?? `https://drive.google.com/drive/folders/${mediaFolderId}`;
      originalFolderId = await childFolder(mediaFolderId, "Original");
      const origMeta = await getFile(originalFolderId);
      originalFolderUrl = origMeta.webViewLink ?? `https://drive.google.com/drive/folders/${originalFolderId}`;
    }

    const lowresFolderId = await childFolder(mediaFolderId, "Low-Resolution");
    const lrMeta = await getFile(lowresFolderId);
    const lowresFolderUrl = lrMeta.webViewLink ?? `https://drive.google.com/drive/folders/${lowresFolderId}`;

    // Keep Selected & Important sibling folders ready alongside Original & Low-Resolution
    await childFolder(mediaFolderId, "Selected").catch(() => undefined);
    await childFolder(mediaFolderId, "Important").catch(() => undefined);

    let thumbsFolderId: string | undefined;
    if (generateThumbnails && mediaType === "photo") {
      thumbsFolderId = await childFolder(lowresFolderId, "Thumbnails");
    }

    return {
      mediaFolderId,
      mediaFolderUrl,
      originalFolderId,
      originalFolderUrl,
      lowresFolderId,
      lowresFolderUrl,
      thumbsFolderId,
    };
  });
}

/** Check if a Drive file exists, is not trashed, and (optionally) lives inside `expectedParentId`. */
export async function isDriveFileInFolder(fileId?: string | null, expectedParentId?: string | null): Promise<boolean> {
  if (!fileId || !DRIVE_ID.test(fileId)) return false;
  try {
    const f = await getFile(fileId);
    if (!f || f.trashed) return false;
    if (expectedParentId && DRIVE_ID.test(expectedParentId)) {
      return Array.isArray(f.parents) && f.parents.includes(expectedParentId);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Retrieve all supported original image & PDF files for a project using full Google Drive pagination.
 * Supports:
 *  1) All explicit folderUrls / folderIdOrUrl (recursively walks Upload 01..N, Photos, Original, RAW, etc. across all pages)
 *  2) Crew shoot folders in Drive (All Projects / <Crew> / <Date · Client · Event> / ...)
 *  3) Project folder in Drive (All Projects / <YYYY-MM Client> / Photos)
 *  4) Files tagged with appProperties.projectId
 *  5) Explicit fileKeys from handover records
 */
export async function listAllOriginalPhotosForProject(
  c: Ctx,
  opts: {
    projectId: string;
    eventId?: string;
    folderIdOrUrl?: string;
    folderUrls?: string[];
    clientName?: string;
    eventName?: string;
    eventDate?: string;
    memberName?: string;
    fileKeys?: string[];
    selectedOnly?: boolean;
  }
): Promise<{
  originalFolderId?: string;
  originalFolderUrl?: string;
  files: DriveSourceFile[];
}> {
  if (!storageConfigured()) {
    throw badRequest("Google Drive is not configured. Please check GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN in backend/.env.");
  }

  const byId = new Map<string, DriveSourceFile>();
  const candidateFolderIds = Array.from(
    new Set(
      [opts.folderIdOrUrl, ...(opts.folderUrls ?? [])]
        .map((u) => extractDriveFolderId(u))
        .filter((id): id is string => !!id)
    )
  );
  let originalFolderId = candidateFolderIds[0];
  let originalFolderUrl: string | undefined;

  // If Admin explicitly selected specific photos (`selectedOnly: true`), only hydrate those exact fileKeys!
  if (opts.selectedOnly && opts.fileKeys && opts.fileKeys.length > 0) {
    const validKeys = opts.fileKeys.filter((k) => DRIVE_ID.test(k) && !k.startsWith("local/") && !UPLOAD_TOKEN.test(k));
    await Promise.all(
      validKeys.map(async (k) => {
        try {
          const f = await getFile(k);
          const sf = toDriveSourceFile(f);
          if (sf) {
            byId.set(sf.id, sf);
            if (!originalFolderId && f.parents?.[0]) {
              originalFolderId = f.parents[0];
              originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
            }
          }
        } catch {
          // ignore unreachable key
        }
      })
    );
    const files = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { originalFolderId, originalFolderUrl, files };
  }

  const visitedFolders = new Set<string>();
  const SKIP_PHOTO_SUBFOLDER = /^(low[- ]?res(olution)?|thumbs?|thumbnails?|selected|important|verification|proofs?|screenshots?|videos?|reset\s*archive)$/i;

  const collectFromFolder = async (folderId: string, depth = 0): Promise<void> => {
    if (visitedFolders.has(folderId) || depth > 5) return;
    visitedFolders.add(folderId);

    const direct = await listFilesInFolder(folderId);
    for (const f of direct) {
      const sf = toDriveSourceFile(f);
      if (sf) byId.set(sf.id, sf);
    }

    if (depth >= 5) return;
    const subs = await listSubfolders(folderId);
    for (const sub of subs) {
      const subName = (sub.name ?? "").trim();
      if (SKIP_PHOTO_SUBFOLDER.test(subName)) continue;
      if (/^(original|raw)s?$/i.test(subName) || /^photos?$/i.test(subName)) {
        originalFolderId = sub.id;
        originalFolderUrl = sub.webViewLink ?? `https://drive.google.com/drive/folders/${sub.id}`;
      }
      await collectFromFolder(sub.id, depth + 1);
    }
  };

  // 1. Scan ALL provided folder IDs / URLs (e.g. event folders + Upload 01 / Upload 02 session folders across all crew)
  for (const fid of candidateFolderIds) {
    try {
      const folderMeta = await getFile(fid);
      if (folderMeta.trashed) continue;
      if (folderMeta.mimeType === FOLDER) {
        if (!originalFolderUrl) {
          originalFolderUrl = folderMeta.webViewLink ?? `https://drive.google.com/drive/folders/${folderMeta.id}`;
        }
        await collectFromFolder(fid, 0);
      } else {
        const sf = toDriveSourceFile(folderMeta);
        if (sf) byId.set(sf.id, sf);
        if (folderMeta.parents?.[0]) {
          originalFolderId = folderMeta.parents[0];
          originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
        }
      }
    } catch {
      // continue scanning other folders
    }
  }

  // 2. Also discover via Crew Shoot Folders in Google Drive ("All Projects / <Crew> / <Date · Client · Event> / ...")
  // so photos dropped directly into Drive or uploaded by co-assigned crew members are never missed.
  if (!opts.folderIdOrUrl || byId.size === 0 || candidateFolderIds.length > 0) {
    try {
      const root = await findOne(`mimeType='${FOLDER}' and trashed=false and name='All Projects' and '${esc(getRootParent() || "root")}' in parents`);
      if (root) {
        const crewFolders = await listSubfolders(root.id);
        const cLower = (opts.clientName ?? "").trim().toLowerCase();
        const eLower = (opts.eventName ?? "").trim().toLowerCase();
        for (const cf of crewFolders) {
          const cfName = (cf.name ?? "").toLowerCase();
          if (cf.appProperties?.role === "project") {
            if (byId.size === 0 && (cf.appProperties?.projectId === opts.projectId || (cLower.length > 2 && cfName.includes(cLower)))) {
              await collectFromFolder(cf.id, 0);
              if (!originalFolderId) {
                originalFolderId = cf.id;
                originalFolderUrl = cf.webViewLink ?? `https://drive.google.com/drive/folders/${cf.id}`;
              }
            }
            continue;
          }
          const shootFolders = await listSubfolders(cf.id);
          for (const sf of shootFolders) {
            const sfName = (sf.name ?? "").toLowerCase();
            const matchesClient = cLower.length > 2 && sfName.includes(cLower);
            const matchesEvent = eLower.length > 2 && sfName.includes(eLower);
            const exactEventShoot = matchesClient && (!eLower || matchesEvent || shootFolders.length === 1);
            const fallbackSingleShoot = byId.size === 0 && ((matchesEvent && shootFolders.length === 1) || (!cLower && shootFolders.length === 1));
            if (exactEventShoot || fallbackSingleShoot) {
              if (!originalFolderId) {
                originalFolderId = sf.id;
                originalFolderUrl = sf.webViewLink ?? `https://drive.google.com/drive/folders/${sf.id}`;
              }
              await collectFromFolder(sf.id, 0);
            }
          }
        }
      }
    } catch {
      // ignore Drive root scan errors if explicit folders already succeeded
    }
  }

  // 3. Query by appProperties.projectId across all pages so tagged uploads are never missed
  if (opts.projectId) {
    try {
      const eventClause = opts.eventId
        ? ` and appProperties has { key='eventId' and value='${esc(opts.eventId)}' }`
        : "";
      const tagged = await queryAllDriveFilesPaginated(
        `trashed=false and mimeType!='${FOLDER}' and appProperties has { key='projectId' and value='${esc(opts.projectId)}' }${byId.size > 0 && opts.eventId ? eventClause : ""}`
      );
      for (const f of tagged) {
        if (opts.eventId && f.appProperties?.eventId && f.appProperties.eventId !== opts.eventId && byId.size > 0) continue;
        const sf = toDriveSourceFile(f);
        if (sf) {
          byId.set(sf.id, sf);
          if (!originalFolderId && f.parents?.[0]) {
            originalFolderId = f.parents[0];
            originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
          }
        }
      }
    } catch {
      // ignore query fallback error
    }
  }

  // 4. Hydrate any explicit fileKeys from handover records
  if (opts.fileKeys?.length) {
    const validKeys = opts.fileKeys.filter((k) => DRIVE_ID.test(k) && !k.startsWith("local/") && !UPLOAD_TOKEN.test(k) && !byId.has(k));
    await Promise.all(
      validKeys.map(async (k) => {
        try {
          const f = await getFile(k);
          const sf = toDriveSourceFile(f);
          if (sf) {
            byId.set(sf.id, sf);
            if (!originalFolderId && f.parents?.[0]) {
              originalFolderId = f.parents[0];
              originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
            }
          }
        } catch {
          // ignore unreachable key
        }
      })
    );
  }

  const files = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { originalFolderId, originalFolderUrl, files };
}

/**
 * Find or create the "Low Resolution" folder inside the project's Google Drive folder (and optional "Thumbnails" subfolder).
 * Never creates duplicates; verifies folder metadata in Google Drive.
 */
export async function ensureLowResolutionFolders(
  c: Ctx,
  projectId: string,
  clientName?: string,
  generateThumbnails = true
): Promise<{
  projectFolderId: string;
  lowresFolderId: string;
  lowresFolderUrl: string;
  thumbsFolderId?: string;
}> {
  return await withFolderRetry(async () => {
    let projFolderId: string;
    try {
      projFolderId = await projectFolder(c, projectId);
    } catch {
      // If project doc doesn't exist in d_projects yet, create project folder using clientName
      const rootId = await rootFolder();
      const label = cleanName(`${new Date().toISOString().slice(0, 7)} ${clientName || projectId}`);
      const existing = await findOne(
        `mimeType='${FOLDER}' and trashed=false and appProperties has { key='projectId' and value='${esc(projectId)}' } and appProperties has { key='role' and value='project' }`
      );
      projFolderId = existing?.id ?? (await createFolder(label, rootId, { projectId, studioId: c.studio.id, role: "project" })).id;
    }

    const lowresFolderId = await childFolder(projFolderId, "Low Resolution");
    const lowresMeta = await getFile(lowresFolderId);
    const lowresFolderUrl = lowresMeta.webViewLink ?? `https://drive.google.com/drive/folders/${lowresFolderId}`;

    let thumbsFolderId: string | undefined;
    if (generateThumbnails) {
      thumbsFolderId = await childFolder(lowresFolderId, "Thumbnails");
    }

    return {
      projectFolderId: projFolderId,
      lowresFolderId,
      lowresFolderUrl,
      thumbsFolderId,
    };
  });
}

export interface FunctionDriveFolderTree {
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
  photosSelectedFolderId?: string;
  photosImportantFolderId?: string;
  photosThumbsFolderId?: string;
  videosFolderId: string;
  videosFolderUrl: string;
  videosOriginalFolderId: string;
  videosOriginalFolderUrl: string;
  videosLowResFolderId: string;
  videosLowResFolderUrl: string;
  videosSelectedFolderId?: string;
}

/**
 * Mandatory Function-wise Google Drive Sibling Folder Structure (Spec Section 5):
 * Project Name/
 * └── <Function>/ (e.g. Reception, Wedding, Engagement, Muhurtham)
 *     ├── Photos/
 *     │   ├── Original/
 *     │   ├── Low-Resolution/
 *     │   ├── Selected/  (optional)
 *     │   └── Important/ (optional)
 *     └── Videos/
 *         ├── Original/
 *         ├── Low-Resolution/
 *         └── Selected/  (optional)
 *
 * Rules:
 * - Photos/Original and Photos/Low-Resolution are direct sibling children of Photos/
 * - Videos/Original and Videos/Low-Resolution are direct sibling children of Videos/
 * - Never creates Low-Resolution inside Original
 * - Never mixes photos & videos or different functions
 */
export async function ensureFunctionDriveFolders(
  c: Ctx,
  opts: {
    projectId: string;
    clientName?: string;
    functionName: string;
    generateThumbnails?: boolean;
    includeExportFolders?: boolean;
  }
): Promise<FunctionDriveFolderTree> {
  return await withFolderRetry(async () => {
    let projFolderId: string;
    try {
      projFolderId = await projectFolder(c, opts.projectId);
    } catch {
      const rootId = await rootFolder();
      const label = cleanName(`${new Date().toISOString().slice(0, 7)} ${opts.clientName || opts.projectId}`);
      const existing = await findOne(
        `mimeType='${FOLDER}' and trashed=false and appProperties has { key='projectId' and value='${esc(opts.projectId)}' } and appProperties has { key='role' and value='project' }`
      );
      projFolderId = existing?.id ?? (await createFolder(label, rootId, { projectId: opts.projectId, studioId: c.studio.id, role: "project" })).id;
    }

    const projMeta = await getFile(projFolderId);
    const projectFolderUrl = projMeta.webViewLink ?? `https://drive.google.com/drive/folders/${projFolderId}`;

    const fnClean = cleanName(opts.functionName || "Reception", 80);
    const functionFolderId = await childFolder(projFolderId, fnClean);
    const fnMeta = await getFile(functionFolderId);
    const functionFolderUrl = fnMeta.webViewLink ?? `https://drive.google.com/drive/folders/${functionFolderId}`;

    // Photos branch: Photos -> Original & Low-Resolution (sibling children of Photos)
    const photosFolderId = await childFolder(functionFolderId, "Photos");
    const photosMeta = await getFile(photosFolderId);
    const photosFolderUrl = photosMeta.webViewLink ?? `https://drive.google.com/drive/folders/${photosFolderId}`;

    const photosOriginalFolderId = await childFolder(photosFolderId, "Original");
    const photosOrigMeta = await getFile(photosOriginalFolderId);
    const photosOriginalFolderUrl = photosOrigMeta.webViewLink ?? `https://drive.google.com/drive/folders/${photosOriginalFolderId}`;

    const photosLowResFolderId = await childFolder(photosFolderId, "Low-Resolution");
    const photosLrMeta = await getFile(photosLowResFolderId);
    const photosLowResFolderUrl = photosLrMeta.webViewLink ?? `https://drive.google.com/drive/folders/${photosLowResFolderId}`;

    let photosThumbsFolderId: string | undefined;
    if (opts.generateThumbnails !== false) {
      photosThumbsFolderId = await childFolder(photosLowResFolderId, "Thumbnails");
    }

    let photosSelectedFolderId: string | undefined;
    let photosImportantFolderId: string | undefined;
    if (opts.includeExportFolders !== false) {
      photosSelectedFolderId = await childFolder(photosFolderId, "Selected");
      photosImportantFolderId = await childFolder(photosFolderId, "Important");
    }

    // Videos branch: Videos -> Original & Low-Resolution (sibling children of Videos)
    const videosFolderId = await childFolder(functionFolderId, "Videos");
    const videosMeta = await getFile(videosFolderId);
    const videosFolderUrl = videosMeta.webViewLink ?? `https://drive.google.com/drive/folders/${videosFolderId}`;

    const videosOriginalFolderId = await childFolder(videosFolderId, "Original");
    const videosOrigMeta = await getFile(videosOriginalFolderId);
    const videosOriginalFolderUrl = videosOrigMeta.webViewLink ?? `https://drive.google.com/drive/folders/${videosOriginalFolderId}`;

    const videosLowResFolderId = await childFolder(videosFolderId, "Low-Resolution");
    const videosLrMeta = await getFile(videosLowResFolderId);
    const videosLowResFolderUrl = videosLrMeta.webViewLink ?? `https://drive.google.com/drive/folders/${videosLowResFolderId}`;

    let videosSelectedFolderId: string | undefined;
    if (opts.includeExportFolders !== false) {
      videosSelectedFolderId = await childFolder(videosFolderId, "Selected");
      await childFolder(videosFolderId, "Important");
    }

    return {
      projectFolderId: projFolderId,
      projectFolderUrl,
      functionFolderId,
      functionFolderUrl,
      photosFolderId,
      photosFolderUrl,
      photosOriginalFolderId,
      photosOriginalFolderUrl,
      photosLowResFolderId,
      photosLowResFolderUrl,
      photosSelectedFolderId,
      photosImportantFolderId,
      photosThumbsFolderId,
      videosFolderId,
      videosFolderUrl,
      videosOriginalFolderId,
      videosOriginalFolderUrl,
      videosLowResFolderId,
      videosLowResFolderUrl,
      videosSelectedFolderId,
    };
  });
}

function toDriveVideoSourceFile(f: DriveFile): DriveSourceFile | null {
  if (f.trashed || f.mimeType === FOLDER) return null;
  const role = f.appProperties?.role;
  if (role === "thumb" || role === "lowres" || role === "archived" || f.appProperties?.archived === "1") return null;
  const name = f.name ?? f.id;
  const mime = f.mimeType ?? "video/mp4";
  const isVid = /^video\//i.test(mime) || /\.(mp4|mov|mxf|avi|mkv|m4v|mts|webm|3gp|r3d|braw)$/i.test(name);
  if (!isVid) return null;
  return {
    id: f.id,
    name,
    mimeType: /^video\//i.test(mime) ? mime : "video/mp4",
    sizeBytes: Number(f.size ?? 0),
    createdTime: f.createdTime,
    parentFolderId: f.parents?.[0],
    isPdf: false,
  };
}

/**
 * Retrieve all supported original video files for a project/function using full Google Drive pagination.
 */
export async function listAllOriginalVideosForProject(
  c: Ctx,
  opts: {
    projectId: string;
    eventId?: string;
    folderIdOrUrl?: string;
    folderUrls?: string[];
    clientName?: string;
    eventName?: string;
    eventDate?: string;
    memberName?: string;
    fileKeys?: string[];
    selectedOnly?: boolean;
  }
): Promise<{
  originalFolderId?: string;
  originalFolderUrl?: string;
  files: DriveSourceFile[];
}> {
  if (!storageConfigured()) {
    throw badRequest("Google Drive is not configured. Please check GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN in backend/.env.");
  }

  const byId = new Map<string, DriveSourceFile>();
  const candidateFolderIds = Array.from(
    new Set(
      [opts.folderIdOrUrl, ...(opts.folderUrls ?? [])]
        .map((u) => extractDriveFolderId(u))
        .filter((id): id is string => !!id)
    )
  );
  let originalFolderId = candidateFolderIds[0];
  let originalFolderUrl: string | undefined;

  if (opts.selectedOnly && opts.fileKeys && opts.fileKeys.length > 0) {
    const validKeys = opts.fileKeys.filter((k) => DRIVE_ID.test(k) && !k.startsWith("local/") && !UPLOAD_TOKEN.test(k));
    await Promise.all(
      validKeys.map(async (k) => {
        try {
          const f = await getFile(k);
          const sf = toDriveVideoSourceFile(f);
          if (sf) {
            byId.set(sf.id, sf);
            if (!originalFolderId && f.parents?.[0]) {
              originalFolderId = f.parents[0];
              originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
            }
          }
        } catch {
          // ignore unreachable key
        }
      })
    );
    const files = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { originalFolderId, originalFolderUrl, files };
  }

  const visitedFolders = new Set<string>();
  const SKIP_VIDEO_SUBFOLDER = /^(low[- ]?res(olution)?|thumbs?|thumbnails?|selected|important|verification|proofs?|screenshots?|photos?|reset\s*archive)$/i;

  const collectVideosFromFolder = async (folderId: string, depth = 0): Promise<void> => {
    if (visitedFolders.has(folderId) || depth > 5) return;
    visitedFolders.add(folderId);

    const direct = await listFilesInFolder(folderId);
    for (const f of direct) {
      const sf = toDriveVideoSourceFile(f);
      if (sf) byId.set(sf.id, sf);
    }

    if (depth >= 5) return;
    const subs = await listSubfolders(folderId);
    for (const sub of subs) {
      const subName = (sub.name ?? "").trim();
      if (SKIP_VIDEO_SUBFOLDER.test(subName)) continue;
      if (/^(original|raw)s?$/i.test(subName) || /^videos?$/i.test(subName)) {
        originalFolderId = sub.id;
        originalFolderUrl = sub.webViewLink ?? `https://drive.google.com/drive/folders/${sub.id}`;
      }
      await collectVideosFromFolder(sub.id, depth + 1);
    }
  };

  for (const fid of candidateFolderIds) {
    try {
      const folderMeta = await getFile(fid);
      if (folderMeta.trashed) continue;
      if (folderMeta.mimeType === FOLDER) {
        if (!originalFolderUrl) {
          originalFolderUrl = folderMeta.webViewLink ?? `https://drive.google.com/drive/folders/${folderMeta.id}`;
        }
        await collectVideosFromFolder(fid, 0);
      } else {
        const sf = toDriveVideoSourceFile(folderMeta);
        if (sf) byId.set(sf.id, sf);
      }
    } catch {
      // continue scanning
    }
  }

  if (opts.fileKeys?.length) {
    const validKeys = opts.fileKeys.filter((k) => DRIVE_ID.test(k) && !k.startsWith("local/") && !UPLOAD_TOKEN.test(k) && !byId.has(k));
    await Promise.all(
      validKeys.map(async (k) => {
        try {
          const f = await getFile(k);
          const sf = toDriveVideoSourceFile(f);
          if (sf) {
            byId.set(sf.id, sf);
            if (!originalFolderId && f.parents?.[0]) {
              originalFolderId = f.parents[0];
              originalFolderUrl = `https://drive.google.com/drive/folders/${originalFolderId}`;
            }
          }
        } catch {
          // ignore
        }
      })
    );
  }

  const files = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { originalFolderId, originalFolderUrl, files };
}

/** Verify a Google Drive folder exists and return its verified webViewLink. */
export async function verifyAndGetDriveFolderUrl(folderId: string): Promise<{ id: string; name: string; url: string }> {
  if (!storageConfigured()) throw badRequest("Google Drive is not configured");
  if (!DRIVE_ID.test(folderId)) throw badRequest("Invalid Google Drive folder ID");
  const f = await getFile(folderId);
  return {
    id: f.id,
    name: f.name ?? "Low Resolution",
    url: f.webViewLink ?? `https://drive.google.com/drive/folders/${f.id}`,
  };
}

export async function downloadDriveFileBytes(fileId: string): Promise<Buffer> {
  return await downloadBytes(fileId);
}

export async function uploadBufferToDriveFolder(
  parentId: string,
  name: string,
  mime: string,
  bytes: Buffer,
  props: Record<string, string>
): Promise<string> {
  // Avoid creating duplicate Low-Res / Thumb files in the same folder when re-converting
  const existing = await findOne(
    `trashed=false and mimeType!='${FOLDER}' and '${esc(parentId)}' in parents and name='${esc(name)}'`
  ).catch(() => undefined);
  if (existing?.id) {
    const b = `crm${crypto.randomBytes(8).toString("hex")}`;
    const meta = JSON.stringify({ name, appProperties: props });
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${b}--`),
    ]);
    const updated = await dj<{ id: string }>(`${getDriveUpload()}/files/${existing.id}?uploadType=multipart&fields=id`, {
      method: "PATCH",
      headers: { "Content-Type": `multipart/related; boundary=${b}` },
      body,
    }).catch(() => null);
    if (updated?.id) return updated.id;
  }
  return await uploadSmall(parentId, name, mime, bytes, props);
}


