// Shared domain types. Backend (Drizzle schema) should mirror these names.
// Money is stored in whole rupees in this mock frontend; the backend stores paise.

export type ID = string;
export type ISODate = string; // yyyy-mm-dd

/** v3: the owner calls from their own phone and only picks one of these after the call. */
export type LeadStatus = "new" | "not_attended" | "contacted" | "lost" | "proposal";
export type LeadDetailStatus =
  | "New"
  | "Contacted"
  | "Quoted"
  | "In Discussion"
  | "Booking Confirmed"
  | "Completed"
  | "Lost"
  | "Cancelled";
export type LeadPriority = "hot" | "warm" | "cold";
export type BudgetRange = "under_50k" | "50k_1l" | "1l_2l" | "2l_plus" | "flexible";

export interface LeadEvent { id: ID; name: string; date?: ISODate; endDate?: ISODate; venue?: string }

export interface CallLog { id: ID; at: string; outcome: "answered" | "not_reachable" | "call_back"; note: string; by?: string }
export const REJECT_REASONS = ["Budget", "Date not available", "Chose another studio", "No response", "Event cancelled", "Other"] as const;

export interface LeadFollowUp {
  id: ID;
  type: "Call" | "WhatsApp" | "Meeting" | "Quotation" | "Other";
  date: ISODate; // yyyy-mm-dd
  time?: string; // e.g. "11:00 AM"
  noSpecificTime?: boolean;
  note?: string;
  done?: boolean;
  doneAt?: string;
  createdAt: string;
}

export interface LeadTimelineItem {
  id: ID;
  type: "created" | "status" | "followup" | "call" | "note" | "quotation" | "booking";
  title: string;
  subtitle?: string;
  at: string;
  by?: string;
}

export interface Lead {
  id: ID;
  name: string;
  phone: string;
  email?: string;
  occasion: string;
  eventName?: string;
  eventStartDate?: ISODate;
  eventEndDate?: ISODate;
  venue?: string;
  guests?: string;
  budgetAmount?: string;
  services?: string;
  priority?: LeadPriority;
  detailStatus?: LeadDetailStatus;
  lastContactedAt?: string;
  followUps?: LeadFollowUp[];
  timeline?: LeadTimelineItem[];
  budget: BudgetRange;
  source: string;
  campaign?: string; // e.g. "Campaign 1", "Campaign 2", "Campaign 3"
  notes?: string;
  events: LeadEvent[];
  status: LeadStatus;
  createdAt: string;
  followUpAt?: ISODate;
  telecallerId?: ID;
  lostReason?: string;
  address?: string;
  lostAt?: string;
  prevStatus?: LeadStatus; // restored to this from the Lost list
  enquiries?: { id: ID; at: string; source: string; campaign?: string; occasion?: string; notes?: string }[]; // repeat enquiries on the same phone (e.g. from a new campaign)
  alternatePhone?: string;
  city?: string;
  callLog?: CallLog[];
  reengageOn?: ISODate;     // optional "re-engage on" date for a rejected lead
  referredByType?: "client" | "team" | "partner" | "other";
  referredByLeadId?: ID;    // when referred by an existing client: link to their lead record
  sheetTab?: string;       // Google Sheet tab the lead was fetched from (Sheet1, Sheet2…)
  referredBy?: string;     // when source is "Referral": the team member who referred, or "Others"
  funnel?: LeadFunnel;     // Funnel module (Leads → Awareness → Interested → Booking); absent = still in Funnel "Leads"
  customFields?: Record<string, string>;
  whatsappNumber?: string;
  campaignStartDate?: string;
  campaignEndDate?: string;
  platform?: string;
}

export type FunnelStage = "leads" | "awareness" | "interested" | "booking";
export type FunnelStatus = "new" | "attended" | "not_attended" | "contacted" | "asked_quote" | "not_asked" | "waiting" | "not_interested" | "booked" | "not_booked" | "complete";
export interface FunnelQuotation {
  status: "sent" | "not_sent";
  amount?: number;
  fileName?: string;
  fileUrl?: string;      // uploaded quotation (stored as a data URL in the demo store)
  requestedAt?: string;
  sentAt?: string;
  validUntil?: ISODate;
}
export interface LeadFunnel {
  stage: FunnelStage;
  status?: FunnelStatus;
  quotation?: FunnelQuotation;
  advance?: {
    amount: number;
    status: "paid" | "pending";
    mode?: string;
    date?: ISODate;
    reference?: string;
    trigger?: "booking" | "before_event" | "after_event" | "delivery";
    days?: number;
  };
  updatedAt?: string;
}

