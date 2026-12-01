import { NextResponse } from "next/server";
import { DEFAULT_STUDIO } from "./service";

export const studioOf = (req: Request) => {
  const url = new URL(req.url);
  const id = req.headers.get("x-studio-id") || url.searchParams.get("studio") || DEFAULT_STUDIO;
  return /^[\w-]{1,64}$/.test(id) ? id : DEFAULT_STUDIO;
};

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (e: unknown, status = 400) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export async function body<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new Error("Body must be JSON"); }
}

/** Test-only clock override: ?now=ISO, ignored in production. */
export const clock = (req: Request) => {
  const n = new URL(req.url).searchParams.get("now");
  return n && process.env.NODE_ENV !== "production" && !Number.isNaN(Date.parse(n)) ? new Date(n) : process.env.WA_ALLOW_CLOCK === "1" && n ? new Date(n) : new Date();
};
