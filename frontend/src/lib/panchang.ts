"use client";
/**
 * Panchangam data for the Shoot Calendar: festivals, government holidays, muhurtham suggestions, Rahu Kalam, Gowri.
 * Computed offline by `panchang-ts` (loaded on demand so it stays out of the main bundle).
 * The Tamil date, tithi and moon-day markers come from `tamil-calendar.ts`.
 */
import type * as PT from "panchang-ts";
import { packOf, type VirathamKey } from "./panchang-data";
import { tamilDay, tithiAtSunrise, ruleFestivalName, festivalName, type Lang } from "./tamil-calendar";

export type PanchangLib = typeof PT;

/* ------------------------------ place ------------------------------ */
export interface City { key: string; en: string; ta: string; lat: number; lon: number; elev: number }
/** Sunrise-based times (Rahu Kalam, Gowri, tithi at sunrise) are for Erode; they differ by a few minutes elsewhere in Tamil Nadu. */
export const CITIES: City[] = [{ key: "erode", en: "Erode", ta: "ஈரோடு", lat: 11.341, lon: 77.717, elev: 183 }];
export const cityOf = (key: string) => CITIES.find((c) => c.key === key) ?? CITIES[0];

/* ------------------------------ icons ------------------------------ */
export type IconKey =
  | "flame" | "sparkles" | "wheat" | "sunrise" | "flower" | "wrench" | "book" | "bell" | "star" | "flag" | "church"
  | "crescent" | "newmoon" | "fullmoon" | "eclipse" | "party";

/* ------------------------------ muhurtham events ------------------------------ */
export type EventKey = "vivah" | "karnavedha" | "vahan";
export type EventIcon = "gem" | "house" | "flower" | "baby" | "ear" | "car";
export interface MuhurthamEvent { key: EventKey; en: string; ta: string; rule: keyof PanchangLib; avoidMonths: number[]; icon: EventIcon }
/** Tamil months (0 = Chithirai) traditionally avoided for housewarmings: Aadi, Purattasi, Margazhi. */
const AVOID = [3, 5, 8];
export const EVENTS: MuhurthamEvent[] = [
  { key: "vivah", en: "Muhurtham day", ta: "முகூர்த்த நாள்", rule: "vivahRule", avoidMonths: AVOID, icon: "gem" },
  { key: "karnavedha", en: "Ear piercing", ta: "காது குத்து", rule: "karnavedhaRule", avoidMonths: [], icon: "ear" },
  { key: "vahan", en: "New vehicle", ta: "புது வாகனம்", rule: "vahanKharidiRule", avoidMonths: [], icon: "car" },
];
export const eventOf = (key: string) => EVENTS.find((e) => e.key === key) ?? EVENTS[0];
/** Days the library passes are suggested; at or above this score they are shown as strong days. */
export const STRONG_SCORE = 80;

