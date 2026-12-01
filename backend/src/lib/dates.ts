export const parse = (d: string) => { const [y, m, day] = d.slice(0, 10).split("-").map(Number); return new Date(Date.UTC(y, m - 1, day)); };
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
export const isDate = (d: unknown): d is string => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const x = parse(d);
  return !Number.isNaN(x.getTime()) && iso(x) === d; // round trip rejects 2026-02-30 and 2026-13-45
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dShort = (d?: string) => { if (!d) return "—"; const x = parse(d); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };
export const rupee = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** End date = same day next month minus one day (15 Oct → 14 Nov; 31 Jan → last day of Feb). */
export const monthEnd = (start: string, months = 1) => {
  const [y, m, d] = start.split("-").map(Number);
  const firstOfTarget = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
  if (d > lastDay) return new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), lastDay)).toISOString().slice(0, 10);
  return new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), d - 1)).toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
