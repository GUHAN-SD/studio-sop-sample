"use client";
// Platform Admin (Super Admin) — manages every photo studio that uses Studio CRM.
// Syncs live with the active studio's Settings (Brand, Business, Subscription, Team, Auth logins).
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { plans as seedPlans } from "./seed";
import { TODAY, addDays, nowIso, uid } from "./format";
import { useStore, monthEnd, planStatus } from "./store";
import { getSavedAuthState, type LoginAuditEntry } from "./auth-store";
import type { Plan, PlanPurchase } from "./types";

export interface StudioUser {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  role: "Owner" | "Admin" | "Staff" | "Crew" | "Editor";
  active: boolean;
  lastLoginAt?: string;
  passwordStatus?: string;
}

export interface StudioBrandInfo {
  tagline?: string;
  website?: string;
  instagram?: string;
  accentColor?: string;
}

export interface StudioSettingsSnapshot {
  autoComplete?: boolean;
  footageHandoffTime?: string;
  deliverablesCount?: number;
  albumTemplatesCount?: number;
  whatsappConnected?: boolean;
}

export interface StudioAccount {
  id: string;
  studioCode?: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
  gstin: string;
  upi: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  planId: string | null;
  started: string;
  ends: string;
  suspended?: boolean;
  createdAt: string;
  lastLogin: string;
  brand?: StudioBrandInfo;
  settings?: StudioSettingsSnapshot;
  users: StudioUser[];
  usage: { leads: number; projects: number; storageMb: number; waMessages: number };
  live?: boolean; // the studio running in this browser — read live from useStore()
}

export interface AdminLog {
  id: string;
  at: string;
  admin: string;
  action: string;
  studio?: string;
  reason?: string;
}

const U = (
  name: string,
  email: string,
  role: StudioUser["role"],
  active = true,
  id?: string
): StudioUser => ({
  id: id ?? `usr_${email.split("@")[0].replace(/[^a-z0-9]/gi, "").slice(0, 8)}`,
  name,
  email,
  role,
  active,
  passwordStatus: "Protected (hashed)",
});