/* ------------------------------ festival catalogue ------------------------------ */
export interface Fest { id: string; ta: string; en: string; level: "major" | "minor"; icon: IconKey }
/** Library festival keys we show (the library also lists North Indian festivals that Tamil studios do not need). */
const CATALOGUE: Record<string, Omit<Fest, "id">> = {
  puthandu: { ta: "தமிழ் புத்தாண்டு", en: "Tamil New Year", level: "major", icon: "sunrise" },
  pongal: { ta: "தைப் பொங்கல்", en: "Thai Pongal", level: "major", icon: "wheat" },
  maha_shivaratri: { ta: "மகா சிவராத்திரி", en: "Maha Shivaratri", level: "major", icon: "flame" },
  rama_navami: { ta: "ராம நவமி", en: "Rama Navami", level: "major", icon: "bell" },
  hanuman_jayanti: { ta: "அனுமன் ஜெயந்தி", en: "Hanuman Jayanti", level: "major", icon: "bell" },
  akshaya_tritiya: { ta: "அட்சய திருதியை", en: "Akshaya Tritiya", level: "major", icon: "star" },
  varamahalakshmi: { ta: "வரலட்சுமி விரதம்", en: "Varalakshmi Vratham", level: "major", icon: "flower" },
  yajur_upakarma: { ta: "ஆவணி அவிட்டம்", en: "Avani Avittam", level: "major", icon: "bell" },
  krishna_janmashtami: { ta: "கிருஷ்ண ஜெயந்தி", en: "Krishna Jayanthi", level: "major", icon: "bell" },
  ganesh_chaturthi: { ta: "விநாயகர் சதுர்த்தி", en: "Vinayagar Chathurthi", level: "major", icon: "flower" },
  onam: { ta: "ஓணம்", en: "Onam", level: "major", icon: "flower" },
  mahalaya_amavasya: { ta: "மகாளய அமாவாசை", en: "Mahalaya Amavasai", level: "major", icon: "newmoon" },
  navaratri: { ta: "நவராத்திரி தொடக்கம்", en: "Navaratri begins", level: "major", icon: "flower" },
  durga_ashtami: { ta: "துர்காஷ்டமி", en: "Durga Ashtami", level: "minor", icon: "flower" },
  maha_navami: { ta: "ஆயுத பூஜை", en: "Ayudha Pooja", level: "major", icon: "wrench" },
  dussehra: { ta: "விஜயதசமி", en: "Vijayadasami", level: "major", icon: "book" },
  diwali: { ta: "தீபாவளி", en: "Deepavali", level: "major", icon: "sparkles" },
  karthigai_deepam: { ta: "கார்த்திகை தீபம்", en: "Karthigai Deepam", level: "major", icon: "flame" },
  guru_purnima: { ta: "குரு பௌர்ணமி", en: "Guru Pournami", level: "minor", icon: "fullmoon" },
  nag_panchami: { ta: "நாக பஞ்சமி", en: "Nag Panchami", level: "minor", icon: "flame" },
  vaishnava_ekadashi: { ta: "ஏகாதசி", en: "Ekadashi", level: "minor", icon: "fullmoon" },
  pradosha: { ta: "பிரதோஷம்", en: "Pradosham", level: "minor", icon: "fullmoon" },
  sankashti_chaturthi: { ta: "சங்கடஹர சதுர்த்தி", en: "Sankatahara Chathurthi", level: "minor", icon: "fullmoon" },
  dakshinayana: { ta: "தட்சிணாயனம் தொடக்கம்", en: "Dakshinayanam begins", level: "minor", icon: "star" },
  chandra_grahan: { ta: "சந்திர கிரகணம்", en: "Lunar eclipse", level: "major", icon: "eclipse" },
  surya_grahan: { ta: "சூரிய கிரகணம்", en: "Solar eclipse", level: "major", icon: "eclipse" },
};

/* ------------------------------ helpers ------------------------------ */
const IST_MS = 5.5 * 3600 * 1000;
/** The library returns each day as the UTC instant of its local midnight; turn it into the IST yyyy-mm-dd. */
export const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

/** "2026-12-05T09:17:10.631+05:30" -> "9:17 AM" */
export const fmtTime = (local: string) => {
  const h = Number(local.slice(11, 13)), m = local.slice(14, 16);
  return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
};
export const fmtRange = (p: { startLocal: string; endLocal: string }) => `${fmtTime(p.startLocal)} – ${fmtTime(p.endLocal)}`;

let libPromise: Promise<PanchangLib> | null = null;
let libCache: PanchangLib | null = null;
export const loadPanchang = (): Promise<PanchangLib> =>
  (libPromise ??= import("panchang-ts").then((m) => (libCache = m as PanchangLib)));
export const panchangLib = () => libCache;

const geo = (c: City) => ({ latitude: c.lat, longitude: c.lon, elevation: c.elev });
const OPTS = { timezone: 330 } as const;
const HOME = CITIES[0].key;

