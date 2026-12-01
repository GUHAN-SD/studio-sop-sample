import type { Feature, Plan } from "./types.js";
import { TRIAL_GATES } from "./defaults.js";
import { today as istToday } from "../lib/clock.js";

export interface SubLike { planId: string | null; started: string; ends: string; suspended?: boolean }
export type PlanState = "trial" | "active" | "expired" | "none";

export const planStatus = (sub: SubLike, today = istToday()): PlanState =>
  !sub.planId ? "none" : sub.ends < today ? "expired" : sub.planId === "trial" ? "trial" : "active";

export const hasFeature = (sub: SubLike, plans: Plan[], f: Feature, today = istToday()) => {
  const st = planStatus(sub, today);
  if (st === "expired" || st === "none" || sub.suspended) return false;
  if (st === "trial") return TRIAL_GATES.includes(f);
  return !!plans.find((p) => p.id === sub.planId)?.gates.includes(f);
};

export const seatLimit = (sub: SubLike, plans: Plan[]): number | "Unlimited" =>
  sub.planId === "trial" ? 10 : plans.find((p) => p.id === sub.planId)?.seats ?? 0;

/** Studio can use the app (any plan, paid or trial, not expired, not suspended). */
export const isUsable = (sub: SubLike, today = istToday()) => !sub.suspended && ["trial", "active"].includes(planStatus(sub, today));

export const storageLimitMb = (planId: string) => (planId === "business" ? 204800 : planId === "pro" ? 51200 : 10240);
