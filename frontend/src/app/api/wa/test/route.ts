import { sendTest } from "@/server/wa/service";
import { body, fail, ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { to } = await body<{ to: string }>(req);
    const r = await sendTest(studioOf(req), to);
    return r.ok ? ok(r) : fail(new Error(r.error), 400);
  } catch (e) { return fail(e); }
}
