import { getRules, saveRules, type Rule } from "@/server/wa/service";
import { body, fail, ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) { return ok({ rules: getRules(studioOf(req)) }); }

export async function PUT(req: Request) {
  try {
    const { rules } = await body<{ rules: Rule[] }>(req);
    if (!Array.isArray(rules)) throw new Error("rules must be a list");
    return ok({ rules: saveRules(studioOf(req), rules) });
  } catch (e) { return fail(e); }
}
