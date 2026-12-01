import { packOf } from "./panchang-data";
/**
 * Tamil calendar (panchangam basics) worked out from the sun and moon positions. No data tables, no network.
 *  - Tamil month + day: the month starts on the day the sun enters the next sidereal sign BEFORE sunset (after sunset → next day).
 *  - Tithi / nakshatra: taken at sunrise (06:00 IST), the way a printed panchangam names the day.
 * Accuracy: sun ±0.01°, moon ±0.1° → a tithi boundary can be off by about 15 minutes. Days whose tithi changes within
 * ~30 minutes of sunrise can differ from a printed panchangam, so muhurtham days are marked by the owner, never guessed.
 */
export type Lang = "en" | "ta";

/* ------------------------------ Vākya engine (sankalpam-generator) ------------------------------ */
import "./vakya-engine";
type VDay = {
  dayFrac: number; aparahna: [number, number]; _A: number;
  events: Record<string, { index: number; f: number }[]>; current: Record<string, { index: number } | null>;
};
const PG = () => (globalThis as unknown as { Panchanga: { vakyaDay: (d: string, p: string, a: string[]) => VDay; pitruDay: (fn: (d: string) => VDay, d: string, t: number, c: number) => { date: string } | null; segments: (d: VDay, g: string) => { index: number; f0: number; f1: number }[]; _internal: { vSun: (A: number) => number; jd0: (y: number, m: number, d: number) => number; EPOCH: number } } }).Panchanga;
const norm = (d: number) => ((d % 360) + 360) % 360;

const dayCache = new Map<string, VDay>();
/** One Vākya day (sunrise to the next sunrise, clock = 6:00 AM + nāzhigai × 24 min, as in printed Tamil almanacs). */
const vday = (date: string): VDay => {
  let d = dayCache.get(date);
  if (!d) { d = PG().vakyaDay(date, "vakya", ["T", "N"]); dayCache.set(date, d); }
  return d;
};
/** Sidereal longitude of the sun at a fraction of the Vākya day. */
function sunAtFrac(date: string, f: number) {
  const I = PG()._internal, [y, m, d] = date.split("-").map(Number);
  const A = Math.floor(I.jd0(y, m, d) - I.EPOCH);
  const a = I.vSun(A);
  let b = I.vSun(A + 1);
  while (b < a) b += 360;
  return norm(a + (b - a) * f);
}
/** Tamil sign index (0 = Chithirai) at sunset: the month changes on the day the Sankranti falls before sunset. */
const sunSignSunset = (date: string) => Math.floor(sunAtFrac(date, vday(date).dayFrac) / 30);
/** Anga index at an IST clock hour of a day (T: tithi 0..29, N: nakshatra 0..26). */
function angaAt(date: string, g: "T" | "N", hour: number) {
  const day = vday(date), f = (hour * 60 - 360) / 1440;
  const seg = PG().segments(day, g).find((s) => f >= s.f0 && f < s.f1) ?? PG().segments(day, g)[0];
  return seg.index;
}

