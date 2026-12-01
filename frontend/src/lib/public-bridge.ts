"use client";
// Client link pages (review link) run on the client's own phone, where the studio's data does not exist.
// These helpers load the backend's public view of a link into the local store, so the existing pages render it unchanged,
// and send the client's actions to the backend's public endpoints. If the backend cannot be reached the pages fall back to
// whatever the store already has (demo mode).
import { apiFetch, getToken } from "./api";
import { useStore } from "./store";
import { pubReview } from "./public-state";
import type { AlbumTemplate, Deliverable, Project, ProofComment, Proposal, Task } from "./types";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const get = (path: string) => apiFetch<Json>(path);
const post = (path: string, body?: unknown, method = "POST") => apiFetch<Json>(path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

/** GET /public/review/:token → local Task + project name + comments. */
export async function loadReview(token: string): Promise<"ok" | "off"> {
  if (getToken()) return "off";
  let v: Json;
  try { v = await get(`/public/review/${token}`); } catch { return "off"; }
  const id = `rv_${token}`, projectId = `pub_${token}`;
  const task = {
    id, projectId, reviewToken: token, title: v.title, kind: v.kind, version: v.version, status: v.status, outputLink: v.outputLink,
    // F10/F11: real uploaded album-page images / review video, served as fresh signed URLs by the backend (unitUrls[]/outputLink here, never the raw R2 key).
    unitKeys: v.unitUrls, videoKey: v.kind === "video" ? v.outputLink : undefined,
    pdfUrl: v.pdfUrl, videoUrls: v.videoUrls ?? [], roundLimitReached: v.roundLimitReached, sentToClientAt: v.open ? new Date().toISOString() : undefined, unitsTotal: v.unitsTotal, unitLabel: v.unitLabel, unitsDone: [], approvedUnits: v.approvedUnits ?? [],
  } as unknown as Task;
  const comments = ((v.comments ?? []) as ProofComment[]).map((c) => ({ ...c, taskId: id }));
  pubReview.set(id, token);
  useStore.setState((s) => ({
    brand: { ...s.brand, name: v.studio?.name ?? s.brand.name, logo: v.studio?.logo ?? s.brand.logo },
    tasks: [task, ...s.tasks.filter((t) => t.id !== id)],
    projects: [{ id: projectId, clientName: v.clientName, budget: 0, changes: [], events: [], deliverables: [] } as unknown as Project, ...s.projects.filter((p) => p.id !== projectId)],
    proofComments: [...comments, ...s.proofComments.filter((c) => c.taskId !== id)],
  }));
  return "ok";
}
export const reviewApprove = (token: string) => post(`/public/review/${token}/approve`);
export const reviewChanges = (token: string, comment: string) => post(`/public/review/${token}/changes`, { comment });
export const reviewComment = (token: string, c: Json) => post(`/public/review/${token}/comments`, c);

/** GET /public/proposals/:token → a read-only local Proposal (the public view hides crew costs and markup, so totals come from the server). */
export async function loadProposal(token: string): Promise<{ state: "ok" | "off" | "missing"; totals?: { subtotal: number; gstPct: number; gst: number; total: number; advance: number } }> {
  if (getToken()) return { state: "off" };
  let v: Json;
  try { v = await get(`/public/proposals/${token}`); } catch (e) { return { state: (e as { status?: number }).status === 404 ? "missing" : "off" }; }
  const id = `pubp_${token}`;
  const delivs: Deliverable[] = (v.deliverables ?? []).map((d: Json) => ({ id: d.id, category: d.category, text: d.text, fields: [] } as unknown as Deliverable));
  const prop = {
    id, token, number: v.number, version: v.version, status: v.status === "accepted" ? "booked" : v.status, clientName: v.clientName, validUntil: v.validUntil, sentAt: v.sentAt, terms: v.terms ?? "",
    acceptedName: v.acceptedName, acceptedAt: v.acceptedAt, gstPct: v.totals?.gstPct ?? 0, expiryDays: 7, advance: { amount: v.totals?.advance ?? 0, status: "pending" },
    events: (v.events ?? []).map((e: Json, i: number) => ({ id: `pe_${i}`, name: e.name, date: e.date, venue: e.venue, crew: [] })),
    deliverables: delivs.map((d) => ({ deliverableId: d.id, enabled: true, values: {} })),
  } as unknown as Proposal;
  useStore.setState((s) => ({
    proposals: [prop, ...s.proposals.filter((x) => x.token !== token)],
    deliverables: [...delivs, ...s.deliverables.filter((d) => !delivs.some((x) => x.id === d.id))],
    brand: { ...s.brand, name: v.studio?.name ?? s.brand.name, logo: v.studio?.logo ?? s.brand.logo, phone: v.studio?.phone ?? s.brand.phone, email: v.studio?.email ?? s.brand.email },
    business: { ...s.business, upi: v.studio?.upi ?? s.business.upi },
  }));
  return { state: "ok", totals: v.totals };
}
export const proposalAccept = (token: string, name: string) => post(`/public/proposals/${token}/accept`, { name });
export const proposalChanges = (token: string, message: string) => post(`/public/proposals/${token}/changes`, { message });
