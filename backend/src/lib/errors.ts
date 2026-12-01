export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) { super(message); }
}
export const badRequest = (m: string, details?: unknown) => new HttpError(400, m, "bad_request", details);
export const unauthorized = (m = "Please sign in") => new HttpError(401, m, "unauthorized");
export const paymentRequired = (m: string) => new HttpError(402, m, "plan_required");
export const forbidden = (m = "You are not allowed to do this") => new HttpError(403, m, "forbidden");
export const notFound = (what = "Not found") => new HttpError(404, what, "not_found");
export const conflict = (m: string) => new HttpError(409, m, "conflict");
export const tooMany = (m: string) => new HttpError(429, m, "too_many");

/** Services return `string | null` (error text) in the frontend store; here a message becomes a 400. */
export const orFail = (err: string | null | undefined | { error?: string }) => {
  const m = typeof err === "string" ? err : err && "error" in err ? err.error : null;
  if (m) throw badRequest(m);
};
