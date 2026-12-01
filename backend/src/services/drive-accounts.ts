// Each studio connects ITS OWN Google Drive (Settings → Storage → Connect Google Drive).
// We keep one Google "refresh token" per studio (encrypted) in the studio_drive table; storage.ts uses it for every Drive call of that studio.
import crypto from "node:crypto";
import { config } from "../config.js";
import { row, run } from "../db/connection.js";
import { badRequest } from "../lib/errors.js";
import { nowIso } from "../lib/clock.js";
import { setDriveStudio } from "./drive-ctx.js";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const clientId = () => process.env.GOOGLE_CLIENT_ID ?? "";
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET ?? "";
export const redirectUri = () => process.env.GOOGLE_REDIRECT_URI || `${config.apiUrl}/api/v1/drive/callback`;
const baseUrl = () => (process.env.GOOGLE_API_BASE ?? "https://www.googleapis.com").replace(/\/$/, "");
const tokenUrl = () => (process.env.GOOGLE_API_BASE ? `${baseUrl()}/token` : "https://oauth2.googleapis.com/token");

// ---- encrypt the token at rest (AES-256-GCM). Key = DRIVE_TOKEN_KEY, else derived from the Google client secret. ----
const key = () => crypto.createHash("sha256").update(`drive-token|${process.env.DRIVE_TOKEN_KEY || clientSecret()}`).digest();
function enc(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}
function dec(blob: string): string | null {
  try {
    const [v, iv, tag, body] = blob.split(".");
    if (v !== "v1") return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch { return null; }
}

// ---- token cache: null = this studio has not connected its own Drive ----
const cache = new Map<string, string | null>();
export const ownTokenCached = (studioId?: string): boolean => !!studioId && !!cache.get(studioId);
export async function getOwnToken(studioId: string): Promise<string | null> {
  if (cache.has(studioId)) return cache.get(studioId) ?? null;
  const r = await row<{ refresh_token: string }>("SELECT refresh_token FROM studio_drive WHERE studio_id = ?", studioId);
  const t = r ? dec(r.refresh_token) : null;
  cache.set(studioId, t);
  return t;
}
/** Called by makeCtx / systemCtx: remember which studio this request is for and load its Drive token. */
export async function primeDriveStudio(studioId: string): Promise<void> {
  setDriveStudio(studioId);
  await getOwnToken(studioId);
}

export interface DriveStatus { connected: boolean; email?: string; connectedAt?: string; usesSharedDrive: boolean; required: boolean }
const ccmStudios = () => (process.env.DRIVE_CCM_STUDIOS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/** DRIVE_REQUIRE_OWN=1 → every studio (except those listed in DRIVE_CCM_STUDIOS) MUST connect its own Drive before uploading. */
export const requireOwn = (studioId: string) => process.env.DRIVE_REQUIRE_OWN === "1" && !ccmStudios().includes(studioId);
export async function driveStatus(studioId: string): Promise<DriveStatus> {
  const r = await row<{ email: string | null; connected_at: string }>("SELECT email, connected_at FROM studio_drive WHERE studio_id = ?", studioId);
  return { connected: !!r, email: r?.email ?? undefined, connectedAt: r?.connected_at, usesSharedDrive: !r && !requireOwn(studioId), required: requireOwn(studioId) };
}

// ---- sign-in with Google ----
const sign = (p: string) => crypto.createHmac("sha256", `drive-state|${clientSecret()}`).update(p).digest("base64url");
export function buildConnectUrl(studioId: string, userId: string): string {
  if (!clientId() || !clientSecret()) throw badRequest("Google sign-in is not set up on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in backend/.env).");
  const p = Buffer.from(JSON.stringify({ s: studioId, u: userId, e: Date.now() + 15 * 60_000, n: crypto.randomBytes(6).toString("hex") })).toString("base64url");
  const q = new URLSearchParams({ client_id: clientId(), redirect_uri: redirectUri(), response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent select_account", include_granted_scopes: "false", state: `${p}.${sign(p)}` });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
/** Google sent the owner back with ?code — swap it for a refresh token, find the Drive's e-mail, save it. Returns the studio id. */
export async function completeConnect(code: string, state: string): Promise<{ studioId: string; email?: string }> {
  const [p, sig] = state.split(".");
  if (!p || !sig || sig !== sign(p)) throw badRequest("This sign-in link is not valid. Please try Connect again.");
  const st = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { s: string; e: number };
  if (!st.s || st.e < Date.now()) throw badRequest("This sign-in link expired. Please try Connect again.");
  const r = await fetch(tokenUrl(), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: clientId(), client_secret: clientSecret(), redirect_uri: redirectUri(), grant_type: "authorization_code" }) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (!r.ok || !j.access_token) throw badRequest(`Google sign-in failed (${j.error ?? r.status}). Please try again.`);
  if (!j.refresh_token) throw badRequest("Google did not give long-term access. Remove this app at myaccount.google.com/permissions and click Connect again.");
  if (j.scope && !j.scope.includes("drive.file")) throw badRequest("Please tick the Google Drive permission on the Google screen and try again.");
  let email: string | undefined;
  try {
    const a = await fetch(`${baseUrl()}/drive/v3/about?fields=user(emailAddress)`, { headers: { Authorization: `Bearer ${j.access_token}` } });
    email = ((await a.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
  } catch { /* the e-mail is only for display */ }
  await run(
    `INSERT INTO studio_drive (studio_id, refresh_token, email, connected_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (studio_id) DO UPDATE SET refresh_token = EXCLUDED.refresh_token, email = EXCLUDED.email, connected_at = EXCLUDED.connected_at`,
    st.s, enc(j.refresh_token), email ?? null, nowIso(),
  );
  cache.set(st.s, j.refresh_token);
  return { studioId: st.s, email };
}
export async function disconnectDrive(studioId: string): Promise<void> {
  const t = await getOwnToken(studioId);
  await run("DELETE FROM studio_drive WHERE studio_id = ?", studioId);
  cache.set(studioId, null);
  if (t && !process.env.GOOGLE_API_BASE) { try { await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: "POST" }); } catch { /* best effort */ } }
}
