import type { TaskStatus } from "./types";
import type { Tone } from "@/components/ui";

/** Customer-friendly wording for task stages (no internal jargon). */
export const customerStage: Record<TaskStatus | "none", { label: string; tone: Tone; step: number }> = {
  none: { label: "Not started", tone: "neutral", step: 0 },
  upcoming: { label: "Waiting for the shoot", tone: "neutral", step: 0 },
  to_edit: { label: "Scheduled for editing", tone: "info", step: 1 },
  editing: { label: "Editing", tone: "brand", step: 1 },
  ready: { label: "Ready for your review", tone: "accent", step: 3 },
  changes: { label: "Making your changes", tone: "warn", step: 2 },
  done: { label: "Approved", tone: "ok", step: 4 },
};
export const reviewable = (s: TaskStatus) => ["ready", "changes", "done"].includes(s);
