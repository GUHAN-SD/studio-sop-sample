export type ID = string;
export type ISODate = string;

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
  date: ISODate;
  time?: string;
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
  campaign?: string;
  notes?: string;
  events: LeadEvent[];
  status: LeadStatus;
  createdAt: string;
  followUpAt?: ISODate;
  telecallerId?: ID;
  lostReason?: string;
  address?: string;
  lostAt?: string;
  prevStatus?: LeadStatus;
  enquiries?: { id: ID; at: string; source: string; campaign?: string; occasion?: string; notes?: string }[];
  alternatePhone?: string;
  city?: string;
  callLog?: CallLog[];
  reengageOn?: ISODate;
  referredByType?: "client" | "team" | "partner" | "other";
  referredByLeadId?: ID;
  sheetTab?: string;
  referredBy?: string;
  funnel?: LeadFunnel;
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
  fileUrl?: string;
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
  text: string;
  fields?: DeliverableField[];
}

export interface PresetRole { roleId: ID; qty: number; rateType: RateType }
export interface Preset { id: ID; name: string; roles: PresetRole[] }

export interface CrewLine { id: ID; roleId: ID; qty: number; rateType: RateType; rate: number }
export interface ProposalEvent { id: ID; name: string; date?: ISODate; startTime?: string; endTime?: string; venue?: string; crew: CrewLine[] }
export interface ProposalDeliverable { deliverableId: ID; enabled: boolean; values: Record<string, string> }

export type ProposalStatus = "draft" | "sent" | "booked" | "expired";

export interface Advance {
  amount: number;
  status: "paid" | "pending";
  expectedDate?: ISODate;
  paidDate?: ISODate;
  mode?: string;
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
  validUntil?: ISODate;
  viewedAt?: string;
  discountReason?: string;
  builder?: { picked: Record<string, unknown>; separateCrew: Record<string, boolean>; basePrice: number; advanceAmt: number; ms: Milestone[]; occasion: string; address: string;
    v2?: { events: ProjectEvent[]; extras: { id: string; label: string; amount: number }[]; customDl: { id: string; name: string; price: number; qty: number }[]; priceOv: Record<string, number>; gstMode: "none" | "excl" | "incl"; bufferOn: boolean; bufferPct: number; discountOn: boolean; discountAmt: number; terms?: { id: string; title: string; content: string }[] } };
  priceFrozenAt?: string;
  advance: Advance;
  bookedAt?: string;
  lostAt?: string;
  lostReason?: string;
}

export type MemberType = "owner" | "admin" | "staff" | "production";
export type AccessRole = "owner" | "admin" | "lead_manager" | "crew" | "post" | "freelancer";
export type Department = "production" | "post" | "sales" | "admin";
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
  aadhaarCopy?: string;
  departments?: Department[];
  bankUpi?: string;
  leaveFrom?: ISODate;
  leaveTo?: ISODate;
  salary?: number;
  payoutPackage2?: number;
  postAmount?: number;
  postMode?: "unit" | "day";
  rateHistory?: RateEntry[];
  crewRoleIds: ID[];
  capacity: number;
  payoutSingle?: number;
  payoutFull?: number;
  external?: boolean;
  lang?: "ta" | "en" | "both";
  accessRole?: AccessRole;
}

export type SlotStatus = "empty" | "tentative" | "accepted" | "declined";
export type CrewShootStage = "confirmed" | "ready" | "on_shoot" | "shoot_done";
export interface SlotReminder {
  sentAt?: string;
  followUpAt?: string;
  confirmedAt?: string;
  readyAt?: string;
  calledAt?: string;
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

export interface EventFn { id: ID; name: string; start?: string; end?: string }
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
  sde?: boolean;
}

export type ProjectStage = "booked" | "in_progress" | "post" | "ready_for_print" | "delivered" | "closed" | "cancelled";
export type ProjectState = "active" | "completed" | "archived";
export type FinalDue = "shoot_day" | "after_shoot" | "after_editing";

export interface ScheduleRow { id: ID; label: string; amount: number; due: ISODate; status: "due" | "paid" | "overdue"; pct?: number; unlocks?: string; notifiedOn?: ISODate;
  trigger?: "booking" | "before_event" | "after_event" | "delivery"; days?: number }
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
  budget: number;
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
  deadlinePlan?: DeadlineItem[];
  plLocked?: boolean;
  finalPay?: { sentAt?: string; confirmedAt?: string };
  estAlbumPrint?: number;
  clientNotes?: ClientNote[];
  title?: string;
  workflowOrder?: string[];
  hiddenTabs?: string[];
  skippedTabs?: string[];
}

