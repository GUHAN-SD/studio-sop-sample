// Settings → Storage → "Connect Google Drive": each studio owner links their own Google Drive.
import { Router, type Request, type Response } from "express";
import { config } from "../../config.js";
import { buildConnectUrl, completeConnect, disconnectDrive, driveStatus } from "../../services/drive-accounts.js";
import { forgetStudioDrive } from "../../services/storage.js";
import { log } from "../../services/ctx.js";
import { ownerOnly } from "../middleware.js";
import { h } from "../util.js";

export const driveApi = Router();
driveApi.get("/drive/status", h(async (req) => await driveStatus(req.ctx.studio.id)));
driveApi.post("/drive/connect", ownerOnly, h(async (req) => ({ url: buildConnectUrl(req.ctx.studio.id, req.ctx.user.id) })));
driveApi.post("/drive/disconnect", ownerOnly, h(async (req) => {
  await disconnectDrive(req.ctx.studio.id);
  forgetStudioDrive(req.ctx.studio.id);
  await log(req.ctx, "Storage", "Updated", "Google Drive disconnected", "/settings?tab=storage");
  return await driveStatus(req.ctx.studio.id);
}));

/** Google sends the owner's browser here (no login header possible) — the signed `state` tells us which studio it is. */
export async function driveCallback(req: Request, res: Response) {
  const back = (qs: string) => res.redirect(`${config.appUrl}/settings?tab=storage&${qs}`);
  try {
    if (typeof req.query.error === "string") return back(`drive=error&msg=${encodeURIComponent("Google permission was not given")}`);
    const out = await completeConnect(String(req.query.code ?? ""), String(req.query.state ?? ""));
    forgetStudioDrive(out.studioId);
    return back("drive=connected");
  } catch (e) {
    return back(`drive=error&msg=${encodeURIComponent(e instanceof Error ? e.message : "Could not connect")}`);
  }
}