export const TAMIL_MONTHS = ["சித்திரை", "வைகாசி", "ஆனி", "ஆடி", "ஆவணி", "புரட்டாசி", "ஐப்பசி", "கார்த்திகை", "மார்கழி", "தை", "மாசி", "பங்குனி"];
export const TAMIL_MONTHS_EN = ["Chithirai", "Vaikasi", "Aani", "Aadi", "Aavani", "Purattasi", "Aippasi", "Karthigai", "Margazhi", "Thai", "Maasi", "Panguni"];
const TITHI_TA = ["பிரதமை", "துவிதியை", "திருதியை", "சதுர்த்தி", "பஞ்சமி", "சஷ்டி", "சப்தமி", "அஷ்டமி", "நவமி", "தசமி", "ஏகாதசி", "துவாதசி", "திரயோதசி", "சதுர்த்தசி"];
const TITHI_EN = ["Prathamai", "Dwitiyai", "Tritiyai", "Chathurthi", "Panchami", "Shashti", "Sapthami", "Ashtami", "Navami", "Dasami", "Ekadashi", "Dwadashi", "Thrayodashi", "Chathurdashi"];
export const NAKSHATRA_TA = ["அசுவினி", "பரணி", "கார்த்திகை", "ரோகிணி", "மிருகசீரிடம்", "திருவாதிரை", "புனர்பூசம்", "பூசம்", "ஆயில்யம்", "மகம்", "பூரம்", "உத்திரம்", "அஸ்தம்", "சித்திரை", "சுவாதி", "விசாகம்", "அனுஷம்", "கேட்டை", "மூலம்", "பூராடம்", "உத்திராடம்", "திருவோணம்", "அவிட்டம்", "சதயம்", "பூரட்டாதி", "உத்திரட்டாதி", "ரேவதி"];
export const NAKSHATRA_EN = ["Ashwini", "Bharani", "Karthigai", "Rohini", "Mrigashirsha", "Thiruvathirai", "Punarpoosam", "Poosam", "Ayilyam", "Magam", "Pooram", "Uthiram", "Hastham", "Chithirai", "Swathi", "Visakam", "Anusham", "Kettai", "Moolam", "Pooradam", "Uthiradam", "Thiruvonam", "Avittam", "Sathayam", "Poorattathi", "Uthirattathi", "Revathi"];

const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export interface TamilDay {
  /** 0..11, 0 = Chithirai */
  month: number;
  /** 1..31 */
  day: number;
  /** 1..30; 15 = Pournami, 30 = Amavasai */
  tithi: number;
  paksha: "shukla" | "krishna";
  /** 0..26 */
  nakshatra: number;
  kind?: "pournami" | "amavasai";
  /** Fixed festivals that follow from the Tamil date alone. */
  festival?: "tamilNewYear" | "pongal" | "aadiPerukku";
  /** Tamil temple festivals that follow from month + nakshatra + tithi (calculated by rule, check the panchangam). */
  rule?: "thaiPoosam" | "panguniUthiram" | "vaikasiVisakam" | "maasiMagam" | "aadiAmavasai" | "thaiAmavasai";
}

const cache = new Map<string, TamilDay>();

/** Nakshatra (0..26) at a given IST hour of a civil day. */
const nakshatraAt = (date: string, hour: number) => angaAt(date, "N", hour);
const tithiAt = (date: string, hour: number) => angaAt(date, "T", hour) + 1;
/** month index, nakshatra index, tithi range (inclusive) */
const STAR_RULES: [NonNullable<TamilDay["rule"]>, number, number, number, number][] = [
  ["thaiPoosam", 9, 7, 13, 17],
  ["panguniUthiram", 11, 11, 13, 17],
  ["vaikasiVisakam", 1, 15, 12, 17],
  ["maasiMagam", 10, 9, 13, 17],
];
const starDay = (date: string, nak: number, lo: number, hi: number) => {
  for (const h of [6, 18]) {
    const t = tithiAt(date, h);
    if (nakshatraAt(date, h) === nak && t >= lo && t <= hi) return true;
  }
  return false;
};

/** Tithi (1..30) at sunrise of a civil day. */
export const tithiAtSunrise = (date: string) => tithiAt(date, 6);