export type RateType = "single" | "full";

export interface EventProductionRole {
  roleId: ID;
  qty: number;
  rateType: RateType;
  enabled?: boolean;
}

export interface EventType {
  id: ID;
  name: string;
  icon: string;
  production?: EventProductionRole[];
}
export interface CrewRole { id: ID; name: string; single: number; full: number; payout: number }

export interface DeliverableField { key: string; label: string; default: string }
export interface Deliverable {
  id: ID;
  category: "Print" | "Video" | "Digital";
  type: "toggle" | "counter";
  text: string; // counter text uses {key} placeholders
  fields?: DeliverableField[];
}

export interface PresetRole { roleId: ID; qty: number; rateType: RateType }
export interface Preset { id: ID; name: string; roles: PresetRole[] }

export interface CrewLine { id: ID; roleId: ID; qty: number; rateType: RateType; rate: number }
export interface ProposalEvent { id: ID; name: string; date?: ISODate; startTime?: string; endTime?: string; venue?: string; crew: CrewLine[] }
export interface ProposalDeliverable { deliverableId: ID; enabled: boolean; values: Record<string, string> }

export type ProposalStatus = "draft" | "sent" | "booked" | "expired";

/** Advance lives on the proposal (amount depends on its price) and is copied to the project on booking. */
export interface Advance {
  amount: number;
  status: "paid" | "pending";
  expectedDate?: ISODate; // when pending: date the client promised
  paidDate?: ISODate;
  mode?: string; // UPI, Cash, Bank transfer, Online link
  reference?: string;
}

export interface Proposal {
  id: ID;
  number: string;
  token: string;
  leadId?: ID;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  inquiryPageId?: ID;
  notes?: string;
  events: ProposalEvent[];
  markupPct: number;
  discount: number;
  totalOverride: number | null;
  gstPct: number;
  advancePct: number;
  expiryDays: number;
  terms: string;
  deliverables: ProposalDeliverable[];
  status: ProposalStatus;
  createdAt: string;
  sentAt?: string;
  acceptedName?: string;
  acceptedAt?: string;
  changeRequest?: string;
  version: number;
  projectId?: ID;
  validUntil?: ISODate; // last date the quoted price is good for
  viewedAt?: string;    // first time the client opened the link (admin is notified, Ch 15)
  discountReason?: string;
  /** What the 7-step builder had chosen, so the quotation can be opened and edited again exactly as it was made. */
  builder?: { picked: Record<string, unknown>; separateCrew: Record<string, boolean>; basePrice: number; advanceAmt: number; ms: Milestone[]; occasion: string; address: string;
    /** 4-step builder (Event Days & Coverage, Deliverables & Extras, Pricing & Terms): everything needed to reopen the quotation exactly as it was. */
    v2?: { events: ProjectEvent[]; extras: { id: string; label: string; amount: number }[]; customDl: { id: string; name: string; price: number; qty: number }[]; priceOv: Record<string, number>; gstMode: "none" | "excl" | "incl"; bufferOn: boolean; bufferPct: number; discountOn: boolean; discountAmt: number; terms?: { id: string; title: string; content: string }[] } };
  priceFrozenAt?: string; // set when sent: selling + cost price of every line are frozen (Ch 4.2)
  advance: Advance;
  bookedAt?: string;
  lostAt?: string; // client said no after the proposal — shown in Sales › Lost
  lostReason?: string;
}

