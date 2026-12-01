"use client";
import { useStore } from "./store";
import type { AccessRole, Lead, Member, Role } from "./types";

/** Current crew member (falls back to the demo crew member). */
export const useCrewMember = () => {
  const s = useStore();
  const id = s.session.memberId || "m_arun";
  return s.members.find((m) => m.id === id) ?? s.members.find((m) => m.isCrew) ?? s.members[0];
};

/** Current editor (falls back to the demo editor). */
export const useEditor = () => {
  const s = useStore();
  const id = s.session.memberId || "m_divya";
  return s.members.find((m) => m.id === id) ?? s.members.find((m) => m.isEditor) ?? s.members[0];
};

/** Customer's project (falls back to the demo project). */
export const useCustomerProject = () => {
  const s = useStore();
  const id = s.session.role === "customer" && s.session.projectId ? s.session.projectId : s.projects[0]?.id;
  return s.projects.find((p) => p.id === id) ?? s.projects[0];
};

// ---------------- Access roles & permissions (spec Ch 2) ----------------

export const ACCESS_ROLES: { id: AccessRole; label: string; who: string; can: string }[] = [
  { id: "owner", label: "Owner", who: "Studio owner. Exactly one per studio.", can: "Everything, including finance, P&L, subscription, deleting data." },
  { id: "admin", label: "Admin", who: "Studio manager / coordinator.", can: "Everything except subscription and studio deletion. Confirms file receipts, payments and printing." },
  { id: "lead_manager", label: "Lead manager (Telecaller)", who: "Calls leads, creates awareness, shares quotations.", can: "Leads, funnel, quotations, follow-ups. Sees only lead-level money (quote value), not costs or P&L." },
  { id: "crew", label: "Production crew", who: "Photographers, videographers, drone, LED, live/spot editors.", can: "Own shoot schedule, accept/decline shoots, upload files and proof. No client money." },
  { id: "post", label: "Post-production", who: "Video editors, album designers, retouching artists.", can: "Own tasks, source files, client comments, upload finished work." },
  { id: "freelancer", label: "Freelancer", who: "External crew or editors (any of the above skills).", can: "Same as their skill role, only for projects they are assigned to. Access by WhatsApp link + OTP." },
];
export const OTHER_ROLES = [
  { id: "client", label: "Client", who: "The customer.", can: "Through a private link: view quotation, select photos, comment, approve, see payment status. No login, link + phone OTP." },
  { id: "platform", label: "Platform admin", who: "The SaaS owner.", can: "See all studios, plans, billing status. Cannot read studio project data without the studio's permission." },
];
export const ACCESS_ROLE_LABEL: Record<AccessRole, string> = Object.fromEntries(ACCESS_ROLES.map((r) => [r.id, r.label])) as Record<AccessRole, string>;

/** The member's one access role. Old records without accessRole get it from their type / skills. */
export const accessRoleOf = (m: Pick<Member, "type" | "isCrew" | "isEditor" | "external" | "accessRole">): AccessRole => {
  if (m.accessRole) return m.accessRole;
  if (m.type === "owner") return "owner";
  if (m.type === "admin") return "admin";
  if (m.type === "staff") return "lead_manager";
  if (m.external) return "freelancer";
  if (m.isEditor && !m.isCrew) return "post";
  return "crew";
};
/** Member type used by the rest of the app for an access role (keeps older screens working). */
export const typeForAccess = (r: AccessRole): Member["type"] => (r === "owner" ? "owner" : r === "admin" ? "admin" : r === "lead_manager" ? "staff" : "production");

/** Cost fields (crew rates, payouts, internal cost, P&L) are visible only to Owner and Admin. */
export const canSeeCosts = (role: Role) => role === "owner" || role === "admin";
export const useCanSeeCosts = () => canSeeCosts(useStore((s) => s.session.role));

/** Pages the Lead manager (session role "staff") may open: dashboard and Leads & Sales only. */
const SALES_PATHS = ["/dashboard", "/lead-list", "/funnel", "/proposals", "/leads", "/sales-reports"];
export const allowedPath = (role: Role, pathname: string) =>
  role !== "staff" || SALES_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

/** Referral leads: source says referral / repeat client / wedding planner, or a "Referred by" is set. */
export const isReferral = (l: Pick<Lead, "source" | "referredBy">) => /referr|repeat client|wedding planner|partner/i.test(l.source || "") || !!l.referredBy;
