import express, { Router } from "express";
import * as P from "../../services/projects.js";
import * as M from "../../services/payments.js";
import * as Post from "../../services/post.js";
import { portalLink } from "../../services/portal.js";
import { allow, office } from "../middleware.js";
import { h, param, q, qn, type AuthReq } from "../util.js";
import { forbidden } from "../../lib/errors.js";
import { today } from "../../lib/clock.js";
import { addDays } from "../../lib/dates.js";
import { snapshot } from "../../services/ctx.js";
import type { Handover, Project, TaskStatus } from "../../domain/types.js";
import { setProjectAdvance } from "../../services/sales.js";
import * as D from "../../services/delivery.js";
import * as LowRes from "../../services/lowres.js";
import { getUsage, proxyDriveChunk } from "../../services/storage.js";

export const projects = Router();

// ---- projects (office) ----
projects.get("/projects", office, h((req) => P.listProjects(req.ctx, { state: q(req, "state"), q: q(req, "q") })));
projects.get("/projects/:id", office, h((req) => P.projectDetail(req.ctx, param(req, "id"))));
projects.patch("/projects/:id", office, h((req) => P.updateProject(req.ctx, param(req, "id"), req.body)));
projects.post("/projects/:id/changes", office, h((req) => P.addChange(req.ctx, param(req, "id"), req.body)));
projects.put("/projects/:id/advance", office, h((req) => setProjectAdvance(req.ctx, param(req, "id"), req.body)));
projects.post("/projects/:id/stage", office, h((req) => P.setStage(req.ctx, param(req, "id"), req.body?.stage)));
projects.post("/projects/:id/final-due", office, h((req) => P.setFinalDue(req.ctx, param(req, "id"), req.body?.finalDue)));
projects.post("/projects/:id/complete", office, h((req) => P.moveToCompleted(req.ctx, param(req, "id"))));
projects.post("/projects/:id/archive", office, h((req) => P.archiveProject(req.ctx, param(req, "id"))));
projects.post("/projects/:id/restore", office, h((req) => P.restoreProject(req.ctx, param(req, "id"))));
projects.delete("/projects/:id", office, h(async (req) => { await P.deleteProject(req.ctx, param(req, "id")); }));
projects.get("/projects/:id/portal-link", office, h((req) => portalLink(req.ctx, param(req, "id"))));
projects.post("/projects/:id/tasks/from-deliverables", office, h((req) => Post.createTasksFromDeliverables(req.ctx, param(req, "id"))));

// ---- shoots + team ----
projects.post("/projects/:id/shoots", office, h((req, res) => { res.status(201); return P.saveShoot(req.ctx, param(req, "id"), req.body); }));
projects.put("/projects/:id/shoots/:eid", office, h((req) => P.saveShoot(req.ctx, param(req, "id"), { ...req.body, id: param(req, "eid") })));
projects.delete("/projects/:id/shoots/:eid", office, h(async (req) => { await P.cancelShoot(req.ctx, param(req, "id"), param(req, "eid")); }));
projects.post("/projects/:id/shoots/:eid/roles", office, h((req) => P.addRole(req.ctx, param(req, "id"), param(req, "eid"), String(req.body?.roleId ?? ""))));
projects.delete("/projects/:id/shoots/:eid/roles/:sid", office, h((req) => P.removeRole(req.ctx, param(req, "id"), param(req, "eid"), param(req, "sid"))));
projects.put("/projects/:id/shoots/:eid/slots/:sid/assign", office, h((req) => P.assignSlot(req.ctx, param(req, "id"), param(req, "eid"), param(req, "sid"), req.body?.memberId || undefined)));
projects.get("/projects/:id/shoots/:eid/candidates", office, h((req) => P.candidates(req.ctx, param(req, "id"), param(req, "eid"), q(req, "roleId"))));
projects.get("/projects/:id/shoots/:eid/auto-assign", office, h((req) => P.autoAssign(req.ctx, param(req, "id"), param(req, "eid"))));
projects.post("/projects/:id/shoots/:eid/auto-assign", office, h((req) => P.applyAssignments(req.ctx, param(req, "id"), param(req, "eid"), (req.body?.picks ?? {}) as Record<string, string>)));
// crew accept / decline their own slot (the office can do it for them)
projects.post("/projects/:id/shoots/:eid/slots/:sid/respond", allow("owner", "staff", "crew"), h((req) => P.respondSlot(req.ctx, param(req, "id"), param(req, "eid"), param(req, "sid"), req.body?.accept !== false)));
projects.put("/projects/:id/shoots/:eid/slots/:sid/stage", allow("owner", "admin", "staff", "crew"), h((req) => P.setSlotStage(req.ctx, param(req, "id"), param(req, "eid"), param(req, "sid"), req.body?.stage)));