export type ClientNoteKind = "request" | "note";
export interface ClientNote {
  id: ID;
  kind: ClientNoteKind;
  text: string;
  category: string;
  scope: string;
  important: boolean;
  includeInPdf: boolean;
  covered: boolean;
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
  fileKeys?: string[];
  files?: HandoverFileItem[];
  photos?: number;
  videos?: number;
  sizeGb?: number;
  tag?: "candid_photo" | "trad_photo" | "candid_video" | "trad_video" | "drone" | "other";
  declaredFiles?: number;
  declaredGb?: number;
  screenshot?: string;
  screenshotName?: string;
  folderPath?: string;
  receivedAt?: string;
  storedAt?: string;
  status: HandoverStatus;
  submittedAt?: string;
  reason?: string;
  driveFolderUrl?: string;
  uploadComplete?: boolean;
  proofKey?: string;
  proofName?: string;
  proofFiles?: number;
  proofGb?: number;
  mismatch?: boolean;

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

export type TaskStatus = "upcoming" | "to_edit" | "editing" | "ready" | "changes" | "done";
export interface Task {
  id: ID;
  projectId: ID;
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
  unitsDone: number[];
  approvedUnits: number[];
  outputLink?: string;
  sourceLink?: string;
  version: number;
  eventId?: ID;
  footageLinks?: string[];
  reviewToken?: string;
  sentToClientAt?: string;
  clientComment?: string;
  footageAlerted?: boolean;
  dueRemindedOn?: ISODate;
  reviewLog?: { at: string; kind: "sent" | "changes" | "approved"; note?: string }[];
  albumTemplateId?: ID;
  templateBy?: "client" | "admin";
  internalNote?: string;
  closedAt?: string;
  approvedAt?: string;
  approvedVersion?: number;
  versions?: TaskVersion[];
  extraRound?: boolean;
  extraRoundAllowed?: { reason: string; at: string };
  roundLimitReached?: boolean;
  unitKeys?: (string | undefined)[];
  videoKey?: string;
  videoKeys?: string[];
  uploadedAt?: string;
  reviews?: { id: string; round: number; version: number; outcome: "no_correction" | "correction_required"; at: string; corrections: number; token?: string }[];
  reviewLinks?: { token: string; round: number; at: string; version: number }[];
  pdfUrl?: string;
  videoUrls?: string[];
  pdfKey?: string;
  mediaAccess?: { photosOriginal?: boolean; clientSelected?: boolean; videosOriginal?: boolean; by?: string; at?: string };
}
export interface TaskVersion { v: number; at: string; link?: string; note?: string; unitKeys?: (string | undefined)[]; videoKey?: string; videoKeys?: string[]; pdfKey?: string }

export interface ProofComment {
  id: ID;
  taskId: ID;
  unit: number;
  x?: number;
  y?: number;
  timestamp?: number;
  text?: string;
  voiceSeconds?: number;
  audio?: string;
  transcript?: string;
  version?: number;
  frame?: number;
  videoNo?: number;
  reviewId?: string;
  status?: "pending" | "in_progress" | "completed";
  resolved: boolean;
  createdAt: string;
}

export type ExpenseStatus = "submitted" | "approved" | "settled";
export interface Expense {
  id: ID;
  projectId: ID | null;
  eventId?: ID;
  category: string;
  amount: number;
  memberId?: ID;
  note?: string;
  status: ExpenseStatus;
  date: ISODate;
  recurring?: boolean;
  recurringOf?: ID;
  receipt?: string;
  receiptName?: string;
}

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
  auspiciousDays?: { date: string; note?: string }[];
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
  followUpHours?: number;
  alertHours?: number;
  allocateSalary?: boolean;
  milestones?: Milestone[];
  autoComplete?: boolean;
  footageHandoffTime?: string;
  deadlinePlan?: DeadlineItem[];
  freeRounds?: number;
  avgPhotosPerSheet?: number;
  messageTemplates?: Record<string, { ta?: string; en?: string }>;
}
export interface PrintItem { id: ID; name: string; config?: string }
export interface PrintOrder { id: ID; projectId: ID; vendor: string; items: PrintItem[]; sentDate?: ISODate; expectedDate?: ISODate; vendorCost?: number; receivedDate?: ISODate; quality: "pending" | "passed" | "failed"; qualityNote?: string }
export interface MarketingSpend { id: ID; month: string; source: string; campaign: string; amount: number }
export interface DeadlineItem { key: string; label: string; base: "D" | "link" | "start" | "payment"; days: number; note?: string }
export interface AlbumTemplate { id: ID; code: string; name: string; tags: string[]; hue: number; preview?: string; pages?: string[]; pdfSize?: number; pdfName?: string; active: boolean }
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
