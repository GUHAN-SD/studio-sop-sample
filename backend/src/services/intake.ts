// Where new leads come from besides typing them in: public inquiry pages and Google Sheet sync.
import { z } from "zod";
import type { InquiryPage, SheetSource } from "../domain/types.js";
import { badRequest, notFound } from "../lib/errors.js";
import { parse, zDate, zPhone } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { detached } from "../db/connection.js";
import { nowIso } from "../lib/clock.js";
import { feature, notify, ownerOnly, office, type Ctx } from "./ctx.js";
import { createLead, importLeads } from "./sales.js";

// ---------- public inquiry page (/i/[brand]/[page]) ----------
export async function inquiryView(c: Ctx, pageId: string) {
  const pg = await c.docs.get<InquiryPage>("inquiryPages", pageId);
  if (!pg || !pg.published) throw notFound("This page is not available");
  await c.docs.put("inquiryPages", { ...pg, views: pg.views + 1 });
  const b = c.studio.brand;
  return { title: pg.title, headline: pg.headline, intro: pg.intro, eventType: pg.eventType, studio: { name: b.name, logo: b.logo, primary: b.primary, accent: b.accent, phone: b.phone, instagram: b.instagram } };
}
const Submit = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120), phone: zPhone, email: z.string().trim().email().or(z.literal("")).optional(),
  date: zDate.optional(), venue: z.string().trim().max(200).optional(), message: z.string().trim().max(1000).optional(),
  website: z.string().max(0).optional(), // honeypot: real people leave it empty
});
export async function inquirySubmit(c: Ctx, pageId: string, raw: unknown) {
  const pg = await c.docs.get<InquiryPage>("inquiryPages", pageId);
  if (!pg || !pg.published) throw notFound("This page is not available");
  const x = parse(Submit, raw);
  // an existing lead with the same phone just gets a note instead of a duplicate
  let lead;
  try {
    lead = await createLead(c, { name: x.name, phone: x.phone, email: x.email, occasion: pg.eventType, source: `Inquiry page: ${pg.title}`, notes: x.message, events: [{ name: pg.eventType, date: x.date, venue: x.venue }] });
  } catch (e) {
    if ((e as { status?: number }).status === 409) { await notify(c, `${x.name} sent another enquiry from "${pg.title}" (already in Leads)`, "/leads"); return { ok: true, thankYou: pg.thankYou }; }
    throw e;
  }
  await c.docs.put("inquiryPages", { ...(await c.docs.get<InquiryPage>("inquiryPages", pageId) ?? pg), leads: pg.leads + 1 });
  await notify(c, `New enquiry from ${x.name} (${pg.title})`, "/leads");
  return { ok: true, thankYou: pg.thankYou, leadId: lead.id };
}

// ---------- Google Sheet sync ----------
const FIELDS = [
  "full_name",
  "phone_number",
  "email",
  "city",
  "whatsapp_number",
  "service_occasion",
  "event_date",
  "created_time",
  "campaign_name",
  "campaign_start_date",
  "campaign_end_date",
  "platform",
  "name",
  "phone",
  "occasion",
  "date",
  "campaign",
  "created",
  "venue",
  "notes",
] as const;

export const SheetInput = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().trim().max(500).refine((u) => /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(u), "Paste the Google Sheet link"),
  sheetTab: z.string().trim().max(80).optional(), // "" / "All Tabs" = read every tab
  mapping: z.record(z.string().max(80)).refine(
    (m) => (!!m.full_name || !!m.name) && (!!m.phone_number || !!m.phone),
    "Map at least the Customer Name (full_name) and Phone (phone_number) columns"
  ),
});

