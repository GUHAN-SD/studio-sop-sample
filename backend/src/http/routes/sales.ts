import { Router } from "express";
import type { LeadStatus } from "../../domain/types.js";
import * as S from "../../services/sales.js";
import * as I from "../../services/intake.js";
import { h, param, q } from "../util.js";
import { notFound } from "../../lib/errors.js";

/** Everything here is for the office (owner + staff). */
export const sales = Router();

// ---- leads ----
sales.get("/leads", h((req) => S.listLeads(req.ctx, { status: q(req, "status"), q: q(req, "q") })));
sales.post("/leads", h((req, res) => { res.status(201); return S.createLead(req.ctx, req.body); }));
sales.post("/leads/import", h((req) => I.importCsv(req.ctx, req.body)));
sales.get("/leads/:id", h(async (req) => { const l = (await S.listLeads(req.ctx)).find((x) => x.id === param(req, "id")); if (!l) throw notFound("Lead not found"); return l; }));
sales.patch("/leads/:id", h((req) => S.updateLead(req.ctx, param(req, "id"), req.body)));
sales.post("/leads/:id/status", h((req) => S.setLeadStatus(req.ctx, param(req, "id"), req.body?.status as LeadStatus, typeof req.body?.reason === "string" ? req.body.reason : undefined, { proposalId: req.body?.proposalId, token: req.body?.token })));
sales.post("/leads/:id/restore", h(async (req) => { await S.restoreLead(req.ctx, param(req, "id")); return { ok: true }; }));
sales.delete("/leads/:id", h(async (req) => { await S.deleteLead(req.ctx, param(req, "id")); }));

// ---- the Sales board (Leads → Waiting for booking → Booked, + Lost) ----
sales.get("/sales/deals", h((req) => S.deals(req.ctx, q(req, "stage") as never)));
sales.get("/sales/summary", h((req) => S.dealSummary(req.ctx)));
sales.post("/sales/deals/:key/remind", h((req) => S.remindAdvance(req.ctx, param(req, "key"))));

// ---- proposals ----
sales.get("/proposals", h((req) => S.listProposals(req.ctx, { status: q(req, "status"), q: q(req, "q") })));
sales.get("/proposals/next-number", h(async (req) => ({ number: await S.nextProposalNumber(req.ctx) })));
sales.post("/proposals", h((req, res) => { res.status(201); return S.saveProposal(req.ctx, req.body); }));
sales.get("/proposals/:id", h((req) => S.proposalDetail(req.ctx, param(req, "id"))));
sales.put("/proposals/:id", h((req) => S.saveProposal(req.ctx, req.body, param(req, "id"))));
sales.delete("/proposals/:id", h(async (req) => { await S.deleteProposal(req.ctx, param(req, "id")); }));
sales.post("/proposals/:id/send", h((req) => S.sendProposal(req.ctx, param(req, "id"), typeof req.body?.channel === "string" ? req.body.channel : "WhatsApp")));
sales.post("/proposals/:id/valid-until", h((req) => S.setValidUntil(req.ctx, param(req, "id"), String(req.body?.date ?? ""))));
sales.put("/proposals/:id/advance", h((req) => S.setAdvance(req.ctx, param(req, "id"), req.body)));
sales.post("/proposals/:id/lose", h(async (req) => { await S.loseProposal(req.ctx, param(req, "id"), typeof req.body?.reason === "string" ? req.body.reason : undefined); return { ok: true }; }));
sales.post("/proposals/:id/restore", h(async (req) => { await S.restoreProposal(req.ctx, param(req, "id")); return { ok: true }; }));
sales.post("/proposals/:id/book", h((req) => S.bookProposal(req.ctx, param(req, "id"), typeof req.body?.by === "string" ? req.body.by : undefined, req.body?.projectId)));