const studios: StudioAccount[] = [
  {
    id: "st_ravi",
    studioCode: "STU-1001",
    name: "Ravi Photography",
    ownerName: "Ravi Kumar",
    email: "ravi@raviphotography.in",
    phone: "+919845011001",
    city: "Salem",
    state: "Tamil Nadu",
    address: "45, Omalur Main Road, Salem 636004",
    gstin: "33AAKPR1234L1Z2",
    upi: "raviphoto@oksbi",
    bankName: "State Bank of India",
    accountNo: "38291045567",
    ifsc: "SBIN0001234",
    planId: "pro",
    started: "2026-10-05",
    ends: "2026-11-04",
    createdAt: "2026-07-05",
    lastLogin: "2026-10-21T09:40:00+05:30",
    brand: { tagline: "Candid Weddings & Films", instagram: "@raviphotography.in", website: "raviphotography.in" },
    settings: { autoComplete: true, footageHandoffTime: "09:00", deliverablesCount: 8, albumTemplatesCount: 4, whatsappConnected: true },
    users: [
      U("Ravi Kumar", "ravi@raviphotography.in", "Owner"),
      U("Selvi", "selvi@raviphotography.in", "Staff"),
      U("Mohan", "mohan@raviphotography.in", "Crew"),
      U("Arjun", "arjun@raviphotography.in", "Crew"),
      U("Nisha", "nisha@raviphotography.in", "Editor"),
    ],
    usage: { leads: 64, projects: 21, storageMb: 18200, waMessages: 412 },
  },
  {
    id: "st_raja",
    studioCode: "STU-1002",
    name: "Raja Studio",
    ownerName: "Raja Sekar",
    email: "rajastudio.cbe@gmail.com",
    phone: "+919845011002",
    city: "Coimbatore",
    state: "Tamil Nadu",
    address: "12, Cross Cut Road, Gandhipuram, Coimbatore 641012",
    gstin: "",
    upi: "rajastudio@okaxis",
    bankName: "Axis Bank",
    accountNo: "917020045533210",
    ifsc: "UTIB0000123",
    planId: "studio",
    started: "2026-10-15",
    ends: "2026-11-14",
    createdAt: "2026-09-15",
    lastLogin: "2026-10-20T19:05:00+05:30",
    brand: { tagline: "Timeless Portraits", instagram: "@rajastudiocbe" },
    settings: { autoComplete: false, footageHandoffTime: "10:00", deliverablesCount: 5, albumTemplatesCount: 2, whatsappConnected: false },
    users: [
      U("Raja Sekar", "rajastudio.cbe@gmail.com", "Owner"),
      U("Kumar", "kumar.raja@gmail.com", "Crew"),
      U("Deepak", "deepak.edit@gmail.com", "Editor"),
    ],
    usage: { leads: 22, projects: 6, storageMb: 2100, waMessages: 38 },
  },
  {
    id: "st_murugan",
    studioCode: "STU-1003",
    name: "Sri Murugan Digital Studio",
    ownerName: "Murugan P",
    email: "accounts@srimurugandigital.com",
    phone: "+919845011003",
    city: "Madurai",
    state: "Tamil Nadu",
    address: "8, West Masi Street, Madurai 625001",
    gstin: "33AAFCS9876K1Z9",
    upi: "srimurugan@okhdfc",
    bankName: "HDFC Bank",
    accountNo: "50200012345678",
    ifsc: "HDFC0002345",
    planId: "business",
    started: "2026-10-01",
    ends: "2026-12-31",
    createdAt: "2026-06-01",
    lastLogin: "2026-10-21T11:15:00+05:30",
    brand: { tagline: "Luxury Wedding Cinema", website: "srimurugandigital.com", instagram: "@srimurugandigital" },
    settings: { autoComplete: true, footageHandoffTime: "08:30", deliverablesCount: 14, albumTemplatesCount: 9, whatsappConnected: true },
    users: [
      U("Murugan P", "accounts@srimurugandigital.com", "Owner"),
      ...Array.from({ length: 13 }, (_, i) =>
        U(
          `Team ${i + 1}`,
          `team${i + 1}@srimurugandigital.com`,
          i < 3 ? "Staff" : i < 10 ? "Crew" : "Editor"
        )
      ),
    ],
    usage: { leads: 210, projects: 74, storageMb: 96500, waMessages: 2210 },
  },
  {
    id: "st_lens",
    studioCode: "STU-1004",
    name: "Lens Kraft",
    ownerName: "Karthik V",
    email: "hello@lenskraft.in",
    phone: "+919845011004",
    city: "Chennai",
    state: "Tamil Nadu",
    address: "21, Anna Salai, Chennai 600002",
    gstin: "33AABCL4567M1Z1",
    upi: "lenskraft@okicici",
    bankName: "ICICI Bank",
    accountNo: "002101554321",
    ifsc: "ICIC0000021",
    planId: "studio",
    started: "2026-09-10",
    ends: "2026-10-09",
    createdAt: "2026-08-10",
    lastLogin: "2026-10-12T10:00:00+05:30",
    brand: { tagline: "Editorial Stories", website: "lenskraft.in" },
    settings: { autoComplete: false, footageHandoffTime: "09:00", deliverablesCount: 4, albumTemplatesCount: 2, whatsappConnected: false },
    users: [
      U("Karthik V", "hello@lenskraft.in", "Owner"),
      U("Priya", "priya@lenskraft.in", "Editor"),
    ],
    usage: { leads: 15, projects: 3, storageMb: 900, waMessages: 12 },
  },
  {
    id: "st_pixel",
    studioCode: "STU-1005",
    name: "Pixel Moments",
    ownerName: "Anitha R",
    email: "pixelmoments.tpr@gmail.com",
    phone: "+919845011005",
    city: "Tiruppur",
    state: "Tamil Nadu",
    address: "3, Kumaran Road, Tiruppur 641601",
    gstin: "",
    upi: "",
    bankName: "",
    accountNo: "",
    ifsc: "",
    planId: "trial",
    started: "2026-10-18",
    ends: "2026-10-31",
    createdAt: "2026-10-18",
    lastLogin: "2026-10-21T08:20:00+05:30",
    brand: { tagline: "Maternity & Baby Studio" },
    settings: { autoComplete: false, footageHandoffTime: "09:00", deliverablesCount: 3, albumTemplatesCount: 1, whatsappConnected: false },
    users: [U("Anitha R", "pixelmoments.tpr@gmail.com", "Owner")],
    usage: { leads: 4, projects: 0, storageMb: 40, waMessages: 0 },
  },
  {
    id: "st_golden",
    studioCode: "STU-1006",
    name: "Golden Frames",
    ownerName: "Senthil Nathan",
    email: "goldenframes.trichy@gmail.com",
    phone: "+919845011006",
    city: "Trichy",
    state: "Tamil Nadu",
    address: "77, Thillai Nagar, Trichy 620018",
    gstin: "33AAGFG2222N1Z5",
    upi: "goldenframes@okbob",
    bankName: "Bank of Baroda",
    accountNo: "76540100012345",
    ifsc: "BARB0TRICHY",
    planId: "pro",
    started: "2026-10-20",
    ends: "2026-11-19",
    createdAt: "2026-05-20",
    lastLogin: "2026-10-21T13:30:00+05:30",
    brand: { tagline: "Wedding & Portrait Craft", instagram: "@goldenframestrichy" },
    settings: { autoComplete: true, footageHandoffTime: "09:00", deliverablesCount: 9, albumTemplatesCount: 5, whatsappConnected: true },
    users: [
      U("Senthil Nathan", "goldenframes.trichy@gmail.com", "Owner"),
      U("Ramya", "ramya.gf@gmail.com", "Staff"),
      U("Gokul", "gokul.gf@gmail.com", "Crew"),
      U("Hari", "hari.gf@gmail.com", "Crew", false),
      U("Vasanth", "vasanth.gf@gmail.com", "Editor"),
      U("Meena", "meena.gf@gmail.com", "Editor"),
    ],
    usage: { leads: 88, projects: 33, storageMb: 31000, waMessages: 760 },
  },
  {
    id: "st_kongu",
    studioCode: "STU-1007",
    name: "Kongu Clicks",
    ownerName: "Prakash M",
    email: "kongu.clicks@gmail.com",
    phone: "+919845011007",
    city: "Gobichettipalayam",
    state: "Tamil Nadu",
    address: "5, Modachur Road, Gobi 638452",
    gstin: "",
    upi: "konguclicks@okaxis",
    bankName: "Karur Vysya Bank",
    accountNo: "1104155000123",
    ifsc: "KVBL0001104",
    planId: "studio",
    started: "2026-10-08",
    ends: "2026-11-07",
    createdAt: "2026-10-08",
    lastLogin: "2026-10-19T17:45:00+05:30",
    brand: { tagline: "Events & Candid" },
    settings: { autoComplete: false, footageHandoffTime: "09:30", deliverablesCount: 4, albumTemplatesCount: 2, whatsappConnected: false },
    users: [
      U("Prakash M", "kongu.clicks@gmail.com", "Owner"),
      U("Siva", "siva.kc@gmail.com", "Crew"),
    ],
    usage: { leads: 9, projects: 2, storageMb: 350, waMessages: 20 },
  },
];

