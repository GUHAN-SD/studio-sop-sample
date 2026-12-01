// Sends due reminders. The built-in worker calls tick() every minute; this route lets an external cron do it too.
import { tick } from "@/server/wa/service";
import { clock, ok } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  return ok(await tick(clock(req)));
}
