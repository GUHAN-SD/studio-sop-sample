// PRD §9.1 — single source of truth for proposal pricing.
// The backend must import the same function (packages/core/pricing.ts) so UI and server always agree.
import type { CrewLine, Proposal, ProposalEvent } from "./types.js";

export interface Pricing {
  crewCost: number;
  markupPct: number;
  markupAmount: number;
  discount: number;
  clientTotal: number;
  marginPct: number;
  gstAmount: number;
  grandTotal: number;
  advanceDue: number;
  totalCrew: number;
  loss: number; // > 0 when client total is below crew cost
  manual: boolean;
}

export const lineTotal = (l: CrewLine) => l.qty * l.rate;
export const crewCostOf = (events: ProposalEvent[]) => events.reduce((s, e) => s + e.crew.reduce((a, l) => a + lineTotal(l), 0), 0);
export const crewCountOf = (events: ProposalEvent[]) => events.reduce((s, e) => s + e.crew.reduce((a, l) => a + l.qty, 0), 0);

type PriceInput = Pick<Proposal, "events" | "markupPct" | "discount" | "totalOverride" | "gstPct" | "advancePct">;

export function price(p: PriceInput): Pricing {
  const crewCost = crewCostOf(p.events);
  let markupPct = p.markupPct;
  let discount = p.discount;
  let markupAmount: number;
  let clientTotal: number;
  const manual = p.totalOverride !== null && p.totalOverride !== undefined;

  if (manual) {
    const T = Math.max(0, Math.round(p.totalOverride as number));
    if (T >= crewCost) {
      discount = 0;
      markupAmount = T - crewCost;
      markupPct = crewCost > 0 ? Math.round(((T - crewCost) / crewCost) * 10000) / 100 : 0;
    } else {
      markupPct = 0;
      markupAmount = 0;
      discount = crewCost - T;
    }
    clientTotal = T;
  } else {
    markupAmount = Math.round((crewCost * markupPct) / 100);
    discount = Math.min(discount, crewCost + markupAmount);
    clientTotal = crewCost + markupAmount - discount;
  }

  const marginPct = clientTotal > 0 ? ((clientTotal - crewCost) / clientTotal) * 100 : 0;
  const gstAmount = Math.round((clientTotal * p.gstPct) / 100);
  const grandTotal = clientTotal + gstAmount;
  const advanceDue = Math.round((grandTotal * p.advancePct) / 100);

  return {
    crewCost,
    markupPct,
    markupAmount,
    discount,
    clientTotal,
    marginPct,
    gstAmount,
    grandTotal,
    advanceDue,
    totalCrew: crewCountOf(p.events),
    loss: Math.max(0, crewCost - clientTotal),
    manual,
  };
}
