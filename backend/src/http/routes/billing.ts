import { Router } from "express";
import * as B from "../../services/billing.js";
import { authn, ownerOnly } from "../middleware.js";
import { h, param } from "../util.js";
import { listPlans } from "../../db/repo.js";

export const billing = Router();
billing.get("/plans", h<never>(() => listPlans())); // public: the pricing page
// billing works even when the plan has expired (that is how the studio renews), so no planGate here
billing.get("/subscription", authn, h((req) => B.subscription(req.ctx)));
billing.post("/switch-plan", authn, h((req) => B.switchPlan(req.ctx, req.body)));
billing.post("/orders", authn, ownerOnly, h((req) => B.createOrder(req.ctx, req.body)));
billing.post("/verify", authn, ownerOnly, h((req) => B.verifyPayment(req.ctx, req.body)));
billing.post("/test-pay", authn, ownerOnly, h((req) => B.testPay(req.ctx, String(req.body?.orderId ?? ""))));
billing.get("/purchases", authn, h((req) => B.listPurchases(req.ctx)));
billing.get("/invoices/:id", authn, h((req) => B.invoice(req.ctx, param(req, "id"))));