// ---- calendar ----
projects.get("/calendar", allow("owner", "staff", "crew", "editor"), h(async (req) => {
  const from = q(req, "from") ?? today(), to = q(req, "to") ?? addDays(from, 42);
  const own = req.ctx.user.role === "crew" || req.ctx.user.role === "editor";
  return await P.calendar(req.ctx, from, to, own ? req.ctx.user.memberId : q(req, "memberId"));
}));
projects.get("/team/grid", office, h((req) => P.teamGrid(req.ctx, q(req, "from") ?? today(), qn(req, "days", 14))));
projects.post("/calendar/blocks", allow("owner", "staff"), h((req, res) => { res.status(201); return P.saveBlock(req.ctx, req.body); }));
projects.put("/calendar/blocks/:id", allow("owner", "staff"), h((req) => P.saveBlock(req.ctx, req.body, param(req, "id"))));
projects.delete("/calendar/blocks/:id", allow("owner", "staff"), h(async (req) => { await P.deleteBlock(req.ctx, param(req, "id")); }));
// a crew member or editor marks their own leave
projects.post("/me/leave", allow("crew", "editor"), h((req, res) => { res.status(201); return P.saveBlock(req.ctx, { ...req.body, type: "personal", memberId: req.ctx.user.memberId }); }));

/** Crew home: my shoots (default: from 7 days ago to 60 days ahead) with my slot, handover status and payout. */
projects.get("/me/shoots", allow("crew", "owner", "staff"), h(async (req) => {
  const c = req.ctx;
  const memberId = c.user.role === "crew" ? c.user.memberId : q(req, "memberId") ?? c.user.memberId;
  const from = q(req, "from") ?? addDays(today(), -7), to = q(req, "to") ?? addDays(today(), 60);
  const handovers = await c.docs.list<Handover>("handovers");
  return (await snapshot(c)).projects.filter((p: Project) => p.state !== "archived" && p.stage !== "cancelled").flatMap((p) => p.events.filter((e) => !e.cancelled && e.date >= from && e.date <= to).flatMap((e) =>
    e.slots.filter((s) => s.memberId === memberId).map((s) => ({
      projectId: p.id, client: p.clientName, eventId: e.id, event: e.name, date: e.date, callTime: e.callTime, endTime: e.endTime, venue: e.venue, mapUrl: e.mapUrl,
      slotId: s.id, roleId: s.roleId, status: s.status, payout: s.payout, paid: !!s.paid, handover: handovers.find((x) => x.eventId === e.id && x.memberId === memberId)?.status ?? null,
      team: e.slots.filter((o) => o.memberId).length,
    })))).sort((a, b) => (a.date + (a.callTime ?? "")).localeCompare(b.date + (b.callTime ?? "")));
}));

// ---- payments ----
projects.get("/payments", office, h((req) => M.listPayments(req.ctx, { projectId: q(req, "projectId") })));
projects.post("/payments", office, h((req, res) => { res.status(201); return M.recordPayment(req.ctx, req.body); }));
projects.post("/projects/:id/payment-request", office, h((req) => M.sendPaymentRequest(req.ctx, param(req, "id"))));
projects.post("/projects/:id/release-final", office, h((req) => M.releaseFinal(req.ctx, param(req, "id"), req.body)));

