"use client";
// Client-side mock backend for every screen except WhatsApp reminders (those use the real /api/reminders backend).
// Every action maps 1:1 to a future server action. State persists in localStorage; "Reset demo data" restores the seed.
import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import * as seed from "./seed";
import { price } from "./pricing";
import { TODAY, addDays, daysBetween, dShort, nowIso, uid, rupee } from "./format";
import { renderMsg } from "./messages";
import { planDue, planOf, roundsUsed, seedAlbumTemplates } from "./post";
import { syncShootsToServer } from "./wa-client";
import { api, apiFetch, getToken } from "./api";
import { pubReview } from "./public-state";
import type {
  Activity, ActivityChange, AlbumTemplate, PrintOrder, MarketingSpend, Advance, AppNotification, Brand, Business, CalendarBlock, CrewRole, CrewShootStage, CrewSlot, Deliverable, DeliverableKind, EventType, Expense,
  Feature, FinalDue, Handover, InquiryPage, Lead, LeadStatus, Member, MessageLog, Payment, VoidedPayment, PlanPurchase, Preset, ProjectDeliverable, ProjectEvent,
  ProofComment, Project, ProjectStage, Proposal, ReminderRule, Session, SheetSource, Task, TaskStatus, Template,
} from "./types";

const initial = () => ({
  leads: [] as Lead[],
  proposals: [] as Proposal[],
  projects: [] as Project[],
  payments: [] as Payment[],
  voidedPayments: [] as VoidedPayment[],
  handovers: [] as Handover[],
  tasks: [] as Task[],
  albumTemplates: [] as AlbumTemplate[],
  printOrders: [] as PrintOrder[],
  marketingSpend: [] as MarketingSpend[],
  proofComments: [] as ProofComment[],
  expenses: [] as Expense[],
  blocks: [] as CalendarBlock[],
  activities: [] as Activity[],
  notifications: [] as AppNotification[],
  messages: [] as MessageLog[],
  members: [] as Member[],
  eventTypes: structuredClone(seed.eventTypes),
  crewRoles: structuredClone(seed.crewRoles),
  deliverables: structuredClone(seed.deliverables),
  presets: structuredClone(seed.presets),
  inquiryPages: [] as InquiryPage[],
  templates: structuredClone(seed.templates),
  reminderRules: structuredClone(seed.reminderRules),
  sheetSources: [] as SheetSource[],
  brand: structuredClone(seed.brand),
  business: structuredClone(seed.business),
  subscription: structuredClone(seed.subscription),
  planPurchases: [] as PlanPurchase[],
  lastDailyRun: "",
  session: { role: "owner", memberId: "m_owner" } as Session,
});

type Data = ReturnType<typeof initial>;
type Coll = {
  [K in keyof Data]: Data[K] extends Array<{ id: string }> ? K : never;
}[keyof Data];
type Item<K extends Coll> = Data[K] extends Array<infer T> ? T : never;

export interface Store extends Data {
  // generic
  upsert: <K extends Coll>(k: K, item: Item<K>) => void;
  patch: <K extends Coll>(k: K, id: string, p: Partial<Item<K>>) => void;
  remove: <K extends Coll>(k: K, id: string) => void;
  voidPayment: (id: string, reason: string) => string | null;
  setBrand: (p: Partial<Brand>) => void;
  setBusiness: (p: Partial<Business>) => void;
  setReminderRules: (r: ReminderRule[]) => void;
  setSession: (s: Session) => void;
  reset: () => void;
  syncFromBackend: () => Promise<boolean>;
  log: (entity: string, action: string, description: string, href?: string, changes?: ActivityChange[]) => void;
  notify: (text: string, href?: string) => void;
  sendWhatsApp: (m: Omit<MessageLog, "id" | "at" | "status">) => void;
  markAllRead: () => void;
  // leads
  createLead: (l: Omit<Lead, "id" | "createdAt" | "status">) => Lead;
  setLeadStatus: (id: string, s: LeadStatus, reason?: string) => { error?: string; proposalId?: string };
  restoreLead: (id: string) => void;
  deleteLead: (id: string) => void;
  // proposals + advance
  nextProposalNumber: () => string;
  saveProposal: (p: Proposal) => void;
  sendProposal: (id: string, channel: string) => void;
  setValidUntil: (id: string, date: string) => void;
  setAdvance: (proposalId: string, a: Partial<Advance>) => { error?: string };
  loseProposal: (id: string, reason?: string) => { error?: string };
  restoreProposal: (id: string) => void;
  setProjectAdvance: (projectId: string, a: Partial<Advance>) => { error?: string };
  bookProposal: (id: string, by?: string) => { error?: string; projectId?: string };
  requestChanges: (token: string, msg: string) => void;
  // projects
  setStage: (projectId: string, stage: ProjectStage) => void;
  patchProject: (id: string, fn: (p: Project) => void) => void;
  setFinalDue: (projectId: string, f: FinalDue) => void;
  moveToCompleted: (projectId: string) => string | null;
  archiveProject: (projectId: string) => void;
  restoreProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  // shoots + team
  saveShoot: (projectId: string, ev: ProjectEvent) => string | null;
  cancelShoot: (projectId: string, eventId: string) => void;
  addRole: (projectId: string, eventId: string, roleId: string) => void;
  removeRole: (projectId: string, eventId: string, slotId: string) => void;
  assignSlot: (projectId: string, eventId: string, slotId: string, memberId?: string) => string | null;
  autoAssign: (projectId: string, eventId: string) => Record<string, string>;
  applyAssignments: (projectId: string, eventId: string, picks: Record<string, string>) => void;
  respondSlot: (projectId: string, eventId: string, slotId: string, accept: boolean) => void;
  setShootSlotStage: (projectId: string, eventId: string, slotId: string, stage: CrewShootStage) => void;
  // payments
  recordPayment: (p: Omit<Payment, "id">) => string | null;
  sendPaymentRequest: (projectId: string) => void;
  releaseFinal: (projectId: string, link: string, override?: string) => string | null;
  // footage + editors
  submitHandover: (h: Omit<Handover, "id" | "status" | "submittedAt"> & { batchCategory?: "photo" | "video" | "screenshot"; incrementAttempt?: boolean; uploadReason?: string; sessionNumber?: number }) => void;
  setHandoverStatus: (id: string, s: Handover["status"], reason?: string) => void;
  markHandoverReceived: (id: string, storedAt: string) => void;
  allocateEditor: (t: { projectId: string; eventId?: string; title: string; kind: DeliverableKind; editorId?: string; due?: string; units?: number; unitLabel?: string }) => void;
  changeEditor: (taskId: string, editorId: string) => void;
  setTaskStatus: (taskId: string, s: TaskStatus) => string | null;
  setOutputLink: (taskId: string, link: string) => void;
  sendToClient: (taskId: string) => string | null;
  clientReview: (token: string, approve: boolean, comment?: string) => string | null;
  runDailyJobs: (today?: string) => { handedOff: number; alerts: number; expired: number; completed: number };
  // legacy proof portal (sheet-wise comments)
  toggleUnit: (taskId: string, unit: number) => void;
  addComment: (c: Omit<ProofComment, "id" | "createdAt" | "resolved">) => void;
  resolveComment: (id: string) => void;
  approveUnit: (taskId: string, unit: number) => void;
  approveTask: (taskId: string) => void;
  submitRevision: (taskId: string) => void;
  createTasksFromDeliverables: (projectId: string) => number;
  assignTask: (taskId: string, editorId: string, start: string, due: string) => void;
  // Ch 10–12
  applyDeadlinePlan: (projectId: string, overwrite?: boolean) => number;
  setAlbumTemplate: (taskId: string, templateId: string, by: "client" | "admin") => void;
  sendBack: (taskId: string, note: string) => string | null;
  closeTask: (taskId: string) => void;
  // Ch 13
  sendFinalPayment: (projectId: string) => string | null;
  confirmFinalPayment: (projectId: string) => string | null;
  createPrintOrder: (projectId: string) => PrintOrder | null;
  sendToPrint: (orderId: string) => string | null;
  sendFinalLinks: (projectId: string) => string | null;
  handOver: (projectId: string, deliverableId: string, a: { on: string; receivedBy: string; ackPhoto?: string; ackOtp?: string }) => string | null;
  reopenCompleted: (projectId: string) => string | null;
  // subscription
  buyPlan: (planId: string, months: number, paymentId: string, monthly?: number) => PlanPurchase;
}

/** Ch 13.3: hard items (albums, frames, calendars, pen drive / hard disk) are handed over; the rest go as digital links. */
export const isHardDeliverable = (d: Pick<ProjectDeliverable, "kind" | "name" | "mode">) => d.kind === "album" || d.kind === "frame" || /album|frame|calendar|pen ?drive|hard ?disk|ssd|print/i.test(`${d.name} ${d.mode ?? ""}`);
const payLinkOf = (s: { business: Business }, p: Project, label: string) => `https://rzp.io/l/${p.number.toLowerCase()}-${label.toLowerCase().replace(/\W+/g, "")}`;
/** Ch 13.3: every deliverable Delivered and balance ₹0 → Completed, P&L locked. */
function tryComplete(get: () => Store, projectId: string) {
  const s = get();
  const p = s.projects.find((x) => x.id === projectId);
  if (!p || p.state !== "active" || !p.deliverables.length) return;
  if (!p.deliverables.every((d) => d.status === "delivered") || projectMoney(s, p).remaining > 0) return;
  s.patchProject(projectId, (x) => { x.state = "completed"; x.completedAt = nowIso(); x.stage = "closed"; x.plLocked = true; });
  s.log("Projects", "Updated", `${p.clientName} Completed — all deliverables delivered, balance ₹0, P&L locked`, `/projects?tab=completed`);
}

const kindFor = (d: Deliverable): { kind: DeliverableKind; units: number; unitLabel: string; name: string } | null => {
  if (d.id === "d_album") return { kind: "album", units: 40, unitLabel: "Sheet", name: "Album design" };
  if (d.id === "d_frame") return { kind: "frame", units: 2, unitLabel: "Frame", name: "Frames" };
  if (d.id === "d_photos") return { kind: "photo", units: 8, unitLabel: "Batch", name: "Colour edit — all photos" };
  if (d.id === "d_full") return { kind: "video", units: 1, unitLabel: "Event", name: "Traditional video" };
  if (d.id === "d_teaser") return { kind: "highlight", units: 1, unitLabel: "Film", name: "Candid highlight / teaser" };
  return null;
};

export const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/\S+$/;
export const PHONE_OK = (p: string) => /^\+?\d{10,13}$/.test(p.replace(/[\s-]/g, "")) && p.replace(/\D/g, "").length >= 10;
const toMin = (t?: string) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Two shoots overlap if same date and their time ranges cross (no time = whole day). */
export const shootsOverlap = (a: ProjectEvent, b: ProjectEvent) => {
  if (a.date !== b.date) return false;
  const as = toMin(a.callTime) ?? 0, ae = toMin(a.endTime) ?? 24 * 60, bs = toMin(b.callTime) ?? 0, be = toMin(b.endTime) ?? 24 * 60;
  return as < be && bs < ae;
};

/** Is this member free for this shoot? red = time clash, grey = leave, amber = another shoot same day, green = free. */
/** Spec Ch 4.3 default payment schedule; editable per studio (Business.milestones) and per project. */
export const DEFAULT_MILESTONES: { label: string; pct: number }[] = [
  { label: "Advance", pct: 30 }, { label: "Shoot day", pct: 40 }, { label: "After editing approval", pct: 20 }, { label: "Final settlement", pct: 10 },
];
export const MILESTONE_UNLOCKS = ["Project creation, date blocking, crew allocation", "Reminder to admin and client one day before", "Client approves edited photos / videos", "Printing is blocked until this is confirmed"];

/** Ch 6.2: the rate valid on a date (latest history entry on or before it; else the current fields). */
export const rateOn = (m: Member, date: string) => {
  const h = [...(m.rateHistory ?? [])].filter((r) => r.effective <= date).sort((a, b) => b.effective.localeCompare(a.effective))[0];
  return { half: h?.half ?? m.payoutSingle, full: h?.full ?? m.payoutFull, pkg2: h?.pkg2 ?? m.payoutPackage2, salary: h?.salary ?? m.salary };
};
const addDaysIso = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
/** Ch 6.2 cost of a member for one shoot day: package (÷2) when they also work a neighbouring day of the same project, else one-day rate; in-house = salary ÷ 26 working days. */
export const dayCost = (m: Member, date: string, projectDates: string[], allocateSalary = true): number | undefined => {
  const r = rateOn(m, date);
  if (!m.external) return allocateSalary && r.salary ? Math.round(r.salary / 26) : r.full;
  const adj = projectDates.includes(addDaysIso(date, -1)) || projectDates.includes(addDaysIso(date, 1));
  if (adj && r.pkg2) return Math.round(r.pkg2 / 2);
  return r.full;
};

/** Spec Ch 5.3: busy on another shoot that day, or on leave / blocked → cannot be picked. */
export const memberBusy = (s: Pick<Store, "projects" | "blocks">, memberId: string, date: string, excludeProjectId?: string): string | null => {
  if (!memberId || !date) return null;
  const block = s.blocks.find((b) => b.memberId === memberId && b.start <= date && b.end >= date);
  if (block) return block.type === "personal" ? "On leave" : `Blocked · ${block.title}`;
  for (const p of s.projects) {
    if (p.id === excludeProjectId || p.stage === "cancelled") continue;
    if (p.events.some((e) => !e.cancelled && e.date === date && e.slots.some((sl) => sl.memberId === memberId && sl.status !== "declined"))) return `Busy · ${p.clientName}`;
  }
  return null;
};

export const availability = (s: Pick<Store, "projects" | "blocks">, memberId: string, projectId: string, ev: ProjectEvent): { tone: "green" | "amber" | "red" | "grey"; note: string } => {
  const block = s.blocks.find((b) => b.memberId === memberId && b.start <= ev.date && b.end >= ev.date);
  if (block) return { tone: "grey", note: `On leave / blocked: ${block.title}` };
  let sameDay: string | null = null;
  for (const p of s.projects) {
    if (p.state === "archived" || p.stage === "cancelled") continue;
    for (const e of p.events) {
      if (e.cancelled || (p.id === projectId && e.id === ev.id)) continue;
      if (!e.slots.some((sl) => sl.memberId === memberId)) continue;
      if (shootsOverlap(e, ev)) return { tone: "red", note: `Busy: ${e.name} — ${p.clientName} (${e.callTime || "all day"}${e.endTime ? `–${e.endTime}` : ""})` };
      if (e.date === ev.date) sameDay = `Also on ${e.name} — ${p.clientName} at ${e.callTime || "?"}`;
    }
  }
  return sameDay ? { tone: "amber", note: sameDay } : { tone: "green", note: "Free" };
};

export const PLAN_OF = (sub: Data["subscription"]) => seed.plans.find((p) => p.id === sub.planId);
export const planStatus = (sub: Data["subscription"], today = TODAY): "trial" | "active" | "expired" | "none" =>
  !sub.planId ? "none" : sub.ends < today ? "expired" : sub.planId === "trial" ? "trial" : "active";
