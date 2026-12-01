// All settings come from environment variables (see .env.example). Nothing secret is hard-coded.
try { process.loadEnvFile?.(); } catch {}
const env = process.env;
export const config = {
  port: Number(env.PORT) || 4000,
  nodeEnv: env.NODE_ENV ?? "development",
  isProd: env.NODE_ENV === "production",
  /** PostgreSQL connection string, e.g. postgres://user:pass@host:5432/studio_crm (Supabase / Neon / RDS / local). */
  databaseUrl: env.DATABASE_URL ?? "",
  /** off = no TLS (local) · require = TLS with certificate check (default for hosted) · no-verify = TLS without checking the certificate */
  databaseSsl: (env.DATABASE_SSL ?? "").toLowerCase(),
  /** Schema inside the database. Tests use a throw-away schema each; leave empty for the default "public". */
  databaseSchema: env.DATABASE_SCHEMA ?? "",
  poolMax: Number(env.PG_POOL_MAX) || 10,
  /** Browser origins allowed to call the API (comma separated). "*" = any (development only). */
  corsOrigins: (env.CORS_ORIGINS ?? "*").split(",").map((s) => s.trim()).filter(Boolean),
  /** Public base URL of the FRONTEND — used in links sent to clients (proposal, review, portal). */
  /** Public base URL of THIS API server (no trailing slash) — used to build the signed photo links the browser opens. */
  apiUrl: (env.API_URL ?? `http://localhost:${Number(env.PORT) || 4000}`).replace(/\/$/, ""),
  appUrl: (env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  sessionDays: Number(env.SESSION_DAYS) || 14,
  adminSessionHours: Number(env.ADMIN_SESSION_HOURS) || 8,
  /** Protects POST /api/v1/jobs/* when called from an external cron. */
  cronSecret: env.CRON_SECRET ?? "",
  /** WhatsApp reminder worker. Set WA_WORKER=off to run it from an external cron instead. */
  waWorker: env.WA_WORKER !== "off",
  waTickMs: Number(env.WA_TICK_MS) || 60_000,
  waApiBase: env.WA_API_BASE || "https://graph.facebook.com",
  /** Payments: leave empty to use the built-in test gateway (never in production). */
  razorpayKeyId: env.RAZORPAY_KEY_ID ?? "",
  razorpayKeySecret: env.RAZORPAY_KEY_SECRET ?? "",
  razorpayWebhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? "",
  /** Test clock — only honoured outside production. */
  allowClock: env.NODE_ENV !== "production" || env.ALLOW_CLOCK === "1",
  /** Number of reverse proxies in front (nginx, Render, Railway …) so rate limits see the real client IP. */
  trustProxy: env.TRUST_PROXY ? (Number(env.TRUST_PROXY) || true) : false,
  /** Ch 18: Owner / Admin must use 2-step login. Accounts without it still sign in, but /auth/me reports twoStep.required = true until they set it up. */
  require2fa: env.REQUIRE_2FA === "1",
  /** CREW_QUICK_LOGIN=1: crew pick their name from a list and sign in without a password (crew-only access). Off by default. */
  crewQuickLogin: env.CREW_QUICK_LOGIN === "1",
  signupOpen: env.SIGNUP_OPEN !== "false",
  trialDays: Number(env.TRIAL_DAYS) || 14,
};
