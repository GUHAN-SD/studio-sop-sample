import express, { type ErrorRequestHandler, type Request } from "express";
import cors from "cors";
import { driveScope } from "../services/drive-ctx.js";
import { driveApi, driveCallback } from "./routes/drive.js";
import { config } from "../config.js";
import { HttpError, notFound } from "../lib/errors.js";
import { authn, planGate, office } from "./middleware.js";
import { auth } from "./routes/auth.js";
import { sales } from "./routes/sales.js";
import { projects } from "./routes/projects.js";
import { back } from "./routes/office.js";
import { billing } from "./routes/billing.js";
import { pub } from "./routes/public.js";
import { admin } from "./routes/admin.js";
import { system } from "./routes/system.js";
import { serveMedia, serveZipArchive } from "../services/storage.js";

export function buildApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);

  app.use(cors({ origin: config.corsOrigins.includes("*") ? true : config.corsOrigins, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], allowedHeaders: ["Authorization", "Content-Type", "X-Cron-Secret", "X-Upload-Url", "X-Content-Range", "Range"], exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length"], maxAge: 600 }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store"); // API answers are private and change often
    next();
  });
  // keep the exact bytes: Meta and Razorpay sign the raw body
  app.use(express.json({ limit: "12mb", verify: (req, _res, buf) => { (req as Request & { rawBody?: string }).rawBody = buf.toString("utf8"); } }));

  const v1 = express.Router();
  v1.use(driveScope); // per-request memory of which studio's Drive to use
  v1.get("/drive/callback", (req, res) => { void driveCallback(req, res); }); // Google sends the owner back here
  v1.get("/media/:token", (req, res) => { void serveMedia(req, res); }); // signed, expiring photo/video links (no login — the token is the key)
  v1.get("/media-zip/:token", (req, res) => { void serveZipArchive(req, res); }); // expiring full-folder zip stream
  v1.use("/auth", auth);
  v1.use("/public", pub);
  v1.use("/admin", admin);
  v1.use("/billing", billing);
  v1.use(system);
  // everything below needs a signed-in user AND a plan that has not run out
  v1.use(authn, planGate);
  v1.use(["/leads", "/sales", "/proposals"], office); // the sales screens are for owner + staff only
  v1.use(sales, projects, back, driveApi);
  app.use("/api/v1", v1);

  app.use((_req, _res, next) => next(notFound("No such endpoint")));
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof HttpError) { res.status(err.status).json({ error: err.message, code: err.code, ...(err.details ? { details: err.details } : {}) }); return; }
    if (err && typeof err === "object" && "type" in err && (err as { type: string }).type === "entity.parse.failed") { res.status(400).json({ error: "Invalid JSON", code: "bad_request" }); return; }
    if (err && typeof err === "object" && "type" in err && (err as { type: string }).type === "entity.too.large") { res.status(413).json({ error: "Request too large", code: "too_large" }); return; }
    if (err && (err as { code?: string }).code === "23505") { res.status(409).json({ error: "That already exists", code: "conflict" }); return; }
    console.error("[error]", err);
    res.status(500).json({ error: process.env.NODE_ENV === "production" ? "Something went wrong on our side. Please try again." : `Server error: ${(err as Error)?.message ?? String(err)}`, code: "server_error" });
  };
  app.use(onError);
  return app;
}