let inv = 980;
const buy = (
  studioId: string,
  studioName: string,
  planId: string,
  months: number,
  paidAt: string,
  starts: string
): PlanPurchase => {
  const plan = seedPlans.find((p) => p.id === planId)!;
  const amount = plan.monthly * months;
  const gst = Math.round(amount * 0.18);
  return {
    id: uid("pp"),
    studioId,
    studioName,
    planId,
    months,
    amount,
    gst,
    total: amount + gst,
    paymentId: `pay_${studioId.slice(3)}${paidAt.replace(/-/g, "").slice(2)}`,
    invoiceNo: `SC-INV-2026-${++inv}`,
    paidAt: `${paidAt}T11:00:00+05:30`,
    starts,
    ends: monthEnd(starts, months),
  };
};

const purchases: PlanPurchase[] = [
  buy("st_murugan", "Sri Murugan Digital Studio", "business", 1, "2026-06-01", "2026-06-01"),
  buy("st_golden", "Golden Frames", "pro", 1, "2026-05-20", "2026-05-20"),
  buy("st_ravi", "Ravi Photography", "pro", 1, "2026-07-05", "2026-07-05"),
  buy("st_murugan", "Sri Murugan Digital Studio", "business", 3, "2026-07-01", "2026-07-01"),
  buy("st_ravi", "Ravi Photography", "pro", 1, "2026-08-05", "2026-08-05"),
  buy("st_lens", "Lens Kraft", "studio", 1, "2026-08-10", "2026-08-10"),
  buy("st_golden", "Golden Frames", "pro", 3, "2026-07-20", "2026-07-20"),
  buy("st_ravi", "Ravi Photography", "pro", 1, "2026-09-05", "2026-09-05"),
  buy("st_lens", "Lens Kraft", "studio", 1, "2026-09-10", "2026-09-10"),
  buy("st_raja", "Raja Studio", "studio", 1, "2026-09-15", "2026-09-15"),
  buy("st_murugan", "Sri Murugan Digital Studio", "business", 3, "2026-10-01", "2026-10-01"),
  buy("st_ravi", "Ravi Photography", "pro", 1, "2026-10-05", "2026-10-05"),
  buy("st_kongu", "Kongu Clicks", "studio", 1, "2026-10-08", "2026-10-08"),
  buy("st_raja", "Raja Studio", "studio", 1, "2026-10-15", "2026-10-15"),
  buy("st_golden", "Golden Frames", "pro", 1, "2026-10-20", "2026-10-20"),
].sort((a, b) => b.paidAt.localeCompare(a.paidAt));