// ---- footage hand-over ----
const handoverAccess = allow("owner", "admin", "staff", "crew"); // crew: upload, own files, request permission, lock own session
// Review / grant / unlock / delete / low-res are decisions for the office only — crew can never do them.
projects.get("/handovers", handoverAccess, h((req) => Post.listHandovers(req.ctx, { projectId: q(req, "projectId") })));
projects.post("/handovers", handoverAccess, h((req, res) => { res.status(201); return Post.submitHandover(req.ctx, req.body); }));
projects.put("/handovers/:id/received", office, h((req) => Post.markHandoverReceived(req.ctx, param(req, "id"), String(req.body?.storedAt ?? ""))));
projects.put("/handovers/:id/status", office, h((req) => Post.setHandoverStatus(req.ctx, param(req, "id"), req.body?.status, typeof req.body?.reason === "string" ? req.body.reason : undefined)));

// ---- editing tasks ----
const editorOrOffice = allow("owner", "staff", "editor", "crew");
// Editors and crew only ever touch THEIR OWN task, whatever endpoint under /tasks/:id they call.
projects.use("/tasks/:id", (req, _res, next) => {
  const c = (req as unknown as AuthReq).ctx;
  if (c.user.role !== "editor" && c.user.role !== "crew") return next();
  c.docs.get<{ editorId?: string }>("tasks", String(req.params.id))
    .then((t) => next(!t || t.editorId !== c.user.memberId ? forbidden("This task is not yours") : undefined))
    .catch(next);
});
projects.get("/tasks", editorOrOffice, h((req) => Post.listTasks(req.ctx, { projectId: q(req, "projectId"), status: q(req, "status"), editorId: q(req, "editorId") })));
projects.post("/tasks", office, h((req, res) => { res.status(201); return Post.allocateEditor(req.ctx, req.body); }));
projects.put("/tasks/:id/editor", office, h((req) => Post.changeEditor(req.ctx, param(req, "id"), String(req.body?.editorId ?? ""))));
projects.put("/tasks/:id/assign", office, h((req) => Post.assignTask(req.ctx, param(req, "id"), req.body)));
projects.put("/tasks/:id/status", editorOrOffice, h((req) => Post.setTaskStatus(req.ctx, param(req, "id"), req.body?.status as TaskStatus)));
projects.put("/tasks/:id/output-link", editorOrOffice, h((req) => Post.setOutputLink(req.ctx, param(req, "id"), String(req.body?.link ?? ""))));
projects.post("/tasks/:id/send-to-client", office, h((req) => Post.sendToClient(req.ctx, param(req, "id"))));
projects.put("/tasks/:id/corrections/:cid/status", editorOrOffice, h((req) => Post.setCorrectionStatus(req.ctx, param(req, "id"), param(req, "cid"), String(req.body?.status ?? ""))));
projects.put("/tasks/:id/corrections/:cid", office, h((req) => Post.editCorrection(req.ctx, param(req, "id"), param(req, "cid"), String(req.body?.text ?? ""))));
projects.delete("/tasks/:id/corrections/:cid", office, h((req) => Post.deleteCorrection(req.ctx, param(req, "id"), param(req, "cid"))));
projects.delete("/tasks/:id/reviews/:rid", office, h((req) => Post.clearReview(req.ctx, param(req, "id"), param(req, "rid"))));
projects.post("/tasks/:id/review-link", office, h((req) => Post.sendToClient(req.ctx, param(req, "id"), false)));
projects.post("/tasks/:id/units/:u/toggle", editorOrOffice, h((req) => Post.toggleUnit(req.ctx, param(req, "id"), Number(param(req, "u")))));
projects.post("/tasks/:id/units/:u/approve", office, h((req) => Post.approveUnit(req.ctx, param(req, "id"), Number(param(req, "u")))));
projects.post("/tasks/:id/approve", office, h((req) => Post.approveTask(req.ctx, param(req, "id"))));
projects.post("/tasks/:id/submit-revision", editorOrOffice, h((req) => Post.submitRevision(req.ctx, param(req, "id"))));
projects.put("/comments/:id/resolve", editorOrOffice, h((req) => Post.resolveComment(req.ctx, param(req, "id"))));

