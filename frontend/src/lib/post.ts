// Ch 10–12 helpers: deadline plan, album templates, editor workload, correction summary.
import { addDays } from "./format";
import type { AlbumTemplate, DeadlineItem, Member, Project, ProofComment, Task, TaskStatus } from "./types";

/** Ch 10.2 suggested defaults (relative to D = last event day). */
export const DEFAULT_DEADLINE_PLAN: DeadlineItem[] = [
  { key: "reels", label: "Reels", base: "D", days: 2, note: "D (evening) to D+2 — fast social sharing" },
  { key: "teaser", label: "Teaser", base: "D", days: 5 },
  { key: "album_draft", label: "Album first draft", base: "D", days: 17, note: "Album design needs a chosen template" },
  { key: "candid_video", label: "Candid video", base: "D", days: 30 },
  { key: "trad_video", label: "Traditional video", base: "D", days: 45 },
  { key: "printing", label: "Printing", base: "payment", days: 0, note: "After final payment (Ch 13)" },
];

export const planOf = (biz: { deadlinePlan?: DeadlineItem[] }, p?: Project) => p?.deadlinePlan?.length ? p.deadlinePlan : biz.deadlinePlan?.length ? biz.deadlinePlan : DEFAULT_DEADLINE_PLAN;

/** D = the last event day of the project (cancelled shoots ignored). */
export const lastEventDay = (p: Project) => p.events.filter((e) => !e.cancelled && e.date).map((e) => e.date).sort().pop();

/** Which plan row a task belongs to. */
export const planKey = (t: Pick<Task, "title" | "kind">): string | null => {
  const n = t.title.toLowerCase();
  if (/reel/.test(n)) return "reels";
  if (t.kind === "highlight" || /teaser|highlight/.test(n)) return "teaser";
  if (t.kind === "album") return "album_draft";
  if (t.kind === "video") return /candid/.test(n) ? "candid_video" : "trad_video";
  return null;
};

/** Due date for a task from the plan; `start` is the date album design starts (no longer set by anything). */
export const planDue = (plan: DeadlineItem[], t: Pick<Task, "title" | "kind">, p: Project, start?: string): string | undefined => {
  const key = planKey(t); const item = plan.find((x) => x.key === key);
  if (!item) return undefined;
  const D = lastEventDay(p);
  if (item.base === "D") return D ? addDays(D, item.days) : undefined;
  if (item.base === "start") return start ? addDays(start, item.days) : undefined;
  return undefined;
};

/** Post-production type of an editor (Ch 10.1 filter), worked out from the role label. */
export type PostType = "video" | "album" | "retouch";
export const POST_TYPES: { value: PostType; label: string }[] = [{ value: "video", label: "Video editor" }, { value: "album", label: "Album designer" }, { value: "retouch", label: "Retoucher" }];
export const postTypesOf = (m: Member): PostType[] => {
  const l = m.roleLabel.toLowerCase(); const out: PostType[] = [];
  if (/album|design/.test(l)) out.push("album");
  if (/retouch|photo editor|colou?r/.test(l)) out.push("retouch");
  if (/video|editor|reel|teaser/.test(l) && !out.length || /video/.test(l)) out.push("video");
  return out.length ? [...new Set(out)] : ["video"];
};
export const typeForKind = (k: Task["kind"]): PostType => (k === "album" || k === "frame" ? "album" : k === "retouch" || k === "photo" ? "retouch" : "video");

/** Open tasks + due dates per editor, so the admin can balance work. */
export const workload = (tasks: Task[], memberId: string) => {
  const open = tasks.filter((t) => t.editorId === memberId && t.status !== "done");
  return { count: open.length, dues: open.map((t) => t.due).filter(Boolean).sort() as string[] };
};