export type MemberType = "owner" | "admin" | "staff" | "production";
/** Spec Ch 2: every person who logs in has exactly ONE access role (skills are separate and can be many). */
export type AccessRole = "owner" | "admin" | "lead_manager" | "crew" | "post" | "freelancer";
export type Department = "production" | "post" | "sales" | "admin";
/** One dated version of a member's rate card; the rate valid on the shoot date is used (Ch 6.2). */
export interface RateEntry { effective: ISODate; half?: number; full?: number; pkg2?: number; salary?: number; postAmount?: number; postMode?: "unit" | "day" }
export interface Member {
  id: ID;
  name: string;
  phone: string;
  email?: string;
  type: MemberType;
  isCrew: boolean;
  isEditor: boolean;
  roleLabel: string;
  status: "active" | "invited" | "inactive" | "on_leave";
  address?: string;
  aadhaarLast4?: string;
  aadhaarCopy?: string;      // masked copy (data URL) — Owner/Admin only
  departments?: Department[];
  bankUpi?: string;          // Owner/Admin only
  leaveFrom?: ISODate;
  leaveTo?: ISODate;
  salary?: number;           // in-house monthly salary
  payoutPackage2?: number;   // freelancer 2-day package
  postAmount?: number;       // freelancer post-production rate
  postMode?: "unit" | "day";
  rateHistory?: RateEntry[];
  crewRoleIds: ID[];
  capacity: number; // units per day for editors, 1 shoot per day for crew
  payoutSingle?: number;
  payoutFull?: number;
  external?: boolean;
  lang?: "ta" | "en" | "both"; // language of WhatsApp reminders for this member
  accessRole?: AccessRole; // absent on old data → worked out from type / skills (see accessRoleOf)
}

export type SlotStatus = "empty" | "tentative" | "accepted" | "declined";
export type CrewShootStage = "confirmed" | "ready" | "on_shoot" | "shoot_done";
/** Ch 8: what happened to this person's reminders for this shoot. */
export interface SlotReminder {
  sentAt?: string;       // first reminder (T-5) sent
  followUpAt?: string;   // polite follow-up sent
  confirmedAt?: string;  // replied OK
  readyAt?: string;      // replied Ready (T-2)
  calledAt?: string;     // admin T-1 call done
  checklist?: Record<string, boolean>;
}
export interface CrewSlot {
  id: ID;
  roleId: ID;
  memberId?: ID;
  status: SlotStatus;
  payout: number;
  advance: number;
  paid?: boolean;
  rem?: SlotReminder;
  customRole?: string;
  dayType?: "half" | "full";
  isExtra?: boolean;
  crewStage?: CrewShootStage;
}

/** One function inside an event day (e.g. Muhurtham 06:00 to 09:00). */
export interface EventFn { id: ID; name: string; start?: string; end?: string }
/** One priced coverage line of an event day: role x day type x price x qty. */
export interface CoverageLine { id: ID; roleId?: ID; custom?: string; dayType: "half" | "full"; price: number; qty: number }

export interface ProjectEvent {
  id: ID;
  name: string;
  date: ISODate;
  functions?: EventFn[];
  coverage?: CoverageLine[];
  callTime?: string;
  venue?: string;
  addOns?: string[];
  slots: CrewSlot[];
  crewHeadId?: ID;
  cashFunding?: number;
  endTime?: string;
  cancelled?: boolean;
  mapUrl?: string;
  crewNote?: string;
  dayType?: "half" | "full";
  sde?: boolean; // same-day delivery: needs a spot editor + live editor and an SDE video due the same day
}

export type ProjectStage = "booked" | "in_progress" | "post" | "ready_for_print" | "delivered" | "closed" | "cancelled";
/** Which list the project shows in. */
export type ProjectState = "active" | "completed" | "archived";
/** When the balance is asked for. */
export type FinalDue = "shoot_day" | "after_shoot" | "after_editing";

export interface ScheduleRow { id: ID; label: string; amount: number; due: ISODate; status: "due" | "paid" | "overdue"; pct?: number; unlocks?: string; notifiedOn?: ISODate;
  /** When this split falls due, carried from the quotation's payment split so the Payments tab can show it in words. */
  trigger?: "booking" | "before_event" | "after_event" | "delivery"; days?: number }
/** One payment split: when it falls due is set by its trigger (at booking, before / after the event, on delivery) and days. */
export interface Milestone { label: string; pct: number; trigger?: "booking" | "before_event" | "after_event" | "delivery"; days?: number }
export interface Step { id: ID; label: string; date?: ISODate; done: boolean }

export type DeliverableKind = "photo" | "retouch" | "album" | "video" | "highlight" | "frame";
export type DeliverableStatus = "pending" | "in_progress" | "in_review" | "changes" | "approved" | "delivered";
export interface ProjectDeliverable { id: ID; name: string; kind: DeliverableKind; units: number; unitLabel: string; price?: number; mode?: string; due?: string; status?: DeliverableStatus; link?: string; owner?: string; deliveredAt?: string; handedOn?: ISODate; receivedBy?: string; ackPhoto?: string; ackOtp?: string }