export async function listSheets(c: Ctx) { office(c); return await c.docs.list<SheetSource>("sheetSources"); }
export async function saveSheet(c: Ctx, raw: unknown, id?: string) {
  ownerOnly(c); feature(c, "sheet_sync", "Google Sheet sync");
  const x = parse(SheetInput, raw);
  const cur = id ? await c.docs.get<SheetSource>("sheetSources", id) : undefined;
  if (id && !cur) throw notFound("Sheet not found");
  const mapping = Object.fromEntries(Object.entries(x.mapping).filter(([k]) => (FIELDS as readonly string[]).includes(k)));
  return await c.docs.put("sheetSources", { id: cur?.id ?? uid("sh"), name: x.name, url: x.url, sheetTab: x.sheetTab && !/^all tabs$/i.test(x.sheetTab) ? x.sheetTab : undefined, mapping, lastSync: cur?.lastSync ?? "", status: cur?.status ?? "ok", leadsImported: cur?.leadsImported ?? 0 } satisfies SheetSource);
}
export async function deleteSheet(c: Ctx, id: string) { ownerOnly(c); if (!await c.docs.get("sheetSources", id)) throw notFound("Sheet not found"); await c.docs.remove("sheetSources", id); }

export const csvUrl = (url: string) => {
  const m = url.match(/spreadsheets\/d\/([\w-]+)/);
  if (!m) throw badRequest("Not a Google Sheet link");
  const gid = url.match(/[#&?]gid=(\d+)/)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
};

/** Small RFC-4180 CSV parser (quotes, commas and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

/** Turn CSV rows into leads using the column mapping (mapping[field] = header text). */
export function csvToLeads(csv: string[][], mapping: Record<string, string>) {
  const [head, ...body] = csv;
  if (!head) return [];
  const idx = (field: string) => head.findIndex((h) => h.trim().toLowerCase() === (mapping[field] ?? "").trim().toLowerCase());
  const col = Object.fromEntries(FIELDS.map((f) => [f, idx(f)])) as Record<(typeof FIELDS)[number], number>;
  const nameCol = col.full_name >= 0 ? col.full_name : col.name;
  const phoneCol = col.phone_number >= 0 ? col.phone_number : col.phone;
  if (nameCol < 0 || phoneCol < 0) {
    throw badRequest(`Could not find the "${mapping.full_name || mapping.name}" / "${mapping.phone_number || mapping.phone}" columns in the sheet`);
  }
  const get = (r: string[], f: (typeof FIELDS)[number]) => (col[f] >= 0 ? r[col[f]]?.trim() : undefined);
  return body.map((r) => {
    let date = get(r, "event_date") ?? get(r, "date");
    const dm = date?.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); // dd/mm/yyyy
    if (dm) date = `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    const name = (col.full_name >= 0 ? r[col.full_name]?.trim() : undefined) || (col.name >= 0 ? r[col.name]?.trim() : undefined);
    const phone = (col.phone_number >= 0 ? r[col.phone_number]?.trim() : undefined) || (col.phone >= 0 ? r[col.phone]?.trim() : undefined);
    return {
      name,
      phone: phone?.replace(/[^\d+]/g, ""),
      email: get(r, "email"),
      city: get(r, "city"),
      whatsappNumber: get(r, "whatsapp_number"),
      occasion: get(r, "service_occasion") ?? get(r, "occasion"),
      date,
      createdTime: get(r, "created_time") ?? get(r, "created"),
      campaign: get(r, "campaign_name") ?? get(r, "campaign"),
      campaignStartDate: get(r, "campaign_start_date"),
      campaignEndDate: get(r, "campaign_end_date"),
      platform: get(r, "platform"),
      venue: get(r, "venue"),
      notes: get(r, "notes"),
    };
  });
}

const PRIVATE = "The sheet is private. Share it as “Anyone with the link can view”.";
const sheetId = (url: string) => url.match(/spreadsheets\/d\/([\w-]+)/)?.[1];
const csvFor = (id: string, gid?: string) => `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;

/** The tab names + gids of a link-shared sheet (read from its htmlview page). Empty = could not tell, caller falls back to the one tab in the link. */
export function parseTabs(html: string): { name: string; gid: string }[] {
  const out: { name: string; gid: string }[] = [];
  for (const m of html.matchAll(/\{name:\s*"((?:[^"\\]|\\.)*)"[^}]*?gid:\s*"(\d+)"/g)) {
    let name = m[1]; try { name = JSON.parse(`"${m[1]}"`); } catch { /* keep raw */ }
    if (!out.some((t) => t.gid === m[2])) out.push({ name, gid: m[2] });
  }
  return out;
}

async function getText(fetcher: typeof fetch, url: string) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(20_000), redirect: "follow" });
  if (!res.ok) throw new Error(res.status === 404 || res.status === 403 || res.status === 401 ? PRIVATE : `Google returned ${res.status}`);
  const text = await res.text();
  if (text.length > 5_000_000) throw new Error("The sheet is too large (over 5 MB)");
  return text;
}