// ---- payments: money is never hard-deleted (Ch 18) — a removed payment is voided and kept ----
projects.get("/payments/voided", office, h((req) => M.listVoidedPayments(req.ctx, q(req, "projectId"))));
projects.delete("/payments/:id", office, h((req) => M.voidPayment(req.ctx, param(req, "id"), String(req.body?.reason ?? q(req, "reason") ?? ""))));

// ---- Ch 13: final payment, printing, delivery, hand-over, completion ----
projects.post("/projects/:id/final-payment", office, h((req) => D.sendFinalPayment(req.ctx, param(req, "id"))));
projects.post("/projects/:id/final-payment/confirm", office, h((req) => D.confirmFinalPayment(req.ctx, param(req, "id"))));
projects.get("/print-orders", office, h((req) => D.listPrintOrders(req.ctx, q(req, "projectId"))));
projects.post("/projects/:id/print-orders", office, h((req, res) => { res.status(201); return D.createPrintOrder(req.ctx, param(req, "id")); }));
projects.put("/print-orders/:id", office, h((req) => D.updatePrintOrder(req.ctx, param(req, "id"), req.body)));
projects.delete("/print-orders/:id", office, h(async (req) => { await D.deletePrintOrder(req.ctx, param(req, "id")); }));
projects.post("/print-orders/:id/send", office, h((req) => D.sendToPrint(req.ctx, param(req, "id"))));
projects.put("/projects/:id/deliverables/:did/link", office, h((req) => D.setDeliverableLink(req.ctx, param(req, "id"), param(req, "did"), String(req.body?.link ?? ""))));
projects.post("/projects/:id/final-links", office, h((req) => D.sendFinalLinks(req.ctx, param(req, "id"))));
projects.post("/projects/:id/deliverables/:did/handover", office, h((req) => D.handOver(req.ctx, param(req, "id"), param(req, "did"), req.body)));
projects.post("/projects/:id/reopen", office, h((req) => D.reopenCompleted(req.ctx, param(req, "id")))); // owner only (checked in the service)

// ---- Ch 10 / 12: deadline plan, album template, internal review, correction summary ----
projects.post("/projects/:id/deadline-plan/apply", office, h((req) => Post.applyDeadlinePlan(req.ctx, param(req, "id"), req.body?.overwrite === true)));
projects.put("/tasks/:id/album-template", office, h((req) => Post.setAlbumTemplate(req.ctx, param(req, "id"), String(req.body?.templateId ?? ""), "admin")));
projects.post("/tasks/:id/send-back", office, h((req) => Post.sendBack(req.ctx, param(req, "id"), String(req.body?.note ?? ""))));
projects.post("/tasks/:id/close", office, h((req) => Post.closeTask(req.ctx, param(req, "id"))));
projects.get("/tasks/:id/media/:folder", editorOrOffice, h((req) => LowRes.taskMediaFolder(req.ctx, param(req, "id"), param(req, "folder"))));
projects.get("/tasks/:id/albums", editorOrOffice, h((req) => LowRes.taskAlbums(req.ctx, param(req, "id"))));
projects.get("/tasks/:id/client-selection", editorOrOffice, h((req) => LowRes.taskClientSelection(req.ctx, param(req, "id"))));
projects.get("/tasks/:id/edited", editorOrOffice, h((req) => Post.taskEditedFiles(req.ctx, param(req, "id"))));
projects.post("/tasks/:id/pdf/presign", editorOrOffice, h((req) => Post.presignTaskPdf(req.ctx, param(req, "id"), String(req.body?.fileName ?? ""), String(req.body?.contentType ?? ""))));
projects.post("/tasks/:id/pdf/confirm", editorOrOffice, h((req) => Post.confirmTaskPdf(req.ctx, param(req, "id"), req.body)));
projects.get("/tasks/:id/instructions", editorOrOffice, h((req) => Post.instructions(req.ctx, param(req, "id"))));
projects.get("/tasks/:id/versions/:v", editorOrOffice, h((req) => Post.versionUrls(req.ctx, param(req, "id"), Number(param(req, "v")))));
projects.post("/tasks/:id/units/:u/photo/presign", editorOrOffice, h((req) => Post.presignTaskUnit(req.ctx, param(req, "id"), Number(param(req, "u")), String(req.body?.fileName ?? ""), String(req.body?.contentType ?? ""))));
projects.post("/tasks/:id/units/:u/photo/confirm", editorOrOffice, h((req) => Post.confirmTaskUnit(req.ctx, param(req, "id"), Number(param(req, "u")), req.body)));
projects.post("/tasks/:id/video/presign", editorOrOffice, h((req) => Post.presignTaskVideo(req.ctx, param(req, "id"), String(req.body?.fileName ?? ""), String(req.body?.contentType ?? ""), Number(req.body?.part) || 1)));
projects.post("/tasks/:id/video/confirm", editorOrOffice, h((req) => Post.confirmTaskVideo(req.ctx, param(req, "id"), req.body)));

