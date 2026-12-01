import { getSettings, publicSettings, saveSettings, type WaSettings } from "@/server/wa/service";
import { TEMPLATES } from "@/server/wa/templates";
import { body, fail, ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = getSettings(studioOf(req));
  return ok({ settings: publicSettings(s), templates: TEMPLATES });
}

export async function PUT(req: Request) {
  try {
    const patch = await body<Partial<WaSettings>>(req);
    if (patch.mode === "live" && (!patch.phoneNumberId && !getSettings(studioOf(req)).phoneNumberId)) throw new Error("Phone Number ID is required for live mode");
    return ok({ settings: publicSettings(saveSettings(studioOf(req), patch)) });
  } catch (e) { return fail(e); }
}