/* ------------------------------ government holidays ------------------------------ */
export interface Gov { id: string; ta: string; en: string; icon: IconKey; festId?: string; official: boolean; /** from the printed calendar of that year */ print?: boolean; moon?: boolean }
type GovName = Omit<Gov, "id" | "official">;
const GOV: Record<string, GovName> = {
  newyear: { ta: "ஆங்கில புத்தாண்டு", en: "New Year's Day", icon: "party" },
  pongal: { ta: "பொங்கல்", en: "Pongal", icon: "wheat", festId: "pongal" },
  thiruvalluvar: { ta: "திருவள்ளுவர் தினம்", en: "Thiruvalluvar Day", icon: "book" },
  uzhavar: { ta: "உழவர் திருநாள்", en: "Uzhavar Thirunal", icon: "wheat" },
  republic: { ta: "குடியரசு தினம்", en: "Republic Day", icon: "flag" },
  thaipoosam: { ta: "தைப்பூசம்", en: "Thai Poosam", icon: "flame", festId: "thaiPoosam" },
  telugu: { ta: "தெலுங்கு புத்தாண்டு", en: "Telugu New Year", icon: "sunrise" },
  ramzan: { ta: "ரம்ஜான்", en: "Ramzan", icon: "crescent", moon: true },
  mahavir: { ta: "மகாவீர் ஜெயந்தி", en: "Mahaveer Jayanthi", icon: "star" },
  goodfriday: { ta: "புனித வெள்ளி", en: "Good Friday", icon: "church" },
  tamilny: { ta: "தமிழ் புத்தாண்டு / அம்பேத்கர் பிறந்தநாள்", en: "Tamil New Year / Ambedkar Jayanti", icon: "sunrise", festId: "puthandu" },
  mayday: { ta: "மே தினம்", en: "May Day", icon: "flag" },
  bakrid: { ta: "பக்ரீத்", en: "Bakrid", icon: "crescent", moon: true },
  muharram: { ta: "முஹர்ரம்", en: "Muharram", icon: "crescent", moon: true },
  independence: { ta: "சுதந்திர தினம்", en: "Independence Day", icon: "flag" },
  milad: { ta: "மிலாதுன் நபி", en: "Milad-un-Nabi", icon: "crescent", moon: true },
  krishna: { ta: "கிருஷ்ண ஜெயந்தி", en: "Krishna Jayanthi", icon: "bell", festId: "krishna_janmashtami" },
  vinayagar: { ta: "விநாயகர் சதுர்த்தி", en: "Vinayagar Chathurthi", icon: "flower", festId: "ganesh_chaturthi" },
  gandhi: { ta: "காந்தி ஜெயந்தி", en: "Gandhi Jayanthi", icon: "flag" },
  ayudha: { ta: "ஆயுத பூஜை", en: "Ayudha Pooja", icon: "wrench", festId: "maha_navami" },
  vijayadasami: { ta: "விஜயதசமி", en: "Vijayadasami", icon: "book", festId: "dussehra" },
  deepavali: { ta: "தீபாவளி", en: "Deepavali", icon: "sparkles", festId: "diwali" },
  christmas: { ta: "கிறிஸ்துமஸ்", en: "Christmas", icon: "church" },
  indmilad: { ta: "சுதந்திர தினம் / மிலாதுன் நபி", en: "Independence Day / Milad-un-Nabi", icon: "flag" },
};
/** Official Tamil Nadu public holidays: G.O. Ms. No. 708, Public (Miscellaneous), 11 Nov 2025 (bank-only 1 April left out). */
const OFFICIAL: Record<number, [string, string][]> = {
  2026: [
    ["01-01", "newyear"], ["01-15", "pongal"], ["01-16", "thiruvalluvar"], ["01-17", "uzhavar"], ["01-26", "republic"], ["02-01", "thaipoosam"],
    ["03-19", "telugu"], ["03-21", "ramzan"], ["03-31", "mahavir"], ["04-03", "goodfriday"], ["04-14", "tamilny"], ["05-01", "mayday"],
    ["05-28", "bakrid"], ["06-26", "muharram"], ["08-15", "independence"], ["08-26", "milad"], ["09-04", "krishna"], ["09-14", "vinayagar"],
    ["10-02", "gandhi"], ["10-19", "ayudha"], ["10-20", "vijayadasami"], ["11-08", "deepavali"], ["12-25", "christmas"],
  ],
};
export const hasOfficialList = (year: number) => year in OFFICIAL || !!packOf(year);
export const hasMuhurthamList = (year: number) => !!packOf(year);