/** Demo Platform Admin account. Production: hashed password + TOTP secret per admin. */
export const DEMO_ADMIN = {
  email: "admin@studiocrm.in",
  password: "Admin@2026",
  code: "246810",
};

interface AdminState {
  session: { email: string; at: string } | null;
  failed: number;
  lockedUntil: string | null;
  studios: StudioAccount[];
  purchases: PlanPurchase[];
  plans: Plan[];
  log: AdminLog[];
  login: (email: string, password: string, code: string) => string | null;
  logout: () => void;
  audit: (action: string, studio?: string, reason?: string) => void;
  extend: (studioId: string, days: number, reason: string) => void;
  changePlan: (studioId: string, planId: string, reason: string) => void;
  setSuspended: (studioId: string, suspended: boolean, reason: string) => void;
  updateStudio: (
    studioId: string,
    patch: Partial<
      Pick<
        StudioAccount,
        | "name"
        | "ownerName"
        | "email"
        | "phone"
        | "city"
        | "state"
        | "address"
        | "gstin"
        | "upi"
        | "bankName"
        | "accountNo"
        | "ifsc"
        | "brand"
      >
    >,
    reason: string
  ) => void;
  addStudio: (
    input: {
      name: string;
      ownerName: string;
      email: string;
      phone: string;
      city: string;
      state: string;
      planId: string;
      gstin?: string;
    },
    reason: string
  ) => StudioAccount;
  savePlan: (p: Plan) => void;
  reset: () => void;
}

const initial = () => ({
  session: null,
  failed: 0,
  lockedUntil: null,
  studios: structuredClone(studios),
  purchases: structuredClone(purchases),
  plans: structuredClone(seedPlans),
  log: [] as AdminLog[],
});

