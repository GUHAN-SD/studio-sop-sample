// Default catalogues copied into every new studio at sign-up, plus the platform plans.
import type { CrewRole, Deliverable, EventType, Plan, Preset, Brand, Business, ReminderRule } from "./types.js";

export const eventTypes: EventType[] = [
  { id: "et_wed", name: "Wedding", icon: "Heart" },
  { id: "et_pre", name: "Pre-wedding", icon: "Sparkles" },
  { id: "et_bday", name: "Birthday", icon: "Cake" },
  { id: "et_baby", name: "Baby Shower / Maternity", icon: "Baby" },
  { id: "et_pub", name: "Puberty Ceremony", icon: "Gift" },
  { id: "et_corp", name: "Corporate Event", icon: "Briefcase" },
  { id: "et_prod", name: "Product Photography", icon: "Package" },
  { id: "et_event", name: "Events", icon: "Star" },
];

export const crewRoles: CrewRole[] = [
  { id: "cr_tp", name: "Traditional Photographer", single: 5000, full: 10000, payout: 6000 },
  { id: "cr_tv", name: "Traditional Videographer", single: 5000, full: 10000, payout: 6000 },
  { id: "cr_cp", name: "Candid Photographer", single: 10000, full: 20000, payout: 12000 },
  { id: "cr_cv", name: "Candid Videographer", single: 10000, full: 20000, payout: 12000 },
  { id: "cr_dr", name: "Drone Operator", single: 10000, full: 15000, payout: 8000 },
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

export const plans: Plan[] = [
  { id: "studio", name: "Studio", monthly: 1000, seats: 5, brands: 1, pages: 1, gates: [], features: ["5 users", "Leads, Proposal, Advance, Projects", "Calendar, team assign, editor allocation", "WhatsApp reminders — one-tap manual", "1 inquiry page", "1 Crew Upload Attempt per shoot"] },
  { id: "pro", name: "Pro", monthly: 2000, seats: 10, brands: 1, pages: 3, popular: true, gates: ["wa_auto", "client_review", "sheet_sync", "finance"], features: ["10 users", "Everything in Studio", "Automatic WhatsApp reminders", "Client review page", "Google Sheet lead sync", "Finance & reports", "3 inquiry pages", "1 Crew Upload Attempt per shoot"] },
  { id: "business", name: "Business", monthly: 4000, seats: "Unlimited", brands: "Unlimited", pages: "Unlimited", gates: ["wa_auto", "client_review", "sheet_sync", "finance", "multi_brand"], features: ["Unlimited users", "Everything in Pro", "3-Time Crew Upload Option (Session 01, 02, 03)", "Multiple brands", "Unlimited inquiry pages", "Priority support"] },
];
/** Trial = Pro features for the trial period after sign-up. */
export const TRIAL_GATES: Plan["gates"] = ["wa_auto", "client_review", "sheet_sync", "finance"];

export const DEFAULT_RULES: ReminderRule[] = [
  { offset: 5, enabled: false, time: "10:00" },
  { offset: 4, enabled: false, time: "10:00" },
  { offset: 3, enabled: true, time: "10:00" },
  { offset: 2, enabled: true, time: "10:00" },
  { offset: 1, enabled: true, time: "19:00" },
  { offset: 0, enabled: true, time: "05:30" },
];

export const defaultBrand = (id: string, name: string, slug: string, phone: string, email: string): Brand =>
  ({ id, name, slug, primary: "#0066F5", accent: "#EA781E", phone, email });

export const defaultBusiness = (phone: string, email: string): Business => ({
  phone, email, address: "", state: "Tamil Nadu", gstin: "", advancePct: 30, gstPct: 18, expiryDays: 14, markupPct: 20, upi: "", bank: "",
  autoComplete: true, footageHandoffTime: "09:00",
});

export const defaultTemplates = [
  { id: "tp_proposal", kind: "proposal" as const, name: "Proposal message", body: "Hi {name}, here is your proposal from {studio}: {link}" },
  { id: "tp_advance", kind: "whatsapp" as const, name: "Advance reminder", body: "Hi {name}, a gentle reminder to pay the advance of {amount} to confirm your booking with {studio}. UPI: {upi}" },
];
