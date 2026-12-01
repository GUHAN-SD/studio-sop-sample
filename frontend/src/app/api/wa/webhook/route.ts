// Meta webhook: GET = one-time verification, POST = delivery status updates (sent, delivered, read, failed).
import { applyStatusUpdates, getSettings, verifySignature } from "@/server/wa/service";
import { ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const s = getSettings(studioOf(req));
  if (u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === s.verifyToken) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type Payload = { entry?: { changes?: { value?: { statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[] } }[] }[] };

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(studioOf(req), raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  let p: Payload = {};
  try { p = JSON.parse(raw); } catch { /* ignore */ }
  const statuses = (p.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? []);
  return ok({ updated: applyStatusUpdates(statuses) }); // always 200 so Meta does not keep retrying
}
