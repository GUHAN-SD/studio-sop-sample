"use client";
import * as React from "react";
import {
  RefreshCw,
  Sheet,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Trash2,
  Save,
  Layers,
  Search,
  ExternalLink,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { api, apiFetch, getToken } from "@/lib/api";
import * as seed from "@/lib/seed";
import { ago, phoneE164, uid, TODAY, nowIso, cn } from "@/lib/format";
import {
  CloudboardLeadsHeader,
  LeadsSalesNav,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";
import {
  Badge,
  Button,
  Confirm,
  EmptyState,
  Field,
  Input,
  Modal,
  toast,
} from "@/components/ui";
import type { SheetSource, SheetMappingField, Lead } from "@/lib/types";

export interface MappingRow {
  id: string;
  key: string;
  label: string;
  required?: boolean;
  sheetCol: string;
  error?: string;
  helper?: string;
  defaultCol?: string;
}

export interface CRMFieldDef {
  key: string;
  label: string;
  required?: boolean;
  defaultCol?: string;
  legacyKeys?: string[];
  helper?: string;
}

/**
 * 12 Required / Standard Lead Import Fields
 */
const DEFAULT_CRM_FIELDS: CRMFieldDef[] = [
  { key: "full_name", label: "Customer Name", required: true, defaultCol: "full_name", legacyKeys: ["name"], helper: "Customer full name" },
  { key: "phone_number", label: "Customer Phone", required: true, defaultCol: "phone_number", legacyKeys: ["phone"], helper: "Customer phone number" },
  { key: "email", label: "Customer Email", required: true, defaultCol: "email", helper: "Customer email" },
  { key: "city", label: "Customer Location", required: true, defaultCol: "city", helper: "City or town location" },
  { key: "whatsapp_number", label: "WhatsApp Number", required: true, defaultCol: "whatsapp_number", helper: "WhatsApp contact number" },
  { key: "service_occasion", label: "Service / Occasion", required: true, defaultCol: "service_occasion", legacyKeys: ["occasion"], helper: "Wedding, Birthday, Engagement, etc." },
  { key: "event_date", label: "Event Date", required: true, defaultCol: "event_date", legacyKeys: ["date"], helper: "Customer's event date" },
  { key: "created_time", label: "Lead Date & Time", required: true, defaultCol: "created_time", legacyKeys: ["created"], helper: "Lead creation date and time" },
  { key: "campaign_name", label: "Campaign Name", required: true, defaultCol: "campaign_name", legacyKeys: ["campaign"], helper: "Campaign name or ad campaign" },
  { key: "campaign_start_date", label: "Campaign Start Date", required: true, defaultCol: "campaign_start_date", helper: "Campaign start date" },
  { key: "campaign_end_date", label: "Campaign End Date", required: true, defaultCol: "campaign_end_date", helper: "Campaign end date" },
  { key: "platform", label: "Platform", required: true, defaultCol: "platform", helper: "Facebook, Instagram, Google, etc." },
];

/** Auto-matching regex patterns (SOP Ch 3.2). */
const MATCH_PATTERNS: Record<string, RegExp> = {
  full_name: /^(full[\s_]*name|lead[\s_]*name|client[\s_]*name|customer[\s_]*name|name)$/i,
  phone_number: /^(phone[\s_]*number|mobile[\s_]*number|contact[\s_]*number|phone|mobile|contact)$/i,
  email: /(e-?mail[\s_]*address|e-?mail|email)/i,
  city: /(city|location|town|district|place)/i,
  whatsapp_number: /(whats[\s_]*app[\s_]*number|whats[\s_]*app|wa[\s_]*number|whatsapp)/i,
  service_occasion: /(service[\s_]*occasion|service|event[\s_]*type|occasion|event|requirement|function)/i,
  event_date: /(event[\s_]*date|shoot[\s_]*date|function[\s_]*date|wedding[\s_]*date|date[\s_]*of[\s_]*event)/i,
  created_time: /(created[\s_]*time|lead[\s_]*date|created[\s_]*at|submission[\s_]*time|submitted[\s_]*at|timestamp)/i,
  campaign_name: /(campaign[\s_]*name|campaign|ad[\s_]*campaign|lead[\s_]*source|source)/i,
  campaign_start_date: /(campaign[\s_]*start[\s_]*date|campaign[\s_]*start|start[\s_]*date)/i,
  campaign_end_date: /(campaign[\s_]*end[\s_]*date|campaign[\s_]*end|end[\s_]*date)/i,
  platform: /(platform|ad[\s_]*platform|channel|publisher[\s_]*platform|source[\s_]*platform)/i,
};

const SAMPLE_COLUMNS = [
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
  "ad_set",
  "form_name",
  "notes",
  "budget",
  "venue",
];

const getStorageKey = (url: string, tab?: string) => {
  const idMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || url;
  return `ccm_mapping_${idMatch}_${(tab || "default").trim().toLowerCase()}`;
};

const loadSavedMapping = (url: string, tab?: string): MappingRow[] | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getStorageKey(url, tab));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const persistMapping = (url: string, tab: string | undefined, rows: MappingRow[]) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(url, tab), JSON.stringify(rows));
  } catch {}
};

