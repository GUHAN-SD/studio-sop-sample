// Background sender: runs tick() every minute inside the Next.js server process.
// On serverless hosting (no long-running process) disable it with WA_WORKER=off and call
// POST /api/reminders/run every minute from a cron service instead.
import { tick } from "./service";

type G = typeof globalThis & { __waWorker?: NodeJS.Timeout };

export function startWorker() {
  const g = globalThis as G;
  if (g.__waWorker || process.env.WA_WORKER === "off") return;
  const run = () => tick().then((r) => { if (r.picked) console.log("[wa-worker]", JSON.stringify(r)); }).catch((e) => console.error("[wa-worker]", e));
  g.__waWorker = setInterval(run, Number(process.env.WA_TICK_MS) || 60_000);
  setTimeout(run, 3_000);
  console.log("[wa-worker] started");
}
