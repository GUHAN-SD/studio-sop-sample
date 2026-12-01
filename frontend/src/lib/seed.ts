// Demo seed for Colour Cube Media. Frontend-only: replace with API calls when the backend is ready.
import { price } from "./pricing";
import type {
  Activity, AppNotification, Brand, Business, CalendarBlock, CrewLine, CrewRole, CrewSlot, Deliverable, EventType, EventProductionRole,
  Expense, Handover, InquiryPage, Lead, Member, MessageLog, Payment, Plan, Preset, ProofComment, Project, Proposal,
  ProposalDeliverable, ProposalEvent, ReminderRule, SheetSource, Task, Template,
} from "./types";

export const productionTemplateRoles: EventProductionRole[] = [
  { roleId: "cr_tp", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_tv", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_dr", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_ad", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_led", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_as", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_cp", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_cv", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_sve", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_spe", qty: 1, rateType: "full", enabled: true },
  { roleId: "cr_live", qty: 1, rateType: "full", enabled: true },
];

export const eventTypes: EventType[] = [
  { id: "et_wed", name: "Wedding", icon: "Heart", production: structuredClone(productionTemplateRoles) },
  { id: "et_pre", name: "Pre-wedding", icon: "Sparkles", production: structuredClone(productionTemplateRoles) },
  { id: "et_bday", name: "Birthday", icon: "Cake", production: structuredClone(productionTemplateRoles) },
  { id: "et_baby", name: "Baby Shower / Maternity", icon: "Baby", production: structuredClone(productionTemplateRoles) },
  { id: "et_pub", name: "Puberty Ceremony", icon: "Gift", production: structuredClone(productionTemplateRoles) },
  { id: "et_corp", name: "Corporate Event", icon: "Briefcase", production: structuredClone(productionTemplateRoles) },
  { id: "et_prod", name: "Product Photography", icon: "Package", production: structuredClone(productionTemplateRoles) },
  { id: "et_event", name: "Events", icon: "Star", production: structuredClone(productionTemplateRoles) },
];

export const crewRoles: CrewRole[] = [
  { id: "cr_em", name: "Event Manager", single: 6000, full: 12000, payout: 7000 },
  { id: "cr_tp", name: "Traditional Photographer", single: 5000, full: 10000, payout: 6000 },
  { id: "cr_tv", name: "Traditional Videographer", single: 5000, full: 10000, payout: 6000 },
  { id: "cr_cp", name: "Candidate Photographer", single: 10000, full: 20000, payout: 12000 },
  { id: "cr_cv", name: "Candidate Videographer", single: 10000, full: 20000, payout: 12000 },
  { id: "cr_dr", name: "Drone Pilot", single: 10000, full: 15000, payout: 8000 },
  { id: "cr_sve", name: "Spot Video Editor", single: 6000, full: 10000, payout: 6000 },
  { id: "cr_spe", name: "Spot Photo Editor", single: 5000, full: 9000, payout: 5000 },
  { id: "cr_ad", name: "Album Designer", single: 4000, full: 8000, payout: 4000 },
  { id: "cr_as", name: "Assistant Photographer", single: 1200, full: 2000, payout: 1200 },
  { id: "cr_led", name: "LED", single: 10000, full: 15000, payout: 9000 },
  { id: "cr_live", name: "Web Live", single: 5000, full: 5000, payout: 3000 },
  { id: "cr_reel", name: "Reel Shooter", single: 2000, full: 3000, payout: 1500 },
];

export const deliverables: Deliverable[] = [
  {
    id: "d_album", category: "Print", type: "counter",
    text: "You shall receive {count} {album_type} albums containing total {sheets} sheets of {size}, grouped based on {grouping}.",
    fields: [
      { key: "count", label: "No. of albums", default: "2" },
      { key: "album_type", label: "Album type", default: "Luxury" },
      { key: "sheets", label: "Total sheets", default: "80" },
      { key: "size", label: "Size", default: "12×36" },
      { key: "grouping", label: "Grouping", default: "events" },
    ],
  },
  {
    id: "d_frame", category: "Print", type: "counter",
    text: "{count} framed prints of size {size} for your home.",
    fields: [{ key: "count", label: "Frames", default: "2" }, { key: "size", label: "Size", default: "16×24" }],
  },
  { id: "d_teaser", category: "Video", type: "toggle", text: "Teasers for all Cinematic Events." },
  { id: "d_full", category: "Video", type: "toggle", text: "All events full-run 4K quality documentary videos are delivered." },
  { id: "d_lens", category: "Video", type: "toggle", text: "We use different lens & lighting techniques (lens glare effects) to make your portraits more effective and beautiful." },
  { id: "d_sound", category: "Video", type: "toggle", text: "Live sound will be used for BTS teaser purpose only." },
  {
    id: "d_photos", category: "Digital", type: "counter",
    text: "{count}+ colour-corrected photos delivered on Google Drive.",
    fields: [{ key: "count", label: "Photos", default: "800" }],
  },
  { id: "d_insta", category: "Digital", type: "toggle", text: "Pics will be Photoshopped & collaged together for Instagram." },
  { id: "d_invite", category: "Digital", type: "toggle", text: "We will provide digital invitations for major events." },
];

export const presets: Preset[] = [
  { id: "ps_silver", name: "Wedding — Silver", roles: [
    { roleId: "cr_tp", qty: 1, rateType: "full" }, { roleId: "cr_tv", qty: 1, rateType: "full" },
    { roleId: "cr_cp", qty: 1, rateType: "full" }, { roleId: "cr_cv", qty: 1, rateType: "full" },
  ] },
  { id: "ps_gold", name: "Wedding — Gold", roles: [
    { roleId: "cr_tp", qty: 2, rateType: "full" }, { roleId: "cr_tv", qty: 2, rateType: "full" },
    { roleId: "cr_cp", qty: 2, rateType: "full" }, { roleId: "cr_cv", qty: 1, rateType: "full" },
    { roleId: "cr_dr", qty: 1, rateType: "single" },
  ] },
  { id: "ps_baby", name: "Baby shoot basic", roles: [
    { roleId: "cr_tp", qty: 1, rateType: "single" }, { roleId: "cr_cp", qty: 1, rateType: "single" },
  ] },
];

export const members: Member[] = [
  { id: "m_owner", name: "Mythkuki11", phone: "+919876500001", email: "mythkuki11@gmail.com", type: "owner", isCrew: false, isEditor: false, roleLabel: "Photographer", status: "active", crewRoleIds: [], capacity: 1 },
  { id: "m_kavya", name: "Kavya", phone: "+919876500002", email: "kavya@colourcubemedia.in", type: "staff", isCrew: false, isEditor: false, roleLabel: "Telecaller", status: "active", crewRoleIds: [], capacity: 1 },
  { id: "m_karthik", name: "Karthik Raja", phone: "+919876500003", type: "production", isCrew: true, isEditor: false, roleLabel: "Traditional Photographer", status: "active", crewRoleIds: ["cr_tp"], capacity: 1, payoutSingle: 3500, payoutFull: 6000 },
  { id: "m_senthil", name: "Senthil Kumar", phone: "+919876500004", type: "production", isCrew: true, isEditor: false, roleLabel: "Traditional Videographer", status: "active", crewRoleIds: ["cr_tv"], capacity: 1, payoutSingle: 3500, payoutFull: 6000 },
  { id: "m_guhan", name: "Guhan", phone: "+919876500005", type: "production", isCrew: true, isEditor: false, roleLabel: "Candidate Photographer", status: "active", crewRoleIds: ["cr_cp"], capacity: 1, payoutSingle: 7000, payoutFull: 12000, external: true },
  { id: "m_priya", name: "Priya R", phone: "+919876500006", type: "production", isCrew: true, isEditor: true, roleLabel: "Candidate Videographer · Video Editor", status: "active", crewRoleIds: ["cr_cv"], capacity: 2, payoutSingle: 7000, payoutFull: 12000 },
  { id: "m_arun", name: "Arun Prakash", phone: "+919876500007", type: "production", isCrew: true, isEditor: false, roleLabel: "Drone Operator", status: "active", crewRoleIds: ["cr_dr"], capacity: 1, payoutSingle: 5000, payoutFull: 8000, external: true },
  { id: "m_mani", name: "Mani", phone: "+919876500008", type: "production", isCrew: true, isEditor: false, roleLabel: "LED", status: "inactive", crewRoleIds: ["cr_led"], capacity: 1, external: true },
  { id: "m_divya", name: "Divya S", phone: "+919876500009", type: "production", isCrew: false, isEditor: true, roleLabel: "Album Designer · Retoucher", status: "active", crewRoleIds: [], capacity: 15 },
  { id: "m_vijay", name: "Vijay", phone: "+919876500010", type: "production", isCrew: false, isEditor: true, roleLabel: "Video Editor", status: "active", crewRoleIds: [], capacity: 2 },
  { id: "m_ramesh", name: "Ramesh K", phone: "+919876500011", type: "production", isCrew: true, isEditor: false, roleLabel: "Traditional Photographer", status: "active", crewRoleIds: ["cr_tp"], capacity: 1, payoutSingle: 4000, payoutFull: 6500, external: true },
  { id: "m_prabhu", name: "Prabhu M", phone: "+919876500012", type: "production", isCrew: true, isEditor: false, roleLabel: "Traditional Photographer", status: "active", crewRoleIds: ["cr_tp"], capacity: 1, payoutSingle: 3500, payoutFull: 6000 },
  { id: "m_dinesh", name: "Dinesh V", phone: "+919876500013", type: "production", isCrew: true, isEditor: false, roleLabel: "Traditional Videographer", status: "active", crewRoleIds: ["cr_tv"], capacity: 1, payoutSingle: 4000, payoutFull: 6500, external: true },
  { id: "m_naveen", name: "Naveen S", phone: "+919876500014", type: "production", isCrew: true, isEditor: false, roleLabel: "Candidate Photographer", status: "active", crewRoleIds: ["cr_cp"], capacity: 1, payoutSingle: 6500, payoutFull: 11000 },
];

const L = (roleId: string, qty: number, rateType: "single" | "full", id: string): CrewLine => {
  const r = crewRoles.find((x) => x.id === roleId)!;
  return { id, roleId, qty, rateType, rate: rateType === "full" ? r.full : r.single };
};

const defaultDeliverables = (): ProposalDeliverable[] =>
  deliverables.map((d) => ({
    deliverableId: d.id,
    enabled: ["d_album", "d_photos", "d_teaser", "d_full", "d_insta"].includes(d.id),
    values: Object.fromEntries((d.fields ?? []).map((f) => [f.key, f.default])),
  }));

const TERMS = "30% advance to block the date. 40% on the first event day. Balance before final delivery. Albums printed after design approval. Raw files are not shared.";

const baseProposal = (o: Partial<Proposal> & Pick<Proposal, "id" | "number" | "clientName" | "events" | "status" | "createdAt">): Proposal => ({
  token: `tk_${o.id}_9f3a7c21e4b8`,
  markupPct: 20,
  discount: 0,
  totalOverride: null,
  gstPct: 18,
  advancePct: 30,
  expiryDays: 14,
  terms: TERMS,
  deliverables: defaultDeliverables(),
  version: 1,
  advance: { amount: 0, status: "pending" },
  ...o,
});
const A = (amount: number, status: "paid" | "pending", extra: Partial<import("./types").Advance> = {}) => ({ amount, status, ...extra });

const pr1Events: ProposalEvent[] = [
  { id: "pe1", name: "Nalangu", date: "2026-11-14", venue: "Sri Mahal, Erode", crew: [L("cr_tp", 1, "single", "c1"), L("cr_tv", 1, "single", "c2"), L("cr_cp", 1, "single", "c3")] },
  { id: "pe2", name: "Muhurtham", date: "2026-11-15", venue: "Kongu Kalyana Mandapam, Erode", crew: [L("cr_tp", 1, "full", "c4"), L("cr_tv", 1, "full", "c5"), L("cr_cp", 1, "full", "c6"), L("cr_cv", 1, "full", "c7"), L("cr_dr", 1, "single", "c8")] },
  { id: "pe3", name: "Grand Reception", date: "2026-11-15", venue: "Kongu Kalyana Mandapam, Erode", crew: [L("cr_tp", 1, "single", "c9"), L("cr_tv", 1, "single", "c10"), L("cr_cp", 1, "single", "c11"), L("cr_led", 1, "single", "c12")] },
  { id: "pe4", name: "Post-wedding", date: "2026-11-16", venue: "Bhavani Kooduthurai", crew: [L("cr_cp", 1, "single", "c13"), L("cr_cv", 1, "single", "c14")] },
];
const pr2Events: ProposalEvent[] = [
  { id: "pe5", name: "Reception", date: "2026-10-11", venue: "Sakthi Mahal, Salem", crew: [L("cr_tp", 1, "single", "c15"), L("cr_tv", 1, "single", "c16"), L("cr_cp", 1, "single", "c17")] },
  { id: "pe6", name: "Muhurtham", date: "2026-10-12", venue: "Sakthi Mahal, Salem", crew: [L("cr_tp", 1, "full", "c18"), L("cr_tv", 1, "full", "c19"), L("cr_cp", 1, "full", "c20"), L("cr_cv", 1, "full", "c21")] },
];
const pr3Events: ProposalEvent[] = [
  { id: "pe7", name: "First Birthday", date: "2026-09-20", venue: "Hotel Rathna Residency, Erode", crew: [L("cr_tp", 1, "single", "c22"), L("cr_cp", 1, "single", "c23")] },
];
const pr4Events: ProposalEvent[] = [
  { id: "pe8", name: "Annual Day 2026", date: "2026-10-24", venue: "Ramesh Textiles Campus, Tiruppur", crew: [L("cr_tp", 1, "full", "c24"), L("cr_tv", 1, "full", "c25"), L("cr_cp", 1, "single", "c26")] },
];
const pr5Events: ProposalEvent[] = [
  { id: "pe9", name: "Engagement", date: "2027-01-22", venue: "Hotel Le Meridien, Coimbatore", crew: [L("cr_tp", 1, "single", "c27"), L("cr_cp", 1, "single", "c28")] },
  { id: "pe10", name: "Wedding", date: "2027-01-24", venue: "Codissia Hall, Coimbatore", crew: [L("cr_tp", 2, "full", "c29"), L("cr_tv", 2, "full", "c30"), L("cr_cp", 2, "full", "c31"), L("cr_cv", 1, "full", "c32"), L("cr_dr", 1, "single", "c33")] },
];
const pr6Events: ProposalEvent[] = [
  { id: "pe11", name: "Manjal Neerattu Vizha", date: "2026-12-06", venue: "Gobi Arts Hall, Gobichettipalayam", crew: [L("cr_tp", 1, "full", "c34"), L("cr_tv", 1, "full", "c35"), L("cr_cp", 1, "single", "c36")] },
];
const pr7Events: ProposalEvent[] = [
  { id: "pe12", name: "Pre-wedding Shoot", date: "2026-12-12", venue: "Ooty Botanical Garden", crew: [L("cr_cp", 1, "full", "c37"), L("cr_cv", 1, "full", "c38"), L("cr_dr", 1, "single", "c39")] },
];

const prGrand = (id: string) => {
  const ev: Record<string, ProposalEvent[]> = { pr1: pr1Events, pr2: pr2Events, pr3: pr3Events, pr4: pr4Events };
  return price(baseProposal({ id, number: "", clientName: "", events: ev[id], status: "draft", createdAt: "", ...(id === "pr3" ? { markupPct: 15 } : {}) })).grandTotal;
};

const priyaEvents: ProposalEvent[] = [
  { id: "pe_pr1", name: "Sangeet & Cocktail Evening", date: "2026-11-04", venue: "The Grand Ballroom, Mumbai", crew: [L("cr_tp", 1, "single", "cp1"), L("cr_cp", 1, "single", "cp2")] },
  { id: "pe_pr2", name: "Haldi & Mehendi", date: "2026-11-05", venue: "The Courtyard", crew: [L("cr_tp", 1, "single", "cp3")] },
  { id: "pe_pr3", name: "Wedding & Reception", date: "2026-11-06", venue: "The Grand Ballroom", crew: [L("cr_tp", 1, "full", "cp4"), L("cr_tv", 1, "full", "cp5")] },
];

export const allProposalsList: Proposal[] = [];
export const proposals: Proposal[] = [];

export const leads: Lead[] = []; // real leads come from the connected Google Sheet

export const projects: Project[] = [
  {
    id: "p_bkg1",
    number: "BKG-2026-0001",
    title: "Untitled event",
    leadId: "l_gs1",
    clientName: "Karthik & Revathi",
    clientPhone: "+919842110011",
    clientEmail: "karthik.revathi@gmail.com",
    occasion: "Wedding",
    address: "Sriariyan Mahal, Perundurai Road, Erode",
    stage: "booked",
    state: "active",
    budget: 0,
    finalDue: "after_editing",
    expectedDelivery: "2026-10-31",
    events: [
      {
        id: "ev_bkg1_d1",
        name: "Day 1",
        date: "2026-10-23",
        dayType: "full",
        venue: "Sriariyan Mahal, Erode",
        functions: [
          { id: "fn_1", name: "Muhurtham", start: "06:00", end: "10:30" },
          { id: "fn_2", name: "Reception", start: "18:30", end: "22:00" },
        ],
        coverage: [
          { id: "cov_1", roleId: "cr_tp", custom: "Traditional Photography", dayType: "full", price: 10000, qty: 1 },
          { id: "cov_2", roleId: "cr_tv", custom: "Traditional Video", dayType: "full", price: 10000, qty: 1 },
          { id: "cov_3", roleId: "cr_cp", custom: "Candid Photography", dayType: "full", price: 20000, qty: 2 },
        ],
        slots: [
          { id: "sl_1", roleId: "cr_tp", customRole: "Traditional Photography", memberId: "m_karthik", status: "accepted", payout: 6000, advance: 0, dayType: "full" },
          { id: "sl_2", roleId: "cr_tv", customRole: "Traditional Video", memberId: "m_senthil", status: "accepted", payout: 6000, advance: 0, dayType: "full" },
          { id: "sl_3", roleId: "cr_cp", customRole: "Candid Photography", memberId: "m_guhan", status: "accepted", payout: 12000, advance: 0, dayType: "full" },
          { id: "sl_4", roleId: "cr_cp", customRole: "Candid Photography", status: "empty", payout: 12000, advance: 0, dayType: "full" },
        ],
      },
    ],
    schedule: [
      { id: "sr_1", label: "Booking Advance", pct: 50, trigger: "booking", amount: 0, due: "2026-10-21", status: "due" },
      { id: "sr_2", label: "Second Payment", pct: 30, trigger: "before_event", days: 15, amount: 0, due: "2026-10-23", status: "due" },
      { id: "sr_3", label: "Final Payment", pct: 20, trigger: "delivery", amount: 0, due: "2026-10-31", status: "due" },
    ],
    steps: [],
    equipment: [],
    contract: { status: "signed", link: "" },
    changes: [],
    deliverables: [
      { id: "pd_1", name: "Full Film", kind: "video", units: 1, unitLabel: "Film", due: "2026-10-31", status: "in_progress", mode: "Digital Link" },
      { id: "pd_2", name: "Instagram Reels", kind: "highlight", units: 1, unitLabel: "Reel", status: "pending", mode: "Digital Link" },
    ],
    physical: [],
    clientNotes: [
      {
        id: "cn_1",
        kind: "request",
        text: "Shoot the grandmother's blessing first & capture stage decor before crowd enters.",
        category: "Venue & Access",
        scope: "Whole event",
        important: false,
        includeInPdf: true,
        covered: true,
        createdAt: "2026-10-31T09:00:00+05:30",
      },
    ],
  },
];
export const payments: Payment[] = [];
export const handovers: Handover[] = [];
export const tasks: Task[] = [
  {
    id: "t_bkg1_1",
    projectId: "p_bkg1",
    deliverableId: "pd_1",
    title: "Full Film",
    kind: "video",
    editorId: "m_guhan",
    status: "editing",
    due: "2026-10-31",
    unitsTotal: 1,
    unitLabel: "Film",
    unitsDone: [],
    approvedUnits: [],
    version: 1,
    payout: 0,
  },
  {
    id: "t_bkg1_2",
    projectId: "p_bkg1",
    deliverableId: "pd_2",
    title: "Instagram Reels",
    kind: "highlight",
    status: "to_edit",
    unitsTotal: 1,
    unitLabel: "Reel",
    unitsDone: [],
    approvedUnits: [],
    version: 1,
    payout: 0,
  },
];
export const proofComments: ProofComment[] = [];
export const expenses: Expense[] = [];
export const blocks: CalendarBlock[] = [];
export const activities: Activity[] = [];
export const notifications: AppNotification[] = [];
export const messages: MessageLog[] = [];

export const inquiryPages: InquiryPage[] = [
  { id: "ip1", title: "Wedding Photography — Erode", slug: "wedding-erode", eventType: "Wedding", published: true, views: 412, leads: 9, headline: "Your wedding, told beautifully.", intro: "Traditional + candid coverage for Kongu weddings across Erode, Tiruppur and Salem. Tell us your dates and we'll send a proposal within a day.", thankYou: "Thank you! Our team will call you within 24 hours." },
  { id: "ip2", title: "Baby & Birthday Shoots", slug: "baby-birthday", eventType: "Birthday", published: true, views: 128, leads: 3, headline: "Little moments, big memories.", intro: "Birthday, baby shower and newborn shoots at home or venue.", thankYou: "Thanks! We'll WhatsApp you shortly." },
];

export const templates: Template[] = [
  { id: "tp1", kind: "proposal", name: "Wedding Gold — 3 events", body: "Events: Nalangu, Muhurtham, Reception · Preset: Wedding — Gold · Album + teaser + full video" },
  { id: "tp2", kind: "whatsapp", name: "Send proposal", body: "Hi {client_name}, here is your proposal from {studio_name} for {event_name} on {event_date}: {proposal_link}" },
  { id: "tp3", kind: "whatsapp", name: "Payment reminder", body: "Hi {client_name}, a gentle reminder that ₹{amount_due} is due for your booking with {studio_name}. Pay here: {pay_link}" },
  { id: "tp4", kind: "whatsapp", name: "Lead follow-up", body: "Vanakkam {client_name}! Thanks for contacting {studio_name}. Are your dates for {event_name} confirmed? We'd love to share packages." },
  { id: "tp5", kind: "whatsapp", name: "Final delivery", body: "Hi {client_name}, your final photos & videos are ready! Download: {drive_link}. Thank you for choosing {studio_name} 🙏" },
  { id: "tp6", kind: "email", name: "Proposal email", body: "Dear {client_name},\n\nPlease find your proposal for {event_name}: {proposal_link}\n\nWarm regards,\n{studio_name}" },
];

export const reminderRules: ReminderRule[] = [
  { offset: 5, enabled: false, time: "10:00" },
  { offset: 4, enabled: false, time: "10:00" },
  { offset: 3, enabled: true, time: "10:00" },
  { offset: 2, enabled: true, time: "10:00" },
  { offset: 1, enabled: true, time: "19:00" },
  { offset: 0, enabled: true, time: "05:30" },
];

export const sheetSources: SheetSource[] = [
  {
    id: "ss1",
    name: "Google Sheet Leads",
    url: "https://docs.google.com/spreadsheets/d/1GMGJfZPgrgIBH6jK9yB4_roHwYzJFDuxCThgoLMYXtQ/edit?usp=sharing",
    sheetTab: "Sheet1",
    mapping: {
      full_name: "full_name",
      phone_number: "phone_number",
      email: "email",
      city: "city",
      whatsapp_number: "whatsapp_number",
      service_occasion: "service_occasion",
      event_date: "event_date",
      created_time: "created_time",
      campaign_name: "campaign_name",
      campaign_start_date: "campaign_start_date",
      campaign_end_date: "campaign_end_date",
      platform: "platform",
    },
    fields: [
      { id: "f1", key: "full_name", label: "Customer Name", required: true, sheetCol: "full_name", helper: "Customer full name", defaultCol: "full_name" },
      { id: "f2", key: "phone_number", label: "Customer Phone", required: true, sheetCol: "phone_number", helper: "Customer phone number", defaultCol: "phone_number" },
      { id: "f3", key: "email", label: "Customer Email", required: true, sheetCol: "email", helper: "Customer email", defaultCol: "email" },
      { id: "f4", key: "city", label: "Customer Location", required: true, sheetCol: "city", helper: "City or town location", defaultCol: "city" },
      { id: "f5", key: "whatsapp_number", label: "WhatsApp Number", required: true, sheetCol: "whatsapp_number", helper: "WhatsApp contact number", defaultCol: "whatsapp_number" },
      { id: "f6", key: "service_occasion", label: "Service / Occasion", required: true, sheetCol: "service_occasion", helper: "Wedding, Birthday, Engagement, etc.", defaultCol: "service_occasion" },
      { id: "f7", key: "event_date", label: "Event Date", required: true, sheetCol: "event_date", helper: "Customer's event date", defaultCol: "event_date" },
      { id: "f8", key: "created_time", label: "Lead Date & Time", required: true, sheetCol: "created_time", helper: "Lead creation date and time", defaultCol: "created_time" },
      { id: "f9", key: "campaign_name", label: "Campaign Name", required: true, sheetCol: "campaign_name", helper: "Campaign name or ad campaign", defaultCol: "campaign_name" },
      { id: "f10", key: "campaign_start_date", label: "Campaign Start Date", required: true, sheetCol: "campaign_start_date", helper: "Campaign start date", defaultCol: "campaign_start_date" },
      { id: "f11", key: "campaign_end_date", label: "Campaign End Date", required: true, sheetCol: "campaign_end_date", helper: "Campaign end date", defaultCol: "campaign_end_date" },
      { id: "f12", key: "platform", label: "Platform", required: true, sheetCol: "platform", helper: "Facebook, Instagram, Google, etc.", defaultCol: "platform" },
    ],
    lastSync: "2026-10-30T10:00:00+05:30",
    status: "ok",
    leadsImported: 0,
  },
];

export const brand: Brand = {
  id: "br1", name: "Hari Photograpgy", slug: "hari-photograpgy", primary: "#1C0D06", accent: "#C48A5A",
  phone: "+919876500001", email: "studio@hariphotography.in", instagram: "https://instagram.com/hariphotography", youtube: "https://youtube.com/@hariphotography", website: "https://hariphotography.in",
};

export const business: Business = {
  phone: "+919876500001", email: "studio@hariphotography.in", address: "12, Perundurai Road, Erode, Tamil Nadu 638011", state: "Tamil Nadu",
  gstin: "33ABCDE1234F1Z5", advancePct: 30, gstPct: 18, expiryDays: 14, markupPct: 20, upi: "hariphoto@okhdfc", bank: "HDFC Bank · A/c ending 4417 · IFSC HDFC0001234",
  instagram: "https://instagram.com/hariphotography", website: "https://hariphotography.in",
  autoComplete: true, footageHandoffTime: "09:00",
};

export const plans: Plan[] = [
  { id: "studio", name: "Studio", monthly: 1000, seats: 5, brands: 1, pages: 1, gates: [], features: ["5 users", "Leads, Proposal, Advance, Projects", "Calendar, team assign, editor allocation", "WhatsApp reminders — one-tap manual", "1 inquiry page", "1 Crew Upload Attempt per shoot"] },
  { id: "pro", name: "Pro", monthly: 2000, seats: 10, brands: 1, pages: 3, popular: true, gates: ["wa_auto", "client_review", "sheet_sync", "finance"], features: ["10 users", "Everything in Studio", "Automatic WhatsApp reminders", "Client review page", "Google Sheet lead sync", "Finance & reports", "3 inquiry pages", "1 Crew Upload Attempt per shoot"] },
  { id: "business", name: "Business", monthly: 4000, seats: "Unlimited", brands: "Unlimited", pages: "Unlimited", gates: ["wa_auto", "client_review", "sheet_sync", "finance", "multi_brand"], features: ["Unlimited users", "Everything in Pro", "3-Time Crew Upload Option (Session 01, 02, 03)", "Multiple brands", "Unlimited inquiry pages", "Priority support"] },
];
/** Trial = Pro features for 14 days after sign-up. */
export const TRIAL_GATES: Plan["gates"] = ["wa_auto", "client_review", "sheet_sync", "finance"];

export const subscription: import("./types").Subscription = { planId: "business", started: "2026-10-21", ends: "2027-11-03", storageUsedMb: 0, storageLimitMb: 204800 };
export const planPurchases: import("./types").PlanPurchase[] = [];

export const expenseCategories = ["Post-production", "Album & print", "Frames / calendars / storage media", "Travel", "Food", "Stay", "Equipment rent", "Printing", "Album", "Courier", "Misc"];
export const overheadCategories = ["Office rent", "Salaries", "Electricity", "Internet", "Software", "Equipment EMI", "Maintenance", "Digital marketing", "Other marketing", "Misc"];
export const leadSources = ["Instagram", "Facebook", "Google", "Website", "Referral", "Inquiry page", "Google Sheet", "Walk-in", "Wedding planner", "Repeat client", "Other"];
export const budgetLabels: Record<string, string> = { under_50k: "Under ₹50K", "50k_1l": "₹50K – ₹1L", "1l_2l": "₹1L – ₹2L", "2l_plus": "₹2L+", flexible: "Flexible" };