export const hasFeature = (sub: Data["subscription"], f: Feature, today = TODAY) => {
  const st = planStatus(sub, today);
  if (st === "expired" || st === "none") return false;
  if (st === "trial") return seed.TRIAL_GATES.includes(f);
  return !!PLAN_OF(sub)?.gates.includes(f);
};
export const seatLimit = (sub: Data["subscription"]): number | "Unlimited" => (sub.planId === "trial" ? 10 : PLAN_OF(sub)?.seats ?? 0);
/** End date = same day next month minus one day (15 Oct → 14 Nov; 31 Jan → last day of Feb). */
export const monthEnd = (start: string, months = 1) => {
  const [y, m, d] = start.split("-").map(Number);
  const firstOfTarget = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
  if (d > lastDay) return new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), lastDay)).toISOString().slice(0, 10);
  return new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), d - 1)).toISOString().slice(0, 10);
};

// ---------- Backend wiring ----------
// Demo mode (no login token): everything stays in the browser, as before.
// Backend mode (logged in): the actions listed in MIRROR run locally for an instant UI, then the same action is sent to the
// backend's rule endpoint (the single source of truth) and the screen is refreshed from the server. If the server refuses,
// the user is told and the local guess is replaced by the server's data.
let lastResult: unknown;   // what the local action just returned (builders may need ids the browser created)
let skipDiff = 0;     // >0 while upsert / patch / remove run — they push their own document
let hydrating = 0;    // >0 while data from the server is being loaded into the store
let quiet = 0;        // >0 while a mirrored action runs: its local writes must not also be pushed as raw documents
let inflight = 0;     // raw document pushes + mirrored calls still on the way
let chain: Promise<unknown> = Promise.resolve();
const track = <T,>(p: Promise<T>) => { inflight++; return p.finally(() => { inflight--; }); };
const push = (fn: () => Promise<unknown>) => { if (!quiet && getToken()) track(fn()).catch(() => {}); };
type Req = [method: string, path: string, body?: unknown];
const deletedProjectIds = new Set<string>();

const MIRROR: Record<string, (...a: any[]) => Req | null> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  voidPayment: (id, reason) => ["DELETE", `/payments/${id}`, { reason }],
  recordPayment: (p) => ["POST", "/payments", p],
  sendPaymentRequest: (pid) => ["POST", `/projects/${pid}/payment-request`],
  releaseFinal: (pid, link, override) => ["POST", `/projects/${pid}/release-final`, { link, override }],
  moveToCompleted: (pid) => ["POST", `/projects/${pid}/complete`],
  createTasksFromDeliverables: (pid) => ["POST", `/projects/${pid}/tasks/from-deliverables`],
  setTaskStatus: (id, status) => ["PUT", `/tasks/${id}/status`, { status }],
  setOutputLink: (id, link) => ["PUT", `/tasks/${id}/output-link`, { link }],
  sendToClient: (id) => ["POST", `/tasks/${id}/send-to-client`],
  approveTask: (id) => ["POST", `/tasks/${id}/approve`],
  submitRevision: (id) => ["POST", `/tasks/${id}/submit-revision`],
  applyDeadlinePlan: (pid, overwrite) => ["POST", `/projects/${pid}/deadline-plan/apply`, { overwrite: !!overwrite }],
  setAlbumTemplate: (id, templateId, by) => ["PUT", `/tasks/${id}/album-template`, { templateId, by }],
  sendBack: (id, note) => ["POST", `/tasks/${id}/send-back`, { note }],
  closeTask: (id) => ["POST", `/tasks/${id}/close`],
  sendFinalPayment: (pid) => ["POST", `/projects/${pid}/final-payment`],
  confirmFinalPayment: (pid) => ["POST", `/projects/${pid}/final-payment/confirm`],
  createPrintOrder: (pid) => ["POST", `/projects/${pid}/print-orders`],
  sendToPrint: (id) => ["POST", `/print-orders/${id}/send`],
  sendFinalLinks: (pid) => ["POST", `/projects/${pid}/final-links`],
  handOver: (pid, did, a) => ["POST", `/projects/${pid}/deliverables/${did}/handover`, a],
  reopenCompleted: (pid) => ["POST", `/projects/${pid}/reopen`],
  // Ch 3–5: leads, quotations, booking, project stage. The browser-made proposal / project ids are sent along so open screens keep working.
  setLeadStatus: (id, status, reason) => { const pid = (lastResult as { proposalId?: string } | undefined)?.proposalId; const pr = pid ? useStore.getState().proposals.find((x) => x.id === pid) : undefined; return ["POST", `/leads/${id}/status`, { status, reason, ...(pr ? { proposalId: pr.id, token: pr.token } : {}) }]; },
  restoreLead: (id) => ["POST", `/leads/${id}/restore`],
  deleteLead: (id) => ["DELETE", `/leads/${id}`],
  sendProposal: (id, channel) => ["POST", `/proposals/${id}/send`, { channel }],
  setValidUntil: (id, date) => ["POST", `/proposals/${id}/valid-until`, { date }],
  setAdvance: (id, a) => ["PUT", `/proposals/${id}/advance`, a],
  loseProposal: (id, reason) => ["POST", `/proposals/${id}/lose`, { reason }],
  restoreProposal: (id) => ["POST", `/proposals/${id}/restore`],
  bookProposal: (id, by) => ["POST", `/proposals/${id}/book`, { by, projectId: (lastResult as { projectId?: string } | undefined)?.projectId }],
  setProjectAdvance: (pid, a) => ["PUT", `/projects/${pid}/advance`, a],
  setStage: (pid, stage) => ["POST", `/projects/${pid}/stage`, { stage }],
  setFinalDue: (pid, finalDue) => ["POST", `/projects/${pid}/final-due`, { finalDue }],
  archiveProject: (pid) => ["POST", `/projects/${pid}/archive`],
  restoreProject: (pid) => ["POST", `/projects/${pid}/restore`],
  // Ch 5.3 / 8: crew allocation on shoots
  cancelShoot: (pid, eid) => ["DELETE", `/projects/${pid}/shoots/${eid}`],
  assignSlot: (pid, eid, sid, memberId) => ["PUT", `/projects/${pid}/shoots/${eid}/slots/${sid}/assign`, { memberId }],
  respondSlot: (pid, eid, sid, accept) => ["POST", `/projects/${pid}/shoots/${eid}/slots/${sid}/respond`, { accept }],
  setShootSlotStage: (pid, eid, sid, stage) => ["PUT", `/projects/${pid}/shoots/${eid}/slots/${sid}/stage`, { stage }],
  // Ch 9: hand-over with proof; physical copy marked Received; verified / rejected
  submitHandover: (h) => ["POST", "/handovers", h],
  markHandoverReceived: (id, storedAt) => ["PUT", `/handovers/${id}/received`, { storedAt }],
  setHandoverStatus: (id, status, reason) => ["PUT", `/handovers/${id}/status`, { status, reason }],
};
/** Collections kept in step with the server by diffing the store after changes made without upsert / patch / remove (e.g. patchProject, raw set). activities / notifications / messages / voidedPayments belong to the server. */
const DIFF_SYNC = ["leads", "proposals", "projects", "payments", "handovers", "tasks", "proofComments", "expenses", "blocks", "members", "eventTypes", "crewRoles", "deliverables", "presets", "inquiryPages", "templates", "sheetSources", "albumTemplates", "printOrders", "marketingSpend"] as const;

function sessionDisplayLabelClient(n: number) {
  const num = String(Math.max(1, n)).padStart(2, "0");
  if (n <= 1) return `Upload Session ${num} – First Upload`;
  if (n === 2) return `Upload Session ${num} – Second Upload`;
  return `Upload Session ${num} – Additional Upload`;
}

function mergeHandoverFilesClient(
  existing: NonNullable<Handover["files"]>,
  incoming: NonNullable<Handover["files"]>,
  incomingBatchNumber?: number,
  incomingReason?: string
) {
  const byIdentity = new Map<string, NonNullable<Handover["files"]>[number]>();
  for (const f of existing) {
    if (!f || !f.fileName) continue;
    const identity = `${f.fileName.toLowerCase()}::${f.sizeBytes ?? 0}`;
    byIdentity.set(identity, { ...f, batchNumber: f.batchNumber ?? 1 });
  }
  for (const f of incoming) {
    if (!f || !f.fileName) continue;
    const identity = `${f.fileName.toLowerCase()}::${f.sizeBytes ?? 0}`;
    const prev = byIdentity.get(identity);
    const batchNumber = prev?.batchNumber ?? f.batchNumber ?? incomingBatchNumber ?? 1;
    const isCurrentBatch = incomingBatchNumber ? batchNumber === incomingBatchNumber : true;
    const uploadReason = f.uploadReason ?? prev?.uploadReason ?? (isCurrentBatch ? incomingReason : undefined);
    if (!prev) {
      byIdentity.set(identity, { ...f, batchNumber, uploadReason });
    } else {
      const prevIsLocal = prev.key?.startsWith("local/");
      const nextIsLocal = f.key?.startsWith("local/");
      if (prevIsLocal && !nextIsLocal) {
        byIdentity.set(identity, { ...prev, ...f, batchNumber, uploadReason });
      } else {
        byIdentity.set(identity, { ...f, ...prev, key: !prevIsLocal ? prev.key : f.key, batchNumber, uploadReason });
      }
    }
  }
  return Array.from(byIdentity.values());
}

function buildUploadSessionsClient(
  files: NonNullable<Handover["files"]> = [],
  existingSessions: NonNullable<Handover["uploadSessions"]> = [],
  defaultActor = "Crew Member",
  defaultTime = nowIso(),
  fallbackDriveUrl?: string,
  incomingPatch?: { sessionNumber: number; reason?: string; uploadedBy?: string; uploadedAt?: string }
): NonNullable<Handover["uploadSessions"]> {
  const active = files.filter((f) => f && f.status !== "deleted");
  const nums = new Set<number>([
    ...active.map((f) => f.batchNumber ?? 1),
    ...existingSessions.map((s) => s.sessionNumber),
    ...(incomingPatch ? [incomingPatch.sessionNumber] : []),
  ]);
  const sorted = [...nums].filter((n) => n >= 1).sort((a, b) => a - b);
  return sorted
    .map((sNum) => {
      const sFiles = active.filter((f) => (f.batchNumber ?? 1) === sNum);
      const prev = existingSessions.find((s) => s.sessionNumber === sNum);
      const isPatch = incomingPatch?.sessionNumber === sNum;
      const photoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "photo").length : (prev?.photoCount ?? 0);
      const videoCount = sFiles.length > 0 ? sFiles.filter((f) => f.type === "video").length : (prev?.videoCount ?? 0);
      const totalBytes = sFiles.length > 0 ? sFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0) : (prev?.totalBytes ?? 0);
      if (photoCount === 0 && videoCount === 0 && !prev && !isPatch) return null;
      const reason =
        (isPatch && incomingPatch?.reason?.trim()) ||
        sFiles.find((f) => f.uploadReason?.trim())?.uploadReason?.trim() ||
        prev?.reason?.trim() ||
        (sNum === 1 ? "First Upload" : undefined);
      return {
        sessionNumber: sNum,
        label: sessionDisplayLabelClient(sNum),
        uploadedAt: (isPatch && incomingPatch?.uploadedAt) || prev?.uploadedAt || sFiles[sFiles.length - 1]?.uploadedAt || defaultTime,
        uploadedBy: (isPatch && incomingPatch?.uploadedBy) || sFiles.find((f) => f.uploadedBy)?.uploadedBy || prev?.uploadedBy || defaultActor,
        reason,
        photoCount,
        videoCount,
        totalBytes,
        driveFolderId: prev?.driveFolderId,
        driveFolderUrl: sFiles.find((f) => f.sessionFolderUrl)?.sessionFolderUrl || prev?.driveFolderUrl || fallbackDriveUrl,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

/** Ensures there is ONLY ONE handover card per (projectId, eventId, memberId), merging any duplicate batches or seed cards and tagging Upload #1, Upload #2, Upload #3. */
export function dedupeHandoversClient(list: Handover[]): Handover[] {
  const groups = new Map<string, Handover[]>();
  for (const h of list) {
    if (!h?.projectId || !h?.eventId || !h?.memberId) continue;
    const k = `${h.projectId}|${h.eventId}|${h.memberId}`;
    const arr = groups.get(k) ?? [];
    arr.push(h);
    groups.set(k, arr);
  }
  const out: Handover[] = [];
  for (const [, group] of groups.entries()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const nonSeed = group.filter((g) => !["h1", "h2", "h3"].includes(g.id));
    const pool = nonSeed.length > 0 ? nonSeed : group;
    const latestResetAt = pool.reduce((max, x) => ((x.resetAt ?? "") > max ? x.resetAt! : max), "");
    const activePool = latestResetAt
      ? pool.filter((x) => (x.resetAt ?? "") === latestResetAt || (x.submittedAt ?? "") > latestResetAt)
      : pool;
    const effectivePool = activePool.length > 0 ? activePool : pool;
    const chronological = [...effectivePool].sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));
    const sorted = [...effectivePool].sort((a, b) => {
      const aDrive = a.mode === "direct" && (a.fileKeys ?? []).some((fk) => !fk.startsWith("local/")) ? 1 : 0;
      const bDrive = b.mode === "direct" && (b.fileKeys ?? []).some((fk) => !fk.startsWith("local/")) ? 1 : 0;
      if (bDrive !== aDrive) return bDrive - aDrive;
      return (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");
    });
    const primary = { ...sorted[0] };
    let allFiles: NonNullable<Handover["files"]> = [];
    const resetMs = latestResetAt ? Date.parse(latestResetAt) : NaN;
    for (let idx = 0; idx < chronological.length; idx++) {
      const item = chronological[idx];
      let itemFiles = item.files ?? [];
      if (!Number.isNaN(resetMs)) {
        itemFiles = itemFiles.filter((f) => {
          const upMs = f.uploadedAt ? Date.parse(f.uploadedAt) : NaN;
          return !Number.isNaN(upMs) && upMs > resetMs + 1000;
        });
      }
      allFiles = mergeHandoverFilesClient(allFiles, itemFiles, idx + 1);
    }
    if (allFiles.length > 0) {
      primary.files = allFiles;
      primary.fileKeys = allFiles.map((f) => f.key);
      const pCount = allFiles.filter((f) => f.type === "photo" && f.status !== "deleted").length;
      const vCount = allFiles.filter((f) => f.type === "video" && f.status !== "deleted").length;
      primary.photos = Math.max(pCount, ...effectivePool.map((x) => x.photos ?? 0));
      primary.videos = Math.max(vCount, ...effectivePool.map((x) => x.videos ?? 0));
      const totalBytes = allFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
      if (totalBytes > 0) primary.sizeGb = Math.max(0.01, Math.round((totalBytes / 1024 ** 3) * 100) / 100);
    } else {
      primary.photos = Math.max(...effectivePool.map((x) => x.photos ?? 0), 0);
      primary.videos = Math.max(...effectivePool.map((x) => x.videos ?? 0), 0);
    }
    primary.photoAttemptsUsed = Math.max(...effectivePool.map((x) => x.photoAttemptsUsed ?? 0), (primary.photos ?? 0) > 0 ? 1 : 0);
    primary.videoAttemptsUsed = Math.max(...effectivePool.map((x) => x.videoAttemptsUsed ?? 0), (primary.videos ?? 0) > 0 ? 1 : 0);
    out.push(primary);
  }
  return out.sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
}
/** Settings go straight to the backend (owner only there); a refusal is shown and the screen is refreshed from the server. */
const saveSetting = (get: () => Store, path: string, body: unknown) => {
  if (!getToken()) return;
  track(apiFetch(path, { method: "PUT", body: JSON.stringify(body) })).catch((e: unknown) => { get().notify(`Server did not save the setting: ${e instanceof Error ? e.message : "error"}`); resyncSoon(get); });
};
let resyncTimer: ReturnType<typeof setTimeout> | undefined;
const resyncSoon = (get: () => Store) => {
  if (resyncTimer) clearTimeout(resyncTimer);
  resyncTimer = setTimeout(async () => {
    for (let i = 0; i < 30 && inflight > 0; i++) await new Promise((r) => setTimeout(r, 100)); // let pending writes land first
    await get().syncFromBackend();
  }, 250);
};
function withServer(base: Store, get: () => Store): Store {
  const out = { ...base } as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const [name, build] of Object.entries(MIRROR)) {
    const orig = (base as unknown as Record<string, (...a: unknown[]) => unknown>)[name];
    if (!orig) continue;
    out[name] = (...args: unknown[]) => {
      if (!getToken()) return orig(...args);               // demo mode
      let r: unknown;
      quiet++; try { r = orig(...args); } finally { quiet--; }
      if (typeof r === "string" || (r && typeof r === "object" && "error" in r && (r as { error?: string }).error)) return r; // local rule refused — nothing to send
      lastResult = r;
      const req = build(...args);
      lastResult = undefined;
      if (!req) return r;
      chain = chain.then(() => track(apiFetch(req[1], { method: req[0], ...(req[2] !== undefined ? { body: JSON.stringify(req[2]) } : {}) })))
        .catch((e: unknown) => { get().notify(`Server: ${e instanceof Error ? e.message : "could not save"} — screen refreshed from the server`); })
        .finally(() => resyncSoon(get));
      return r;
    };
  }
  // Client review link (loaded from the backend on the client's phone): comments go to the public endpoint.
  const addC = out.addComment;
  out.addComment = (...args: unknown[]) => {
    const c = args[0] as { taskId: string; unit: number; x?: number; y?: number; timestamp?: number; text?: string; voiceSeconds?: number; audio?: string; transcript?: string };
    const rt = pubReview.get(c.taskId);
    if (rt) track(apiFetch(`/public/review/${rt}/comments`, { method: "POST", body: JSON.stringify({ unit: c.unit, x: c.x, y: c.y, timestamp: c.timestamp, text: c.text, voiceSeconds: c.voiceSeconds, audio: c.audio, transcript: c.transcript }) })).catch(() => {});
    return addC(...args);
  };
  return out as unknown as Store;
}

