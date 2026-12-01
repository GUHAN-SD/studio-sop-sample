import { jobAction } from "@/server/wa/service";
import { body, fail, ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { action } = await body<{ action: "retry" | "manual_sent" | "cancel" }>(req);
    if (!["retry", "manual_sent", "cancel"].includes(action)) throw new Error("Unknown action");
    return ok({ job: jobAction(studioOf(req), id, action) });
  } catch (e) { return fail(e); }
}
