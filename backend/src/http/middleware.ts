import type { NextFunction, Request, Response } from "express";
import { findSession } from "../db/repo.js";
import { adminFromToken, type AdminUser } from "../services/admin.js";
import { makeCtx, usable } from "../services/ctx.js";
import type { Role } from "../domain/types.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import type { AuthReq } from "./util.js";

export const bearer = (req: Request) => { const a = req.headers.authorization; return a?.startsWith("Bearer ") ? a.slice(7).trim() : undefined; };

/** Signed-in studio user. */
async function authnAsync(req: Request, next: NextFunction) {
  try {
    const token = bearer(req);
    const s = token ? await findSession(token) : undefined;
    if (!token || !s) throw unauthorized();
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    (req as AuthReq).ctx = await makeCtx(s.studioId, s.user, origin);
    (req as AuthReq).token = token;
    next();
  } catch (e) { next(e); }
}
export const authn = (req: Request, _res: Response, next: NextFunction) => { void authnAsync(req, next); }; // authnAsync never rejects: it passes errors to next()
/** Studio must have a paid or trial plan that has not run out, and not be suspended. */
export function planGate(req: Request, _res: Response, next: NextFunction) {
  try { usable((req as AuthReq).ctx); next(); } catch (e) { next(e); }
}
export const allow = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  const r = (req as AuthReq).ctx.user.role;
  next(roles.includes(r) || (r === "admin" && roles.includes("staff")) ? undefined : forbidden()); // Admin (Ch 2) = staff-level access
};
export const OFFICE: Role[] = ["owner", "admin", "staff"];
export const office = allow(...OFFICE);
export const ownerOnly = allow("owner");

export interface AdminReq extends Request { admin: AdminUser; token: string }
async function adminAuthnAsync(req: Request, next: NextFunction) {
  try {
    const token = bearer(req);
    const a = token ? await adminFromToken(token) : undefined;
    if (!token || !a) throw unauthorized("Admin sign-in required");
    (req as AdminReq).admin = a; (req as AdminReq).token = token;
    next();
  } catch (e) { next(e); }
}
export const adminAuthn = (req: Request, _res: Response, next: NextFunction) => { void adminAuthnAsync(req, next); };
