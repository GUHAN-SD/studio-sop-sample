// Labels + colour tones for every status in the app (text label always shown — colour is never the only signal).
import type { HandoverStatus, LeadStatus, ProjectStage, ProposalStatus, TaskStatus } from "./types";
import type { Tone } from "@/components/ui";

export const leadStatus: Record<LeadStatus, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "accent" },
  not_attended: { label: "Not attended", tone: "warn" },
  contacted: { label: "Contacted", tone: "violet" },
  lost: { label: "Lost", tone: "neutral" },
  proposal: { label: "Waiting for booking", tone: "ok" },
};

export const proposalStatus: Record<ProposalStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Sent", tone: "brand" },
  booked: { label: "Booked", tone: "ok" },
  expired: { label: "Expired", tone: "warn" },
};

export const stageMeta: Record<ProjectStage, { label: string; tone: Tone }> = {
  booked: { label: "Booked", tone: "brand" },
  in_progress: { label: "In progress", tone: "violet" },
  post: { label: "Post-production", tone: "accent" },
  ready_for_print: { label: "Ready for print", tone: "violet" },
  delivered: { label: "Delivered", tone: "ok" },
  closed: { label: "Closed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const taskStatus: Record<TaskStatus, { label: string; tone: Tone; column: string }> = {
  upcoming: { label: "Upcoming", tone: "neutral", column: "Upcoming" },
  to_edit: { label: "To edit", tone: "info", column: "To edit" },
  editing: { label: "Editing", tone: "brand", column: "Editing" },
  ready: { label: "Ready for review", tone: "violet", column: "Ready for review" },
  changes: { label: "Changes", tone: "bad", column: "Changes" },
  done: { label: "Done", tone: "ok", column: "Done" },
};
export const TASK_ORDER: TaskStatus[] = ["upcoming", "to_edit", "editing", "ready", "changes", "done"];

export const finalDueMeta = { shoot_day: "On shoot day", after_shoot: "After shoot", after_editing: "After editing" } as const;
export const advanceMeta = { paid: { label: "Paid", tone: "ok" as Tone }, pending: { label: "Pending", tone: "warn" as Tone } };

export const handoverStatus: Record<HandoverStatus, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "neutral" },
  received: { label: "Received", tone: "info" },
  verified: { label: "Verified", tone: "violet" },
  approved: { label: "Approved", tone: "ok" },
  rejected: { label: "Rejected", tone: "bad" },
};

export const handoverTag: Record<string, string> = { candid_photo: "Candid photo", trad_photo: "Traditional photo", candid_video: "Candid video", trad_video: "Traditional video", drone: "Drone", other: "Other" };
export const handoverMode: Record<string, string> = { drive: "Google Drive link", hard_disk: "Hard disk", pen_drive: "Pen drive", card: "Memory card hand-over", direct: "Uploaded in app" };