/** Everything about one civil day (yyyy-mm-dd, India time). */
export function tamilDay(date: string, usePack = true): TamilDay {
  const ck = usePack ? date : `n|${date}`;
  const hit = cache.get(ck);
  if (hit) return hit;

  // Tamil month and day: sign of the sun at sunset (18:00). Walk back to the first day of this sign.
  let sign = sunSignSunset(date);
  let start = date;
  for (let i = 0; i < 32; i++) {
    const prev = addDays(start, -1);
    if (sunSignSunset(prev) !== sign) break;
    start = prev;
  }
  // The printed calendar's month starts win where we have them (a Sankranti close to sunset can fall either side).
  const pack = usePack ? packOf(Number(date.slice(0, 4))) : undefined;
  if (pack) {
    const y = date.slice(0, 4);
    const hit = [...pack.monthStarts].reverse().find(([d]) => `${y}-${d}` <= date);
    if (hit && Date.parse(date) - Date.parse(`${y}-${hit[0]}`) <= 32 * 86400000) {
      sign = hit[1];
      start = `${y}-${hit[0]}`;
    }
  }
  const day = Math.round((Date.parse(date) - Date.parse(start)) / 86400000) + 1;

  // Tithi and nakshatra at sunrise
  const tithi = tithiAt(date, 6);
  const nakshatra = nakshatraAt(date, 6);

  const r: TamilDay = { month: sign, day, tithi, paksha: tithi <= 15 ? "shukla" : "krishna", nakshatra };
  // Pournami / Amavasai: the day the tithi covers the afternoon (aparāhṇa rule, as printed calendars mark them).
  const holdsAp = (k: number) => PG().pitruDay(vday, date, k, 0)?.date === date;
  if (pack) {
    const md = date.slice(5);
    if (pack.pournami.includes(md)) r.kind = "pournami";
    else if (pack.amavasai.includes(md)) r.kind = "amavasai";
  } else {
    if (holdsAp(14)) r.kind = "pournami";
    else if (holdsAp(29)) r.kind = "amavasai";
  }
  if (sign === 0 && day === 1) r.festival = "tamilNewYear";
  else if (sign === 9 && day === 1) r.festival = "pongal";
  else if (sign === 3 && day === 18) r.festival = "aadiPerukku";
  // Month + nakshatra (+ tithi near the full moon) festivals. In a run of matching days the day whose sunrise tithi
  // is Pournami wins, then the day whose evening tithi is, otherwise the first day.
  for (const [rule, m, nak, lo, hi] of STAR_RULES) {
    const sc = (d: string) =>
      sunSignSunset(d) === m && starDay(d, nak, lo, hi) ? (tithiAt(d, 6) === 15 ? 2 : tithiAt(d, 18) === 15 ? 1 : 0) : -1;
    const me = sc(date);
    if (me >= 0 && me > sc(addDays(date, -1)) && me >= sc(addDays(date, 1))) r.rule = rule;
  }
  if (r.kind === "amavasai" && sign === 3) r.rule = "aadiAmavasai";
  if (r.kind === "amavasai" && sign === 9) r.rule = "thaiAmavasai";
  cache.set(ck, r);
  return r;
}

export const tithiName = (n: number, lang: Lang) => {
  if (n === 15) return lang === "ta" ? "பௌர்ணமி" : "Pournami";
  if (n === 30) return lang === "ta" ? "அமாவாசை" : "Amavasai";
  const i = (n - 1) % 15;
  return (lang === "ta" ? TITHI_TA : TITHI_EN)[i];
};
export const pakshaName = (p: "shukla" | "krishna", lang: Lang) =>
  lang === "ta" ? (p === "shukla" ? "வளர்பிறை" : "தேய்பிறை") : p === "shukla" ? "Waxing" : "Waning";
export const ruleFestivalName = (f: NonNullable<TamilDay["rule"]>, lang: Lang) =>
  ({
    thaiPoosam: ["தைப்பூசம்", "Thai Poosam"], panguniUthiram: ["பங்குனி உத்திரம்", "Panguni Uthiram"], vaikasiVisakam: ["வைகாசி விசாகம்", "Vaikasi Visakam"],
    maasiMagam: ["மாசி மகம்", "Maasi Magam"], aadiAmavasai: ["ஆடி அமாவாசை", "Aadi Amavasai"], thaiAmavasai: ["தை அமாவாசை", "Thai Amavasai"],
  }[f][lang === "ta" ? 0 : 1]);
export const festivalName = (f: NonNullable<TamilDay["festival"]>, lang: Lang) =>
  ({ tamilNewYear: ["தமிழ் புத்தாண்டு", "Tamil New Year"], pongal: ["தைப் பொங்கல்", "Thai Pongal"], aadiPerukku: ["ஆடிப்பெருக்கு", "Aadi Perukku"] }[f][lang === "ta" ? 0 : 1]);

/** "கார்த்திகை 12" / "Karthigai 12" */
export const tamilDateLabel = (date: string, lang: Lang) => {
  const d = tamilDay(date);
  return `${(lang === "ta" ? TAMIL_MONTHS : TAMIL_MONTHS_EN)[d.month]} ${d.day}`;
};