export interface Project {
  id: ID;
  number: string;
  proposalId?: ID;
  leadId?: ID;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  occasion?: string;
  address?: string;
  stage: ProjectStage;
  budget: number; // accepted grand total
  events: ProjectEvent[];
  schedule: ScheduleRow[];
  steps: Step[];
  equipment: { id: ID; name: string; qty: number }[];
  contract: { status: "not_started" | "sent" | "signed"; link: string };
  changes: { id: ID; desc: string; delta: number; date: ISODate }[];
  deliverables: ProjectDeliverable[];
  expectedDelivery?: ISODate;
  driveLink?: string;
  released?: boolean;
  customerInvited?: boolean;
  state: ProjectState;
  finalDue: FinalDue;
  advance?: Advance;
  completedAt?: string;
  physical: { id: ID; item: string; status: "pending" | "ready" | "handed" | "couriered" }[];
  deadlinePlan?: DeadlineItem[]; // Ch 10.2 per-project override of the studio plan
  plLocked?: boolean;            // Ch 13.3: P&L locked when Completed; only the owner can reopen
  finalPay?: { sentAt?: string; confirmedAt?: string }; // Ch 13.1 printing gate
  estAlbumPrint?: number;        // Ch 14.1 estimated album & print cost (quotation snapshot)
  /** Client Requests & Notes tab (Tool-only): things the client asked for, and internal-only notes. */
  clientNotes?: ClientNote[];
  title?: string;
  boardStage?: ProjectBoardStage;
  workflowOrder?: string[];
  hiddenTabs?: string[];
  skippedTabs?: string[];
}

export type ProjectBoardStage =
  | "new_project"
  | "team_assign"
  | "data_handover"
  | "editor_assign"
  | "client_review";

export type ClientNoteKind = "request" | "note";
export interface ClientNote {
  id: ID;
  kind: ClientNoteKind;
  text: string;
  category: string;      // e.g. "Venue & Access", "Photo style", "Other"
  scope: string;         // "Whole event" or an event/day name
  important: boolean;
  includeInPdf: boolean;
  covered: boolean;      // ticked off once handled; requests only
  createdAt: string;
  updatedAt?: string;
}

export type HandoverStatus = "pending" | "received" | "verified" | "approved" | "rejected";
export type CategoryReviewStatus = "pending" | "uploaded" | "approved" | "rejected";

export interface HandoverFileItem {
  key: string;
  thumbKey?: string;
  fileName: string;
  type: "photo" | "video" | "screenshot";
  sizeBytes?: number;
  durationSec?: number;
  importedInto?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  status?: "active" | "approved" | "rejected" | "deleted";
  rejectedReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  driveWebUrl?: string;
  batchNumber?: number;
  uploadReason?: string;
  sessionFolderUrl?: string;
}

export interface HandoverUploadSession {
  sessionNumber: number;
  label: string;
  uploadedAt: string;
  uploadedBy: string;
  reason?: string;
  photoCount: number;
  videoCount: number;
  totalBytes: number;
  driveFolderId?: string;
  driveFolderUrl?: string;
}

export interface HandoverScreenshot {
  id: ID;
  key: string;
  fileName: string;
  sizeBytes?: number;
  declaredFiles?: number;
  declaredGb?: number;
  note?: string;
  uploadedAt: string;
  uploadedBy?: string;
  status?: "pending" | "approved" | "rejected";
  rejectedReason?: string;
}

export interface HandoverRejectionEntry {
  id: ID;
  at: string;
  by: string;
  category: "photo" | "video" | "screenshot" | "all" | "file";
  fileKey?: string;
  fileName?: string;
  reason: string;
}