/** Build rows for manual mapping. Defaults to standard column keys, editable manually. */
function buildAutoRows(previousRows?: MappingRow[]): MappingRow[] {
  return DEFAULT_CRM_FIELDS.map((df) => {
    const candidateKeys = [df.key, ...(df.legacyKeys || [])];
    const prev = previousRows?.find((p) => candidateKeys.includes(p.key));
    return {
      id: prev?.id || uid("f"),
      key: df.key,
      label: prev?.label || df.label,
      required: df.required,
      sheetCol: prev?.sheetCol ?? df.defaultCol ?? "",
      helper: df.helper,
      defaultCol: df.defaultCol,
    };
  });
}

/** Check duplicate CRM field labels. */
function validateRows(rows: MappingRow[]): MappingRow[] {
  const labelCounts: Record<string, number> = {};
  for (const r of rows) {
    const norm = r.label.trim().toLowerCase();
    if (norm) labelCounts[norm] = (labelCounts[norm] ?? 0) + 1;
  }

  return rows.map((r) => {
    const norm = r.label.trim().toLowerCase();
    const isDuplicate = norm ? labelCounts[norm] > 1 : false;
    const isRequiredMissing = r.required && !r.sheetCol.trim();

    let error: string | undefined = undefined;
    if (isDuplicate) {
      error = "Duplicate CRM field name";
    } else if (isRequiredMissing) {
      error = "Required column mapping missing";
    }

    return { ...r, error };
  });
}

/** Read the real header row of a public sheet (gviz CSV). */
async function readHeaders(url: string): Promise<string[] | null> {
  const id = url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1];
  if (!id) return null;
  try {
    const r = await fetch(
      `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&range=1:1`
    );
    if (!r.ok) return null;
    const line = (await r.text()).split("\n")[0] ?? "";
    const cols = line
      .split(/","|",|,"/)
      .map((c) => c.replace(/^"|"$/g, "").trim())
      .filter(Boolean);
    return cols.length ? cols : null;
  } catch {
    return null;
  }
}

