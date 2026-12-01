import type {
  CrewShootStage,
  CrewSlot,
  DeliverableKind,
  Handover,
  Task,
  TaskStatus,
} from "./types";
import { TODAY } from "./format";

export type EffectiveShootStatus =
  | "tentative"
  | "confirmed"
  | "ready"
  | "on_shoot"
  | "shoot_done"
  | "raw_uploaded"
  | "raw_approved"
  | "raw_rejected";

export function hasTaskOutput(t: Task): boolean {
  return !!(
    t.outputLink?.trim() ||
    t.pdfKey ||
    t.videoKey ||
    (t.unitKeys ?? []).some(Boolean)
  );
}

/** Computes the current Shoot status for a crew slot + handover record. */
export function resolveShootStatus(
  sl: CrewSlot,
  eventDate: string,
  handover?: Handover
): EffectiveShootStatus {
  if (handover) {
    if (handover.status === "approved" || handover.status === "verified") {
      return "raw_approved";
    }
    if (handover.status === "rejected") {
      return "raw_rejected";
    }
    if ((handover.photos ?? 0) > 0 || (handover.videos ?? 0) > 0 || handover.link) {
      return "raw_uploaded";
    }
  }
  if (sl.status === "tentative") return "tentative";
  if (sl.crewStage) return sl.crewStage;
  if (eventDate < TODAY) return "shoot_done";
  if (sl.rem?.readyAt) return "ready";
  return "confirmed";
}

export function shootStatusLabel(
  st: EffectiveShootStatus,
  roleName = "Shoot"
): string {
  const isVideo = /video|cinematog|drone/i.test(roleName);
  const isPhoto = /photo|candid|trad/i.test(roleName) && !isVideo;
  const mediaWord = isVideo ? "RAW Video" : isPhoto ? "RAW Photos" : "RAW Data";

  switch (st) {
    case "tentative":
      return "Awaiting Confirmation";
    case "confirmed":
      return "Shoot Confirmed";
    case "ready":
      return "Gear & Batteries Ready";
    case "on_shoot":
      return isVideo
        ? "On Venue — Filming Live"
        : isPhoto
        ? "On Venue — Shooting Photos"
        : "On Venue — Shooting Live";
    case "shoot_done":
      return `Shoot Completed (${mediaWord} Pending)`;
    case "raw_uploaded":
      return `${mediaWord} Uploaded`;
    case "raw_approved":
      return `${mediaWord} Approved ✓`;
    case "raw_rejected":
      return `${mediaWord} Re-upload Needed`;
  }
}

export function shootSelectableOptions(roleName = "Shoot"): {
  value: CrewShootStage | "upload_raw" | "decline";
  label: string;
}[] {
  const isVideo = /video|cinematog|drone/i.test(roleName);
  const isPhoto = /photo|candid|trad/i.test(roleName) && !isVideo;
  const mediaWord = isVideo ? "RAW Video" : isPhoto ? "RAW Photos" : "RAW Data";

  return [
    { value: "confirmed", label: "1. Shoot Confirmed" },
    { value: "ready", label: "2. Gear & Batteries Ready" },
    {
      value: "on_shoot",
      label: isVideo
        ? "3. On Venue — Filming in Progress"
        : isPhoto
        ? "3. On Venue — Photo Shoot in Progress"
        : "3. On Venue — Shooting in Progress",
    },
    {
      value: "shoot_done",
      label: `4. Shoot Completed (${mediaWord} Pending)`,
    },
    {
      value: "upload_raw",
      label: `5. Upload ${mediaWord} Now →`,
    },
  ];
}

/** Task-type specific status title & options for Post-Production / Editing tasks. */
export function editingKindTitle(kind: DeliverableKind): string {
  switch (kind) {
    case "album":
      return "Album Editing";
    case "highlight":
      return "Highlight Editing";
    case "video":
      return "Video Editing";
    case "retouch":
      return "Photo Retouching";
    case "frame":
      return "Frame Design";
    case "photo":
    default:
      return "Photo Editing";
  }
}