export async function syncSheet(c: Ctx, id: string, fetcher: typeof fetch = fetch) {
  ownerOnly(c); feature(c, "sheet_sync", "Google Sheet sync");
  const s = await c.docs.get<SheetSource>("sheetSources", id);
  if (!s) throw notFound("Sheet not found");
  const total = { added: 0, duplicates: 0, invalid: 0, enquiries: 0, errors: [] as string[], tabs: [] as { tab: string; added: number; duplicates: number }[], skipped: [] as string[] };
  try {
    const sid = sheetId(s.url); if (!sid) throw new Error("Not a Google Sheet link");
    // 1) which tabs? (spec 3.2: all tabs are read, new tabs picked up automatically; the tab name is saved on the lead)
    let tabs: { name: string; gid?: string }[] = [];
    try { tabs = parseTabs(await getText(fetcher, `https://docs.google.com/spreadsheets/d/${sid}/htmlview`)); } catch (e) { if (e instanceof Error && e.message === PRIVATE) throw e; }
    const only = s.sheetTab && !/^all tabs$/i.test(s.sheetTab) ? s.sheetTab.trim().toLowerCase() : "";
    if (only && tabs.length) {
      tabs = tabs.filter((t) => t.name.trim().toLowerCase() === only);
      if (!tabs.length) throw new Error(`Tab "${s.sheetTab}" was not found in this sheet`);
    }
    if (!tabs.length) tabs = [{ name: s.sheetTab && !/^all tabs$/i.test(s.sheetTab) ? s.sheetTab : "Sheet1", gid: s.url.match(/[#&?]gid=(\d+)/)?.[1] }]; // could not list tabs: just the one in the link
    // 2) read each tab
    for (const t of tabs) {
      const text = await getText(fetcher, csvFor(sid, t.gid));
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error(PRIVATE);
      let rows;
      try { rows = csvToLeads(parseCsv(text), s.mapping); } catch (e) {
        if (tabs.length > 1) { total.skipped.push(`${t.name}: ${e instanceof Error ? e.message : "unreadable"}`); continue; } // a notes/summary tab without the lead columns
        throw e;
      }
      const r = await importLeads(c, rows.map((x) => ({ ...x, sheetTab: t.name })), `Sheet: ${s.name}`);
      total.added += r.added; total.duplicates += r.duplicates; total.invalid += r.invalid; total.enquiries += r.enquiries;
      for (const m of r.errors) if (total.errors.length < 20) total.errors.push(tabs.length > 1 ? `${t.name} · ${m}` : m);
      total.tabs.push({ tab: t.name, added: r.added, duplicates: r.duplicates });
    }
    if (!total.tabs.length) throw new Error(`No tab has the mapped columns. ${total.skipped.join("; ")}`);
  } catch (e) {
    await detached(() => c.docs.patch<SheetSource>("sheetSources", id, { status: "error", lastSync: nowIso() })); // survives the rollback of this request
    throw badRequest(e instanceof Error ? e.message : "Sync failed");
  }
  await c.docs.patch<SheetSource>("sheetSources", id, { status: "ok", lastSync: nowIso(), leadsImported: s.leadsImported + total.added });
  return total;
}

/** Manual CSV paste/upload from the Leads page. */
export async function importCsv(c: Ctx, raw: unknown) {
  office(c);
  const x = parse(z.object({ csv: z.string().min(5).max(5_000_000), mapping: z.record(z.string().max(80)).optional() }), raw);
  const rows = parseCsv(x.csv);
  const mapping = x.mapping ?? Object.fromEntries((rows[0] ?? []).map((h) => [h.trim().toLowerCase(), h.trim()]).filter(([k]) => (FIELDS as readonly string[]).includes(k)));
  if (!mapping.name || !mapping.phone) throw badRequest("The first row must have Name and Phone columns");
  return await importLeads(c, csvToLeads(rows, mapping), "CSV import");
}