// ---------- Quota-Safe Hybrid Persistence (IndexedDB + Slim localStorage) ----------
const IDB_NAME = "studio_crm_persist_db";
const IDB_STORE = "kv";
const LEGACY_STORAGE_KEYS = [
  "studio-crm-demo-v1",
  "studio-crm-demo-v2",
  "studio-crm-demo-v3",
  "studio-crm-demo-v4",
  "studio-crm-demo-v5",
  "studio-crm-demo-v6",
];

let idbInstancePromise: Promise<IDBDatabase> | null = null;
function openPersistIdb(): Promise<IDBDatabase> {
  if (idbInstancePromise) return idbInstancePromise;
  idbInstancePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      idbInstancePromise = null;
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      idbInstancePromise = null;
      reject(req.error ?? new Error("IndexedDB open failed"));
    };
  });
  return idbInstancePromise;
}

async function idbGetItem(key: string): Promise<string | null> {
  const db = await openPersistIdb();
  return await new Promise<string | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSetItem(key: string, value: string): Promise<void> {
  const db = await openPersistIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function idbRemoveItem(key: string): Promise<void> {
  const db = await openPersistIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function slimForLocalStorage(jsonValue: string): string {
  // Strip inline base64 data: URLs (>512 chars) for the lightweight localStorage mirror;
  // full state (including PDFs/thumbnails/audio) is stored in IndexedDB without quota limits.
  return jsonValue.replace(/"data:[^"\\]{512,}"/g, '""');
}

function writeSlimLocalMirror(name: string, value: string) {
  if (typeof window === "undefined") return;
  try {
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(oldKey) !== null) {
        localStorage.removeItem(oldKey);
      }
    }
  } catch {}
  const slim = slimForLocalStorage(value);
  try {
    localStorage.setItem(name, slim);
  } catch {
    try {
      localStorage.removeItem(name);
      if (slim.length < 2_000_000) {
        localStorage.setItem(name, slim);
      }
    } catch {
      // Never throw QuotaExceededError — IndexedDB holds the authoritative full state
    }
  }
}

const quotaSafeStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof window === "undefined") return null;
    try {
      const fromIdb = await idbGetItem(name);
      if (fromIdb) return fromIdb;
    } catch {}
    let fromLocal: string | null = null;
    try {
      fromLocal = localStorage.getItem(name);
    } catch {}
    if (fromLocal) {
      try {
        await idbSetItem(name, fromLocal);
        writeSlimLocalMirror(name, fromLocal);
      } catch {}
    }
    return fromLocal;
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof window === "undefined") return;
    try {
      await idbSetItem(name, value);
      writeSlimLocalMirror(name, value);
    } catch {
      try {
        localStorage.setItem(name, value);
      } catch {
        writeSlimLocalMirror(name, value);
      }
    }
  },
  removeItem: async (name: string): Promise<void> => {
    if (typeof window === "undefined") return;
    try {
      localStorage.removeItem(name);
    } catch {}
    try {
      await idbRemoveItem(name);
    } catch {}
  },
};

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      /** Push one project's shoots + team to the WhatsApp reminder backend. */
      const syncProject = (projectId: string, notify: boolean) => {
        const s = get();
        const p = s.projects.find((x) => x.id === projectId);
        if (p) syncShootsToServer(s, [p], notify);
      };

      const base: Store = {
        ...initial(),

        upsert: (k, item) => {
          if (k === "expenses") { const pid = (item as { projectId?: string | null }).projectId; if (pid && get().projects.find((x) => x.id === pid)?.plLocked) return; } // Ch 13.3 P&L locked
          skipDiff++; try { set((s) => {
            if (k === "handovers") {
              const incoming = item as Handover;
              const filtered = s.handovers.filter(
                (x) => x.id !== incoming.id && !(x.projectId === incoming.projectId && x.eventId === incoming.eventId && x.memberId === incoming.memberId)
              );
              return { handovers: dedupeHandoversClient([incoming, ...filtered]) };
            }
            const arr = s[k] as unknown as { id: string }[];
            const i = arr.findIndex((x) => x.id === (item as { id: string }).id);
            const next = i >= 0 ? arr.map((x, j) => (j === i ? item : x)) : [item, ...arr];
            return { [k]: next } as Partial<Store>;
          }); } finally { skipDiff--; }
          push(() => api.putDoc(k, item));
        },
        patch: (k, id, p) => {
          if (k === "expenses") { const e = get().expenses.find((x) => x.id === id); if (e?.projectId && get().projects.find((x) => x.id === e.projectId)?.plLocked) return; }
          skipDiff++; try { set((s) => ({ [k]: (s[k] as unknown as { id: string }[]).map((x) => (x.id === id ? { ...x, ...p } : x)) }) as Partial<Store>); } finally { skipDiff--; }
          push(() => api.patchDoc(k, id, p));
        },
        remove: (k, id) => {
          if (k === "payments") { get().voidPayment(id, "Removed"); return; }
          if (k === "expenses") { const e = get().expenses.find((x) => x.id === id); if (e?.projectId && get().projects.find((x) => x.id === e.projectId)?.plLocked) return; }
          skipDiff++; try { set((s) => ({ [k]: (s[k] as unknown as { id: string }[]).filter((x) => x.id !== id) }) as Partial<Store>); } finally { skipDiff--; }
          push(() => api.deleteDoc(k, id));
        },
        voidPayment: (id, reason) => {
          const s = get();
          const pay = s.payments.find((x) => x.id === id);
          if (!pay) return "Payment not found";
          if (!reason.trim()) return "Give a reason";
          const pr = s.projects.find((x) => x.id === pay.projectId);
          set((st) => ({
            payments: st.payments.filter((x) => x.id !== id),
            voidedPayments: [{ ...pay, voidedAt: new Date().toISOString(), voidedBy: st.session.memberId ?? st.session.role, voidReason: reason.trim() }, ...st.voidedPayments],
          }));
          s.log("Payments", "Voided", `Voided ₹${pay.amount} ${pay.type} payment${pr ? ` of ${pr.clientName}` : ""} — ${reason.trim()} (kept in the record)`, pr ? `/projects/${pr.id}` : undefined);
          return null;
        },
        setBrand: (p) => {
          set((s) => ({ brand: { ...s.brand, ...p } }));
          saveSetting(get, "/settings/brand", p);
        },
        setBusiness: (p) => {
          const before = get().business.messageTemplates ?? {};
          set((s) => ({ business: { ...s.business, ...p } }));
          const { messageTemplates, ...rest } = p;
          if (Object.keys(rest).length) saveSetting(get, "/settings/business", rest);
          if (messageTemplates) { // Ch 15: editable texts are validated on the server ({variables} must exist)
            for (const key of new Set([...Object.keys(before), ...Object.keys(messageTemplates)])) {
              for (const lang of ["ta", "en"] as const) {
                const was = (before as Record<string, Record<string, string | undefined>>)[key]?.[lang], now = (messageTemplates as Record<string, Record<string, string | undefined>>)[key]?.[lang];
                if (was !== now) saveSetting(get, "/settings/messages", { key, [lang]: now ?? null });
              }
            }
          }
        },
        setReminderRules: (reminderRules) => set({ reminderRules }),
        setSession: (session) => set({ session }),
        reset: () => set({ ...initial() }),

        syncFromBackend: async () => {
          try {
            await ensureStoreHydrated();
            const data = await api.bootstrap();
            if (!data) return false;
            hydrating++;
            const dedupeById = <T extends { id?: string }>(arr: T[]): T[] => {
              const seen = new Set<string>();
              const out: T[] = [];
              for (const item of arr) {
                if (!item || !item.id) continue;
                if (seen.has(item.id)) continue;
                seen.add(item.id);
                out.push(item);
              }
              return out;
            };
            try {
              set((state) => {
                const updates: Partial<Store> = {};
                for (const key of Object.keys(data)) {
                  if (Array.isArray(data[key])) {
                    const rawRemoteArr = data[key] as { id: string; projectId?: string }[];
                    const remoteArr = dedupeById(
                      rawRemoteArr.filter((item) => {
                        if (!item) return false;
                        if (key === "projects" && deletedProjectIds.has(item.id)) return false;
                        if (item.projectId && deletedProjectIds.has(item.projectId)) return false;
                        return true;
                      })
                    );
                    if (key === "handovers") {
                      updates.handovers = dedupeHandoversClient(remoteArr as unknown as Handover[]);
                    } else if (key === "albumTemplates") {
                      const usedTpl = new Set(
                        (((data.tasks as { albumTemplateId?: string }[] | undefined) ?? [])).map((t) => t.albumTemplateId).filter(Boolean)
                      );
                      (updates as Record<string, unknown>)[key] = remoteArr.filter((item) => {
                        const t = item as { id: string; pdfSize?: number; pages?: string[] };
                        const isSample = /^at_\d+$/.test(t.id) && !t.pdfSize && !t.pages?.length && !usedTpl.has(t.id);
                        return !isSample;
                      });
                    } else {
                      // Database is the single source of truth — never merge old local/demo items back in
                      (updates as Record<string, unknown>)[key] = remoteArr;
                    }
                  }
                }
                if (data.brand) updates.brand = { ...state.brand, ...data.brand };
                if (data.business) updates.business = { ...state.business, ...data.business };
                if (data.subscription) updates.subscription = { ...state.subscription, ...data.subscription };
                return updates;
              });
            } finally {
              hydrating--;
            }
            return true;
          } catch {
            return false;
          }
        },

        log: (entity, action, description, href, changes) => {
          const actor = get().members.find((m) => m.id === get().session.memberId)?.name ?? "Customer";
          const a: Activity = { id: uid("a"), entity, action, description, actor, at: nowIso(), href, ...(changes?.length ? { changes } : {}) };
          set((s) => ({ activities: [a, ...s.activities] }));
        },
        notify: (text, href) => {
          const n: AppNotification = { id: uid("n"), text, at: nowIso(), read: false, href };
          set((s) => ({ notifications: [n, ...s.notifications] }));
        },
        sendWhatsApp: (m) => set((s) => ({ messages: [{ ...m, id: uid("ms"), at: nowIso(), status: "sent" }, ...s.messages] })),
        markAllRead: () => set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),

        // ---------------- Leads ----------------
        createLead: (l) => {
          // Ch 3.2: duplicates are matched on the normalised phone (+91) during sheet/automated imports
          // or when both name and phone are identical. Manual additions with distinct names always create a row.
          const norm = (v?: string) => (v ?? "").replace(/\D/g, "").slice(-10);
          const key = norm(l.phone);
          const isSheetImport = Boolean(l.notes?.startsWith("Imported from") || l.sheetTab);
          const existing =
            key.length === 10
              ? get().leads.find(
                  (x) =>
                    norm(x.phone) === key &&
                    (isSheetImport || x.name.trim().toLowerCase() === l.name.trim().toLowerCase())
                )
              : undefined;
          if (existing) {
            const same = (existing.campaign || "") === (l.campaign || "") && existing.source === l.source;
            if (!same) {
              const enq = { id: uid("en"), at: nowIso(), source: l.source, campaign: l.campaign, occasion: l.occasion, notes: l.notes };
              get().patch("leads", existing.id, { enquiries: [...(existing.enquiries ?? []), enq] });
              get().log("Leads", "Updated", `New enquiry from ${existing.name} (${l.campaign || l.source}) added to the existing lead`, "/lead-list");
            }
            return existing;
          }
          const lead: Lead = { ...l, id: uid("l"), createdAt: nowIso(), status: "new" };
          set((s) => ({ leads: [lead, ...s.leads] }));
          get().log("Leads", "Created", `New enquiry from ${lead.name}`, "/lead-list");
          return lead;
        },
        setLeadStatus: (id, status, reason) => {
          const s = get();
          const lead = s.leads.find((l) => l.id === id);
          if (!lead) return { error: "Lead not found" };
          if (status === "lost") {
            const booked = s.projects.some((p) => p.leadId === id && p.state !== "archived");
            if (booked) return { error: "This client is already booked. Cancel the project first." };
            s.patch("leads", id, { status, lostReason: reason, lostAt: nowIso(), prevStatus: lead.status });
            s.log("Leads", "Updated", `Moved ${lead.name} to Lost${reason ? ` — ${reason}` : ""}`, "/lead-list");
            return {};
          }
          if (status === "proposal") {
            const existing = s.proposals.find((p) => p.leadId === id);
            if (existing) { s.patch("leads", id, { status }); return { proposalId: existing.id }; }
            const pid = uid("pr");
            const b = s.business;
            const proposal: Proposal = {
              id: pid, number: s.nextProposalNumber(), token: uid("tk") + Math.random().toString(36).slice(2, 10), leadId: id,
              clientName: lead.name, clientPhone: lead.phone, clientEmail: lead.email, notes: lead.notes,
              events: (lead.events.length ? lead.events : [{ id: uid("e"), name: lead.occasion }]).map((e) => ({ id: uid("pe"), name: e.name, date: e.date, venue: e.venue, crew: [] })),
              markupPct: 0, discount: 0, totalOverride: null, gstPct: b.gstPct, advancePct: b.advancePct, expiryDays: b.expiryDays,
              terms: "Advance to block the date. Balance as agreed. Final files after full payment.",
              deliverables: s.deliverables.map((d) => ({ deliverableId: d.id, enabled: false, values: Object.fromEntries((d.fields ?? []).map((f) => [f.key, f.default])) })),
              status: "draft", createdAt: nowIso(), version: 1, advance: { amount: 0, status: "pending" },
            };
            set((st) => ({ proposals: [proposal, ...st.proposals] }));
            s.patch("leads", id, { status });
            s.log("Leads", "Updated", `Moved ${lead.name} to Proposal (${proposal.number})`, `/proposals/${pid}`);
            return { proposalId: pid };
          }
          s.patch("leads", id, { status });
          s.log("Leads", "Updated", `${lead.name} — status: ${status.replace("_", " ")}`, "/lead-list", [{ field: "Status", from: lead.status.replace("_", " "), to: status.replace("_", " ") }]);
          return {};
        },
        restoreLead: (id) => {
          const l = get().leads.find((x) => x.id === id);
          if (!l) return;
          get().patch("leads", id, { status: l.prevStatus && l.prevStatus !== "lost" ? l.prevStatus : "contacted", lostAt: undefined, lostReason: undefined });
          get().log("Leads", "Updated", `Restored ${l.name} from Lost`, "/lead-list");
        },
        deleteLead: (id) => {
          const l = get().leads.find((x) => x.id === id);
          set((s) => ({ leads: s.leads.filter((x) => x.id !== id) }));
          if (l) get().log("Leads", "Deleted", `Deleted lead ${l.name}`, "/lead-list");
        },

        // ---------------- Proposals + Advance ----------------
        nextProposalNumber: () => {
          const max = get().proposals.reduce((m, p) => Math.max(m, Number(p.number.split("-").pop()) || 0), 0);
          return `PR-2026-${String(max + 1).padStart(4, "0")}`;
        },
        saveProposal: (p) => {
          const exists = get().proposals.find((x) => x.id === p.id);
          let next = { ...p, advance: p.advance ?? { amount: 0, status: "pending" as const } };
          if (exists && exists.status === "sent" && JSON.stringify(exists) !== JSON.stringify(p)) next = { ...next, version: exists.version + 1 };
          get().upsert("proposals", next);
          get().log("Proposals", exists ? "Updated" : "Created", `${exists ? "Updated" : "Created"} proposal ${p.number} for ${p.clientName}`, `/proposals/${p.id}`);
        },
        sendProposal: (id, channel) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === id);
          if (!p) return;
          const validUntil = p.validUntil && p.status === "sent" ? p.validUntil : addDays(TODAY, p.expiryDays || s.business.expiryDays || 7);
          s.patch("proposals", id, { status: p.status === "draft" || p.status === "expired" ? "sent" : p.status, sentAt: nowIso(), validUntil, priceFrozenAt: p.priceFrozenAt ?? nowIso() });
          s.log("Proposals", "Sent", `Sent ${p.number} to ${p.clientName} via ${channel} (valid until ${dShort(validUntil)})`, `/proposals/${id}`);
        },
        setValidUntil: (id, date) => {
          const p = get().proposals.find((x) => x.id === id);
          if (!p) return;
          get().patch("proposals", id, { validUntil: date, status: p.status === "expired" && date >= TODAY ? "sent" : p.status });
          get().log("Proposals", "Updated", `Validity of ${p.number} set to ${dShort(date)}`, `/proposals/${id}`);
        },
        setAdvance: (proposalId, a) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === proposalId);
          if (!p) return { error: "Proposal not found" };
          if (p.lostAt) return { error: "This proposal is in Lost. Restore it first." };
          const advance = { ...p.advance, ...a };
          const total = p.projectId ? (s.projects.find((x) => x.id === p.projectId)?.budget ?? price(p).grandTotal) : price(p).grandTotal;
          if (!(advance.amount >= 0)) return { error: "Advance amount can't be negative" };
          if (advance.amount > total) return { error: `Advance can't be more than the total (${rupee(total)})` };
          if (advance.status === "paid" && !(advance.amount > 0)) return { error: "Set the advance amount before marking it paid" };
          s.patch("proposals", proposalId, { advance });
          if (p.projectId) {
            // keep the project's payment schedule in step with the advance
            s.patchProject(p.projectId, (x) => {
              x.advance = advance;
              const adv = x.schedule.find((r) => r.label === "Advance" && r.status !== "paid");
              const fin = x.schedule.find((r) => r.label === "Final" && r.status !== "paid");
              if (adv) { adv.amount = advance.amount; if (advance.expectedDate) adv.due = advance.expectedDate; }
              if (fin && adv) fin.amount = Math.max(0, x.budget - advance.amount);
            });
          }
          if (a.status === "paid" && p.advance.status !== "paid" && p.projectId) {
            s.recordPayment({ projectId: p.projectId, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? TODAY, reference: advance.reference });
          }
          s.log("Payments", "Updated", `Advance for ${p.clientName}: ${rupee(advance.amount)} — ${advance.status === "paid" ? "Paid" : "Pending"}`, `/payments`);
          return {};
        },
        setProjectAdvance: (projectId, a) => {
          const s = get();
          const pr = s.projects.find((x) => x.id === projectId);
          if (!pr) return { error: "Project not found" };
          const linked = s.proposals.find((x) => x.id === pr.proposalId);
          if (linked) return s.setAdvance(linked.id, a);
          const advance = { ...(pr.advance ?? { amount: 0, status: "pending" as const }), ...a };
          if (advance.amount > pr.budget) return { error: `Advance can't be more than the total (${rupee(pr.budget)})` };
          if (advance.status === "paid" && !(advance.amount > 0)) return { error: "Set the advance amount before marking it paid" };
          const wasPaid = pr.advance?.status === "paid";
          s.patchProject(projectId, (x) => { x.advance = advance; });
          if (advance.status === "paid" && !wasPaid) s.recordPayment({ projectId, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? TODAY, reference: advance.reference });
          return {};
        },
        loseProposal: (id, reason) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === id);
          if (!p) return { error: "Proposal not found" };
          if (p.projectId) return { error: "This client is already booked. Cancel the project instead." };
          s.patch("proposals", id, { lostAt: nowIso(), lostReason: reason });
          if (p.leadId) s.patch("leads", p.leadId, { status: "lost", lostReason: reason, lostAt: nowIso(), prevStatus: "proposal" });
          s.log("Proposals", "Updated", `${p.clientName} (${p.number}) marked Lost${reason ? ` — ${reason}` : ""}`, `/proposals/${id}`);
          return {};
        },
        restoreProposal: (id) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === id);
          if (!p) return;
          s.patch("proposals", id, { lostAt: undefined, lostReason: undefined });
          if (p.leadId) s.patch("leads", p.leadId, { status: "proposal", lostAt: undefined, lostReason: undefined });
          s.log("Proposals", "Updated", `Restored ${p.clientName} (${p.number}) from Lost`, `/proposals/${id}`);
        },
        bookProposal: (id, by) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === id);
          if (!p) return { error: "Proposal not found" };
          if (p.projectId) {
            s.patch("proposals", p.id, {
              status: "booked",
              bookedAt: nowIso(),
              acceptedName: by ?? p.acceptedName,
              acceptedAt: nowIso(),
            });
            if (p.leadId) {
              const l = s.leads.find((x) => x.id === p.leadId);
              if (l) {
                s.patch("leads", l.id, {
                  detailStatus: "Booking Confirmed",
                  status: "proposal",
                  funnel: { ...l.funnel, stage: "booking", status: "booked", updatedAt: nowIso() },
                });
              }
            }
            return { projectId: p.projectId };
          }
          if (p.lostAt) return { error: "This proposal is in Lost. Restore it first." };
          if (p.status === "expired" || (p.validUntil && p.validUntil < TODAY)) {
            s.patch("proposals", id, { status: "sent", validUntil: addDays(TODAY, 14) });
          }
          if (!p.events.some((e) => e.date)) return { error: "Add at least one shoot date before booking." };
          const pr = price(p);
          const projectId = uid("p");
          const events: ProjectEvent[] = p.events.map((e) => ({
            id: e.id, name: e.name, date: e.date ?? TODAY, venue: e.venue, callTime: "", endTime: "",
            slots: e.crew.flatMap((c) => Array.from({ length: c.qty }, (): CrewSlot => ({ id: uid("s"), roleId: c.roleId, status: "empty", advance: 0, payout: s.crewRoles.find((r) => r.id === c.roleId)?.payout ?? 0 }))),
          }));
          const lastDate = events.map((e) => e.date).sort().pop() ?? TODAY;
          const delivs: ProjectDeliverable[] = p.deliverables.filter((d) => d.enabled)
            .map((d) => s.deliverables.find((x) => x.id === d.deliverableId)).filter((d): d is Deliverable => !!d)
            .map((d) => kindFor(d)).filter((x): x is NonNullable<ReturnType<typeof kindFor>> => !!x)
            .map((k) => ({ id: uid("dv"), name: k.name, kind: k.kind, units: k.units, unitLabel: k.unitLabel }));
          const maxNo = s.projects.reduce((m, x) => {
            const match = x.number.match(/BKG-\d{4}-(\d+)/i);
            return match ? Math.max(m, Number(match[1])) : m;
          }, 0);
          const advance = p.advance.amount ? p.advance : { ...p.advance, amount: pr.advanceDue };
          const project: Project = {
            id: projectId, number: `BKG-2026-${String(maxNo + 1).padStart(4, "0")}`, proposalId: p.id, leadId: p.leadId,
            clientName: p.clientName, clientPhone: p.clientPhone ?? "", clientEmail: p.clientEmail, stage: "booked", state: "active", finalDue: "after_editing",
            budget: pr.grandTotal, events, advance,
            schedule: [
              { id: uid("sc"), label: "Advance", amount: advance.amount, due: advance.expectedDate ?? TODAY, status: "due" },
              { id: uid("sc"), label: "Final", amount: pr.grandTotal - advance.amount, due: addDays(lastDate, 30), status: "due" },
            ],
            steps: [{ id: uid("st"), label: "Project created", date: TODAY, done: true }, ...events.map((e) => ({ id: uid("st"), label: `Shoot — ${e.name}`, date: e.date, done: false })), { id: uid("st"), label: "Delivery", done: false }],
            equipment: [], contract: { status: "not_started", link: "" }, changes: [], deliverables: delivs, expectedDelivery: addDays(lastDate, 45), physical: [],
          };
          set((st) => ({ projects: [project, ...st.projects] }));
          s.patch("proposals", p.id, { status: "booked", bookedAt: nowIso(), acceptedName: by ?? p.acceptedName, acceptedAt: nowIso(), projectId, advance });
          if (advance.status === "paid") s.recordPayment({ projectId, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? TODAY, reference: advance.reference });
          s.notify(`${p.clientName} booked — moved to Projects`, `/projects/${projectId}`);
          s.log("Proposals", "Accepted", `Booked ${p.clientName} (${p.number}); advance ${advance.status === "paid" ? "paid" : "pending"}`, `/projects/${projectId}`);
          return { projectId };
        },
        requestChanges: (token, msg) => {
          const s = get();
          const p = s.proposals.find((x) => x.token === token);
          if (!p) return;
          s.patch("proposals", p.id, { changeRequest: msg });
          s.notify(`${p.clientName} requested changes: "${msg.slice(0, 60)}"`, `/proposals/${p.id}`);
        },

        // ---------------- Projects ----------------
        setStage: (projectId, stage) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return;
          s.patch("projects", projectId, { stage });
          if (stage === "cancelled") syncShootsToServer(get(), [{ ...p, events: p.events.map((e) => ({ ...e, cancelled: true })) }], false);
          s.log("Projects", "Updated", `${p.clientName} stage → ${stage}`, `/projects/${projectId}`);
        },
        patchProject: (id, fn) =>
          set((s) => ({ projects: s.projects.map((p) => (p.id === id ? (() => { const c = structuredClone(p); fn(c); return c; })() : p)) })),
        setFinalDue: (projectId, f) => {
          get().patchProject(projectId, (p) => { p.finalDue = f; });
          get().log("Projects", "Updated", `Final payment due set to ${f.replace("_", " ")}`, `/projects/${projectId}`);
        },
        moveToCompleted: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          const why = completionBlockers(s, p);
          if (why.length) return why.join(" · ");
          s.patchProject(projectId, (x) => { x.state = "completed"; x.completedAt = nowIso(); x.stage = "closed"; x.plLocked = true; });
          s.log("Projects", "Updated", `${p.clientName} moved to Completed`, `/projects?tab=completed`);
          return null;
        },
        archiveProject: (projectId) => {
          const p = get().projects.find((x) => x.id === projectId);
          get().patchProject(projectId, (x) => { x.state = "archived"; });
          if (p) get().log("Projects", "Updated", `Archived ${p.clientName}`, "/projects?tab=archive");
        },
        restoreProject: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return;
          s.patchProject(projectId, (x) => { x.state = completionBlockers(s, x).length ? "active" : "completed"; });
          s.log("Projects", "Updated", `Restored ${p.clientName} from Archive`, "/projects");
        },
        deleteProject: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return;
          deletedProjectIds.add(projectId);
          const taskIds = s.tasks.filter((x) => x.projectId === projectId).map((x) => x.id);
          const handoverIds = s.handovers.filter((x) => x.projectId === projectId).map((x) => x.id);
          const expenseIds = s.expenses.filter((x) => x.projectId === projectId).map((x) => x.id);
          const linkedProposalIds = s.proposals.filter((x) => x.projectId === projectId).map((x) => x.id);
          syncShootsToServer(s, [{ ...p, events: p.events.map((e) => ({ ...e, cancelled: true })) }], false);
          skipDiff++;
          try {
            set((st) => ({
              projects: st.projects.filter((x) => x.id !== projectId),
              payments: st.payments.filter((x) => x.projectId !== projectId),
              tasks: st.tasks.filter((x) => x.projectId !== projectId),
              handovers: st.handovers.filter((x) => x.projectId !== projectId),
              expenses: st.expenses.filter((x) => x.projectId !== projectId),
              proposals: st.proposals.map((x) => (x.projectId === projectId ? { ...x, projectId: undefined } : x)),
            }));
          } finally {
            skipDiff--;
          }
          s.log("Projects", "Deleted", `Deleted ${p.clientName || p.title || p.number} and all its shoots, payments and tasks`, "/projects");
          if (getToken()) {
            void track(
              (async () => {
                await apiFetch(`/projects/${projectId}/archive`, { method: "POST" }).catch(() => {});
                await apiFetch(`/projects/${projectId}`, { method: "DELETE" }).catch(() => {});
                await api.deleteDoc("projects", projectId).catch(() => {});
                await Promise.all([
                  ...taskIds.map((id) => api.deleteDoc("tasks", id).catch(() => {})),
                  ...handoverIds.map((id) => api.deleteDoc("handovers", id).catch(() => {})),
                  ...expenseIds.map((id) => api.deleteDoc("expenses", id).catch(() => {})),
                  ...linkedProposalIds.map((id) => api.patchDoc("proposals", id, { projectId: null }).catch(() => {})),
                ]);
              })()
            );
          }
        },

        // ---------------- Shoots + team ----------------
        saveShoot: (projectId, ev) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          if (!ev.date) return "Shoot date is required";
          if (!ev.name.trim()) return "Shoot type is required";
          if (ev.callTime && ev.endTime && ev.endTime <= ev.callTime) return "End time must be after start time";
          const dates = new Set(p.events.filter((e) => e.id !== ev.id && !e.cancelled).map((e) => e.date));
          dates.add(ev.date);
          if (dates.size > 10) return "A project can have shoots on up to 10 different dates";
          const isNew = !p.events.some((e) => e.id === ev.id);
          for (const sl of ev.slots) if (sl.memberId && availability(s, sl.memberId, projectId, ev).tone === "red") {
            const m = s.members.find((x) => x.id === sl.memberId);
            return `${m?.name ?? "A team member"} is busy at that time on another shoot. Change the time or the person first.`;
          }
          s.patchProject(projectId, (x) => {
            if (isNew) {
              x.events.push(ev);
              x.steps.splice(Math.max(1, x.steps.length - 1), 0, { id: uid("st"), label: `Shoot — ${ev.name}`, date: ev.date, done: false });
            } else x.events = x.events.map((e) => (e.id === ev.id ? ev : e));
            x.events.sort((a, b) => (a.date + (a.callTime ?? "")).localeCompare(b.date + (b.callTime ?? "")));
          });
          syncProject(projectId, true);
          s.log("Calendar", isNew ? "Created" : "Updated", `${isNew ? "Added" : "Updated"} shoot ${ev.name} for ${p.clientName} on ${dShort(ev.date)}`, `/projects/${projectId}?tab=shoots`);
          return null;
        },
        cancelShoot: (projectId, eventId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          const ev = p?.events.find((e) => e.id === eventId);
          if (!p || !ev) return;
          s.patchProject(projectId, (x) => { x.events = x.events.filter((e) => e.id !== eventId); });
          syncShootsToServer(get(), [{ ...p, events: [{ ...ev, cancelled: true }] }], false);
          set((st) => ({ tasks: st.tasks.filter((t) => !(t.eventId === eventId && t.status === "upcoming")), handovers: st.handovers.filter((x) => !(x.projectId === projectId && x.eventId === eventId)) }));
          s.log("Calendar", "Deleted", `Removed shoot ${ev.name} for ${p.clientName}; team and reminders released`, `/projects/${projectId}`);
        },
        addRole: (projectId, eventId, roleId) => {
          const r = get().crewRoles.find((x) => x.id === roleId);
          get().patchProject(projectId, (p) => { p.events.find((e) => e.id === eventId)?.slots.push({ id: uid("s"), roleId, status: "empty", payout: r?.payout ?? 0, advance: 0 }); });
        },
        removeRole: (projectId, eventId, slotId) => {
          get().patchProject(projectId, (p) => { const e = p.events.find((x) => x.id === eventId); if (e) e.slots = e.slots.filter((x) => x.id !== slotId); });
          syncProject(projectId, false);
        },
        assignSlot: (projectId, eventId, slotId, memberId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          const ev = p?.events.find((e) => e.id === eventId);
          if (!p || !ev) return "Shoot not found";
          if (memberId) {
            const av = availability(s, memberId, projectId, ev);
            if (av.tone === "red" || av.tone === "grey") return av.note;
            if (ev.slots.some((sl) => sl.memberId === memberId && sl.id !== slotId)) return "Already on this shoot in another role";
            const mem = s.members.find((x) => x.id === memberId);
            if (!mem || mem.status !== "active") return "This team member is not active";
          }
          s.patchProject(projectId, (x) => {
            const sl = x.events.find((e) => e.id === eventId)?.slots.find((y) => y.id === slotId);
            if (!sl) return;
            sl.memberId = memberId;
            sl.status = memberId ? "accepted" : "empty";
            const m = s.members.find((y) => y.id === memberId);
            // Ch 6.2: cost from the member's rate card valid on the shoot date; 2-day package for consecutive days
            if (m) {
              const mine = x.events.filter((e) => e.slots.some((y) => y.memberId === m.id)).map((e) => e.date);
              for (const e of x.events) for (const y of e.slots) if (y.memberId === m.id) { const c = dayCost(m, e.date, mine, s.business.allocateSalary !== false); if (c) y.payout = c; }
            }
          });
          const m = s.members.find((x) => x.id === memberId);
          if (m) s.log("Projects", "Updated", `Assigned ${m.name} to ${ev.name} for ${p.clientName} (${dShort(ev.date)})`, `/projects/${projectId}?tab=shoots`);
          syncProject(projectId, true);
          return null;
        },
        autoAssign: (projectId, eventId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          const ev = p?.events.find((e) => e.id === eventId);
          if (!p || !ev) return {};
          const month = ev.date.slice(0, 7);
          const load = (mid: string) => s.projects.reduce((a, x) => a + x.events.filter((e) => e.date.startsWith(month) && e.slots.some((sl) => sl.memberId === mid)).length, 0);
          const picks: Record<string, string> = {};
          const used = new Set(ev.slots.map((sl) => sl.memberId).filter(Boolean) as string[]);
          for (const sl of ev.slots) {
            if (sl.memberId) continue;
            const cands = s.members.filter((m) => m.status === "active" && m.isCrew && m.crewRoleIds.includes(sl.roleId) && !used.has(m.id))
              .map((m) => ({ m, av: availability(s, m.id, projectId, ev) }))
              .filter((c) => c.av.tone === "green" || c.av.tone === "amber")
              .sort((a, b) => (a.av.tone === b.av.tone ? 0 : a.av.tone === "green" ? -1 : 1) || load(a.m.id) - load(b.m.id));
            if (cands[0]) { picks[sl.id] = cands[0].m.id; used.add(cands[0].m.id); }
          }
          return picks;
        },
        applyAssignments: (projectId, eventId, picks) => {
          for (const [slotId, memberId] of Object.entries(picks)) get().assignSlot(projectId, eventId, slotId, memberId);
        },
        respondSlot: (projectId, eventId, slotId, accept) => {
          const s = get();
          s.patchProject(projectId, (p) => {
            const sl = p.events.find((e) => e.id === eventId)?.slots.find((x) => x.id === slotId);
            if (!sl) return;
            if (accept) {
              sl.status = "accepted";
              if (!sl.crewStage) sl.crewStage = "confirmed";
              sl.rem = { ...(sl.rem ?? {}), confirmedAt: sl.rem?.confirmedAt ?? nowIso() };
            } else {
              sl.status = "empty";
              sl.memberId = undefined;
              sl.crewStage = undefined;
            }
          });
          if (!accept) syncProject(projectId, false);
        },
        setShootSlotStage: (projectId, eventId, slotId, stage) => {
          const s = get();
          const now = nowIso();
          s.patchProject(projectId, (p) => {
            const sl = p.events.find((e) => e.id === eventId)?.slots.find((x) => x.id === slotId);
            if (!sl) return;
            sl.status = "accepted";
            sl.crewStage = stage;
            const rem = { ...(sl.rem ?? {}) };
            if (!rem.confirmedAt) rem.confirmedAt = now;
            if ((stage === "ready" || stage === "on_shoot" || stage === "shoot_done") && !rem.readyAt) {
              rem.readyAt = now;
            }
            sl.rem = rem;
          });
        },

        // ---------------- Payments ----------------
        recordPayment: (pay) => {
          const s = get();
          const project = s.projects.find((p) => p.id === pay.projectId);
          if (!project) return "Project not found";
          if (!(pay.amount > 0)) return "Amount must be more than ₹0";
          if (pay.reference && s.payments.some((x) => x.reference && x.reference.trim().toLowerCase() === pay.reference!.trim().toLowerCase())) return "This payment reference is already recorded";
          if (pay.type !== "refund") {
            const m = projectMoney(s, project);
            if (pay.amount > m.remaining) return `Amount is more than the balance (${rupee(Math.max(0, m.remaining))})`;
          }
          const payment: Payment = { ...pay, id: uid("py") };
          set((st) => ({ payments: [payment, ...st.payments] }));
          let left = pay.amount;
          if (pay.type !== "refund") s.patchProject(pay.projectId, (p) => {
            for (const row of p.schedule.filter((r) => r.status !== "paid").sort((a, b) => a.due.localeCompare(b.due))) if (left >= row.amount) { row.status = "paid"; left -= row.amount; }
          });
          s.sendWhatsApp({ projectId: pay.projectId, to: project.clientPhone, toName: project.clientName, template: "payment_received", text: `Received ${rupee(pay.amount)} via ${pay.method}. Thank you! — ${s.brand.name}` });
          s.log("Payments", "Created", `Recorded ${rupee(pay.amount)} ${pay.type} payment from ${project.clientName} (${pay.method})`, "/payments");
          const after = get();
          const p2 = after.projects.find((x) => x.id === pay.projectId)!;
          if (after.business.autoComplete && p2.state === "active" && completionBlockers(after, p2).length === 0) after.moveToCompleted(p2.id);
          return null;
        },
        sendPaymentRequest: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return;
          const m = projectMoney(s, p);
          s.sendWhatsApp({ projectId, to: p.clientPhone, toName: p.clientName, template: "payment_request", text: `Hi ${p.clientName}, your balance of ${rupee(m.remaining)} is due. UPI: ${s.business.upi}. Thank you — ${s.brand.name}` });
          s.log("Payments", "Sent", `Sent payment request of ${rupee(m.remaining)} to ${p.clientName}`, `/projects/${projectId}?tab=money`);
        },
        releaseFinal: (projectId, link, override) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          if (!DRIVE_RE.test(link)) return "Paste a Google Drive link";
          if (projectMoney(s, p).remaining > 0 && !override) return "Final files are shared only after the balance is fully paid";
          s.patchProject(projectId, (x) => {
            x.released = true; x.driveLink = link; x.stage = "delivered";
            x.steps.forEach((st) => { if (st.label === "Delivery") { st.done = true; st.date = TODAY; } });
            x.deliverables.forEach((d) => { if (!isHardDeliverable(d) && d.status !== "delivered") { d.status = "delivered"; d.deliveredAt = nowIso(); } });
          });
          tryComplete(get, projectId);
          s.sendWhatsApp({ projectId, to: p.clientPhone, toName: p.clientName, template: "final_delivery", text: `Hi ${p.clientName}, your final photos & videos are ready! Download: ${link}. Thank you for choosing ${s.brand.name}` });
          s.log("Projects", "Approved", `Shared final files with ${p.clientName}${override ? ` (override: ${override})` : ""}`, `/projects/${projectId}`);
          return null;
        },

        // ---------------- Footage + editors ----------------
        submitHandover: (h) => {
          const s = get();
          const prev = s.handovers.find((x) => x.projectId === h.projectId && x.eventId === h.eventId && x.memberId === h.memberId);
          const m = s.members.find((x) => x.id === h.memberId);
          const p = s.projects.find((x) => x.id === h.projectId);
          const ev = p?.events.find((e) => e.id === h.eventId);
          const now = nowIso();
          const actorName = m?.name ?? "Crew Member";

          let photoMaxAttempts = prev?.photoMaxAttempts ?? h.photoMaxAttempts ?? 1;
          let videoMaxAttempts = prev?.videoMaxAttempts ?? h.videoMaxAttempts ?? 1;
          let photoAttemptsUsed = prev?.photoAttemptsUsed ?? h.photoAttemptsUsed ?? ((prev?.photos ?? 0) > 0 ? 1 : 0);
          let videoAttemptsUsed = prev?.videoAttemptsUsed ?? h.videoAttemptsUsed ?? ((prev?.videos ?? 0) > 0 ? 1 : 0);
          let photoStatus = prev?.photoStatus ?? h.photoStatus ?? ((h.photos ?? prev?.photos ?? 0) > 0 ? "uploaded" : "pending");
          let videoStatus = prev?.videoStatus ?? h.videoStatus ?? ((h.videos ?? prev?.videos ?? 0) > 0 ? "uploaded" : "pending");
          let proofStatus = prev?.proofStatus ?? h.proofStatus ?? (h.proofKey || prev?.proofKey || (h.screenshots?.length ?? 0) > 0 ? "uploaded" : "pending");
          let photoReuploadGranted = prev?.photoReuploadGranted ?? false;
          let videoReuploadGranted = prev?.videoReuploadGranted ?? false;
          let auditLog = prev?.auditLog ?? [];

          if (h.incrementAttempt && h.batchCategory === "photo") {
            photoAttemptsUsed += 1;
            photoStatus = "uploaded";
            photoReuploadGranted = false;
            auditLog = [{ id: uid("au"), at: now, actor: actorName, actorRole: "crew" as const, action: "photo_upload" as const, category: "photo" as const, detail: `Uploaded photos (Attempt ${photoAttemptsUsed}/${photoMaxAttempts}) · Total ${h.photos ?? 0} photos` }, ...auditLog];
          } else if (h.incrementAttempt && h.batchCategory === "video") {
            videoAttemptsUsed += 1;
            videoStatus = "uploaded";
            videoReuploadGranted = false;
            auditLog = [{ id: uid("au"), at: now, actor: actorName, actorRole: "crew" as const, action: "video_upload" as const, category: "video" as const, detail: `Uploaded videos (Attempt ${videoAttemptsUsed}/${videoMaxAttempts}) · Total ${h.videos ?? 0} videos` }, ...auditLog];
          }
          if (h.batchCategory === "screenshot" || (h.proofKey && h.proofKey !== prev?.proofKey)) {
            proofStatus = "uploaded";
            auditLog = [{ id: uid("au"), at: now, actor: actorName, actorRole: "crew" as const, action: "screenshot_upload" as const, category: "screenshot" as const, detail: `Uploaded proof screenshot "${h.proofName ?? "proof"}"` }, ...auditLog];
          }

          let screenshots = h.screenshots ?? prev?.screenshots ?? [];
          if (h.proofKey && !screenshots.some((sc) => sc.key === h.proofKey)) {
            screenshots = [{ id: uid("sc"), key: h.proofKey, fileName: h.proofName ?? "proof-screenshot.png", declaredFiles: h.proofFiles, declaredGb: h.proofGb, uploadedAt: now, uploadedBy: actorName, status: "pending" as const }, ...screenshots];
          }

          const activeBatchNum = h.sessionNumber ?? (h.batchCategory === "video" ? Math.max(1, videoAttemptsUsed) : Math.max(1, photoAttemptsUsed));
          const sessionReason = h.uploadReason?.trim() || (activeBatchNum === 1 ? "First Upload" : undefined);
          const mergedFiles = mergeHandoverFilesClient(prev?.files ?? [], h.files ?? [], activeBatchNum, sessionReason);
          const mergedFileKeys = mergedFiles.length > 0 ? mergedFiles.map((f) => f.key) : h.fileKeys ?? prev?.fileKeys;
          const activePhotos = mergedFiles.filter((f) => f.type === "photo" && f.status !== "deleted").length;
          const activeVideos = mergedFiles.filter((f) => f.type === "video" && f.status !== "deleted").length;
          const totalBytes = mergedFiles.reduce((acc, f) => acc + (f.sizeBytes ?? 0), 0);
          const calcSizeGb = totalBytes > 0 ? Math.max(0.01, Math.round((totalBytes / 1024 ** 3) * 100) / 100) : (h.sizeGb ?? prev?.sizeGb ?? 0);

          const uploadSessions = buildUploadSessionsClient(
            mergedFiles,
            h.uploadSessions ?? prev?.uploadSessions ?? [],
            actorName,
            now,
            prev?.driveFolderUrl,
            h.batchCategory === "photo" || h.batchCategory === "video" || h.uploadReason
              ? { sessionNumber: activeBatchNum, reason: sessionReason, uploadedBy: actorName, uploadedAt: now }
              : undefined
          );

          const canonicalId = prev && !["h1", "h2", "h3"].includes(prev.id) ? prev.id : `h_${h.projectId}_${h.eventId}_${h.memberId}`;
          const { batchCategory: _bc, incrementAttempt: _ia, uploadReason: _ur, sessionNumber: _sn, ...cleanH } = h;
          const item: Handover = {
            ...prev,
            ...cleanH,
            id: canonicalId,
            files: mergedFiles.length > 0 ? mergedFiles : (h.files ?? prev?.files),
            fileKeys: mergedFileKeys,
            photos: mergedFiles.length > 0 ? Math.max(activePhotos, h.photos ?? 0) : (h.photos ?? prev?.photos ?? 0),
            videos: mergedFiles.length > 0 ? Math.max(activeVideos, h.videos ?? 0) : (h.videos ?? prev?.videos ?? 0),
            sizeGb: calcSizeGb,
            status: h.mode === "drive" ? "received" : prev?.status === "rejected" ? "pending" : prev?.status ?? "pending",
            submittedAt: now,
            receivedAt: h.mode === "drive" ? now : prev?.receivedAt,
            photoAttemptsUsed,
            photoMaxAttempts,
            photoStatus,
            photoReuploadGranted,
            videoAttemptsUsed,
            videoMaxAttempts,
            videoStatus,
            videoReuploadGranted,
            screenshots,
            proofStatus,
            locked: h.locked ?? prev?.locked ?? false,
            rejectionHistory: prev?.rejectionHistory ?? [],
            permissionRequests: prev?.permissionRequests ?? [],
            auditLog,
            deadline: h.deadline ?? prev?.deadline ?? (ev ? addDays(ev.date, 1) : undefined),
            uploadSessions,
          };
          set((st) => ({
            handovers: dedupeHandoversClient([
              item,
              ...st.handovers.filter((x) => !(x.projectId === h.projectId && x.eventId === h.eventId && x.memberId === h.memberId)),
            ]),
          }));
          s.patchProject(h.projectId, (x) => { x.steps.forEach((st) => { if (st.label === `Shoot — ${x.events.find((e) => e.id === h.eventId)?.name}`) st.done = true; }); });
          s.notify(`${m?.name} uploaded footage for ${p?.clientName}`, `/projects/${h.projectId}?tab=shoots`);
          s.log("Handover", "Submitted", `${m?.name} uploaded footage for ${p?.clientName}`, "/handover");
        },
        markHandoverReceived: (id, storedAt) => {
          const s = get();
          const h = s.handovers.find((x) => x.id === id);
          if (!h) return;
          s.patch("handovers", id, { status: "received", receivedAt: nowIso(), storedAt });
          s.log("Handover", "Updated", `Physical copy received — stored at ${storedAt}`, "/handover", [{ field: "Hand-over", from: "Pending", to: "Received" }]);
        },
        setHandoverStatus: (id, status, reason) => {
          const s = get();
          const h = s.handovers.find((x) => x.id === id);
          if (!h) return;
          const now = nowIso();
          const patch: Partial<Handover> = { status, reason };
          if (status === "rejected" && reason) {
            patch.locked = false;
            patch.photoStatus = (h.photos ?? 0) > 0 ? "rejected" : h.photoStatus;
            patch.photoRejectedReason = reason;
            patch.photoReuploadGranted = true;
            if ((h.photoAttemptsUsed ?? 0) >= (h.photoMaxAttempts ?? 3)) patch.photoMaxAttempts = (h.photoAttemptsUsed ?? 3) + 1;
            patch.videoStatus = (h.videos ?? 0) > 0 ? "rejected" : h.videoStatus;
            patch.videoRejectedReason = reason;
            patch.videoReuploadGranted = true;
            if ((h.videoAttemptsUsed ?? 0) >= (h.videoMaxAttempts ?? 3)) patch.videoMaxAttempts = (h.videoAttemptsUsed ?? 3) + 1;
            patch.rejectionHistory = [{ id: uid("rj"), at: now, by: "Studio Admin", category: "all", reason }, ...(h.rejectionHistory ?? [])];
            patch.auditLog = [{ id: uid("au"), at: now, actor: "Studio Admin", actorRole: "admin", action: "reject_handover", category: "all", detail: "Rejected handover & restored re-upload permission", reason }, ...(h.auditLog ?? [])];
          } else if (status === "approved") {
            if ((h.photos ?? 0) > 0) patch.photoStatus = "approved";
            if ((h.videos ?? 0) > 0) patch.videoStatus = "approved";
            if (h.proofKey || (h.screenshots?.length ?? 0) > 0) patch.proofStatus = "approved";
            patch.photoReuploadGranted = false;
            patch.videoReuploadGranted = false;
            patch.auditLog = [{ id: uid("au"), at: now, actor: "Studio Admin", actorRole: "admin", action: "approve_handover", category: "all", detail: `Approved handover (${h.photos ?? 0} photos, ${h.videos ?? 0} videos)` }, ...(h.auditLog ?? [])];
          }
          s.patch("handovers", id, patch);
          s.log("Handover", "Updated", `Footage ${status}`, "/handover");
        },
        allocateEditor: (t) => {
          const s = get();
          const p = s.projects.find((x) => x.id === t.projectId);
          const ev = p?.events.find((e) => e.id === t.eventId);
          const handoffDone = !!ev && addDays(ev.date, 1) <= TODAY;
          const footage = s.handovers.filter((h) => h.projectId === t.projectId && (!t.eventId || h.eventId === t.eventId) && h.link).flatMap((h) => h.link!.split(/\s+/));
          const task: Task = {
            id: uid("t"), projectId: t.projectId, eventId: t.eventId, title: t.title, kind: t.kind, editorId: t.editorId, due: t.due ?? (p ? planDue(planOf(s.business, p), t, p) : undefined),
            status: handoffDone && footage.length ? "to_edit" : "upcoming", unitsTotal: t.units ?? 1, unitLabel: t.unitLabel ?? "Item", unitsDone: [], approvedUnits: [], version: 1,
            footageLinks: handoffDone && footage.length ? footage : undefined,
          };
          set((st) => ({ tasks: [task, ...st.tasks] }));
          const ed = s.members.find((m) => m.id === t.editorId);
          if (ed) s.sendWhatsApp({ projectId: t.projectId, to: ed.phone, toName: ed.name, template: "editor_allocated", text: `${ed.name}, you will edit "${t.title}" for ${p?.clientName}${ev ? ` (shoot ${dShort(ev.date)})` : ""}. Footage reaches you the day after the shoot.` });
          s.log("Post", "Created", `Allocated "${t.title}" to ${ed?.name ?? "—"} for ${p?.clientName}`, `/projects/${t.projectId}?tab=shoots`);
        },
        changeEditor: (taskId, editorId) => {
          const s = get();
          const t = s.tasks.find((x) => x.id === taskId);
          const m = s.members.find((x) => x.id === editorId);
          if (!t || !m || t.status === "done") return;
          s.patch("tasks", taskId, { editorId });
          if (t.status !== "upcoming") s.sendWhatsApp({ projectId: t.projectId, to: m.phone, toName: m.name, template: "task_assigned", text: `You now edit "${t.title}". Footage: ${(t.footageLinks ?? []).join(" ") || "coming soon"}` });
          s.log("Post", "Updated", `"${t.title}" moved to ${m.name}`, "/post-production");
        },
        setTaskStatus: (taskId, status) => {
          const s = get();
          const t = s.tasks.find((x) => x.id === taskId);
          if (!t) return "Task not found";
          if (status === "ready" && !(t.outputLink || t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean))) return "Upload the edited file or paste the Drive link first";
          if (status === "editing" && t.status === "ready") s.patch("tasks", taskId, { internalNote: undefined });
          if (status === "editing" && !t.start) s.patch("tasks", taskId, { start: TODAY });
          s.patch("tasks", taskId, { status });
          s.log("Post", "Updated", `"${t.title}" → ${status.replace("_", " ")}`, "/post-production");
          return null;
        },
        setOutputLink: (taskId, link) => get().patch("tasks", taskId, { outputLink: link }),
        sendToClient: (taskId) => {
          const s = get();
          const t = s.tasks.find((x) => x.id === taskId);
          const p = s.projects.find((x) => x.id === t?.projectId);
          if (!t || !p) return "Task not found";
          if (!(t.outputLink || t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean))) return "No edited file or link";
          const used = !!t.reviewToken && (t.reviews ?? []).some((r) => !r.token || r.token === t.reviewToken);
          const token = !t.reviewToken || used ? `rv_${taskId}_${Math.random().toString(36).slice(2, 8)}` : t.reviewToken;
          s.patch("tasks", taskId, { status: "ready", reviewToken: token, sentToClientAt: nowIso(), internalNote: undefined, versions: [...(t.versions ?? []).filter((v) => v.v !== t.version), { v: t.version, at: nowIso(), link: t.outputLink, unitKeys: t.unitKeys, videoKey: t.videoKey, videoKeys: t.videoKeys, pdfKey: t.pdfKey }], reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "sent" }] });
          s.sendWhatsApp({ projectId: p.id, to: p.clientPhone, toName: p.clientName, template: "review_ready", text: `Hi ${p.clientName}, your ${t.title} is ready for review: ${typeof location !== "undefined" ? location.origin : ""}/review/${token} — please Approve or Request changes.` });
          s.log("Post", "Sent", `Sent "${t.title}" to ${p.clientName} for review`, `/projects/${p.id}?tab=delivery`);
          return null;
        },
        clientReview: (token, approve, comment) => {
          const s = get();
          const t = s.tasks.find((x) => x.reviewToken === token);
          if (!t) return "This review link is not valid";
          if (t.status !== "ready" || !t.sentToClientAt) return t.status === "done" ? "Already approved — thank you!" : "This version is not open for review";
          if (!approve && !(comment ?? "").trim()) return "Please write what should change";
          const p = s.projects.find((x) => x.id === t.projectId);
          if (approve) {
            s.patch("tasks", t.id, { status: "done", clientComment: undefined, approvedAt: nowIso(), approvedVersion: t.version, reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "approved" }], approvedUnits: Array.from({ length: t.unitsTotal }, (_, i) => i + 1) });
            s.notify(`${p?.clientName} approved ${t.title}`, `/projects/${t.projectId}?tab=delivery`);
            s.log("Post", "Approved", `${p?.clientName} approved "${t.title}"`, `/projects/${t.projectId}`);
            const after = get();
            const p2 = after.projects.find((x) => x.id === t.projectId);
            const allDone = after.tasks.filter((x) => x.projectId === t.projectId).every((x) => x.status === "done");
            if (p2 && allDone && !["delivered", "closed", "cancelled"].includes(p2.stage)) {
              after.setStage(p2.id, "ready_for_print");
              after.notify(`${p2.clientName}: all deliverables approved — Ready for print. Send the final payment message.`, `/projects/${p2.id}?tab=delivery`);
            }
            const m3 = p2 && allDone ? p2.schedule.find((r) => /editing/i.test(r.label) && r.status !== "paid") : undefined;
            if (p2 && m3) {
              after.patchProject(p2.id, (x) => { const r = x.schedule.find((q) => q.id === m3.id); if (r) { r.status = "due"; r.due = TODAY; } });
              after.sendWhatsApp({ projectId: p2.id, to: p2.clientPhone, toName: p2.clientName, template: "payment_request", text: `Hi ${p2.clientName}, all your edited work is approved. ${m3.label}: ${rupee(m3.amount)} is now due. UPI: ${after.business.upi}. Thank you — ${after.brand.name}` });
              after.notify(`${p2.clientName}: all edits approved — "${m3.label}" ${rupee(m3.amount)} is now due`, `/projects/${p2.id}?tab=money`);
              after.log("Payments", "Updated", `Milestone "${m3.label}" unlocked — all edited deliverables approved`, `/projects/${p2.id}?tab=money`);
            } else if (p2 && allDone && p2.finalDue === "after_editing" && projectMoney(after, p2).remaining > 0) after.sendPaymentRequest(p2.id);
            if (p2 && after.business.autoComplete && p2.state === "active" && completionBlockers(after, p2).length === 0) after.moveToCompleted(p2.id);
          } else {
            const free = s.business.freeRounds ?? 2;
            const over = roundsUsed(t) + 1 > free;
            if (over && !t.extraRoundAllowed) return `The ${free} free correction round(s) are already used. Please contact the studio to allow another round.`;
            s.patch("tasks", t.id, { status: "changes", clientComment: comment, ...(over ? { extraRoundAllowed: undefined } : {}), sentToClientAt: undefined, version: t.version + 1, extraRound: over || t.extraRound, reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "changes", note: comment }] });
            if (over) s.notify(`${p?.clientName}: correction round ${roundsUsed(t) + 1} on ${t.title} is beyond the ${free} free rounds — may be chargeable`, `/projects/${t.projectId}?tab=delivery`);
            const ed = s.members.find((m) => m.id === t.editorId);
            if (ed) s.sendWhatsApp({ projectId: t.projectId, to: ed.phone, toName: ed.name, template: "client_changes", text: `${p?.clientName} asked for changes on "${t.title}": ${comment}` });
            s.notify(`${p?.clientName} asked for changes on ${t.title}`, `/projects/${t.projectId}?tab=delivery`);
            s.log("Post", "Updated", `${p?.clientName} requested changes on "${t.title}"`, `/projects/${t.projectId}`);
          }
          return null;
        },
        /** The backend's daily jobs, run in the browser for this demo: proposal expiry, footage hand-off, auto-complete. */
        runDailyJobs: (today = TODAY) => {
          const s = get();
          const out = { handedOff: 0, alerts: 0, expired: 0, completed: 0 };
          for (const p of s.proposals) if (p.status === "sent" && p.validUntil && p.validUntil < today) { s.patch("proposals", p.id, { status: "expired" }); out.expired++; }
          for (const t of get().tasks) {
            if (t.status !== "upcoming") continue;
            const p = s.projects.find((x) => x.id === t.projectId);
            const ev = p?.events.find((e) => e.id === t.eventId);
            if (!p || !ev || addDays(ev.date, 1) > today) continue; // hand-off is the day after the shoot
            const links = s.handovers.filter((h) => h.projectId === p.id && h.eventId === ev.id && h.link).flatMap((h) => h.link!.split(/\s+/));
            if (links.length) {
              s.patch("tasks", t.id, { status: "to_edit", footageLinks: [...new Set([...(t.footageLinks ?? []), ...links])], start: today });
              const ed = s.members.find((m) => m.id === t.editorId);
              if (ed) s.sendWhatsApp({ projectId: p.id, to: ed.phone, toName: ed.name, template: "footage_ready", text: `${ed.name}, footage for ${p.clientName} — ${ev.name} is ready. Edit "${t.title}": ${links.join(" ")}` });
              out.handedOff++;
            } else if (!t.footageAlerted) {
              s.patch("tasks", t.id, { footageAlerted: true });
              s.notify(`No footage uploaded yet for ${p.clientName} — ${ev.name}. ${t.title} is waiting.`, `/projects/${p.id}?tab=shoots`);
              out.alerts++;
            }
          }
          for (const p of get().projects) {
            if (p.state !== "active") continue;
            const st = get();
            if (st.business.autoComplete && completionBlockers(st, p).length === 0) { st.moveToCompleted(p.id); out.completed++; }
          }
          // Ch 14.2: recurring overheads create their monthly entry automatically
          {
            const cur = today.slice(0, 7);
            for (const e of get().expenses.filter((x) => x.recurring && !x.projectId && !x.recurringOf)) {
              let [y, m] = [Number(e.date.slice(0, 4)), Number(e.date.slice(5, 7))];
              for (let i = 0; i < 36; i++) {
                m++; if (m > 12) { m = 1; y++; }
                const mo = `${y}-${String(m).padStart(2, "0")}`;
                if (mo > cur) break;
                if (get().expenses.some((x) => x.recurringOf === e.id && x.date.startsWith(mo))) continue;
                const day = String(Math.min(28, Number(e.date.slice(8, 10)))).padStart(2, "0");
                set((st) => ({ expenses: [{ ...e, id: uid("x"), date: `${mo}-${day}`, recurringOf: e.id, recurring: false, status: "settled" as const }, ...st.expenses] }));
              }
            }
          }
          // Ch 15: lead follow-ups due today → each telecaller gets the daily list (in-app + WhatsApp summary)
          {
            const due = get().leads.filter((l) => l.followUpAt && l.followUpAt.slice(0, 10) <= today && !["lost", "proposal"].includes(l.status) && !get().projects.some((p) => p.leadId === l.id));
            const by = new Map<string, typeof due>();
            for (const l of due) by.set(l.telecallerId ?? "", [...(by.get(l.telecallerId ?? "") ?? []), l]);
            for (const [tid, ls] of by) {
              const m = get().members.find((x) => x.id === tid);
              const text = `Follow-ups due today (${ls.length}): ${ls.slice(0, 15).map((l) => `${l.name} ${l.phone}`).join("; ")}`;
              s.notify(`${m ? m.name + ": " : ""}${ls.length} lead follow-up${ls.length > 1 ? "s" : ""} due today`, "/lead-list");
              if (m?.phone) s.sendWhatsApp({ to: m.phone, toName: m.name, template: "followup_daily", text });
            }
          }
          // Ch 15: hand-over overdue → admin (crew name, event, hours late). Hand-over is due the morning after the shoot.
          for (const p of get().projects) {
            if (p.state !== "active" || p.stage === "cancelled") continue;
            for (const ev of p.events.filter((e) => !e.cancelled && e.date < today)) for (const sl of ev.slots.filter((x) => x.memberId && x.status !== "declined")) {
              if (s.handovers.some((h) => h.projectId === p.id && h.eventId === ev.id && h.memberId === sl.memberId)) continue;
              const hrs = daysBetween(addDays(ev.date, 1), today) * 24 + 24;
              const m = s.members.find((x) => x.id === sl.memberId);
              s.notify(`Hand-over overdue: ${m?.name ?? "Crew"} · ${p.clientName} — ${ev.name} · about ${hrs}h late`, `/handover`);
            }
          }
          // Ch 15: editor task due soon (within 2 days) · client / admin payment milestone due
          for (const t of get().tasks) {
            if (t.status === "done" || !t.due || !t.editorId || t.dueRemindedOn || t.due > addDays(today, 2) || t.due < today) continue;
            const m = s.members.find((x) => x.id === t.editorId);
            if (m) s.sendWhatsApp({ projectId: t.projectId, to: m.phone, toName: m.name, template: "task_due_soon", text: `Due soon: "${t.title}" — due ${dShort(t.due)}. Source: ${(t.footageLinks ?? [])[0] ?? t.sourceLink ?? "—"}` });
            s.patch("tasks", t.id, { dueRemindedOn: today });
          }
          for (const p of get().projects) {
            if (p.state !== "active" || p.stage === "cancelled") continue;
            for (const r of p.schedule) {
              if (r.status === "paid" || r.due > today || r.notifiedOn === today || r.amount <= 0) continue;
              s.sendWhatsApp({ projectId: p.id, to: p.clientPhone, toName: p.clientName, template: "milestone_due", text: `Hi ${p.clientName}, ${r.label}: ${rupee(r.amount)} was due on ${dShort(r.due)}. Pay here: ${payLinkOf(s, p, r.label)} — ${s.brand.name}` });
              s.notify(`${p.clientName}: ${r.label} ${rupee(r.amount)} due ${dShort(r.due)}`, `/projects/${p.id}?tab=money`);
              s.patchProject(p.id, (x) => { const q = x.schedule.find((z) => z.id === r.id); if (q) q.notifiedOn = today; });
            }
          }
          set({ lastDailyRun: today });
          return out;
        },

        // ---------------- Legacy sheet-wise proof (customer portal) ----------------
        toggleUnit: (taskId, unit) => {
          const t = get().tasks.find((x) => x.id === taskId);
          if (!t) return;
          const done = t.unitsDone.includes(unit) ? t.unitsDone.filter((u) => u !== unit) : [...t.unitsDone, unit].sort((a, b) => a - b);
          get().patch("tasks", taskId, { unitsDone: done, status: t.status === "to_edit" ? "editing" : t.status });
        },
        addComment: (c) => {
          const s = get();
          set((st) => ({ proofComments: [{ ...c, id: uid("pc"), createdAt: nowIso(), resolved: false, version: c.version ?? st.tasks.find((x) => x.id === c.taskId)?.version }, ...st.proofComments] }));
          const t = s.tasks.find((x) => x.id === c.taskId);
          if (t) {
            const newRound = t.status === "ready" && !!t.sentToClientAt;
            const free = s.business.freeRounds ?? 2;
            const over = newRound && roundsUsed(t) + 1 > free;
            s.patch("tasks", t.id, { status: "changes", sentToClientAt: undefined, approvedUnits: t.approvedUnits.filter((u) => u !== c.unit), ...(newRound ? { version: t.version + 1, extraRound: over || t.extraRound, reviewLog: [...(t.reviewLog ?? []), { at: nowIso(), kind: "changes" as const, note: c.text }] } : {}) });
            if (over) s.notify(`${s.projects.find((x) => x.id === t.projectId)?.clientName}: correction round ${roundsUsed(t) + 1} on ${t.title} is beyond the ${free} free rounds — may be chargeable`, "/post-production");
            const ed = s.members.find((m) => m.id === t.editorId);
            if (ed) s.sendWhatsApp({ projectId: t.projectId, to: ed.phone, toName: ed.name, template: "correction", text: `New correction on ${t.title} — ${t.unitLabel} ${c.unit}${c.voiceSeconds ? " (voice note)" : ""}.` });
            s.notify(`Customer commented on ${t.title} — ${t.unitLabel} ${c.unit}`, "/post-production");
          }
        },
        resolveComment: (id) => get().patch("proofComments", id, { resolved: true }),
        approveUnit: (taskId, unit) => {
          const t = get().tasks.find((x) => x.id === taskId);
          if (!t || t.approvedUnits.includes(unit)) return;
          get().patch("tasks", taskId, { approvedUnits: [...t.approvedUnits, unit].sort((a, b) => a - b) });
        },
        approveTask: (taskId) => {
          const t = get().tasks.find((x) => x.id === taskId);
          if (!t) return;
          if (!t.reviewToken || !t.sentToClientAt) get().patch("tasks", taskId, { reviewToken: t.reviewToken ?? `rv_${taskId}`, sentToClientAt: t.sentToClientAt ?? nowIso(), status: "ready" });
          get().clientReview(get().tasks.find((x) => x.id === taskId)!.reviewToken!, true);
        },
        submitRevision: (taskId) => {
          const t = get().tasks.find((x) => x.id === taskId);
          if (!t) return;
          if (!t.outputLink) return;
          get().patch("tasks", taskId, { status: "ready" });
          get().log("Post", "Submitted", `Fixed version of "${t.title}" ready for review`, "/post-production");
        },
        createTasksFromDeliverables: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return 0;
          const existing = s.tasks.filter((t) => t.projectId === projectId).map((t) => t.deliverableId);
          const fresh: Task[] = p.deliverables.filter((d) => !existing.includes(d.id))
            .map((d) => ({ id: uid("t"), projectId, deliverableId: d.id, eventId: p.events[0]?.id, title: d.name, kind: d.kind, status: "upcoming", unitsTotal: d.units, unitLabel: d.unitLabel, unitsDone: [], approvedUnits: [], version: 1, due: planDue(planOf(s.business, p), { title: d.name, kind: d.kind }, p) }));
          set((st) => ({ tasks: [...fresh, ...st.tasks] }));
          return fresh.length;
        },
        assignTask: (taskId, editorId, start, due) => {
          const t = get().tasks.find((x) => x.id === taskId);
          if (!t) return;
          get().patch("tasks", taskId, { start, due });
          get().changeEditor(taskId, editorId);
        },

        // ---------------- Ch 10–12: deadline plan, templates, internal review ----------------
        applyDeadlinePlan: (projectId, overwrite = false) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return 0;
          const plan = planOf(s.business, p);
          let n = 0;
          for (const t of s.tasks.filter((x) => x.projectId === projectId && x.status !== "done")) {
            if (t.due && !overwrite) continue;
            const due = planDue(plan, t, p);
            if (due && due !== t.due) { s.patch("tasks", t.id, { due }); n++; }
          }
          if (n) s.log("Post", "Updated", `Deadline plan applied to ${n} task${n > 1 ? "s" : ""} of ${p.clientName}`, "/post-production");
          return n;
        },
        setAlbumTemplate: (taskId, templateId, by) => {
          const s = get();
          const tp = s.albumTemplates.find((x) => x.id === templateId);
          s.patch("tasks", taskId, { albumTemplateId: templateId, templateBy: by });
          s.log("Post", "Updated", `Album template ${tp?.code ?? templateId} chosen by ${by}`, "/post-production");
        },
        sendBack: (taskId, note) => {
          const s = get();
          const t = s.tasks.find((x) => x.id === taskId);
          if (!t) return "Task not found";
          if (t.status === "done" || !(t.outputLink || t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean))) return "Nothing to send back yet";
          if (!note.trim()) return "Write a note for the editor";
          s.patch("tasks", taskId, { status: "editing", internalNote: note.trim(), sentToClientAt: undefined });
          const ed = s.members.find((m) => m.id === t.editorId);
          if (ed) s.sendWhatsApp({ projectId: t.projectId, to: ed.phone, toName: ed.name, template: "internal_changes", text: `Internal review: "${t.title}" needs changes — ${note.trim()}` });
          s.log("Post", "Updated", `Internal review: sent "${t.title}" back to the editor`, "/post-production");
          return null;
        },
        closeTask: (taskId) => { get().patch("tasks", taskId, { closedAt: nowIso() }); },

        // ---------------- Ch 13: final payment, printing, delivery ----------------
        sendFinalPayment: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          if (s.tasks.some((t) => t.projectId === projectId && t.status !== "done")) return "Every deliverable must be approved first";
          const m = projectMoney(s, p);
          if (m.remaining <= 0) return "Balance is already ₹0";
          const hard = p.deliverables.filter(isHardDeliverable).map((d) => d.name), digital = p.deliverables.filter((d) => !isHardDeliverable(d)).map((d) => d.name);
          const vars = { client: p.clientName, project: p.events[0]?.name ?? p.number, balance: new Intl.NumberFormat("en-IN").format(Math.round(m.remaining)), digital_list: digital.join(", ") || "—", hard_list: hard.join(", ") || "—", pay_link: payLinkOf(s, p, "final"), studio: s.brand.name };
          s.sendWhatsApp({ projectId, to: p.clientPhone, toName: p.clientName, template: "final_payment", text: renderMsg(s.business, "client_final_payment", "both", vars) });
          s.patchProject(projectId, (x) => { x.finalPay = { ...x.finalPay, sentAt: nowIso() }; });
          s.log("Payments", "Sent", `Final payment message sent to ${p.clientName} — balance ${rupee(m.remaining)}`, `/projects/${projectId}?tab=delivery`);
          return null;
        },
        confirmFinalPayment: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          const m = projectMoney(s, p);
          if (m.remaining > 0) return `Record the payment first — ${rupee(m.remaining)} is still pending`;
          s.patchProject(projectId, (x) => { x.finalPay = { ...x.finalPay, confirmedAt: nowIso() }; });
          s.log("Payments", "Approved", `Final payment confirmed received for ${p.clientName} — printing unlocked`, `/projects/${projectId}?tab=delivery`);
          return null;
        },
        createPrintOrder: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return null;
          const order: PrintOrder = { id: uid("po"), projectId, vendor: "", quality: "pending", items: p.deliverables.filter(isHardDeliverable).map((d) => ({ id: uid("pi"), name: d.name, config: d.mode })) };
          set((st) => ({ printOrders: [order, ...st.printOrders] }));
          return order;
        },
        sendToPrint: (orderId) => {
          const s = get();
          const o = s.printOrders.find((x) => x.id === orderId);
          const p = s.projects.find((x) => x.id === o?.projectId);
          if (!o || !p) return "Order not found";
          const m = projectMoney(s, p);
          if (m.remaining > 0) return `Locked — final balance ${rupee(m.remaining)} is not paid`;
          if (!p.finalPay?.confirmedAt) return "Locked — click Confirm received after recording the final payment";
          if (!o.vendor.trim()) return "Enter the print vendor";
          if (!o.items.length) return "Add at least one item";
          s.patch("printOrders", orderId, { sentDate: TODAY });
          s.log("Post", "Sent", `Print order sent to ${o.vendor} for ${p.clientName}`, `/projects/${p.id}?tab=delivery`);
          return null;
        },
        sendFinalLinks: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          const digital = p.deliverables.filter((d) => !isHardDeliverable(d));
          if (!digital.length) return "No digital deliverables";
          const missing = digital.filter((d) => !d.link?.trim());
          if (missing.length) return `Add the Drive folder link for: ${missing.map((d) => d.name).join(", ")}`;
          s.patchProject(projectId, (x) => { x.deliverables.forEach((d) => { if (!isHardDeliverable(d)) { d.status = "delivered"; d.deliveredAt = nowIso(); } }); x.driveLink = x.driveLink || digital[0].link; });
          s.sendWhatsApp({ projectId, to: p.clientPhone, toName: p.clientName, template: "final_links", text: `Hi ${p.clientName}, your final files:\n${digital.map((d) => `• ${d.name}: ${d.link}`).join("\n")}\n— ${s.brand.name}` });
          s.log("Projects", "Sent", `Final links sent to ${p.clientName}`, `/projects/${projectId}?tab=delivery`);
          tryComplete(get, projectId);
          return null;
        },
        handOver: (projectId, deliverableId, a) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          if (!a.receivedBy.trim()) return "Enter who received it";
          s.patchProject(projectId, (x) => { const d = x.deliverables.find((y) => y.id === deliverableId); if (d) { d.status = "delivered"; d.deliveredAt = nowIso(); d.handedOn = a.on; d.receivedBy = a.receivedBy.trim(); d.ackPhoto = a.ackPhoto; d.ackOtp = a.ackOtp; } });
          s.log("Projects", "Updated", `Hard copy handed to ${a.receivedBy.trim()} (${p.clientName})`, `/projects/${projectId}?tab=delivery`);
          tryComplete(get, projectId);
          return null;
        },
        reopenCompleted: (projectId) => {
          const s = get();
          if (s.session.role !== "owner") return "Only the owner can reopen a completed project";
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) return "Project not found";
          s.patchProject(projectId, (x) => { x.state = "active"; x.plLocked = false; x.completedAt = undefined; x.stage = "delivered"; });
          s.log("Projects", "Updated", `Owner reopened ${p.clientName} — P&L unlocked`, `/projects/${projectId}`);
          return null;
        },

        // ---------------- Subscription ----------------
        buyPlan: (planId, months, paymentId, monthly) => {
          const s = get();
          const plan = seed.plans.find((p) => p.id === planId)!;
          const st = planStatus(s.subscription);
          // renew early on the same plan: new period starts the day after the current end; otherwise from today
          const starts = st === "active" && s.subscription.planId === planId ? addDays(s.subscription.ends, 1) : TODAY;
          const ends = monthEnd(starts, months);
          const amount = (monthly ?? plan.monthly) * months;
          const gst = Math.round(amount * 0.18);
          const n = s.planPurchases.length + 1;
          const purchase: PlanPurchase = { id: uid("pp"), studioId: s.brand.id, studioName: s.brand.name, planId, months, amount, gst, total: amount + gst, paymentId, invoiceNo: `SC-INV-2026-${String(1000 + n)}`, paidAt: nowIso(), starts, ends };
          set((x) => ({ subscription: { ...x.subscription, planId, started: starts, ends, storageLimitMb: planId === "business" ? 204800 : planId === "pro" ? 51200 : 10240 }, planPurchases: [purchase, ...x.planPurchases] }));
          s.log("Billing", "Created", `Bought ${plan.name} for ${months} month${months > 1 ? "s" : ""} — ${rupee(amount + gst)} (valid ${dShort(starts)} to ${dShort(ends)})`, "/billing");
          return purchase;
        },
      };
      return withServer(base, get);
    },
    {
      name: "studio-crm-db-v9",
      storage: createJSONStorage(() => quotaSafeStorage),
      skipHydration: true,
      onRehydrateStorage: () => (state) => {
        if (state && Array.isArray(state.eventTypes)) {
          state.eventTypes = state.eventTypes.map((et) => {
            if (!et.production || et.production.length === 0) {
              return { ...et, production: structuredClone(seed.productionTemplateRoles) };
            }
            return et;
          });
        }
      },
    },
  ),
);