/** Sheet "platform" column -> source: ig / instagram / fb / facebook / meta = Meta Ads; google / youtube = Google Ads. */
const sourceFromPlatform = (p?: string) => {
  const t = (p ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (/(^|[^a-z])(ig|fb)([^a-z]|$)|insta|facebook|meta/.test(t)) return "Meta Ads";
  if (/google|youtube|adwords/.test(t)) return "Google Ads";
  return undefined;
};

/** Small CSV reader (quotes, commas and line breaks inside quotes). */
function parseCsvText(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const DEFAULT_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1GMGJfZPgrgIBH6jK9yB4_roHwYzJFDuxCThgoLMYXtQ/edit?usp=sharing";

export default function SourcesPage() {
  const s = useStore();
  const [step, setStep] = React.useState<0 | 1 | 2>(0);

  // Modal State
  const [url, setUrl] = React.useState(DEFAULT_SHEET_URL);
  const [name, setName] = React.useState("Google Sheet Leads");
  const [sheetTab, setSheetTab] = React.useState("All Tabs");
  const [cols, setCols] = React.useState<string[]>(SAMPLE_COLUMNS);
  const [real, setReal] = React.useState(false);
  const [reading, setReading] = React.useState(false);

  // Two-column editable rows state
  const [rows, setRows] = React.useState<MappingRow[]>(() => buildAutoRows());

  // Syncing & Delete Sheet Source state
  const [syncing, setSyncing] = React.useState<string | null>(null);
  const [del, setDel] = React.useState<SheetSource | null>(null);

  // Validate rows whenever they change
  const validatedRows = React.useMemo(() => validateRows(rows), [rows]);

  const missingRequired = validatedRows.filter((r) => r.required && !r.sheetCol.trim());
  const allRequiredMapped = missingRequired.length === 0;
  const hasDuplicateLabels = validatedRows.some((r) => r.error === "Duplicate CRM field name");
  const canSaveAndSync = allRequiredMapped && !hasDuplicateLabels;

  // Step 1 -> Step 2: Read headers and prepare mapping
  const next = async () => {
    setReading(true);
    const h = await readHeaders(url);
    setReading(false);

    const availableCols = h && h.length > 0 ? h : SAMPLE_COLUMNS;
    setCols(availableCols);
    setReal(Boolean(h && h.length > 0));

    // Check if saved mapping exists for this sheet URL & tab
    const saved = loadSavedMapping(url, sheetTab);
    if (saved && saved.length > 0) {
      setRows(saved);
      toast("Reusing saved column mapping for this sheet");
    } else {
      setRows(buildAutoRows());
    }

    setStep(2);
  };

  // Update CRM field label
  const updateFieldLabel = (id: string, newLabel: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, label: newLabel } : r))
    );
  };

  // Update Google Sheet Column
  const updateFieldCol = (id: string, newCol: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, sheetCol: newCol } : r))
    );
  };

  // Build clean mapping record for store
  const buildMappingRecord = (): { mapping: Record<string, string>; fields: SheetMappingField[] } => {
    const mapping: Record<string, string> = {};
    const fields: SheetMappingField[] = [];

    for (const r of rows) {
      if (r.sheetCol.trim()) {
        mapping[r.key] = r.sheetCol.trim();
      }
      fields.push({
        id: r.id,
        key: r.key,
        label: r.label.trim(),
        required: r.required,
        sheetCol: r.sheetCol.trim(),
      });
    }

    return { mapping, fields };
  };

  // Save Mapping Only (without syncing)
  const handleSaveMappingOnly = () => {
    if (hasDuplicateLabels) {
      toast("Please resolve duplicate field names before saving", "bad");
      return;
    }

    buildMappingRecord();
    persistMapping(url, sheetTab, rows);
    toast("Mapping saved and will be reused for this sheet.");
  };

  // Connect & Sync
  const handleConnectAndSync = () => {
    if (!canSaveAndSync) {
      if (missingRequired.length > 0) {
        toast(`Please map all 12 required fields (*) before syncing (${missingRequired.length} missing)`, "bad");
      } else {
        toast("Please resolve duplicate field names before syncing", "bad");
      }
      return;
    }

    const { mapping, fields } = buildMappingRecord();
    persistMapping(url, sheetTab, rows);

    const newSource: SheetSource = {
      id: uid("ss"),
      name: name.trim() || "Google Sheet Leads",
      url,
      sheetTab: sheetTab || "All Tabs",
      mapping,
      fields,
      lastSync: nowIso(),
      status: "ok",
      leadsImported: 0,
    };

    s.upsert("sheetSources", newSource);
    s.log(
      "Leads",
      "Created",
      `Connected Google Sheet "${newSource.name}" with custom column mapping`,
      "/lead-list/sources"
    );

    setStep(0);
    setUrl(DEFAULT_SHEET_URL);
    setName("Google Sheet Leads");
    setSheetTab("All Tabs");
    sync(newSource);
    toast("Google Sheet connected & syncing leads!");
  };

  const resetToSheet1Only = () => {
    useStore.setState({
      leads: structuredClone(seed.leads),
      proposals: [],
      projects: [],
      payments: [],
      tasks: [],
      handovers: [],
      proofComments: [],
      expenses: [],
      blocks: [],
      messages: [],
    });
    toast("All demo data removed! Only Google Sheet (Sheet 1) leads remain.");
  };

  // Sync execution
  const sync = (src: SheetSource) => {
    setSyncing(src.id);
    // Backend mode: the server reads the real Google Sheet (every tab) and the screen is refreshed from it.
    if (getToken()) {
      (async () => {
        try {
          await api.putDoc("sheetSources", src); // make sure the server has this connection (and its column mapping) first
          const r = await apiFetch<{ added: number; duplicates: number; invalid: number; enquiries: number; tabs: { tab: string }[]; skipped: string[] }>(`/sheets/${src.id}/sync`, { method: "POST" });
          await s.syncFromBackend();
          toast(`Synced ${r.tabs.length} tab${r.tabs.length === 1 ? "" : "s"} — ${r.added} new lead${r.added === 1 ? "" : "s"}, ${r.duplicates} duplicate${r.duplicates === 1 ? "" : "s"} skipped${r.enquiries ? `, ${r.enquiries} new enquiry on existing leads` : ""}${r.invalid ? `, ${r.invalid} row${r.invalid === 1 ? "" : "s"} unreadable` : ""}${r.skipped.length ? ` (${r.skipped.length} tab skipped: no lead columns)` : ""}`, r.added || r.duplicates ? undefined : "bad");
        } catch (e) {
          s.patch("sheetSources", src.id, { status: "error", lastSync: nowIso() });
          toast(e instanceof Error ? e.message : "Sync failed", "bad");
        } finally { setSyncing(null); }
      })();
      return;
    }
    // No backend (demo mode): read the real Google Sheet straight from the browser (one tab: the one named, the one in the link, or the first).
    (async () => {
      try {
        const id = src.url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1];
        if (!id) throw new Error("Not a Google Sheet link");
        const gid = src.url.match(/[#&?]gid=(\d+)/)?.[1];
        const tab = src.sheetTab && !/^all tabs$/i.test(src.sheetTab) ? src.sheetTab : "";
        const q = tab ? `&sheet=${encodeURIComponent(tab)}` : gid ? `&gid=${gid}` : "";
        const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${q}`);
        const text = await res.text();
        if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error("The sheet is private. Share it as “Anyone with the link can view”.");
        const [head = [], ...body] = parseCsvText(text);
        const m = src.mapping || {};
        const col = (...keys: string[]) => {
          const h = keys.map((k) => m[k]).find(Boolean);
          return h ? head.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase()) : -1;
        };
        const c = {
          name: col("full_name", "name"), phone: col("phone_number", "phone"), email: col("email"), city: col("city"), wa: col("whatsapp_number"),
          occ: col("service_occasion", "occasion"), date: col("event_date", "date"), created: col("created_time", "created"),
          camp: col("campaign_name", "campaign"), cs: col("campaign_start_date"), ce: col("campaign_end_date"), plat: col("platform"),
        };
        if (c.name < 0 || c.phone < 0) throw new Error(`Could not find the "${m.full_name || m.name}" / "${m.phone_number || m.phone}" columns in the sheet`);
        const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() || undefined : undefined);
        const toIso = (v?: string) => {
          if (!v) return undefined;
          const d = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
          const t = d ? new Date(`${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}T00:00:00+05:30`) : new Date(v);
          return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
        };
        const dateOnly = (v?: string) => toIso(v)?.slice(0, 10);
        let added = 0, dup = 0, bad = 0;
        for (const r of body) {
          const name = get(r, c.name), rawPhone = get(r, c.phone);
          if (!name || !rawPhone || rawPhone.replace(/\D/g, "").length < 10) { bad++; continue; }
          const before = useStore.getState().leads.length;
          const phone = phoneE164(rawPhone);
          const occasion = get(r, c.occ) || "Wedding";
          const lead = useStore.getState().createLead({
            name, phone, occasion, budget: "flexible", source: sourceFromPlatform(get(r, c.plat)) ?? "Google Sheet", email: get(r, c.email), city: get(r, c.city), whatsappNumber: get(r, c.wa),
            campaign: get(r, c.camp), campaignStartDate: dateOnly(get(r, c.cs)), campaignEndDate: dateOnly(get(r, c.ce)), platform: get(r, c.plat),
            sheetTab: tab || "Sheet1", notes: `Imported from ${src.name}`,
            events: [{ id: uid("le"), name: occasion, date: dateOnly(get(r, c.date)), venue: undefined }],
          } as any);
          if (useStore.getState().leads.length > before) {
            added++;
            const at = toIso(get(r, c.created));
            if (at) useStore.getState().patch("leads", lead.id, { createdAt: at });
          } else dup++;
        }
        s.patch("sheetSources", src.id, { lastSync: nowIso(), leadsImported: src.leadsImported + added, status: "ok" });
        s.log("Leads", "Created", `Synced ${added} lead${added === 1 ? "" : "s"} from Google Sheet "${src.name}"`, "/lead-list");
        toast(`Synced — ${added} new lead${added === 1 ? "" : "s"}, ${dup} duplicate${dup === 1 ? "" : "s"} skipped${bad ? `, ${bad} unreadable row${bad === 1 ? "" : "s"}` : ""}`, added || dup ? undefined : "bad");
      } catch (e) {
        s.patch("sheetSources", src.id, { status: "error", lastSync: nowIso() });
        toast(e instanceof Error ? e.message : "Sync failed", "bad");
      } finally { setSyncing(null); }
    })();
  };

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardLeadsHeader
        backHref="/lead-list"
        backLabel="Leads"
        title="Lead sources"
        subtitle="Digital-marketing leads from Google Sheets sync here every 15 minutes"
        breadcrumbLabel="Lead sources"
        breadcrumbCount={s.sheetSources.length}
        icon={<Sheet size={20} />}
        actions={
          <button
            type="button"
            onClick={() => {
              setUrl(DEFAULT_SHEET_URL);
              setName("Google Sheet Leads");
              setSheetTab("All Tabs");
              setStep(1);
            }}
            className={CLOUDBOARD_BTN_PRIMARY}
          >
            <Plus size={15} />
            <span>Connect Google Sheet</span>
          </button>
        }
      />

      <div className="space-y-6 px-5 pt-6 sm:px-8">
        <LeadsSalesNav />

        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs text-[#1C0D06]">
          <Sheet size={15} className="mt-0.5 shrink-0 text-[#C48A5A]" />
          <div>
            All tabs (January, February…) are read; new month tabs are picked up
            automatically. Duplicates are skipped by phone number. Editable
            column mappings are saved per sheet.
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {s.sheetSources.length === 0 && (
            <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] md:col-span-2">
              <EmptyState
                icon={<Sheet size={22} />}
                title="No sheets connected"
                text="Connect the Google Sheet where your Meta / Google ads leads land."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(DEFAULT_SHEET_URL);
                      setName("Google Sheet Leads");
                      setSheetTab("All Tabs");
                      setStep(1);
                    }}
                    className={CLOUDBOARD_BTN_PRIMARY}
                  >
                    <Plus size={15} />
                    <span>Connect Google Sheet</span>
                  </button>
                }
              />
            </div>
          )}

          {s.sheetSources.map((src) => {
            const mappingEntries = Object.entries(src.mapping);
            return (
              <div
                key={src.id}
                className="flex flex-col justify-between overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 border-b border-[#E7D6C1] px-6 py-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
                        <Sheet size={18} />
                      </span>
                      <div>
                        <div className="text-[15px] font-bold text-[#1C0D06]">
                          {src.name}
                        </div>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#C48A5A] hover:underline"
                        >
                          <Link2 size={12} />
                          <span>Open sheet</span>
                          <ExternalLink size={10} />
                        </a>
                      </div>
                    </div>

                    {src.status === "ok" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#6B4A3A]">
                        <CheckCircle2 size={12} />
                        <span>Connected</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
                        <AlertTriangle size={12} />
                        <span>Access lost</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 px-6 pt-4 text-xs">
                    <div>
                      <div className="text-[#6E5340]">Last synced</div>
                      <div className="mt-0.5 font-bold text-[#1C0D06]">
                        {ago(src.lastSync)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E5340]">Leads imported</div>
                      <div className="mt-0.5 font-mono font-extrabold text-[#1C0D06] tabular">
                        {src.leadsImported}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E5340]">Tab</div>
                      <div className="mt-0.5 truncate font-bold text-[#C48A5A]">
                        {src.sheetTab || "All Tabs"}
                      </div>
                    </div>
                  </div>

                  {/* Column Mapping Preview */}
                  <div className="mx-6 mt-4 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3.5 text-xs">
                    <div className="mb-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                        Column Mapping ({mappingEntries.length} fields)
                      </span>
                    </div>

                    <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                      {mappingEntries.slice(0, 12).map(([k, v]) => {
                        const label =
                          src.fields?.find((f) => f.key === k)?.label ||
                          DEFAULT_CRM_FIELDS.find(
                            (f) => f.key === k || f.legacyKeys?.includes(k)
                          )?.label ||
                          k;
                        return (
                          <div
                            key={k}
                            className="flex items-center justify-between rounded-lg border border-[#E7D6C1] bg-white px-2.5 py-1 text-[11px]"
                          >
                            <span className="max-w-[95px] truncate text-[#6E5340]">
                              {label}:
                            </span>
                            <span className="max-w-[95px] truncate font-mono font-semibold text-[#1C0D06]">
                              {v}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {mappingEntries.length > 12 && (
                      <div className="mt-1 text-right text-[10.5px] text-[#6E5340]">
                        +{mappingEntries.length - 12} more mapped fields
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7D6C1] px-6 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sync(src)}
                      disabled={syncing === src.id}
                      className={CLOUDBOARD_BTN_SECONDARY}
                    >
                      <RefreshCw
                        size={13}
                        className={cn(
                          "text-[#C48A5A]",
                          syncing === src.id && "animate-spin"
                        )}
                      />
                      <span>
                        {syncing === src.id ? "Syncing…" : "Sync now"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={resetToSheet1Only}
                      title="Remove all other data and keep only Sheet 1 leads"
                      className="rounded-xl px-3 py-2 text-xs font-semibold text-[#6E5340] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                    >
                      Keep Only Sheet 1 Leads
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDel(src)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 size={13} />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1 MODAL: CONNECT GOOGLE SHEET */}
      <Modal
        open={step === 1}
        onClose={() => setStep(0)}
        title="Connect Google Sheet"
        width={520}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStep(0)}>
              Cancel
            </Button>
            <Button disabled={!/docs\.google\.com\/spreadsheets/.test(url) || reading} onClick={next}>
              {reading ? "Reading sheet headers…" : "Next: Map Columns"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Button
            variant="secondary"
            block
            onClick={() => toast("Signed in with Google (read-only access) — demo", "info")}
          >
            Sign in with Google (read-only)
          </Button>

          <Field label="Sheet link" required helper="Paste the full Google Sheets link (shared as 'Anyone with the link can view')">
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Sheet Name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Meta Ads Leads"
              />
            </Field>
            <Field label="Specific Tab (Optional)" helper="e.g. Sheet1, Leads 2026">
              <Input
                value={sheetTab}
                onChange={(e) => setSheetTab(e.target.value)}
                placeholder="All Tabs"
              />
            </Field>
          </div>
        </div>
      </Modal>

      {/* STEP 2 MODAL: EDITABLE TWO-COLUMN MAP COLUMNS UI */}
      <Modal
        open={step === 2}
        onClose={() => setStep(0)}
        title="Map Columns — Google Sheets Lead Import"
        width={700}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              variant="secondary"
              onClick={() => setStep(1)}
            >
              Back
            </Button>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                icon={<Save size={15} />}
                onClick={handleSaveMappingOnly}
              >
                Save Mapping
              </Button>

              <Button
                disabled={!canSaveAndSync}
                icon={<CheckCircle2 size={15} />}
                onClick={handleConnectAndSync}
              >
                Connect & Sync
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Header Info Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-page p-3 border border-line text-xs">
            <div className="flex items-center gap-2">
              <Sheet size={16} className="text-ok shrink-0" />
              <div className="min-w-0">
                <span className="font-semibold text-ink">{name || "Google Sheet"}</span>
                <span className="text-muted ml-2">Tab: <b className="text-ink">{sheetTab || "All Tabs"}</b></span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge tone={allRequiredMapped ? "ok" : "warn"}>
                {allRequiredMapped ? "All 12 fields mapped (*)" : `${12 - missingRequired.length}/12 fields mapped (*)`}
              </Badge>
              <Badge tone={real ? "ok" : "warn"}>
                {real ? `✓ Live headers detected (${cols.length})` : "Manual mapping mode"}
              </Badge>
            </div>
          </div>

          {/* Validation Warnings */}
          {missingRequired.length > 0 && (
            <div className="rounded-xl border border-bad/30 bg-bad-soft/20 p-2.5 text-xs text-bad flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                <b>Required mappings missing:</b> All fields marked with (*) must be mapped to sheet columns before syncing.
                {missingRequired.length <= 4 && (
                  <span className="ml-1 text-bad/90 font-medium">
                    (Missing: {missingRequired.map((m) => `${m.label} *`).join(", ")})
                  </span>
                )}
                {missingRequired.length > 4 && (
                  <span className="ml-1 text-bad/90 font-medium">
                    ({missingRequired.length} fields remaining to map)
                  </span>
                )}
              </span>
            </div>
          )}

          {hasDuplicateLabels && (
            <div className="rounded-xl border border-bad/40 bg-bad-soft/30 p-2.5 text-xs text-bad flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                <b>Duplicate labels detected:</b> Each CRM field name on the left must be unique.
              </span>
            </div>
          )}

          {/* Two-Column Editable Table */}
          <div className="border border-line rounded-xl overflow-hidden shadow-sm">
            <div className="max-h-[52vh] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-page/80 border-b border-line text-[11px] font-semibold text-muted uppercase sticky top-0 z-10 backdrop-blur-sm">
                  <tr>
                    <th className="py-2.5 px-3 w-1/2">CRM Field Name</th>
                    <th className="py-2.5 px-3 w-1/2">Google Sheet Column</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {validatedRows.map((f) => (
                    <tr
                      key={f.id}
                      className={cn(
                        "transition-colors hover:bg-page/40",
                        f.error && "bg-bad-soft/5"
                      )}
                    >
                      {/* Left: CRM Field Name (Editable label) */}
                      <td className="py-2 px-3 align-top w-1/2">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={f.label}
                            onChange={(e) => updateFieldLabel(f.id, e.target.value)}
                            placeholder="CRM Field Name"
                            className={cn(
                              "w-full rounded-lg border bg-card px-2.5 py-1.5 text-xs text-ink outline-none transition-all pr-6",
                              f.error === "Duplicate CRM field name"
                                ? "border-bad bg-bad-soft/10 text-bad font-semibold"
                                : "border-line focus:border-brand focus:ring-1 focus:ring-brand/30"
                            )}
                          />
                          {f.required && (
                            <span
                              className="absolute right-2 text-bad font-bold text-sm select-none"
                              title="Required field for lead creation"
                            >
                              *
                            </span>
                          )}
                        </div>
                        {f.helper && !f.error && (
                          <div className="text-[10px] text-muted/70 mt-0.5 truncate select-none">
                            {f.helper}
                          </div>
                        )}
                        {f.error && (
                          <div className="text-[10.5px] text-bad mt-0.5 leading-tight">
                            {f.error}
                          </div>
                        )}
                      </td>

                      {/* Right: Google Sheet Column (Manual text input - no suggestions) */}
                      <td className="py-2 px-3 align-top w-1/2">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={f.sheetCol}
                            onChange={(e) => updateFieldCol(f.id, e.target.value)}
                            placeholder={f.defaultCol ? `e.g. ${f.defaultCol}` : "Type sheet column name"}
                            className={cn(
                              "w-full rounded-lg border bg-card px-2.5 py-1.5 text-xs text-ink outline-none transition-all pr-6",
                              f.required && !f.sheetCol.trim()
                                ? "border-bad bg-bad-soft/10 text-bad placeholder:text-bad/50 focus:border-bad focus:ring-1 focus:ring-bad/30"
                                : f.sheetCol
                                ? "border-line font-medium text-ink focus:border-brand focus:ring-1 focus:ring-brand/30"
                                : "border-line text-muted placeholder:text-muted/60 focus:border-brand"
                            )}
                          />
                          {f.sheetCol && (
                            <button
                              type="button"
                              onClick={() => updateFieldCol(f.id, "")}
                              className="absolute right-2 text-muted hover:text-bad text-xs font-bold p-0.5 rounded transition-colors"
                              title="Clear column"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                        {f.required && !f.sheetCol.trim() && (
                          <div className="text-[10.5px] text-bad mt-0.5 leading-tight">
                            Required column mapping missing
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Bar */}
            <div className="p-2.5 bg-page/50 border-t border-line flex items-center justify-between text-xs">
              <span className="text-[11.5px] font-medium text-ink">
                12 Lead Import Fields
              </span>
              <span className="text-[11px] text-muted">
                {validatedRows.filter((r) => r.sheetCol.trim()).length} of {validatedRows.length} columns mapped
              </span>
            </div>
          </div>

          <div className="text-[11.5px] text-muted flex items-center gap-1.5">
            <Layers size={13} className="shrink-0 text-brand" />
            <span>
              Values from mapped Google Sheet columns will be directly imported into CRM leads upon syncing.
            </span>
          </div>
        </div>
      </Modal>

      {/* CONFIRM DISCONNECT SHEET MODAL */}
      <Confirm
        open={Boolean(del)}
        onClose={() => setDel(null)}
        danger
        title="Disconnect sheet?"
        text="Existing leads stay in CRM. New rows from this Google Sheet will no longer sync."
        confirmLabel="Disconnect"
        onConfirm={() => {
          if (del) {
            s.remove("sheetSources", del.id);
            toast("Google Sheet disconnected");
          }
        }}
      />
    </div>
  );
}
