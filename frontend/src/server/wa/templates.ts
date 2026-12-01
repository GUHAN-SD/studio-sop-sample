// Message templates. The names and parameter order must match the templates approved in WhatsApp Manager
// (category: Utility). The text here is used for previews and for the manual "Send on WhatsApp" fallback.

export type TemplateKey = "assigned" | "days" | "tomorrow" | "today";

export interface TemplateDef {
  key: TemplateKey;
  defaultName: string;
  label: string;
  body: string; // {{1}}..{{n}} placeholders, same as WhatsApp Manager
  params: string[]; // what each placeholder holds, in order
}

export const TEMPLATES: Record<TemplateKey, TemplateDef> = {
  assigned: {
    key: "assigned",
    defaultName: "shoot_assigned",
    label: "Right after the team is saved",
    body: "Hi {{1}}, you are assigned to {{2}} for {{3}} on {{4}} at {{5}}. Location: {{6}}. — {{7}}",
    params: ["Team member name", "Shoot type", "Client", "Date", "Time", "Place", "Studio name"],
  },
  days: {
    key: "days",
    defaultName: "shoot_reminder_days",
    label: "5, 4, 3, 2 days before",
    body: "Hi {{1}}, {{2}} days to go: {{3}} for {{4}} on {{5}} at {{6}}. Location: {{7}}.",
    params: ["Team member name", "Days left", "Shoot type", "Client", "Date", "Time", "Place"],
  },
  tomorrow: {
    key: "tomorrow",
    defaultName: "shoot_reminder_tomorrow",
    label: "1 day before",
    body: "Hi {{1}}, tomorrow: {{2}} for {{3}}, reporting {{4}}. Location: {{5}}. Please be on time.",
    params: ["Team member name", "Shoot type", "Client", "Time", "Place"],
  },
  today: {
    key: "today",
    defaultName: "shoot_reminder_today",
    label: "Shoot day morning",
    body: "Good morning {{1}}, today: {{2}} for {{3}} at {{4}}. Location: {{5}}.",
    params: ["Team member name", "Shoot type", "Client", "Time", "Place"],
  },
};

export const templateFor = (kind: string, offset: number): TemplateKey =>
  kind === "assigned" || kind === "test" ? "assigned" : offset === 0 ? "today" : offset === 1 ? "tomorrow" : "days";

export const render = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dateText = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
};
export const timeText = (t?: string | null) => {
  if (!t) return "time to be confirmed";
  const [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ap}`;
};

export interface ParamInput {
  memberName: string;
  shootType: string;
  client: string;
  date: string;
  time?: string | null;
  place?: string | null;
  mapUrl?: string | null;
  studioName: string;
  offset: number;
}

export function paramsFor(key: TemplateKey, p: ParamInput): string[] {
  const place = [p.place, p.mapUrl].filter(Boolean).join(" — ") || "to be shared";
  switch (key) {
    case "assigned":
      return [p.memberName, p.shootType, p.client, dateText(p.date), timeText(p.time), place, p.studioName];
    case "days":
      return [p.memberName, String(p.offset), p.shootType, p.client, dateText(p.date), timeText(p.time), place];
    case "tomorrow":
    case "today":
      return [p.memberName, p.shootType, p.client, timeText(p.time), place];
  }
}