let rehydrationPromise: Promise<void> | null = null;
export function ensureStoreHydrated(): Promise<void> {
  if (typeof window === "undefined" || !useStore.persist || useStore.persist.hasHydrated()) {
    return Promise.resolve();
  }
  if (!rehydrationPromise) {
    rehydrationPromise = Promise.resolve(useStore.persist.rehydrate()).finally(() => {
      rehydrationPromise = null;
    });
  }
  return rehydrationPromise;
}

// ---------- selectors / derived helpers (pure) ----------

export const projectMoney = (s: Pick<Store, "payments" | "expenses">, p: Project) => {
  const budget = p.budget + p.changes.reduce((a, c) => a + c.delta, 0);
  const paid = s.payments.filter((x) => x.projectId === p.id).reduce((a, x) => a + (x.type === "refund" ? -x.amount : x.amount), 0);
  const expenses = s.expenses.filter((e) => e.projectId === p.id && e.status !== "submitted").reduce((a, e) => a + e.amount, 0);
  const payouts = p.events.flatMap((e) => e.slots).filter((sl) => sl.memberId).reduce((a, sl) => a + sl.payout, 0);
  const cost = expenses + payouts;
  const remaining = budget - paid;
  return { budget, paid, expenses, payouts, cost, profit: budget - cost, remaining, progress: budget > 0 ? Math.min(1, paid / budget) : 0, status: paid <= 0 ? "pending" : remaining <= 0 ? "paid" : "partial" as "pending" | "partial" | "paid" };
};