/** Editing board columns (Ch 10.4) derived from the task state. */
export type Column = "upcoming" | "to_edit" | "editing" | "internal" | "sent" | "changes" | "approved" | "done";
export const COLUMNS: { key: Column; label: string; help: string }[] = [
  { key: "upcoming", label: "Upcoming", help: "Editor chosen; shoot not done yet" },
  { key: "to_edit", label: "To edit", help: "Footage reached the editor" },
  { key: "editing", label: "Editing", help: "Editor is working" },
  { key: "internal", label: "Internal review", help: "Admin checks before the client sees it" },
  { key: "sent", label: "Sent to client", help: "Waiting for the client" },
  { key: "changes", label: "Changes", help: "Client asked for corrections" },
  { key: "approved", label: "Approved", help: "Client approved — close when delivered" },
  { key: "done", label: "Done", help: "Closed" },
];
export const columnOf = (t: Task): Column => {
  const st: TaskStatus = t.status;
  if (st === "ready") return t.sentToClientAt ? "sent" : "internal";
  if (st === "done") return t.closedAt ? "done" : "approved";
  return st;
};

/** 24 style tags and 30 seeded album designs (Ch 10.3: 30–40 designs). Preview = generated layout sketch unless one is uploaded. */
const STYLES = ["Classic", "Minimal", "Collage", "Full-bleed", "Magazine", "Vintage", "Floral", "Royal", "Modern", "Story"];
const FEELS = ["Traditional", "Candid", "Pre-wedding", "Family", "Festive", "Elegant"];
export const seedAlbumTemplates = (): AlbumTemplate[] =>
  Array.from({ length: 30 }, (_, i) => ({ id: `at_${i + 1}`, code: `AT-${String(i + 1).padStart(3, "0")}`, name: `${STYLES[i % STYLES.length]} ${FEELS[(i * 7) % FEELS.length]} ${Math.floor(i / 10) + 1}`, tags: [STYLES[i % STYLES.length], FEELS[(i * 7) % FEELS.length]], hue: (i * 37) % 360, active: true }));

// ---------- Ch 11 ----------
export const csvCell = (v: string | number | boolean) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// ---------- Ch 12.2 ----------
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const WORDS: [RegExp, string][] = [
  [/bright(en)?|பிரைட்|brighter|light(er)?/i, "brighten"], [/dark|இருட்டு|இருக்கு.*dark/i, "fix the dark area"], [/remove|delete|நீக்கு|பண்ணிடுங்க.*remove|எடு(த்து)?\b/i, "remove"],
  [/crop/i, "crop"], [/blur/i, "fix the blur"], [/(change|replace|மாற்று)/i, "replace"], [/shorter|cut|trim/i, "trim"], [/(smile|சிரி)/i, "use the smiling photo"],
];
const ENGLISH_VERB = /^(brighten|remove|crop|fix|replace|trim|use|highlight|change|add|make|move|swap|delete|resize|zoom)\b/i;
/**
 * DEMO consolidation of the client's comments into numbered instructions, each linked to its sheet / time-stamp.
 * Production: speech-to-text (Tamil/English/mixed) + an LLM call on the server turns the voice note into the same list.
 * This offline version splits on commas / "and" / "அப்புறம்" and maps common words to English verbs; unknown wording is kept as the client wrote it.
 */
export const consolidate = (comments: ProofComment[], unitLabel: string, isVideo: boolean): { n: number; ref: string; text: string; commentId: string }[] => {
  const out: { n: number; ref: string; text: string; commentId: string }[] = [];
  for (const c of [...comments].filter((x) => !x.resolved).sort((a, b) => a.unit - b.unit || (a.timestamp ?? 0) - (b.timestamp ?? 0))) {
    const raw = (c.transcript || (c.text && c.text !== "Voice note" ? c.text : "")).trim();
    const ref = c.timestamp !== undefined && isVideo ? `${mmss(c.timestamp)}` : `${unitLabel} ${c.unit}`;
    if (!raw) { out.push({ n: 0, ref, text: "Listen to the voice note and apply the correction", commentId: c.id }); continue; }
    for (const part of raw.split(/[.;,\n]+|\band\b|அப்புறம்|மற்றும்/i).map((x) => x.trim()).filter((x) => x.length > 2)) {
      const hit = WORDS.find(([re]) => re.test(part));
      const text = ENGLISH_VERB.test(part) ? part.replace(/^./, (m) => m.toUpperCase()) : hit ? `${hit[1].replace(/^./, (m) => m.toUpperCase())} — “${part}”` : part;
      out.push({ n: 0, ref, text, commentId: c.id });
    }
  }
  return out.map((x, i) => ({ ...x, n: i + 1 }));
};
export const roundsUsed = (t: Task) => (t.reviewLog ?? []).filter((r) => r.kind === "changes").length;