export const useAdmin = create<AdminState>()(
  persist(
    (set, get) => ({
      ...initial(),
      login: (email, password, code) => {
        const st = get();
        if (st.lockedUntil && st.lockedUntil > new Date().toISOString())
          return "Too many wrong tries. Try again after 15 minutes.";
        const ok =
          email.trim().toLowerCase() === DEMO_ADMIN.email &&
          password === DEMO_ADMIN.password &&
          code.trim() === DEMO_ADMIN.code;
        if (!ok) {
          const failed = st.failed + 1;
          set({
            failed,
            lockedUntil:
              failed >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null,
          });
          return failed >= 5
            ? "Too many wrong tries. Admin login is locked for 15 minutes."
            : `Email, password or 6-digit code is wrong (${5 - failed} tries left).`;
        }
        set({
          session: { email: DEMO_ADMIN.email, at: nowIso() },
          failed: 0,
          lockedUntil: null,
        });
        get().audit("Signed in");
        return null;
      },
      logout: () => {
        get().audit("Signed out");
        set({ session: null });
      },
      audit: (action, studio, reason) =>
        set((s) => ({
          log: [
            {
              id: uid("al"),
              at: nowIso(),
              admin: s.session?.email ?? DEMO_ADMIN.email,
              action,
              studio,
              reason,
            },
            ...s.log,
          ],
        })),
      extend: (studioId, days, reason) => {
        if (studioId === LIVE_ID) {
          useStore.setState((x) => {
            const base = x.subscription.ends < TODAY ? addDays(TODAY, -1) : x.subscription.ends;
            return {
              subscription: {
                ...x.subscription,
                ends: addDays(base, days),
                planId: x.subscription.planId ?? "studio",
              },
            };
          });
        } else {
          set((s) => ({
            studios: s.studios.map((x) => {
              if (x.id !== studioId) return x;
              const base = x.ends < TODAY ? addDays(TODAY, -1) : x.ends;
              return { ...x, ends: addDays(base, days) };
            }),
          }));
        }
        get().audit(`Extended validity by ${days} days`, nameOf(studioId), reason);
      },
      changePlan: (studioId, planId, reason) => {
        if (studioId === LIVE_ID) {
          useStore.setState((x) => ({ subscription: { ...x.subscription, planId } }));
        } else {
          set((s) => ({
            studios: s.studios.map((x) => (x.id === studioId ? { ...x, planId } : x)),
          }));
        }
        get().audit(
          `Changed plan to ${get().plans.find((p) => p.id === planId)?.name ?? planId}`,
          nameOf(studioId),
          reason
        );
      },
      setSuspended: (studioId, suspended, reason) => {
        if (studioId === LIVE_ID) {
          useStore.setState((x) => ({ subscription: { ...x.subscription, suspended } }));
        } else {
          set((s) => ({
            studios: s.studios.map((x) => (x.id === studioId ? { ...x, suspended } : x)),
          }));
        }
        get().audit(
          suspended ? "Suspended studio (all users signed out)" : "Reactivated studio",
          nameOf(studioId),
          reason
        );
      },
      updateStudio: (studioId, patch, reason) => {
        if (studioId === LIVE_ID) {
          const st = useStore.getState();
          if (patch.name !== undefined || patch.brand) {
            st.setBrand({
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.brand?.tagline !== undefined ? { tagline: patch.brand.tagline } : {}),
              ...(patch.brand?.website !== undefined ? { website: patch.brand.website } : {}),
              ...(patch.brand?.instagram !== undefined ? { instagram: patch.brand.instagram } : {}),
            });
          }
          const nextBank = [
            patch.bankName ?? st.business.bank.split("·")[0]?.trim() ?? "",
            patch.accountNo ?? st.business.bank.split("·")[1]?.trim() ?? "",
            patch.ifsc ? `IFSC ${patch.ifsc}` : st.business.bank.split("·")[2]?.trim() ?? "",
          ]
            .filter(Boolean)
            .join(" · ");
          st.setBusiness({
            ...(patch.email !== undefined ? { email: patch.email } : {}),
            ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
            ...(patch.address !== undefined ? { address: patch.address } : {}),
            ...(patch.state !== undefined ? { state: patch.state } : {}),
            ...(patch.gstin !== undefined ? { gstin: patch.gstin } : {}),
            ...(patch.upi !== undefined ? { upi: patch.upi } : {}),
            ...(patch.bankName !== undefined || patch.accountNo !== undefined || patch.ifsc !== undefined
              ? { bank: nextBank }
              : {}),
          });
        } else {
          set((s) => ({
            studios: s.studios.map((x) =>
              x.id === studioId
                ? {
                    ...x,
                    ...patch,
                    brand: patch.brand ? { ...x.brand, ...patch.brand } : x.brand,
                  }
                : x
            ),
          }));
        }
        get().audit("Updated studio brand & business profile", nameOf(studioId), reason);
      },
      addStudio: (input, reason) => {
        const id = uid("st");
        const code = `STU-${1008 + get().studios.length}`;
        const created: StudioAccount = {
          id,
          studioCode: code,
          name: input.name.trim(),
          ownerName: input.ownerName.trim(),
          email: input.email.trim(),
          phone: input.phone.trim(),
          city: input.city.trim(),
          state: input.state.trim() || "Tamil Nadu",
          address: input.city.trim(),
          gstin: input.gstin?.trim() || "",
          upi: "",
          bankName: "",
          accountNo: "",
          ifsc: "",
          planId: input.planId || "trial",
          started: TODAY,
          ends: addDays(TODAY, input.planId === "trial" ? 14 : 30),
          createdAt: TODAY,
          lastLogin: nowIso(),
          brand: { tagline: "Photo & Film Studio" },
          settings: {
            autoComplete: false,
            footageHandoffTime: "09:00",
            deliverablesCount: 0,
            albumTemplatesCount: 0,
            whatsappConnected: false,
          },
          users: [U(input.ownerName.trim(), input.email.trim(), "Owner", true, `own_${id.slice(-4)}`)],
          usage: { leads: 0, projects: 0, storageMb: 0, waMessages: 0 },
        };
        set((s) => ({ studios: [created, ...s.studios] }));
        get().audit(`Added new studio (${created.studioCode})`, created.name, reason);
        return created;
      },
      savePlan: (p) => {
        set((s) => ({ plans: s.plans.map((x) => (x.id === p.id ? p : x)) }));
        get().audit(`Updated plan ${p.name}: ₹${p.monthly}/month, ${p.seats} users`);
      },
      reset: () => set({ ...initial() }),
    }),
    {
      name: "studio-crm-admin-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    }
  )
);