/** Why a project cannot move to Completed yet (empty = it can). */
export const completionBlockers = (s: Pick<Store, "payments" | "expenses" | "tasks">, p: Project) => {
  const out: string[] = [];
  const pending = p.events.filter((e) => !e.cancelled && e.date >= TODAY);
  if (pending.length) out.push(`${pending.length} shoot${pending.length > 1 ? "s" : ""} not done`);
  const open = s.tasks.filter((t) => t.projectId === p.id && t.status !== "done");
  if (open.length) out.push(`${open.length} editing task${open.length > 1 ? "s" : ""} not approved`);
  const undelivered = p.deliverables.filter((d) => d.status !== "delivered");
  if (undelivered.length) out.push(`${undelivered.length} deliverable${undelivered.length > 1 ? "s" : ""} not delivered`);
  const bal = projectMoney(s, p).remaining;
  if (bal > 0) out.push(`balance ${rupee(bal)} pending`);
  return out;
};

/** When the balance should be asked for, based on the project's Final payment due choice. */
export const finalDueDate = (s: Pick<Store, "tasks">, p: Project): string | null => {
  const dates = p.events.filter((e) => !e.cancelled).map((e) => e.date).sort();
  if (!dates.length) return null;
  if (p.finalDue === "shoot_day") return dates[0];
  if (p.finalDue === "after_shoot") return addDays(dates[dates.length - 1], 3);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  return tasks.length && tasks.every((t) => t.status === "done") ? TODAY : null;
};

