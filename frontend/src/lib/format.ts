import { clsx, type ClassValue } from "clsx";

export const cn = (...v: ClassValue[]) => clsx(v);

/** Demo "today" so the seed data stays coherent. Replace with new Date() when wired to a backend. */
export const TODAY = "2026-10-21";

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ₹1,00,000 */
export const rupee = (n: number) => `${n < 0 ? "-" : ""}₹${inr.format(Math.abs(Math.round(n)))}`;

/** ₹93K, ₹2.5L, ₹1.2Cr */
export const rupeeShort = (n: number) => {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e7) return `${s}₹${trim(a / 1e7)}Cr`;
  if (a >= 1e5) return `${s}₹${trim(a / 1e5)}L`;
  if (a >= 1e3) return `${s}₹${trim(a / 1e3)}K`;
  return `${s}₹${a}`;
};
const trim = (x: number) => (Math.round(x * 10) / 10).toString().replace(/\.0$/, "");

import { getLang } from "./lang";

const EN = {
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  monthsLong: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  daysLong: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const TA = {
  months: ["ஜன", "பிப்", "மார்", "ஏப்", "மே", "ஜூன்", "ஜூலை", "ஆக", "செப்", "அக்", "நவ", "டிச"],
  monthsLong: ["ஜனவரி", "பிப்ரவரி", "மார்ச்", "ஏப்ரல்", "மே", "ஜூன்", "ஜூலை", "ஆகஸ்ட்", "செப்டம்பர்", "அக்டோபர்", "நவம்பர்", "டிசம்பர்"],
  days: ["ஞாயி", "திங்", "செவ்", "புத", "வியா", "வெள்", "சனி"],
  daysLong: ["ஞாயிறு", "திங்கள்", "செவ்வாய்", "புதன்", "வியாழன்", "வெள்ளி", "சனி"],
};
const L = () => (getLang() === "ta" ? TA : EN);

export const parse = (d: string) => {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
};
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** 4 Nov */
export const dShort = (d?: string) => {
  if (!d) return "—";
  const x = parse(d);
  return `${x.getUTCDate()} ${L().months[x.getUTCMonth()]}`;
};
/** Wed, 4 Nov 2026 */
export const dLong = (d?: string) => {
  if (!d) return "Date not set";
  const x = parse(d);
  return `${L().days[x.getUTCDay()]}, ${x.getUTCDate()} ${L().months[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
};
/** 04/11/2026 */
export const dNum = (d?: string) => {
  if (!d) return "—";
  const x = parse(d);
  return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`;
};
export const dayName = (d: string, long = false) => (long ? L().daysLong : L().days)[parse(d).getUTCDay()];
export const monthName = (m: number) => L().months[m];
/** Full month name: November / நவம்பர் */
export const monthLong = (m: number) => L().monthsLong[m];
/** Weekday initials for a Monday-first calendar header */
export const weekHeaders = () => (getLang() === "ta" ? ["திங்", "செவ்", "புத", "வியா", "வெள்", "சனி", "ஞாயி"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);

/** Relative time against the demo clock (2026-10-21 16:00 IST). */
export const ago = (at: string) => {
  const now = Math.max(Date.now(), new Date("2026-10-21T16:00:00+05:30").getTime());
  const diff = Math.max(0, now - new Date(at).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) { const h = Math.round(diff / 3600); return `about ${h} hour${h > 1 ? "s" : ""} ago`; }
  const dd = Math.round(diff / 86400);
  return dd === 1 ? "yesterday" : `${dd} days ago`;
};

/** Current time as an IST ISO string (yyyy-mm-ddThh:mm:ss+05:30) so it sorts correctly next to seed data. */
export const nowIso = () => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 19);
  return `${ist}+05:30`;
};
export const uid = (p = "") => `${p}${Math.random().toString(36).slice(2, 9)}`;
export const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

export const phoneE164 = (p: string) => {
  const digits = p.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+91${digits}` : p;
};
export const phonePretty = (p: string) => {
  const d = p.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : p;
};
export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent(text)}`;

export const fillTemplate = (tpl: string, vars: Record<string, string | number | undefined>) =>
  tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== "" ? String(vars[k]) : `{${k}}`));
