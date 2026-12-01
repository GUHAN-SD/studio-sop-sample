// Browser side of the WhatsApp reminder backend (/api/reminders/*, /api/wa/*).
import type { CrewRole, Member, Project, ReminderRule } from "./types";

type SyncState = { members: Member[]; crewRoles: CrewRole[]; brand: { id: string } };

export const STUDIO_HEADER = (studioId: string) => ({ "x-studio-id": studioId.replace(/[^\w-]/g, "").slice(0, 64) || "studio_default", "content-type": "application/json" });

/** The shoots of these projects, in the backend's shape. */
export const shootsPayload = (s: SyncState, projects: Project[]) =>
  projects.flatMap((p) =>
    p.events.map((e) => ({
      id: `${p.id}__${e.id}`,
      projectId: p.id,
      client: p.clientName,
      shootType: e.name,
      date: e.date,
      startTime: e.callTime || undefined,
      place: e.venue,
      mapUrl: e.mapUrl,
      cancelled: !!e.cancelled || p.stage === "cancelled" || p.state === "archived",
      team: e.slots
        .filter((sl) => sl.memberId)
        .map((sl) => {
          const m = s.members.find((x) => x.id === sl.memberId);
          return m && m.phone ? { memberId: m.id, name: m.name, phone: m.phone, role: s.crewRoles.find((r) => r.id === sl.roleId)?.name } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x),
    })),
  );

let warned = false;
async function call<T>(studioId: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...STUDIO_HEADER(studioId), ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** Fire-and-forget: tell the backend the team for these shoots. notify = send "you are assigned" to new members. */
export function syncShootsToServer(s: SyncState, projects: Project[], notify: boolean, full = false) {
  if (typeof window === "undefined") return Promise.resolve(null);
  return call(s.brand.id, "/api/reminders/sync", { method: "POST", body: JSON.stringify({ shoots: shootsPayload(s, projects), notify, full }) })
    .catch((e) => { if (!warned) { warned = true; console.warn("[reminders] backend not reachable:", e.message); } return null; });
}

export interface JobView {
  id: string; shoot_id: string; member_id: string; kind: string; offset_days: number; shoot_date: string; send_at: string; status: string; tries: number;
  last_error: string | null; to_phone: string; to_name: string; template: string; params: string[]; text: string; sent_at: string | null;
  client_name: string; shoot_type: string; project_id: string | null;
}
export interface WaSettingsView {
  mode: "mock" | "live"; phoneNumberId: string; wabaId: string; token: string; apiVersion: string; language: string; verifyToken: string; appSecret: string;
  studioName: string; paused: boolean; templates: Record<string, string>; connected: boolean;
}
export interface TemplateInfo { key: string; defaultName: string; label: string; body: string; params: string[] }

export const waApi = {
  rules: (studio: string) => call<{ rules: ReminderRule[] }>(studio, "/api/reminders/rules"),
  saveRules: (studio: string, rules: ReminderRule[]) => call<{ rules: ReminderRule[] }>(studio, "/api/reminders/rules", { method: "PUT", body: JSON.stringify({ rules }) }),
  jobs: (studio: string, status?: string) => call<{ jobs: JobView[]; counts: Record<string, number> }>(studio, `/api/reminders/jobs${status ? `?status=${status}` : ""}`),
  action: (studio: string, id: string, action: "retry" | "manual_sent" | "cancel") => call(studio, `/api/reminders/jobs/${id}`, { method: "POST", body: JSON.stringify({ action }) }),
  runNow: (studio: string) => call<{ picked: number; sent: number; failed: number }>(studio, "/api/reminders/run", { method: "POST" }),
  settings: (studio: string) => call<{ settings: WaSettingsView; templates: Record<string, TemplateInfo> }>(studio, "/api/wa/settings"),
  saveSettings: (studio: string, s: Partial<WaSettingsView>) => call<{ settings: WaSettingsView }>(studio, "/api/wa/settings", { method: "PUT", body: JSON.stringify(s) }),
  test: (studio: string, to: string) => call<{ ok: boolean; mode: string; text: string; id?: string }>(studio, "/api/wa/test", { method: "POST", body: JSON.stringify({ to }) }),
};

/** wa.me link for the manual fallback. */
export const waMe = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