projects.get("/storage/usage", handoverAccess, h((req) => getUsage(req.ctx)));
projects.post("/handovers/footage/presign", handoverAccess, h((req) => Post.presignFootagePhoto(req.ctx, String(req.body?.projectId ?? ""), String(req.body?.eventId ?? ""), String(req.body?.fileName ?? ""), String(req.body?.contentType ?? ""), String(req.body?.memberId ?? "") || undefined, req.body?.sessionNumber ? Number(req.body.sessionNumber) : undefined)));
projects.put("/handovers/footage/chunk", handoverAccess, express.raw({ type: "*/*", limit: "20mb" }), h((req) => {
  const uploadUrl = String(req.headers["x-upload-url"] ?? "");
  const contentRange = String(req.headers["x-content-range"] ?? "");
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  return proxyDriveChunk(uploadUrl, contentRange, buf);
}));
projects.post("/handovers/footage/confirm", handoverAccess, h((req) => Post.confirmFootagePhoto(req.ctx, req.body)));
projects.post("/handovers/proof/presign", handoverAccess, h((req) => Post.presignProof(req.ctx, String(req.body?.projectId ?? ""), String(req.body?.eventId ?? ""), String(req.body?.fileName ?? ""), String(req.body?.contentType ?? ""), String(req.body?.memberId ?? "") || undefined)));
projects.post("/handovers/proof/confirm", handoverAccess, h((req) => Post.confirmProof(req.ctx, req.body)));
projects.get("/handovers/:id/files", handoverAccess, h((req) => Post.handoverFileUrls(req.ctx, param(req, "id"), {
  light: req.query.light === "1",
  view: req.query.view === "1",
  offset: req.query.offset ? Number(req.query.offset) : undefined,
  limit: req.query.limit ? Number(req.query.limit) : undefined,
  hints: {
    projectId: q(req, "projectId"),
    eventId: q(req, "eventId"),
    memberId: q(req, "memberId"),
    memberName: q(req, "memberName"),
    clientName: q(req, "clientName"),
    eventName: q(req, "eventName"),
    eventDate: q(req, "eventDate"),
    fileKeys: typeof req.query.fileKeys === "string" && req.query.fileKeys ? req.query.fileKeys.split(",").filter(Boolean) : undefined,
  },
})));
projects.post("/handovers/:id/zip-url", office, h((req) => Post.handoverFolderZipUrl(req.ctx, param(req, "id"), req.body)));
projects.post("/handovers/:id/lock", handoverAccess, h((req) => Post.lockHandover(req.ctx, param(req, "id"))));
projects.put("/handovers/:id/sessions/:sessionNumber", office, h((req) => Post.updateHandoverSessionReason(req.ctx, param(req, "id"), Number(param(req, "sessionNumber")), String(req.body?.reason ?? ""))));
projects.post("/handovers/:id/reset", office, h((req) => Post.resetHandoverUpload(req.ctx, param(req, "id"), req.body)));
projects.post("/handovers/:id/unlock", office, h((req) => Post.unlockHandover(req.ctx, param(req, "id"), req.body?.note ? String(req.body.note) : undefined)));
projects.post("/handovers/:id/grant-attempts", office, h((req) => Post.grantHandoverAttempts(req.ctx, param(req, "id"), req.body)));
projects.post("/handovers/:id/request-permission", handoverAccess, h((req) => Post.requestHandoverPermission(req.ctx, param(req, "id"), req.body)));
projects.post("/handovers/:id/review-category", office, h((req) => Post.reviewHandoverCategory(req.ctx, param(req, "id"), req.body)));
projects.post("/handovers/:id/files/reject", office, h((req) => Post.rejectHandoverFile(req.ctx, param(req, "id"), req.body)));
projects.delete("/handovers/:id/files/:fileKey", office, h((req) => Post.deleteHandoverFile(req.ctx, param(req, "id"), decodeURIComponent(param(req, "fileKey")))));
projects.post("/handovers/:id/link-post", office, h((req) => Post.linkHandoverToPostProduction(req.ctx, param(req, "id"))));

