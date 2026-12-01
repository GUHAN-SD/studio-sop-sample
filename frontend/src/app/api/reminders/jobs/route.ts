import { counts, listJobs } from "@/server/wa/service";
import { ok, studioOf } from "@/server/wa/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const studio = studioOf(req);
  return ok({
    jobs: listJobs(studio, { status: u.searchParams.get("status") || undefined, shootId: u.searchParams.get("shoot") || undefined }),
    counts: counts(studio),
  });
}
