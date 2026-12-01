import { Router } from "express";
import * as X from "../../services/admin.js";
import { listPlans } from "../../db/repo.js";
import { adminAuthn, type AdminReq } from "../middleware.js";
import { h, limit, param, q, qn } from "../util.js";
import type { Request } from "express";

export const admin = Router();
const A = h<AdminReq>;
admin.post("/login", limit("adminlogin", 10, 15 * 60_000), h<Request>((req) => X.adminLogin(req.body)));
admin.post("/login/verify", limit("adminlogin", 10, 15 * 60_000), h<Request>((req) => X.adminVerify(req.body)));

admin.use(adminAuthn);
admin.get("/me", A((req) => req.admin));
admin.post("/logout", A(async (req) => { await X.adminLogout(req.token); return { ok: true }; }));
admin.get("/summary", A(() => X.summary()));
admin.get("/studios", A((req) => X.studiosList({ q: q(req, "q"), status: q(req, "status") })));
admin.get("/studios/:id", A((req) => X.studioDetail(param(req, "id"))));
admin.post("/studios/:id/extend", A((req) => X.extendStudio(req.admin, param(req, "id"), req.body)));
admin.post("/studios/:id/plan", A((req) => X.changeStudioPlan(req.admin, param(req, "id"), req.body)));
admin.post("/studios/:id/suspend", A((req) => X.suspendStudio(req.admin, param(req, "id"), true, req.body?.reason)));
admin.post("/studios/:id/unsuspend", A((req) => X.suspendStudio(req.admin, param(req, "id"), false, req.body?.reason)));
admin.post("/studios/:id/reset-link", A((req) => X.ownerResetLink(req.admin, param(req, "id"), req.body?.reason)));
admin.post("/studios/:id/reveal-bank", A((req) => X.revealBank(req.admin, param(req, "id"), req.body?.reason)));
admin.post("/studios/:id/delete", A((req) => X.deleteStudio(req.admin, param(req, "id"), req.body)));
admin.get("/payments", A(async (req, res) => {
  const list = await X.allPurchases({ from: q(req, "from"), to: q(req, "to"), studioId: q(req, "studioId") });
  if (q(req, "format") === "csv") { res.setHeader("Content-Type", "text/csv; charset=utf-8"); res.setHeader("Content-Disposition", 'attachment; filename="payments.csv"'); res.send(X.purchasesCsv(list)); return; }
  return list;
}));
admin.get("/plans", A(() => listPlans()));
admin.put("/plans/:id", A((req) => X.editPlan(req.admin, param(req, "id"), req.body)));
admin.get("/log", A((req) => X.auditLog({ studioId: q(req, "studioId"), limit: qn(req, "limit", 200) })));