export interface HandoverPermissionRequest {
  id: ID;
  at: string;
  by: string;
  category: "photo" | "video" | "unlock";
  reason: string;
  status: "pending" | "granted" | "dismissed";
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface HandoverAuditEntry {
  id: ID;
  at: string;
  actor: string;
  actorRole: "crew" | "admin" | "system";
  action:
    | "photo_upload"
    | "video_upload"
    | "screenshot_upload"
    | "finish_lock"
    | "admin_unlock"
    | "admin_reset"
    | "grant_attempts"
    | "request_permission"
    | "approve_category"
    | "reject_category"
    | "approve_handover"
    | "reject_handover"
    | "reject_file"
    | "delete_file"
    | "post_production_import";
  category?: "photo" | "video" | "screenshot" | "all";
  detail: string;
  reason?: string;
}

export interface Handover {
  id: ID;
  projectId: ID;
  eventId: ID;
  memberId: ID;
  mode: "drive" | "hard_disk" | "pen_drive" | "card" | "direct";
  link?: string;
  /** mode "direct" only: R2/Drive storage keys of photos the crew uploaded straight from this app. Video stays on Drive. */
  fileKeys?: string[];
  /** mode "direct" only: same uploads as fileKeys, with filename + photo/video known per file, kept for the handover record. */
  files?: HandoverFileItem[];
  photos?: number;
  videos?: number;
  sizeGb?: number;
  tag?: "candid_photo" | "trad_photo" | "candid_video" | "trad_video" | "drone" | "other"; // decides which post-production task the files feed
  declaredFiles?: number;   // crew-entered file count
  declaredGb?: number;      // crew-entered total size
  screenshot?: string;      // folder Properties / Get Info screenshot (data URL)
  screenshotName?: string;
  folderPath?: string;      // auto-created Drive folder path
  receivedAt?: string;      // exact time admin clicked Received (physical) or system counted the upload
  storedAt?: string;        // disk / folder a physical copy was copied to
  status: HandoverStatus;
  submittedAt?: string;
  reason?: string;
  /** mode "direct": link to the member's event folder in the studio's Google Drive (admin only). */
  driveFolderUrl?: string;
  /** mode "direct": false while a batch is still going / some files failed; true when everything chosen was uploaded. */
  uploadComplete?: boolean;
  /** mode "direct": the folder-properties screenshot (stored in Drive, Verification folder) and the numbers the crew typed from it. */
  proofKey?: string;
  proofName?: string;
  proofFiles?: number;
  proofGb?: number;
  mismatch?: boolean;

  // ---- SOP Crew Upload & Admin File Management Fields ----
  photoAttemptsUsed?: number;
  photoMaxAttempts?: number;
  photoStatus?: CategoryReviewStatus;
  photoRejectedReason?: string;
  photoRejectedBy?: string;
  photoRejectedAt?: string;
  photoReuploadGranted?: boolean;

  videoAttemptsUsed?: number;
  videoMaxAttempts?: number;
  videoStatus?: CategoryReviewStatus;
  videoRejectedReason?: string;
  videoRejectedBy?: string;
  videoRejectedAt?: string;
  videoReuploadGranted?: boolean;

  screenshots?: HandoverScreenshot[];
  proofStatus?: CategoryReviewStatus;
  proofRejectedReason?: string;

  /** Set when Admin used "Reset upload" for this member + event. */
  resetAt?: string;
  resetBy?: string;
  locked?: boolean;
  lockedAt?: string;
  lockedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;