/** Easter Sunday (Gregorian), Anonymous Gregorian algorithm. */
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Islamic dates (civil calendar) in India time. Moon sighting can move them by a day. */
function islamicDays(year: number) {
  const f = new Intl.DateTimeFormat("en-u-ca-islamic-civil-nu-latn", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric" });
  const out: Record<string, string> = {};
  for (let i = 0; i < 366; i++) {
    const date = addDays(`${year}-01-01`, i);
    if (!date.startsWith(String(year))) break;
    const parts = f.formatToParts(new Date(`${date}T06:00:00+05:30`));
    const m = Number(parts.find((p) => p.type === "month")?.value), d = Number(parts.find((p) => p.type === "day")?.value);
    if (m === 10 && d === 1) out[date] = "ramzan";
    else if (m === 12 && d === 10) out[date] = "bakrid";
    else if (m === 1 && d === 10) out[date] = "muharram";
    else if (m === 3 && d === 12) out[date] = "milad";
  }
  return out;
}

const govCache = new Map<string, Map<string, Gov>>();
/** Tamil Nadu government holidays of a year, keyed by IST date. Official list where notified, otherwise calculated. */
export function govHolidaysOfYear(lib: PanchangLib | null, year: number): Map<string, Gov> {
  const ck = `${year}|${lib ? 1 : 0}`;
  const hit = govCache.get(ck);
  if (hit) return hit;
  const out = new Map<string, Gov>();
  const put = (date: string, id: string, official: boolean) => {
    if (!out.has(date)) out.set(date, { id, official, ...GOV[id] });
  };
  const pack = packOf(year);
  if (pack) {
    for (const [md, id] of pack.gov) { const date = `${year}-${md}`; if (!out.has(date)) out.set(date, { id, official: true, print: true, ...GOV[id] }); }
  } else if (OFFICIAL[year]) {
    for (const [md, id] of OFFICIAL[year]) put(`${year}-${md}`, id, true);
  } else {
    const y = String(year);
    put(`${y}-01-01`, "newyear", false); put(`${y}-01-26`, "republic", false); put(`${y}-04-14`, "tamilny", false); put(`${y}-05-01`, "mayday", false);
    put(`${y}-08-15`, "independence", false); put(`${y}-10-02`, "gandhi", false); put(`${y}-12-25`, "christmas", false);
    put(addDays(easter(year), -2), "goodfriday", false);
    for (const [date, id] of Object.entries(islamicDays(year))) put(date, id, false);
    for (let d = `${y}-01-10`; d <= `${y}-03-05`; d = addDays(d, 1)) if (tamilDay(d).rule === "thaiPoosam") put(d, "thaipoosam", false);
    if (lib) {
      const fests = festivalsOfYear(lib, year, HOME);
      const find = (festId: string) => [...fests.entries()].find(([, l]) => l.some((f) => f.id === festId))?.[0];
      const pg = pongalDate(lib, year);
      if (pg) { put(pg, "pongal", false); put(addDays(pg, 1), "thiruvalluvar", false); put(addDays(pg, 2), "uzhavar", false); }
      const map: [string, string][] = [["krishna_janmashtami", "krishna"], ["ganesh_chaturthi", "vinayagar"], ["maha_navami", "ayudha"], ["dussehra", "vijayadasami"], ["diwali", "deepavali"]];
      for (const [festId, id] of map) { const d = find(festId); if (d) put(d, id, false); }
      try {
        const ug = lib.computeFestivalsForYear(year, geo(cityOf(HOME)), { ...OPTS, region: "tamil-nadu" }).find((r) => r.festival.key === "ugadi");
        if (ug) {
          const u = istDate(ug.date);
          put(u, "telugu", false);
          // Mahaveer Jayanthi: Chaitra Shukla Trayodashi (tithi 13 at sunrise, or the day that holds it between two sunrises)
          for (let i = 10; i <= 16; i++) {
            const d = addDays(u, i), t0 = tithiAtSunrise(d);
            if (t0 === 13 || (t0 === 12 && tithiAtSunrise(addDays(d, 1)) === 14)) { put(d, "mahavir", false); break; }
          }
        }
      } catch { /* outside the library's range */ }
    }
  }
  govCache.set(ck, out);
  return out;
}

/** Thai Pongal: the day of the Makara Sankranti, or the next day when the Sun enters Makara at or after noon (matches the TN government lists 2023-2026). */
function pongalDate(lib: PanchangLib, year: number): string | null {
  try {
    const s = lib.computeSankrantisForYear(year, geo(cityOf(HOME)), OPTS).find((x) => x.rashi === 9);
    if (!s) return null;
    const ist = new Date(s.moment.getTime() + IST_MS);
    const day = ist.toISOString().slice(0, 10);
    return ist.getUTCHours() >= 12 ? addDays(day, 1) : day;
  } catch { return null; }
}

/* ------------------------------ yearly lists (cached) ------------------------------ */
const festCache = new Map<string, Map<string, Fest[]>>();
/** Festivals of one year for a city, keyed by IST date. */
export function festivalsOfYear(lib: PanchangLib, year: number, cityKey: string): Map<string, Fest[]> {
  const ck = `${year}|${cityKey}`;
  const hit = festCache.get(ck);
  if (hit) return hit;
  const out = new Map<string, Fest[]>();
  const add = (day: string, f: Fest) => { const l = out.get(day) ?? []; if (!l.some((x) => x.id === f.id)) l.push(f); out.set(day, l); };
  try {
    const rows = lib.computeFestivalsForYear(year, geo(cityOf(cityKey)), { ...OPTS, region: "tamil-nadu" });
    for (const r of rows) {
      const cat = CATALOGUE[r.festival.key];
      if (!cat || r.festival.key === "pongal") continue; // Pongal is dated by our own rule below
      add(istDate(r.date), { id: r.festival.key, ...cat });
    }
    const pg = pongalDate(lib, year);
    if (pg) add(pg, { id: "pongal", ...CATALOGUE.pongal });
  } catch { /* year outside the library's range: no festivals, the Tamil-date markers still work */ }
  festCache.set(ck, out);
  return out;
}

/** Score of a day that comes from our own calculation (not from a printed panchangam). */
export const APPROX_SCORE = 1;
const muhCache = new Map<number, Map<string, number>>();
/**
 * Muhurtham days of one year: IST date -> score. A year with a printed list (panchang-data.ts) uses it exactly
 * (100 = highlighted Valarpirai muhurtham). Other years get a calculated, approximate list (APPROX_SCORE) that must be
 * checked against that year's panchangam: it matches a printed Tamil list only about two days in three.
 */
export function muhurthamOfYear(lib: PanchangLib | null, year: number, cityKey: string = HOME, eventKey: EventKey = "vivah"): Map<string, number> {
  const pack = packOf(year);
  const ck = pack ? year : -year;
  const hit = muhCache.get(ck);
  if (hit && (pack || lib)) return hit;
  const out = new Map<string, number>();
  if (pack) {
    for (const m of pack.muhurtham) out.set(`${year}-${m.d}`, m.valar ? 100 : 60);
  } else if (lib) {
    const ev = eventOf(eventKey);
    try {
      for (const d of lib.computeAuspiciousDatesForYear(year, lib[ev.rule] as PT.MuhurtaRule, geo(cityOf(cityKey)), OPTS)) {
        if (!d.passes) continue;
        const day = istDate(d.date);
        if (ev.avoidMonths.includes(tamilDay(day).month)) continue;
        out.set(day, APPROX_SCORE);
      }
    } catch { /* outside the library's range */ }
  }
  if (pack || lib) muhCache.set(ck, out);
  return out;
}

/** Why a day is not suggested although the library might pass it (for the day panel). */
export const isAvoidedMonth = (date: string, eventKey: EventKey) => eventOf(eventKey).avoidMonths.includes(tamilDay(date).month);

/* ------------------------------ one day ------------------------------ */
export interface DayDetail {
  sunrise: string; sunset: string;
  rahu: string; yama: string; gulika: string;
  abhijit: string;
  gowriGood: { name: string; range: string }[];
}
export function dayDetail(lib: PanchangLib, date: string, cityKey: string): DayDetail | null {
  try {
    const r = lib.getDailyPanchang(new Date(`${date}T12:00:00+05:30`), geo(cityOf(cityKey)), OPTS);
    if (!r || !r.inauspicious.rahuKalam || !r.inauspicious.yamaganda || !r.inauspicious.gulikaKalam || !r.muhurtas.abhijit) return null;
    return {
      sunrise: fmtTime(r.sun.riseLocal), sunset: fmtTime(r.sun.setLocal),
      rahu: fmtRange(r.inauspicious.rahuKalam), yama: fmtRange(r.inauspicious.yamaganda), gulika: fmtRange(r.inauspicious.gulikaKalam),
      abhijit: fmtRange(r.muhurtas.abhijit),
      gowriGood: r.periods.gowri.day.filter((s) => s.quality === "auspicious").map((s) => ({ name: s.name, range: fmtRange(s) })),
    };
  } catch { return null; }
}

/* ------------------------------ everything marked on one date ------------------------------ */
export interface DayMarks {
  /** Festivals and temple days (a festival that is also the government holiday is listed once, under `gov`). */
  fests: Fest[];
  gov?: Gov;
  sunday: boolean;
  /** Vastu day time, when the printed calendar lists one. */
  vastu?: string;
  /** Kari day: avoid auspicious functions. */
  kari?: boolean;
  moon?: "pournami" | "amavasai";
  /** Viratha observances on this day (exact from printed PDF pack when available, otherwise Vakya tithi/nakshatra). */
  virathams: VirathamKey[];
}
/** "gov" = government holiday (red), "festival" = other major festival (amber). */
export const holidayKind = (m: DayMarks): "gov" | "festival" | null =>
  m.gov ? "gov" : m.fests.some((f) => f.level === "major" && f.icon !== "eclipse") ? "festival" : null;

export function virathamsForDate(date: string): VirathamKey[] {
  const t = tamilDay(date);
  const pack = packOf(Number(date.slice(0, 4)));
  const md = date.slice(5);
  const out: VirathamKey[] = [];
  if (t.kind === "amavasai") out.push("amavasai");
  if (t.kind === "pournami") out.push("pournami");

  if (pack?.viratham) {
    const order: Exclude<VirathamKey, "amavasai" | "pournami">[] = [
      "karthigai",
      "thiruvonam",
      "ekadashi",
      "sashti",
      "sankatahara",
      "shivaratri",
      "pradosham",
      "chaturthi",
    ];
    for (const k of order) {
      if (pack.viratham[k]?.includes(md)) out.push(k);
    }
    return out;
  }

  // Fallback for years without explicit viratham lists in the pack (derived from Vakya tithi & nakshatra)
  if (t.nakshatra === 2) out.push("karthigai");
  if (t.nakshatra === 21) out.push("thiruvonam");
  if (t.tithi === 11 || t.tithi === 26) out.push("ekadashi");
  if (t.tithi === 6 || t.tithi === 21) out.push("sashti");
  if (t.tithi === 19) out.push("sankatahara");
  if (t.tithi === 29) out.push("shivaratri");
  if (t.tithi === 13 || t.tithi === 28) out.push("pradosham");
  if (t.tithi === 4) out.push("chaturthi");
  return out;
}

export function marksFor(date: string, fests: Map<string, Fest[]> | null, gov: Map<string, Gov> | null): DayMarks {
  const t = tamilDay(date);
  const list: Fest[] = [...(fests?.get(date) ?? [])];
  const add = (id: string, ta: string, en: string, icon: IconKey) => { if (!list.some((f) => f.id === id)) list.push({ id, ta, en, level: "major", icon }); };
  // Own Tamil-date festivals (they show even before the library has loaded). Pongal comes from the Sankranti rule, not from Thai 1.
  if (t.festival === "tamilNewYear") add("puthandu", festivalName("tamilNewYear", "ta"), festivalName("tamilNewYear", "en"), "sunrise");
  if (t.festival === "aadiPerukku") add("aadiPerukku", festivalName("aadiPerukku", "ta"), festivalName("aadiPerukku", "en"), "flower");
  if (t.rule) add(t.rule, ruleFestivalName(t.rule, "ta"), ruleFestivalName(t.rule, "en"), t.rule.endsWith("Amavasai") ? "newmoon" : "flame");
  const g = gov?.get(date);
  const rest = g?.festId ? list.filter((f) => f.id !== g.festId) : list;
  rest.sort((a, b) => (a.level === b.level ? 0 : a.level === "major" ? -1 : 1));
  const pack = packOf(Number(date.slice(0, 4)));
  const md = date.slice(5);
  return {
    fests: rest,
    gov: g,
    sunday: isSunday(date),
    moon: t.kind,
    vastu: pack?.vastu.find((v) => v.d === md)?.time,
    kari: pack?.kari.includes(md) || undefined,
    virathams: virathamsForDate(date),
  };
}
export const festLabel = (f: { ta: string; en: string }, lang: Lang) => (lang === "ta" ? f.ta : f.en);
