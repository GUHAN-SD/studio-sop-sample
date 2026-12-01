import { Router } from "express";
import { authn } from "../middleware.js";
import { h, limit, param } from "../util.js";
import * as A from "../../services/auth.js";

export const auth = Router();
auth.post("/signup", limit("signup", 10, 3600_000), h((req) => A.signup(req.body)));
auth.post("/login", limit("login", 200, 15 * 60_000), h((req) => A.login(req.body)));
auth.get("/crew-quick/members", limit("crewquick", 600, 15 * 60_000), h((req) => A.crewQuickList(typeof req.query.studio === "string" ? req.query.studio : undefined)));
auth.post("/crew-quick", limit("crewquick", 600, 15 * 60_000), h((req) => A.crewQuickLogin(req.body)));
auth.post("/forgot", limit("forgot", 5, 3600_000), h((req) => A.forgotPassword(req.body)));
auth.post("/reset", limit("reset", 10, 3600_000), h((req) => A.resetPassword(req.body)));
auth.get("/invite/:token", limit("invite", 30, 3600_000), h((req) => A.inviteInfo(param(req, "token"))));
auth.post("/accept-invite", limit("invite", 30, 3600_000), h((req) => A.acceptInvite(req.body)));
auth.post("/logout", authn, h(async (req) => { await A.logout(req.token); return { ok: true }; }));
auth.get("/me", authn, h((req) => A.me(req.ctx)));
auth.post("/change-password", authn, h((req) => A.changePassword(req.ctx, req.body)));
// 2-step login for Owner / Admin (Ch 18)
auth.post("/2fa/setup", authn, h((req) => A.twoStepSetup(req.ctx)));
auth.post("/2fa/enable", authn, h((req) => A.twoStepEnable(req.ctx, req.body)));
auth.post("/2fa/disable", authn, h((req) => A.twoStepDisable(req.ctx, req.body)));
