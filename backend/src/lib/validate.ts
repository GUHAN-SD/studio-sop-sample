import { z } from "zod";
import { badRequest } from "./errors.js";
import { isDate } from "./dates.js";

export const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/\S+$/;
export const PHONE_OK = (p: string) => /^\+?\d{10,13}$/.test(p.replace(/[\s-]/g, "")) && p.replace(/\D/g, "").length >= 10;
export const normPhone = (p: string) => { const d = p.replace(/\D/g, ""); return d.length === 10 ? d : d.slice(-10); };

export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd").refine(isDate, "Not a real date");
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
export const zPhone = z.string().refine(PHONE_OK, "Enter a valid phone number (10–13 digits)");
export const zId = z.string().min(1).max(80);

export function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    const where = first.path.length ? `${first.path.join(".")}: ` : "";
    throw badRequest(`${where}${first.message}`, r.error.issues);
  }
  return r.data;
}
