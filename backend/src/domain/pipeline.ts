// Sales pipeline — Leads → Waiting for booking (proposal + advance) → Booked (project). One deal = one client in one stage.
import type { Advance, Lead, Project, Proposal } from "./types.js";
import { price } from "./pricing.js";
import { today as istToday } from "../lib/clock.js";

export type Stage = "lead" | "booking" | "booked" | "lost";

export interface Deal {
  key: string;
  stage: Stage;
  name: string;
  phone?: string;
  leadId?: string;
  proposalId?: string;
  projectId?: string;
  shootDate?: string;
  total: number;
  advance?: Advance;
  validUntil?: string;
  proposalNumber?: string;
  proposalStatus?: Proposal["status"];
  expired: boolean;       // proposal validity passed (not booked)
  late: boolean;          // advance pending and the promised date is over
  readyToBook: boolean;   // advance is paid but the project is not created yet
  sortAt: string;
  lostAt?: string;
  lostReason?: string;
}

const first = (dates: (string | undefined)[]) => dates.filter((d): d is string => !!d).sort()[0];

export function buildDeals(leads: Lead[], proposals: Proposal[], projects: Project[], today = istToday()): Deal[] {
  const out: Deal[] = [];
  const proposalLeadIds = new Set(proposals.map((p) => p.leadId).filter(Boolean));
  const proposalProjectIds = new Set(proposals.map((p) => p.projectId).filter(Boolean));

  for (const p of proposals) {
    const project = projects.find((x) => x.id === p.projectId);
    if (project && project.state === "archived") continue;
    const adv = project?.advance ?? p.advance;
    const expired = !project && (p.status === "expired" || (!!p.validUntil && p.validUntil < today));
    const late = adv.status === "pending" && adv.amount > 0 && !!adv.expectedDate && adv.expectedDate < today;
    const total = project?.budget ?? price(p).grandTotal;
    const stage: Stage = p.lostAt && !project ? "lost" : project ? (adv.status === "pending" && adv.amount > 0 ? "booking" : "booked") : "booking";
    out.push({
      key: p.id, stage, name: p.clientName, phone: p.clientPhone, leadId: p.leadId, proposalId: p.id, projectId: project?.id,
      shootDate: first((project?.events ?? p.events).map((e) => e.date)), total, advance: adv, validUntil: p.validUntil, proposalNumber: p.number, proposalStatus: p.status,
      expired, late, readyToBook: !project && !expired && !p.lostAt && adv.status === "paid" && adv.amount > 0, sortAt: p.createdAt, lostAt: p.lostAt, lostReason: p.lostReason,
    });
  }
  for (const l of leads) {
    if (proposalLeadIds.has(l.id)) continue;
    out.push({ key: l.id, stage: l.status === "lost" ? "lost" : "lead", name: l.name, phone: l.phone, leadId: l.id, shootDate: first(l.events.map((e) => e.date)), total: 0, expired: false, late: false, readyToBook: false, sortAt: l.createdAt, lostAt: l.lostAt, lostReason: l.lostReason });
  }
  for (const pr of projects) { // projects created without a proposal but with a pending advance
    if (pr.state === "archived" || proposalProjectIds.has(pr.id) || !pr.advance || pr.advance.amount <= 0 || pr.advance.status !== "pending") continue;
    out.push({ key: pr.id, stage: "booking", name: pr.clientName, phone: pr.clientPhone, projectId: pr.id, shootDate: first(pr.events.map((e) => e.date)), total: pr.budget, advance: pr.advance, expired: false, late: !!pr.advance.expectedDate && pr.advance.expectedDate < today, readyToBook: false, sortAt: pr.number });
  }
  return out;
}