export function editingTaskStatusLabel(
  t: Pick<Task, "kind" | "status" | "sentToClientAt" | "version">,
  openCorrections = 0
): string {
  const hasRevisions = t.status === "changes" || openCorrections > 0 || t.version > 1;

  if (t.kind === "album") {
    switch (t.status) {
      case "upcoming":
        return "Waiting for Photo Selection";
      case "to_edit":
        return "Photos Selected — Ready to Design";
      case "editing":
        return hasRevisions
          ? "Fixing Album Corrections"
          : "Album Sheet Layout in Progress";
      case "changes":
        return "Client Album Changes Requested";
      case "ready":
        return t.sentToClientAt
          ? "Sent to Client for Album Review"
          : "Album PDF Uploaded — Studio Review";
      case "done":
        return "Album Approved for Print ✓";
    }
  }

  if (t.kind === "highlight" || t.kind === "video") {
    const noun = t.kind === "highlight" ? "Highlight" : "Video";
    switch (t.status) {
      case "upcoming":
        return "Waiting for RAW Video Footage";
      case "to_edit":
        return `RAW Footage Ready — Start ${noun}`;
      case "editing":
        return hasRevisions
          ? `Fixing ${noun} Corrections`
          : `${noun} Cutting & Color Grading`;
      case "changes":
        return `Client ${noun} Changes Requested`;
      case "ready":
        return t.sentToClientAt
          ? `Sent to Client for ${noun} Review`
          : `Edited ${noun} Uploaded — Studio Review`;
      case "done":
        return `${noun} Approved by Client ✓`;
    }
  }

  // photo / retouch / frame
  switch (t.status) {
    case "upcoming":
      return "Waiting for Source Photos";
    case "to_edit":
      return "Photos Ready — Not Started";
    case "editing":
      return hasRevisions
        ? "Fixing Requested Corrections"
        : "Retouching & Design in Progress";
    case "changes":
      return "Client Changes Requested";
    case "ready":
      return t.sentToClientAt ? "With Client for Review" : "Ready for Studio Review";
    case "done":
      return "Approved ✓";
  }
}

export function editingSelectableOptions(
  t: Pick<Task, "kind" | "status" | "version">,
  openCorrections = 0
): { value: TaskStatus; label: string; disabled?: boolean }[] {
  const fixing = t.status === "changes" || openCorrections > 0 || t.version > 1;

  if (t.kind === "album") {
    return [
      ...(t.status === "upcoming"
        ? [{ value: "upcoming" as TaskStatus, label: "Waiting for Client Photo Selection", disabled: true }]
        : []),
      ...(t.status === "changes"
        ? [{ value: "changes" as TaskStatus, label: "Client Album Changes Requested", disabled: true }]
        : []),
      {
        value: "to_edit",
        label: "1. Selected Photos Ready (Not Started)",
      },
      {
        value: "editing",
        label: fixing
          ? "2. Fixing Album Sheet Corrections"
          : "2. Album Layout & Design in Progress",
      },
      {
        value: "ready",
        label: "3. Album PDF Completed (Ready for Review)",
      },
    ];
  }

  if (t.kind === "highlight" || t.kind === "video") {
    const noun = t.kind === "highlight" ? "Highlight" : "Video";
    return [
      ...(t.status === "upcoming"
        ? [{ value: "upcoming" as TaskStatus, label: "Waiting for RAW Video Footage", disabled: true }]
        : []),
      ...(t.status === "changes"
        ? [{ value: "changes" as TaskStatus, label: `Client ${noun} Changes Requested`, disabled: true }]
        : []),
      {
        value: "to_edit",
        label: "1. RAW Footage Ready (Not Started)",
      },
      {
        value: "editing",
        label: fixing
          ? `2. Fixing ${noun} Corrections`
          : `2. ${noun} Cutting & Color Grading`,
      },
      {
        value: "ready",
        label: `3. Edited ${noun} Completed (Ready for Review)`,
      },
    ];
  }

  return [
    ...(t.status === "upcoming"
      ? [{ value: "upcoming" as TaskStatus, label: "Waiting for Source Photos", disabled: true }]
      : []),
    ...(t.status === "changes"
      ? [{ value: "changes" as TaskStatus, label: "Client Changes Requested", disabled: true }]
      : []),
    { value: "to_edit", label: "1. Photos Ready (Not Started)" },
    {
      value: "editing",
      label: fixing ? "2. Fixing Corrections" : "2. Retouching / Design in Progress",
    },
    { value: "ready", label: "3. Completed (Ready for Review)" },
  ];
}

