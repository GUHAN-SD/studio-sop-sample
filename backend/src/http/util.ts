import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Ctx } from "../services/ctx.js";
import { tooMany } from "../lib/errors.js";
import { tx } from "../db/connection.js";
import { getStudio } from "../db/repo.js";

export interface AuthReq extends Request { ctx: Ctx; token: string }
/** Async handler: whatever it returns is sent as JSON; thrown errors go to the error handler. */
export const h = <R extends Request = AuthReq>(fn: (req: R, res: Response) => unknown | Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    const run = async () => {
      const a = req as unknown as Partial<AuthReq>;
      // A signed-in studio user changing data: the whole request is ONE transaction, and requests for the same studio run one
      // after the other (Postgres advisory lock). So a failed request changes nothing, and "is this person free?" checks stay true
      // until the booking that follows them is saved.
      if (a.ctx && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        const c = a.ctx;
        return tx(async () => {
          const fresh = await getStudio(c.studio.id); // read again now that we hold the lock
          if (fresh) c.studio = fresh;
          return fn(req as R, res);
        }, `studio:${c.studio.id}`);
      }
      return fn(req as R, res);
    };
    run().then((r) => { if (!res.headersSent) { if (r === undefined) res.status(204).end(); else res.json(r); } }).catch(next);
  };

export const q = (req: Request, k: string): string | undefined => { const v = req.query[k]; return typeof v === "string" && v !== "" ? v : undefined; };
export const qn = (req: Request, k: string, d: number): number => { const v = Number(q(req, k)); return Number.isFinite(v) && v > 0 ? v : d; };
export const param = (req: Request, k: string) => String(req.params[k] ?? "");

/** Tiny in-memory rate limiter (per IP + name). Behind several servers use a shared store instead. */
const hits = new Map<string, number[]>();
export function limit(name: string, max: number, windowMs: number): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return next(tooMany("Too many requests. Please wait a few minutes and try again."));
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    next();
  };
}
export const resetLimits = () => hits.clear();
