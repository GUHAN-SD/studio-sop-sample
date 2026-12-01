import type { WaSettings } from "./service.js";
import { config } from "../../config.js";

export interface SendResult { ok: boolean; id?: string; error?: string; retryable?: boolean }

export const normalizePhone = (raw: string) => {
  const d = (raw || "").replace(/\D/g, "");
  if (d.length === 10) return "91" + d;
  return d;
};
export const validPhone = (raw: string) => /^\d{11,15}$/.test(normalizePhone(raw));

export async function sendTemplate(s: WaSettings, to: string, template: string, params: string[]): Promise<SendResult> {
  const phone = normalizePhone(to);
  if (!validPhone(phone)) return { ok: false, error: `Invalid WhatsApp number "${to}"`, retryable: false };

  if (s.mode !== "live") {
    return { ok: true, id: `mock.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}` };
  }
  if (!s.phoneNumberId || !s.token) return { ok: false, error: "WhatsApp is not connected (Phone Number ID or token missing)", retryable: false };

  const base = config.waApiBase;
  const url = `${base}/${s.apiVersion || "v21.0"}/${s.phoneNumberId}/messages`;
  const body = {
    messaging_product: "whatsapp",
    to: phone,
    type: "template",
    template: {
      name: template,
      language: { code: s.language || "en" },
      components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }],
    },
  };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (res.ok && json.messages?.[0]?.id) return { ok: true, id: json.messages[0].id };
    const msg = json.error?.message || `HTTP ${res.status}`;
    return { ok: false, error: msg, retryable: res.status >= 500 || res.status === 429 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), retryable: true };
  }
}
