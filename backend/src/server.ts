import { buildApp } from "./http/app.js";
import { config } from "./config.js";
import { initDb, closeDb } from "./db/connection.js";
import { listPlans } from "./db/repo.js";
import * as wa from "./modules/wa/service.js";
import { runAll } from "./services/jobs.js";

await initDb();       // create tables on first start (safe to run every time)
await listPlans();     // seed the three default plans

const app = buildApp();
const server = app.listen(config.port, () => {
  console.log(`Studio CRM API on http://localhost:${config.port}/api/v1  (PostgreSQL${config.databaseSchema ? ", schema " + config.databaseSchema : ""})`);
  if (config.corsOrigins.includes("*") && config.isProd) console.warn("WARNING: CORS_ORIGINS is * in production. Set it to your frontend URL.");
  if (!config.isProd) console.log("Development mode: test payment gateway and test clock are enabled.");
});

// ---- background work ----
// 1) WhatsApp reminder worker: sends every message whose time has come (60 s tick).
let busy = false;
const waTick = async () => {
  if (busy) return; busy = true;
  try { const r = await wa.tick(); if (r.picked || r.paused) console.log("[reminders]", JSON.stringify(r)); } catch (e) { console.error("[reminders] tick failed", e); } finally { busy = false; }
};
const waTimer = config.waWorker ? setInterval(() => { void waTick(); }, config.waTickMs) : null;
// 2) Studio jobs (proposal expiry, footage hand-off to editors, auto-complete, sheet sync): every 10 minutes.
let jobsBusy = false;
const jobsTick = async () => {
  if (jobsBusy) return; jobsBusy = true;
  try { await runAll(); } catch (e) { console.error("[jobs] failed", e); } finally { jobsBusy = false; }
};
const jobTimer = config.waWorker ? setInterval(() => { void jobsTick(); }, 10 * 60_000) : null;
if (config.waWorker) setTimeout(() => void runAll().catch((e) => console.error("[jobs] failed", e)), 5000);

const stop = () => { console.log("Shutting down…"); if (waTimer) clearInterval(waTimer); if (jobTimer) clearInterval(jobTimer); server.close(() => { void closeDb().finally(() => process.exit(0)); }); setTimeout(() => process.exit(1), 10_000).unref(); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