export const needsCrew = (p: Project) => p.events.some((e) => e.slots.some((s) => !s.memberId));
export const emptySlots = (p: Project) => p.events.reduce((a, e) => a + e.slots.filter((s) => !s.memberId).length, 0);
export const nextEvent = (p: Project) => [...p.events].filter((e) => e.date >= TODAY && !e.cancelled).sort((a, b) => a.date.localeCompare(b.date))[0];

export const paymentDue = (s: Pick<Store, "payments" | "expenses" | "tasks">, p: Project) => {
  const m = projectMoney(s, p);
  if (m.remaining <= 0) return false;
  if (p.advance?.status === "pending" && (p.advance.expectedDate ?? TODAY) <= TODAY) return true;
  const due = finalDueDate(s, p);
  return !!due && due <= TODAY;
};

const weekStart = () => { const d = new Date(TODAY + "T00:00:00Z"); const wd = (d.getUTCDay() + 6) % 7; return addDays(TODAY, -wd); };
export const shootThisWeek = (p: Project) => { const a = weekStart(); const b = addDays(a, 6); return p.events.some((e) => e.date >= a && e.date <= b); };

/** Day status for the team availability grid. */
export type DayStatus = "free" | "partial" | "booked" | "rework" | "blocked" | "tentative";
export interface DayWork { label: string; href?: string }
export const memberDay = (s: Pick<Store, "projects" | "tasks" | "blocks">, m: Member, date: string): { status: DayStatus; work: DayWork[] } => {
  const work: DayWork[] = [];
  let shoots = 0;
  for (const p of s.projects) if (p.state !== "archived" && p.stage !== "cancelled") for (const e of p.events) if (e.date === date && !e.cancelled) for (const sl of e.slots) if (sl.memberId === m.id) {
    shoots++;
    work.push({ label: `${e.callTime ? e.callTime + " · " : ""}${e.name} — ${p.clientName}`, href: `/projects/${p.id}?tab=shoots` });
  }
  const block = s.blocks.find((b) => b.memberId === m.id && b.start <= date && b.end >= date);
  if (block) work.push({ label: `Blocked · ${block.title}` });
  const active = s.tasks.filter((t) => t.editorId === m.id && t.start && t.due && t.start <= date && t.due >= date && ["to_edit", "editing", "changes"].includes(t.status));
  let rework = false;
  for (const t of active) {
    if (t.status === "changes") rework = true;
    work.push({ label: `${t.status === "changes" ? "Changes" : "Edit"} · ${t.title}`, href: `/post-production` });
  }
  if (block) return { status: "blocked", work };
  if (shoots > 1) return { status: "tentative", work }; // 2+ shoots that day
  if (shoots) return { status: "booked", work };
  if (rework) return { status: "rework", work };
  if (active.length >= Math.max(1, m.capacity >= 4 ? 2 : m.capacity)) return { status: "booked", work };
  if (active.length > 0) return { status: "partial", work };
  return { status: "free", work };
};