// ---- Studio SOP Tools: Function-wise Low-Resolution Photo & Video Conversion & Client Gallery System ----
projects.get("/lowres/galleries", office, h((req) => LowRes.listLowResGalleries(req.ctx, q(req, "projectId"))));
projects.get("/lowres/galleries/:id", office, h((req) => LowRes.getGalleryDetail(req.ctx, param(req, "id"))));
projects.post("/lowres/convert", office, h((req, res) => { res.status(202); return LowRes.startLowResConversion(req.ctx, req.body); }));
projects.post("/lowres/convert-videos", office, h((req, res) => { res.status(202); return LowRes.startLowResVideoConversion(req.ctx, req.body); }));
projects.post("/lowres/galleries/:id/retry-failed", office, h((req) => LowRes.retryFailedConversions(req.ctx, param(req, "id"), req.body?.waitForCompletion === true, {
  mediaType: req.body?.mediaType === "video" ? "video" : req.body?.mediaType === "photo" ? "photo" : undefined,
  fileId: typeof req.body?.fileId === "string" ? req.body.fileId : undefined,
})));
projects.get("/lowres/galleries/:id/drive-link", office, h((req) => {
  const f = q(req, "folder") || "lowres";
  const kind = (["lowres", "original", "photos_original", "photos_lowres", "videos_original", "videos_lowres"].includes(f) ? f : "lowres") as Parameters<typeof LowRes.verifyLowResDriveLink>[2];
  return LowRes.verifyLowResDriveLink(req.ctx, param(req, "id"), kind);
}));
projects.get("/lowres/function-folders/:projectId", office, h((req) => LowRes.getFunctionDriveFolderLinks(req.ctx, param(req, "projectId"), q(req, "functionName") || "Reception", q(req, "clientName"))));
projects.post("/lowres/galleries/:id/verify-backup", office, h((req) => LowRes.updateVerificationAndBackup(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/approval", office, h((req) => LowRes.updateLowResFilesApproval(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/send-to-client", office, h((req) => LowRes.sendGalleryToClient(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/file-action", office, h((req) => LowRes.adminFileAction(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/send-selection-to-editing", office, h((req) => LowRes.sendSelectionToEditing(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/confirm-editing", office, h((req) => LowRes.confirmEditingAssignments(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/send-album-to-editing", office, h((req) => LowRes.sendAlbumToEditing(req.ctx, param(req, "id"), req.body)));
projects.post("/lowres/galleries/:id/client-selection-action", office, h((req) => LowRes.adminManageClientSelection(req.ctx, param(req, "id"), req.body)));
projects.get("/lowres/galleries/:id/report", office, h((req) => LowRes.getClientSelectionReport(req.ctx, param(req, "id"))));
