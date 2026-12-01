import { syncShoots, type ShootInput } from "@/server/wa/service";
import { body, clock, fail, ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const b = await body<{ shoots: ShootInput[]; notify?: boolean; full?: boolean }>(req);
    if (!Array.isArray(b.shoots)) throw new Error("shoots must be a list");
    return ok(syncShoots(studioOf(req), b.shoots, { notify: !!b.notify, full: !!b.full, now: clock(req) }));
  } catch (e) { return fail(e); }
}