/** Upcoming reminder days for a shoot date, from the studio's rules. */
export const reminderPlan = (rules: ReminderRule[], date: string) =>
  rules.filter((r) => r.enabled).sort((a, b) => b.offset - a.offset).map((r) => ({ offset: r.offset, time: r.time, sendOn: addDays(date, -r.offset), key: `d${r.offset}` }));

/** Checks if a team member strictly qualifies for a specific shoot requirement / crew role (e.g. Traditional Videographer) */
export const isMemberQualifiedForRole = (m: Member, roleId: string, roleName?: string): boolean => {
  if (!m) return false;
  // 1. Direct ID match in crewRoleIds
  if (Array.isArray(m.crewRoleIds) && m.crewRoleIds.includes(roleId)) {
    return true;
  }

  const label = (m.roleLabel || "").toLowerCase();
  const name = (roleName || "").toLowerCase();

  // 2. Traditional Videographer
  if (roleId === "cr_tv" || name.includes("traditional video") || name === "traditional videographer") {
    return (
      (label.includes("traditional") && (label.includes("video") || label.includes("cinematog"))) ||
      label.includes("cr_tv") ||
      label.includes("trad_video")
    );
  }

  // 3. Traditional Photographer
  if (roleId === "cr_tp" || name.includes("traditional photo") || name === "traditional photographer") {
    return (
      (label.includes("traditional") && label.includes("photo")) ||
      label.includes("cr_tp") ||
      label.includes("trad_photo")
    );
  }

  // 4. Candid / Candidate Videographer
  if (roleId === "cr_cv" || name.includes("candidate video") || name.includes("candid video") || name.includes("cinematographer")) {
    return (
      (label.includes("candidate video") || label.includes("candid video") || (label.includes("candid") && label.includes("video")) || (label.includes("candidate") && label.includes("video"))) &&
      !label.includes("traditional")
    );
  }

  // 5. Candid / Candidate Photographer
  if (roleId === "cr_cp" || name.includes("candidate photo") || name.includes("candid photo")) {
    return (
      (label.includes("candidate photo") || label.includes("candid photo") || (label.includes("candid") && label.includes("photo")) || (label.includes("candidate") && label.includes("photo"))) &&
      !label.includes("traditional")
    );
  }

  // 6. Drone Pilot
  if (roleId === "cr_dr" || name.includes("drone")) {
    return label.includes("drone");
  }

  // 7. Spot Video Editor
  if (roleId === "cr_sve" || name.includes("spot video") || name.includes("video editor")) {
    return label.includes("video editor") || label.includes("spot video");
  }

  // 8. Spot Photo Editor
  if (roleId === "cr_spe" || name.includes("spot photo") || name.includes("photo editor") || name.includes("retoucher")) {
    return label.includes("photo editor") || label.includes("retoucher") || label.includes("spot photo");
  }

  // 9. Album Designer
  if (roleId === "cr_ad" || name.includes("album")) {
    return label.includes("album");
  }

  // 10. LED
  if (roleId === "cr_led" || name.includes("led")) {
    return label.includes("led");
  }

  // 11. Event Manager
  if (roleId === "cr_em" || name.includes("event manager")) {
    return label.includes("event manager");
  }

  // 12. Reel Shooter
  if (roleId === "cr_reel" || name.includes("reel")) {
    return label.includes("reel");
  }

  // 13. Assistant Photographer
  if (roleId === "cr_as" || name.includes("assistant")) {
    return label.includes("assistant");
  }

  // Fallback: direct match on role label if same
  if (name && label.includes(name)) return true;

  return false;
};