  rejectionHistory?: HandoverRejectionEntry[];
  permissionRequests?: HandoverPermissionRequest[];
  auditLog?: HandoverAuditEntry[];
  deadline?: ISODate;
  uploadSessions?: HandoverUploadSession[];
}

/** v3 editor flow: allocated before the shoot (upcoming) → footage reaches editor next day (to_edit) → editing → ready → (changes ↺) → done. */
export type TaskStatus = "upcoming" | "to_edit" | "editing" | "ready" | "changes" | "done";
export interface Task {
  id: ID;
  projectId: ID;
  /** What the studio pays the editor for this task (shown and set on the Post Production tab; not wired into the crew-payouts ledger yet). */
  payout?: number;
  deliverableId?: ID;
  title: string;
  kind: DeliverableKind;
  editorId?: ID;
  status: TaskStatus;
  start?: ISODate;
  due?: ISODate;
  unitsTotal: number;
  unitLabel: string;
  unitsDone: number[]; // 1-based unit numbers
  approvedUnits: number[];
  outputLink?: string;
  sourceLink?: string;
  version: number;
  eventId?: ID; // the shoot this deliverable comes from
  footageLinks?: string[];
  reviewToken?: string;
  sentToClientAt?: string;
  clientComment?: string;
  footageAlerted?: boolean;
  dueRemindedOn?: ISODate;
  reviewLog?: { at: string; kind: "sent" | "changes" | "approved"; note?: string }[]; // every round with the client
  // Ch 10–12
  albumTemplateId?: ID;            // design chosen for the album (Ch 10.3)
  templateBy?: "client" | "admin";
  internalNote?: string;           // admin sent it back from internal review
  closedAt?: string;               // Approved → Done on the editing board
  approvedAt?: string;             // when the client approved
  approvedVersion?: number;        // which version they approved
  versions?: TaskVersion[];        // every version sent to the client is kept (Ch 12.1)
  extraRound?: boolean;            // client went past the free correction rounds
  extraRoundAllowed?: { reason: string; at: string };
  /** Public review link only: server says the free rounds are used up and no admin override exists. */
  roundLimitReached?: boolean;
  /** F10: real uploaded album-page images (R2 keys, one per unit/page, index 0 = unit 1). Falls back to the placeholder when absent. */
  unitKeys?: (string | undefined)[];
  /** F11: real uploaded review video (R2 key). outputLink stays as the fallback/external-link field when this is absent. */
  videoKey?: string;
  /** Extra edited videos (part 2, 3 …) when a deliverable has several reels/videos. */
  videoKeys?: string[];
  uploadedAt?: string;   // when the editor last uploaded the edited file
  /** Every client review submission (outcome + round + version); the corrections themselves are proofComments with the same reviewId. */
  reviews?: { id: string; round: number; version: number; outcome: "no_correction" | "correction_required"; at: string; corrections: number; token?: string }[];
  /** Every secure client link created for this deliverable — one per review round; only the newest one is active. */
  reviewLinks?: { token: string; round: number; at: string; version: number }[];
  /** Client review page only: signed URLs of the delivered PDF / videos. */
  pdfUrl?: string;
  videoUrls?: string[];
  /** Editor's finished album as a single PDF. */
  pdfKey?: string;
  /** Admin-controlled media folder access: which folders the assigned editor may download through the CRM (checked at Confirm to assign). */
  mediaAccess?: { photosOriginal?: boolean; clientSelected?: boolean; videosOriginal?: boolean; by?: string; at?: string };
}
export interface TaskVersion { v: number; at: string; link?: string; note?: string; unitKeys?: (string | undefined)[]; videoKey?: string; videoKeys?: string[]; pdfKey?: string }

export interface ProofComment {
  id: ID;
  taskId: ID;
  unit: number;
  x?: number; // percent
  y?: number;
  timestamp?: number; // seconds, for video
  text?: string;
  voiceSeconds?: number;
  audio?: string;       // recorded voice note (data URL in this demo; object storage in production)
  transcript?: string;  // typed / dictated text of the voice note
  version?: number;     // which version of the deliverable this comment is about
  frame?: number;       // video review: frame number (extra reference — the timestamp is the navigation key)
  videoNo?: number;     // video review: which video of the deliverable (1-based; 0 = whole deliverable)
  reviewId?: string;    // the client review submission this correction belongs to
  status?: "pending" | "in_progress" | "completed";
  resolved: boolean;
  createdAt: string;
}

export type ExpenseStatus = "submitted" | "approved" | "settled";
export interface Expense {
  id: ID;
  projectId: ID | null; // null = studio overhead
  eventId?: ID;
  category: string;
  amount: number;
  memberId?: ID;
  note?: string;
  status: ExpenseStatus;
  date: ISODate;
  recurring?: boolean;
  recurringOf?: ID; // auto-created monthly copy of a recurring overhead (Ch 14.2)
  receipt?: string;     // Ch 17 Expense.receipt (data URL in this demo)
  receiptName?: string;
}

/** Ch 18: money is never hard-deleted; a removed payment is kept here with who/when/why. */
export interface VoidedPayment extends Payment { voidedAt: string; voidedBy: string; voidReason: string }

export type PaymentType = "advance" | "partial" | "final" | "refund";
export interface Payment { id: ID; projectId: ID; type: PaymentType; amount: number; method: string; date: ISODate; reference?: string; notes?: string; proof?: string; proofName?: string; receivedBy?: string }

export interface CalendarBlock { id: ID; type: "personal" | "blocked" | "external" | "travel"; title: string; start: ISODate; end: ISODate; memberId?: ID; notes?: string }

export interface ActivityChange { field: string; from: string; to: string }
export interface Activity { id: ID; entity: string; action: string; description: string; actor: string; at: string; href?: string; related?: string; changes?: ActivityChange[] }
export interface AppNotification { id: ID; text: string; at: string; read: boolean; href?: string }
export interface MessageLog { id: ID; projectId?: ID; to: string; toName: string; template: string; text: string; at: string; status: "queued" | "sent" | "delivered" | "read" | "failed" }

export interface InquiryPage { id: ID; title: string; slug: string; eventType: string; published: boolean; views: number; leads: number; headline: string; intro: string; thankYou: string }
export interface Template { id: ID; kind: "proposal" | "whatsapp" | "email"; name: string; body: string }

/** Mirror of the backend reminder rules (source of truth: /api/reminders/rules). offset 0 = shoot day. */
export interface ReminderRule { offset: number; enabled: boolean; time: string }

export interface Brand {
  id: ID;
  name: string;
  slug: string;
  primary: string;
  accent: string;
  logo?: string;
  phone: string;
  email: string;
  instagram?: string;
  youtube?: string;
  facebook?: string;
  twitter?: string;
  website?: string;
}

export interface Business {
  auspiciousDays?: { date: string; note?: string }[]; // muhurtham days marked by the studio on the shoot calendar
  phone: string;
  email: string;
  address: string;
  state: string;
  gstin: string;
  advancePct: number;
  gstPct: number;
  expiryDays: number;
  markupPct: number;
  upi: string;
  bank: string;
  instagram?: string;
  youtube?: string;
  facebook?: string;
  twitter?: string;
  website?: string;
  followUpHours?: number;  // T-5 follow-up delay (default 6)
  alertHours?: number;     // admin alert if still no OK after this many hours (default 24)
  allocateSalary?: boolean; // spread in-house salary over shoot days for project P&L (default on)
  milestones?: Milestone[]; // studio default payment schedule (Ch 4.3)
  autoComplete?: boolean; // move finished projects to Completed automatically
  footageHandoffTime?: string; // HH:MM, day after the shoot
  deadlinePlan?: DeadlineItem[];   // Ch 10.2 default post-production plan (studio level)
  freeRounds?: number;             // Ch 12 free correction rounds per deliverable (default 2)
  avgPhotosPerSheet?: number;      // Ch 11.2 default (6)
  messageTemplates?: Record<string, { ta?: string; en?: string }>; // Ch 15 editable WhatsApp texts
}
/** Ch 13.2 print order. */
export interface PrintItem { id: ID; name: string; config?: string }
export interface PrintOrder { id: ID; projectId: ID; vendor: string; items: PrintItem[]; sentDate?: ISODate; expectedDate?: ISODate; vendorCost?: number; receivedDate?: ISODate; quality: "pending" | "passed" | "failed"; qualityNote?: string }
/** Ch 14.3 monthly marketing spend per source and campaign. */
export interface MarketingSpend { id: ID; month: string; source: string; campaign: string; amount: number }
/** Ch 10.2: due = base + days. base D = last event day; "link" = (legacy) day a client link was sent; "start" = day album design starts. */
export interface DeadlineItem { key: string; label: string; base: "D" | "link" | "start" | "payment"; days: number; note?: string }
export interface AlbumTemplate { id: ID; code: string; name: string; tags: string[]; hue: number; preview?: string; /** Every page of an uploaded album-template PDF (JPEG data-URLs); preview = page 1. */ pages?: string[]; /** Original PDF stored on the server (bytes) — opened as-is in the viewer. */ pdfSize?: number; pdfName?: string; active: boolean }
export interface SheetMappingField {
  id: string;
  key: string;
  label: string;
  required?: boolean;
  sheetCol: string;
  helper?: string;
  defaultCol?: string;
}

export interface SheetSource {
  id: ID;
  name: string;
  url: string;
  sheetTab?: string;
  mapping: Record<string, string>;
  fields?: SheetMappingField[];
  lastSync: string;
  status: "ok" | "error";
  leadsImported: number;
}

export type Role = "owner" | "admin" | "staff" | "crew" | "editor" | "customer";
export interface Session { role: Role; memberId?: ID; projectId?: ID }

export type Feature = "wa_auto" | "client_review" | "sheet_sync" | "finance" | "multi_brand";
export interface Plan { id: ID; name: string; monthly: number; seats: number | "Unlimited"; brands: number | "Unlimited"; pages: number | "Unlimited"; features: string[]; gates: Feature[]; popular?: boolean }
export interface Subscription { planId: string | null; started: ISODate; ends: ISODate; storageUsedMb: number; storageLimitMb: number; suspended?: boolean }
export interface PlanPurchase { id: ID; studioId: ID; studioName: string; planId: string; months: number; amount: number; gst: number; total: number; paymentId: string; invoiceNo: string; paidAt: string; starts: ISODate; ends: ISODate }
