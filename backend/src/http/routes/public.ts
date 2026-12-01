// Links the CLIENT opens — no login. The token in the URL is the key; every handler runs as the studio, never as a user.
import { Router } from "express";
import { resolvePublicToken, getStudioBySlug } from "../../db/repo.js";
import { lockStudio, tx } from "../../db/connection.js";
import { notFound, paymentRequired } from "../../lib/errors.js";
import { isUsable } from "../../domain/plans.js";
import { systemCtx, type Ctx } from "../../services/ctx.js";
import * as S from "../../services/sales.js";
import * as Post from "../../services/post.js";
import * as I from "../../services/intake.js";
import * as LowRes from "../../services/lowres.js";
import { portalView } from "../../services/portal.js";
import { h, limit, param } from "../util.js";
import type { Response } from "express";
import type { Request } from "express";
import { feature } from "../../services/ctx.js";

export const pub = Router();
/** Client actions that change data: one transaction, locked per studio once the link says which studio it is (see open()). */
const hw = (fn: (req: Request, res: Response) => Promise<unknown>) => h<Request>((req, res) => tx(() => fn(req, res)));
pub.use(limit("public", 120, 15 * 60_000));

async function open(token: string, kind: "proposal" | "review" | "portal"): Promise<{ c: Ctx; ref: string }> {
  const r = await resolvePublicToken(token, kind);
  if (!r) throw notFound("This link is not valid");
  await lockStudio(r.studio_id);
  const c = await systemCtx(r.studio_id, "Client");
  if (!isUsable(c.studio)) throw paymentRequired("This studio's page is temporarily unavailable.");
  return { c, ref: r.ref_id };
}
const tok = (req: Request) => param(req, "token");

// proposal
pub.get("/proposals/:token", h<Request>(async (req) => { const { c, ref } = await open(tok(req), "proposal"); return await S.publicProposalView(c, ref); }));
pub.post("/proposals/:token/accept", limit("accept", 10, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "proposal"); return await S.clientAccept(c, ref, req.body?.name); }));
pub.post("/proposals/:token/decline", limit("accept", 10, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "proposal"); return await S.clientDecline(c, ref, typeof req.body?.reason === "string" ? req.body.reason : undefined); }));
pub.post("/proposals/:token/changes", limit("accept", 10, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "proposal"); return await S.requestChanges(c, ref, req.body?.message); }));

// edited-file review
pub.get("/review/:token", h<Request>(async (req) => { const { c, ref } = await open(tok(req), "review"); feature(c, "client_review", "Client review"); return await Post.publicReviewView(c, ref, tok(req)); }));
pub.post("/review/:token/approve", limit("review", 20, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "review"); return await Post.clientReview(c, ref, true); }));
pub.post("/review/:token/changes", limit("review", 20, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "review"); return await Post.clientReview(c, ref, false, typeof req.body?.comment === "string" ? req.body.comment : ""); }));
pub.post("/review/:token/submit", limit("review", 20, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "review"); return await Post.submitReview(c, ref, req.body, tok(req)); }));
pub.post("/review/:token/comments", limit("review", 40, 3600_000), hw(async (req) => { const { c, ref } = await open(tok(req), "review"); return await Post.addComment(c, { ...req.body, taskId: ref }); }));


// project status page
pub.get("/portal/:token", h<Request>(async (req) => { const { c, ref } = await open(tok(req), "portal"); return await portalView(c, ref); }));

// inquiry form of a studio:  /i/[brand]/[page]
async function inquiry(req: Request) {
  const brand = param(req, "brand").toLowerCase(), page = param(req, "page").toLowerCase();
  const r = await resolvePublicToken(`${brand}/${page}`, "inquiry");
  const studio = await getStudioBySlug(brand);
  if (!r || !studio) throw notFound("This page is not available");
  await lockStudio(r.studio_id);
  const c = await systemCtx(r.studio_id, "Inquiry page");
  if (!isUsable(c.studio)) throw notFound("This page is not available");
  return { c, ref: r.ref_id };
}
pub.get("/inquiry/:brand/:page", h<Request>(async (req) => { const { c, ref } = await inquiry(req); return await I.inquiryView(c, ref); }));
pub.post("/inquiry/:brand/:page", limit("inquiry", 10, 3600_000), hw(async (req) => { const { c, ref } = await inquiry(req); return await I.inquirySubmit(c, ref, req.body); }));

// client low-res photo gallery & photo selection (no CRM login; secure token + optional password)
pub.get("/client-gallery/:token", h<Request>(async (req) => {
  const pwd = typeof req.query.password === "string" ? req.query.password : undefined;
  return await LowRes.getPublicClientGallery(tok(req), pwd);
}));
pub.post("/client-gallery/:token/unlock", limit("gallery_unlock", 20, 600_000), h<Request>(async (req) => {
  const pwd = typeof req.body?.password === "string" ? req.body.password : undefined;
  return await LowRes.getPublicClientGallery(tok(req), pwd);
}));
pub.post("/client-gallery/:token/select", limit("gallery_select", 120, 600_000), hw(async (req) => {
  return await LowRes.updateClientPhotoSelection(tok(req), req.body);
}));
pub.post("/client-gallery/:token/video-review", limit("gallery_select", 120, 600_000), hw(async (req) => {
  return await LowRes.updateClientVideoReview(tok(req), req.body);
}));
pub.get("/client-gallery/:token/albums/:id", h<Request>(async (req) => {
  const pwd = typeof req.query.password === "string" ? req.query.password : undefined;
  return await LowRes.getPublicAlbumPages(tok(req), param(req, "id"), pwd);
}));
pub.post("/client-gallery/:token/albums", limit("gallery_select", 120, 600_000), hw(async (req) => {
  return await LowRes.updateClientAlbumChoices(tok(req), req.body);
}));
pub.post("/client-gallery/:token/submit", limit("gallery_unlock", 20, 600_000), hw(async (req) => {
  return await LowRes.submitClientGallerySelection(tok(req), req.body);
}));