// Backend mode: any change to a synced collection that did not go through upsert / patch / remove (patchProject, raw set…) is
// sent as a document too, so nothing done on screen is lost. Skipped while loading from the server, while rehydrating from the
// browser, and inside mirrored actions (the server's own rule endpoint writes those).
if (typeof window !== "undefined") {
  // Ensure store rehydrates even across Next.js Fast Refresh (HMR) reloads of store.ts
  void ensureStoreHydrated();
  useStore.subscribe((state, prev) => {
    if (!getToken() || quiet || skipDiff || hydrating || !(useStore.persist?.hasHydrated?.() ?? true)) return;
    const cur = state as unknown as Record<string, { id: string }[]>, old = prev as unknown as Record<string, { id: string }[]>;
    for (const k of DIFF_SYNC) {
      if (cur[k] === old[k] || !Array.isArray(cur[k]) || !Array.isArray(old[k])) continue;
      const was = new Map(old[k].map((x) => [x.id, x]));
      for (const it of cur[k]) { if (was.get(it.id) !== it) push(() => api.putDoc(k, it)); was.delete(it.id); }
      for (const id of was.keys()) push(() => api.deleteDoc(k, id));
    }
  });
}

export type { CrewRole, EventType, Expense, Preset, InquiryPage, Template, SheetSource, CalendarBlock };