export const LIVE_ID = "st_live";
const nameOf = (id: string) =>
  id === LIVE_ID
    ? useStore.getState().brand.name
    : useAdmin.getState().studios.find((x) => x.id === id)?.name ?? id;

/** Read recent login audit records captured by the Studio Login page. */
export function liveAuthLogins(): LoginAuditEntry[] {
  return getSavedAuthState().recentLogins;
}

/** The studio running in this browser, read LIVE from Settings → Brand, Business, Subscription & Team. */
export function liveStudio(): StudioAccount {
  const s = useStore.getState();
  const auth = getSavedAuthState();
  const owner = s.members.find((m) => m.type === "owner") ?? s.members[0];
  const [bankName, acct = "", ifsc = ""] = (s.business.bank || "")
    .split("·")
    .map((x) => x.trim());

  const loginByMember = new Map<string, LoginAuditEntry>();
  for (const entry of auth.recentLogins) {
    if (!loginByMember.has(entry.memberId)) {
      loginByMember.set(entry.memberId, entry);
    }
  }

  return {
    id: LIVE_ID,
    studioCode: "STU-LIVE",
    name: s.brand.name,
    ownerName: owner?.name ?? "Studio Owner",
    email: s.business.email || auth.current?.email || "owner@studio.in",
    phone: s.business.phone,
    city: s.business.address.split(",").slice(-2, -1)[0]?.trim() ?? "",
    state: s.business.state,
    address: s.business.address,
    gstin: s.business.gstin,
    upi: s.business.upi,
    bankName,
    accountNo: acct.replace(/[^\d]/g, "") ? acct : "",
    ifsc: ifsc.replace("IFSC", "").trim(),
    planId: s.subscription.planId,
    started: s.subscription.started,
    ends: s.subscription.ends,
    suspended: s.subscription.suspended,
    createdAt: "2026-10-21",
    lastLogin: auth.current?.lastLoginAt || nowIso(),
    brand: {
      tagline: (s.brand as { tagline?: string }).tagline || "Wedding & Portrait Studio",
      website: (s.brand as { website?: string }).website || "",
      instagram: (s.brand as { instagram?: string }).instagram || "",
    },
    settings: {
      autoComplete: Boolean((s.business as { autoComplete?: boolean }).autoComplete),
      footageHandoffTime: s.business.footageHandoffTime || "09:00",
      deliverablesCount: s.deliverables.length,
      albumTemplatesCount: s.albumTemplates.length,
      whatsappConnected: s.messages.length > 0,
    },
    users: s.members.map((m) => {
      const loginHit = loginByMember.get(m.id);
      return {
        id: m.id,
        name: m.name,
        email: m.email ?? m.phone ?? "—",
        phone: m.phone,
        role:
          m.type === "owner"
            ? "Owner"
            : m.type === "admin"
            ? "Admin"
            : m.type === "staff"
            ? "Staff"
            : m.isEditor && !m.isCrew
            ? "Editor"
            : "Crew",
        active: m.status === "active",
        lastLoginAt: loginHit?.at,
        passwordStatus:
          auth.current?.memberId === m.id
            ? "Active session (protected)"
            : "Protected (hashed)",
      };
    }),
    usage: {
      leads: s.leads.length,
      projects: s.projects.length,
      storageMb: s.subscription.storageUsedMb,
      waMessages: s.messages.length,
    },
    live: true,
  };
}

export const studioStatus = (
  x: StudioAccount
): "active" | "trial" | "expired" | "suspended" | "none" =>
  x.suspended
    ? "suspended"
    : planStatus({
        planId: x.planId,
        started: x.started,
        ends: x.ends,
        storageUsedMb: 0,
        storageLimitMb: 0,
      });

/** Every purchase on the platform: seeded studios + purchases made in this browser's studio (Billing page). */
export const allPurchases = (admin: Pick<AdminState, "purchases">): PlanPurchase[] =>
  [
    ...useStore.getState().planPurchases.map((p) => ({ ...p, studioId: LIVE_ID })),
    ...admin.purchases,
  ].sort((a, b) => b.paidAt.localeCompare(a.paidAt));

export const maskAcct = (n: string) =>
  n ? `•••• ${n.replace(/\D/g, "").slice(-4)}` : "—";
