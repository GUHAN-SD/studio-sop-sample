"use client";
import * as React from "react";
import {
  Ban, Baby, Bell, BookOpen, Car, Church, Clock, ChevronDown, ChevronUp, Ear, Flag, Flame, Flower2, Gem, House, Moon, PartyPopper, Sparkles, Star, Sunrise, Sunset, Wheat, Wrench,
} from "lucide-react";
import { cn } from "@/lib/format";
import type { Lang } from "@/lib/lang";
import { tamilDay, tamilDateLabel, tithiName, pakshaName, NAKSHATRA_TA, NAKSHATRA_EN } from "@/lib/tamil-calendar";
import {
  EVENTS, STRONG_SCORE, dayDetail, eventOf, festLabel, festivalsOfYear, govHolidaysOfYear, hasOfficialList, hasMuhurthamList, holidayKind, isAvoidedMonth, loadPanchang, marksFor, muhurthamOfYear,
  type DayDetail, type DayMarks, type EventIcon, type EventKey, type Fest, type Gov, type IconKey, type PanchangLib,
} from "@/lib/panchang";
import type { VirathamKey } from "@/lib/panchang-data";

/* ------------------------------ colours ------------------------------ */
/** Distinct palette: Coral Red = Government holiday, Warm Amber = Festival/Leave, Emerald Green = Today, Gold Thaali = Muhurtham, Crimson text = Sunday. */
export const TONE = {
  gov: { bg: "var(--omni-accent-strong, #6D28D9)", border: "var(--omni-accent-ink, #5B21B6)", text: "#FFFFFF", softBg: "var(--omni-accent-soft, #EFE7FA)", softText: "var(--omni-accent-ink, #5B21B6)" },
  festival: { bg: "#FEF0C7", border: "#F59E0B", text: "#92400E" },
  today: { bg: "#43A047", border: "#2E7D32", text: "#FFFFFF" },
  suggested: { bg: "#FFFBEB", border: "#FCD34D", text: "#B45309", strip: "#D97706" },
  sunday: { bg: "#FFF5F5", border: "#FECACA", text: "#DC2626" },
  owner: "#B45309", eclipse: "#7A3E9D", pournami: "#111827", amavasai: "#111827",
};

/* ------------------------------ custom Tamil calendar icons (exact cropped assets) ------------------------------ */
/** Exact golden Tamil wedding Thaali icon from the user's uploaded Tamil calendar image. */
export function MuhurthamThaaliIcon({ size = 26, valar = false, onDark = false }: { size?: number; valar?: boolean; onDark?: boolean }) {
  return (
    <img
      src="/calendar-icons/muhurtham.png"
      alt=""
      aria-hidden
      width={size}
      height={Math.round(size * 0.66)}
      className={cn(
        "inline-block shrink-0 select-none object-contain",
        onDark && "brightness-110 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]",
        !onDark && valar && "drop-shadow-[0_1px_1px_rgba(180,83,9,0.28)]"
      )}
      style={{ width: size, height: Math.round(size * 0.66) }}
    />
  );
}

export function FullMoon({ size = 16 }: { size?: number }) {
  const uid = React.useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <radialGradient id={`fm-${uid}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="75%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="9.4" fill={`url(#fm-${uid})`} stroke="#1E293B" strokeWidth="1.75" />
    </svg>
  );
}

export function NewMoon({ size = 16, light = false }: { size?: number; light?: boolean }) {
  const uid = React.useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <radialGradient id={`nm-${uid}`} cx="32%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="45%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="9.4" fill={`url(#nm-${uid})`} stroke={light ? "#FFFFFF" : "#0F172A"} strokeWidth="1.6" />
      <ellipse cx="9" cy="8.5" rx="2.2" ry="1.2" transform="rotate(-25 9 8.5)" fill="#FFFFFF" opacity="0.22" />
    </svg>
  );
}

/** Exact Viratha day icons from the user's uploaded Tamil calendar image. */
export function VirathamIcon({ kind, size = 21, onDark = false }: { kind: VirathamKey; size?: number; onDark?: boolean }) {
  if (kind === "amavasai") return <NewMoon size={size} light={onDark} />;
  if (kind === "pournami") return <FullMoon size={size} />;
  return (
    <img
      src={`/calendar-icons/${kind}.png`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={cn(
        "inline-block shrink-0 select-none object-contain",
        onDark && "drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
      )}
      style={{ width: size, height: size }}
    />
  );
}

export const VIRATHAM_META: Record<VirathamKey, { ta: string; en: string }> = {
  amavasai: { ta: "அமாவாசை", en: "Amavasai" },
  pournami: { ta: "பௌர்ணமி", en: "Pournami" },
  karthigai: { ta: "கிருத்திகை", en: "Karthigai" },
  thiruvonam: { ta: "திருவோணம்", en: "Thiruvonam" },
  ekadashi: { ta: "ஏகாதசி", en: "Ekadashi" },
  sashti: { ta: "சஷ்டி", en: "Sashti" },
  sankatahara: { ta: "சங்கடஹர சதுர்த்தி", en: "Sankatahara Chaturthi" },
  shivaratri: { ta: "சிவராத்திரி", en: "Shivaratri" },
  pradosham: { ta: "பிரதோஷம்", en: "Pradosham" },
  chaturthi: { ta: "சதுர்த்தி", en: "Chaturthi" },
};
export const VIRATHAM_ORDER: VirathamKey[] = [
  "amavasai",
  "pournami",
  "karthigai",
  "thiruvonam",
  "ekadashi",
  "sashti",
  "sankatahara",
  "shivaratri",
  "pradosham",
  "chaturthi",
];
const ICONS: Record<Exclude<IconKey, "newmoon" | "fullmoon">, React.ComponentType<{ size?: number; color?: string; "aria-hidden"?: boolean }>> = {
  flame: Flame, sparkles: Sparkles, wheat: Wheat, sunrise: Sunrise, flower: Flower2, wrench: Wrench, book: BookOpen, bell: Bell, star: Star, flag: Flag,
  church: Church, crescent: Moon, eclipse: Moon, party: PartyPopper,
};
function Ico({ k, size = 12, color, light }: { k: IconKey; size?: number; color: string; light?: boolean }) {
  if (k === "newmoon") return <NewMoon size={size} light={light} />;
  if (k === "fullmoon") return <FullMoon size={size} />;
  const I = ICONS[k];
  return <I size={size} color={color} aria-hidden />;
}
const EVENT_ICONS: Record<EventIcon, React.ComponentType<{ size?: number; color?: string; "aria-hidden"?: boolean }>> = { gem: Gem, house: House, flower: Flower2, baby: Baby, ear: Ear, car: Car };
export function EventIco({ k, size = 12, color }: { k: EventIcon; size?: number; color: string }) {
  const I = EVENT_ICONS[k];
  return <I size={size} color={color} aria-hidden />;
}

/* ------------------------------ words ------------------------------ */
const T = {
  en: {
    forMuhurtham: "Muhurtham for", gov: "Government holiday", festival: "Festival", suggested: "Suggested muhurtham", yours: "My muhurtham day", muhurtham: "Muhurtham",
    pournami: "Pournami", amavasai: "Amavasai", sunday: "Sunday", festivals: "Festivals and special days", none: "None today",
    markYours: "Mark as muhurtham day", unmark: "Remove my mark", suggestedFor: (e: string) => `Suggested for ${e}`, notSuggested: (e: string) => `Not suggested for ${e}`, strong: "Valarpirai muhurtham",
    avoidedMonth: "This Tamil month is traditionally avoided", sun: "Sun", avoid: "Avoid", good: "Good time", rahu: "Rahu Kalam", yama: "Yamagandam", gulika: "Gulikai",
    abhijit: "Abhijit muhurtham", gowri: "Gowri nalla neram", loading: "Loading panchangam…",
    official: "Official Tamil Nadu list (G.O. 708)", calc: "Calculated. The government announces the official list each November.", moonNote: "Can move by a day with moon sighting.",
    sundayRow: "Sunday: weekly holiday", noMuh: "No muhurtham days this month.", print: "From the printed Tamil calendar of this year", muhApprox: "Muhurtham (approx.)", approxNote: "Calculated, not from a printed panchangam. Check before fixing a date.", vastu: "Vastu day", kari: "Kari day: avoid auspicious functions", noPack: (y: number) => `The ${y} muhurtham list is not added yet. Mark your own days with ★.`,
    note: "Check your panchangam before fixing important events. Suggested days follow the panchang-ts rules.",
    far: "Far-future dates are calculated, not published.", legendSunday: "Sunday",
  },
  ta: {
    forMuhurtham: "முகூர்த்தம்", gov: "அரசு விடுமுறை", festival: "பண்டிகை", suggested: "முகூர்த்த பரிந்துரை", yours: "என் முகூர்த்த நாள்", muhurtham: "முகூர்த்தம்",
    pournami: "பௌர்ணமி", amavasai: "அமாவாசை", sunday: "ஞாயிறு", festivals: "பண்டிகைகள், சிறப்பு நாட்கள்", none: "இன்று இல்லை",
    markYours: "முகூர்த்த நாளாக குறி", unmark: "என் குறியை நீக்கு", suggestedFor: (e: string) => `${e}க்கு பரிந்துரை`, notSuggested: (e: string) => `${e}க்கு பரிந்துரை இல்லை`, strong: "வளர்பிறை முகூர்த்தம்",
    avoidedMonth: "இந்த தமிழ் மாதம் வழக்கமாக தவிர்க்கப்படும்", sun: "சூரியன்", avoid: "தவிர்க்க", good: "நல்ல நேரம்", rahu: "ராகு காலம்", yama: "எமகண்டம்", gulika: "குளிகை",
    abhijit: "அபிஜித் முகூர்த்தம்", gowri: "கௌரி நல்ல நேரம்", loading: "பஞ்சாங்கம் ஏற்றுகிறது…",
    official: "தமிழ்நாடு அரசு அதிகாரப்பூர்வ பட்டியல் (G.O. 708)", calc: "கணக்கிடப்பட்டது. அரசு ஒவ்வொரு நவம்பரிலும் அதிகாரப்பூர்வ பட்டியல் வெளியிடும்.", moonNote: "பிறை தெரிவதைப் பொறுத்து ஒரு நாள் மாறலாம்.",
    sundayRow: "ஞாயிறு: வாராந்திர விடுமுறை", noMuh: "இந்த மாதம் முகூர்த்த நாட்கள் இல்லை.", print: "அந்த வருட அச்சிட்ட தமிழ் காலண்டரில் இருந்து", muhApprox: "முகூர்த்தம் (தோராயம்)", approxNote: "கணக்கிடப்பட்டது, அச்சிட்ட பஞ்சாங்கத்தில் இருந்து அல்ல. தேதி முடிவு செய்யும் முன் சரிபார்க்கவும்.", vastu: "வாஸ்து நாள்", kari: "கரி நாள்: சுபகாரியம் தவிர்க்கவும்", noPack: (y: number) => `${y} முகூர்த்த பட்டியல் இன்னும் சேர்க்கப்படல. நீங்களே ★ குறிக்கலாம்.`,
    note: "முக்கிய நிகழ்வுகளுக்கு முன் உங்கள் பஞ்சாங்கத்தில் சரிபார்க்கவும். பரிந்துரைகள் panchang-ts விதிப்படி; கிரகப்பிரவேசத்துக்கு ஆடி, புரட்டாசி, மார்கழி தவிர்க்கப்படும்.",
    far: "தொலைதூர ஆண்டுகள் கணக்கிடப்பட்டவை, வெளியிடப்பட்டவை அல்ல.", legendSunday: "ஞாயிறு",
  },
};
export const tr = (lang: Lang) => T[lang];

/* ------------------------------ data hook ------------------------------ */
const LS = { event: "panchang_event" };
const read = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const CITY = "erode";

export interface Panchang {
  ready: boolean;
  event: EventKey; setEvent: (e: EventKey) => void;
  marks: (date: string) => DayMarks;
  suggested: (date: string) => number | undefined;
  detail: (date: string) => DayDetail | null;
}

export function usePanchang(years: number[]): Panchang {
  const [event, setEventState] = React.useState<EventKey>("vivah");
  const [lib, setLib] = React.useState<PanchangLib | null>(null);
  React.useEffect(() => {
    setEventState("vivah");
    let live = true;
    loadPanchang().then((l) => live && setLib(l)).catch(() => { /* library failed to load: Tamil-date markers still work */ });
    return () => { live = false; };
  }, []);
  const setEvent = React.useCallback((e: EventKey) => { write(LS.event, e); setEventState(e); }, []);

  const yearKey = years.join(",");
  const { fests, muh, gov } = React.useMemo(() => {
    const fests = new Map<string, Fest[]>(), muh = new Map<string, number>(), gov = new Map<string, Gov>();
    for (const y of yearKey.split(",").map(Number)) {
      govHolidaysOfYear(lib, y).forEach((v, k) => gov.set(k, v));
      if (!lib) continue;
      festivalsOfYear(lib, y, CITY).forEach((v, k) => fests.set(k, v));
      muhurthamOfYear(lib, y, CITY, event).forEach((v, k) => muh.set(k, v));
    }
    return { fests, muh, gov };
  }, [lib, yearKey, event]);

  return {
    ready: !!lib, event, setEvent,
    marks: (date) => marksFor(date, lib ? fests : null, gov),
    suggested: (date) => muh.get(date),
    detail: (date) => (lib ? dayDetail(lib, date, CITY) : null),
  };
}

/* ------------------------------ cell tags ------------------------------ */
interface Tag { key: string; icon: React.ReactNode; text: string; color: string }

function tagsFor(marks: DayMarks, suggested: number | undefined, owner: boolean, eventIcon: EventIcon, lang: Lang, selected: boolean): Tag[] {
  const t = T[lang], out: Tag[] = [];
  const w = (c: string) => (selected ? "#FFFFFF" : c);
  if (marks.gov) out.push({ key: "gov", icon: <Ico k={marks.gov.icon} size={11} color={w(TONE.gov.text)} />, text: festLabel(marks.gov, lang), color: TONE.gov.text });
  for (const f of marks.fests.filter((x) => x.level === "major")) {
    const c = f.icon === "eclipse" ? TONE.eclipse : TONE.festival.text;
    out.push({ key: f.id, icon: <Ico k={f.icon} size={11} color={w(c)} light={selected} />, text: festLabel(f, lang), color: c });
  }
  if (marks.moon === "pournami") out.push({ key: "pournami", icon: <FullMoon size={11} />, text: t.pournami, color: TONE.pournami });
  if (marks.moon === "amavasai") out.push({ key: "amavasai", icon: <NewMoon size={11} light={selected} />, text: t.amavasai, color: TONE.amavasai });
  if (suggested !== undefined) out.push({ key: "muhurtham", icon: <EventIco k={eventIcon} size={11} color={w(TONE.suggested.text)} />, text: suggested === 1 ? t.muhApprox : t.muhurtham, color: TONE.suggested.text });
  if (owner) out.push({ key: "owner", icon: <Star size={11} fill={w(TONE.owner)} color={w(TONE.owner)} aria-hidden />, text: t.yours, color: TONE.owner });
  return out;
}

export function DayIcons({ marks, suggested, owner, selected, lang, eventIcon }: { marks: DayMarks; suggested?: number; owner: boolean; selected: boolean; lang: Lang; eventIcon: EventIcon }) {
  const tags = tagsFor(marks, suggested, owner, eventIcon, lang, selected);
  if (!tags.length) return null;
  return (
    <ul className="mt-0.5 w-full space-y-px">
      {tags.slice(0, 4).map((g) => (
        <li key={g.key} className="flex items-center gap-1 text-[9.5px] font-bold leading-[13px]" style={{ color: selected ? "#FFFFFF" : g.color }} title={g.text}>
          <span className="shrink-0">{g.icon}</span>
          <span className="truncate">{g.text}</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ toolbar + legend ------------------------------ */
export function PanchangToolbar({ pg, lang }: { pg: Panchang; lang: Lang }) {
  const t = T[lang];
  const sw = (bg: string, border: string) => (
    <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-[4px] border" style={{ background: bg, borderColor: border }} aria-hidden />
  );
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-slate-200/80 bg-[#F8F9FB] px-3.5 py-2">
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-700" aria-label="Legend">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-[#E5E7EB] bg-[#F3F4F6] text-[9.5px] font-black text-[#DC2626]" aria-hidden>15</span>
          {t.gov}
        </li>
        <li className="inline-flex items-center gap-1.5">{sw("#FFEDD5", "#EA580C")}{lang === "ta" ? "விடுமுறை / பண்டிகை" : "Leave / Festival"}</li>
        <li className="inline-flex items-center gap-1.5">{sw("#43A047", "#2E7D32")}{lang === "ta" ? "இன்று" : "Today"}</li>
        <li className="inline-flex items-center gap-1.5">{sw("#FFFBEB", "#F4C430")}<MuhurthamThaaliIcon size={25} valar />{t.muhurtham}</li>
        <li className="inline-flex items-center gap-1.5">{sw("#EEF2FF", "#6366F1")}{lang === "ta" ? "ஷூட் புக்கிங்" : "Booked Shoot"}</li>
        <li className="inline-flex items-center gap-1.5"><NewMoon size={16} />{t.amavasai}</li>
        <li className="inline-flex items-center gap-1.5"><FullMoon size={16} />{t.pournami}</li>
      </ul>
    </div>
  );
}

const WEEKDAY_TA_FULL = ["ஞாயிறு", "திங்கள்", "செவ்வாய்", "புதன்", "வியாழன்", "வெள்ளி", "சனி"];
const WEEKDAY_EN_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function fmtDayWithWeekday(date: string, lang: Lang) {
  const dt = new Date(`${date}T00:00:00Z`);
  const dayNum = Number(date.slice(8));
  const wd = (lang === "ta" ? WEEKDAY_TA_FULL : WEEKDAY_EN_SHORT)[dt.getUTCDay()];
  return `${dayNum} ${wd}`;
}

/** Below-calendar monthly summary cards matching Image 1: விரத தினங்கள் + சுபமுகூர்த்த தினங்கள் + விடுமுறை தினங்கள். */
export function MonthlyTamilSummaryCards({
  monthDays,
  year,
  monthLabel,
  pg,
  lang,
  isAuspicious,
  onSelectDate,
}: {
  monthDays: string[];
  year: number;
  monthLabel: string;
  pg: Panchang;
  lang: Lang;
  isAuspicious: (d: string) => boolean;
  onSelectDate: (d: string) => void;
}) {
  const ta = lang === "ta";

  // 1. Group Viratha days for this month
  const virathaRows = React.useMemo(() => {
    const map = new Map<VirathamKey, string[]>();
    for (const k of VIRATHAM_ORDER) map.set(k, []);
    for (const d of monthDays) {
      const m = pg.marks(d);
      for (const v of m.virathams) {
        const arr = map.get(v);
        if (arr && !arr.includes(d)) arr.push(d);
      }
    }
    return VIRATHAM_ORDER.map((k) => ({ key: k, dates: map.get(k) ?? [] })).filter((r) => r.dates.length > 0);
  }, [monthDays, pg]);

  // 2. Muhurtham days for this month
  const muhurthamDays = React.useMemo(
    () => monthDays.filter((d) => pg.suggested(d) !== undefined || isAuspicious(d)),
    [monthDays, pg, isAuspicious]
  );

  // 3. Government holidays & Festival/Leave days for this month
  const holidayRows = React.useMemo(() => {
    const govs: { date: string; name: string }[] = [];
    const fests: { date: string; name: string }[] = [];
    for (const d of monthDays) {
      const m = pg.marks(d);
      if (m.gov) govs.push({ date: d, name: festLabel(m.gov, lang) });
      else {
        const maj = m.fests.filter((f) => f.level === "major" && f.icon !== "eclipse");
        if (maj.length) fests.push({ date: d, name: maj.map((f) => festLabel(f, lang)).join(" · ") });
      }
    }
    return { govs, fests };
  }, [monthDays, pg, lang]);

  return (
    <div className="mt-5 space-y-4">
      {/* Card 1: விரத தினங்கள் (Exact Image 1 design, themed to active studio color) */}
      <section className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
        <div
          className="px-5 py-3 text-center text-[15px] font-extrabold tracking-wide text-white"
          style={{ background: "linear-gradient(135deg, var(--omni-accent-strong, #6D28D9), var(--omni-btn-bg, #111318))" }}
        >
          {ta ? `விரத தினங்கள் · ${monthLabel} ${year}` : `Fasting & Viratha Days · ${monthLabel} ${year}`}
        </div>
        <div className="divide-y divide-dashed divide-slate-300 px-4 sm:px-6">
          {virathaRows.map((row) => (
            <div key={row.key} className="grid grid-cols-[36px_1fr_auto] items-center gap-3 py-2.5 text-[13px]">
              <div className="flex items-center justify-center">
                <VirathamIcon kind={row.key} size={29} />
              </div>
              <div className="font-extrabold text-slate-900">
                {ta ? VIRATHAM_META[row.key].ta : VIRATHAM_META[row.key].en}
              </div>
              <div className="flex flex-wrap justify-end gap-1.5 text-right font-semibold text-slate-700">
                {row.dates.map((d, idx) => (
                  <React.Fragment key={d}>
                    <button
                      type="button"
                      onClick={() => onSelectDate(d)}
                      className="rounded-md px-1.5 py-0.5 transition hover:bg-slate-100 hover:text-[var(--omni-accent-strong)]"
                    >
                      {fmtDayWithWeekday(d, lang)}
                    </button>
                    {idx < row.dates.length - 1 && <span className="text-slate-400">,</span>}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Card 2: சுபமுகூர்த்த தினங்கள் */}
      <section className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
        <div
          className="flex items-center justify-center gap-2 px-5 py-3 text-[15px] font-extrabold tracking-wide text-white"
          style={{ background: "linear-gradient(135deg, var(--omni-accent-strong, #6D28D9), var(--omni-btn-bg, #111318))" }}
        >
          <MuhurthamThaaliIcon size={27} onDark />
          <span>
            {ta ? "சுபமுகூர்த்த தினங்கள்" : "Subha Muhurtham Days"}
            {hasMuhurthamList(year) ? "" : ` (${ta ? "தோராயம்" : "approx."})`}
            {` · ${monthLabel} ${year} (${muhurthamDays.length})`}
          </span>
        </div>
        {muhurthamDays.length > 0 ? (
          <div className="grid grid-cols-1 divide-y divide-dashed divide-slate-200 px-4 sm:grid-cols-2 sm:gap-x-6 sm:px-6">
            {muhurthamDays.map((d) => {
              const sc = pg.suggested(d) ?? 0;
              const isValar = sc >= STRONG_SCORE;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className="flex items-center justify-between gap-2 py-2.5 text-left text-[13px] transition hover:bg-amber-50/60"
                >
                  <span className="flex items-center gap-2 font-extrabold text-slate-900">
                    <MuhurthamThaaliIcon size={23} valar={isValar} />
                    <span>{fmtDayWithWeekday(d, lang)}</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600">
                    <span>{tamilDateLabel(d, lang)}</span>
                    {isValar && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {ta ? "வளர்பிறை" : "Valarpirai"}
                      </span>
                    )}
                    {isAuspicious(d) && <span className="text-amber-600">★</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="px-5 py-4 text-center text-[13px] text-slate-500">{T[lang].noMuh}</p>
        )}
      </section>

      {/* Card 3: Government Holidays & Leave/Festival Days */}
      {(holidayRows.govs.length > 0 || holidayRows.fests.length > 0) && (
        <section className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
          <div className="bg-gradient-to-r from-[#1E293B] to-[#334155] px-5 py-2.5 text-center text-[14px] font-extrabold tracking-wide text-white">
            {ta ? `அரசு விடுமுறை & பண்டிகை நாட்கள் · ${monthLabel} ${year}` : `Govt Holidays & Festival Leaves · ${monthLabel} ${year}`}
          </div>
          <div className="divide-y divide-dashed divide-slate-200 px-4 sm:px-6">
            {holidayRows.govs.map((g) => (
              <button
                key={`gov-${g.date}`}
                type="button"
                onClick={() => onSelectDate(g.date)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13px] transition hover:bg-rose-50/50"
              >
                <span className="inline-flex items-center gap-2 font-extrabold text-slate-900">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--omni-accent-strong, #6D28D9)" }} />
                  {g.name}
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: "var(--omni-accent-soft, #EFE7FA)", color: "var(--omni-accent-ink, #5B21B6)" }}
                  >
                    {ta ? "அரசு விடுமுறை" : "Govt Holiday"}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-slate-700">{fmtDayWithWeekday(g.date, lang)}</span>
              </button>
            ))}
            {holidayRows.fests.map((f) => (
              <button
                key={`fest-${f.date}`}
                type="button"
                onClick={() => onSelectDate(f.date)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13px] transition hover:bg-amber-50/50"
              >
                <span className="inline-flex items-center gap-2 font-bold text-slate-800">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                  {f.name}
                  <span className="rounded-full bg-[#FEF0C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                    {ta ? "பண்டிகை / விடுமுறை" : "Festival / Leave"}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-slate-700">{fmtDayWithWeekday(f.date, lang)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ------------------------------ selected-day panel ------------------------------ */
function Row({ icon, label, children, tone }: { icon: React.ReactNode; label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 shrink-0" style={{ color: tone }} aria-hidden>{icon}</span>
      <div className="min-w-0">
        <div className="font-bold text-[var(--omni-ink)]">{label}</div>
        <div className="text-[var(--omni-muted)]">{children}</div>
      </div>
    </div>
  );
}

export function PanchangDayPanel({ date, lang, pg, owner, onToggleOwner }: { date: string; lang: Lang; pg: Panchang; owner: boolean; onToggleOwner: () => void }) {
  const t = T[lang], ta = lang === "ta";
  const td = tamilDay(date);
  const marks = pg.marks(date);
  const score = pg.suggested(date);
  const ev = eventOf(pg.event), evName = ta ? ev.ta : ev.en;
  const d = pg.detail(date);
  const avoided = isAvoidedMonth(date, pg.event);
  const year = Number(date.slice(0, 4));
  return (
    <div className="space-y-3 border-b border-[var(--omni-line)] px-5 py-4">
      <div>
        <div className="text-[13px] font-bold text-[var(--omni-ink)]">
          {tamilDateLabel(date, lang)}
          {marks.moon && (
            <span className="ml-2 inline-flex items-center gap-1 align-middle font-semibold" style={{ color: marks.moon === "pournami" ? TONE.pournami : TONE.amavasai }}>
              {marks.moon === "pournami" ? <FullMoon size={12} /> : <NewMoon size={12} />}{t[marks.moon]}
            </span>
          )}
        </div>
        <div className="text-[11px] text-[var(--omni-muted)]">
          {pakshaName(td.paksha, lang)} {tithiName(td.tithi, lang)} · {(ta ? NAKSHATRA_TA : NAKSHATRA_EN)[td.nakshatra]}
        </div>
      </div>

      {marks.gov && (
        <Row icon={<Ico k={marks.gov.icon} size={15} color="currentColor" />} label={`${t.gov}: ${festLabel(marks.gov, lang)}`} tone={TONE.gov.text}>
          {marks.gov.print ? t.print : marks.gov.official ? t.official : hasOfficialList(year) ? "" : t.calc}{marks.gov.moon ? ` ${t.moonNote}` : ""}
        </Row>
      )}
      {marks.sunday && !marks.gov && <Row icon={<Flag size={15} />} label={t.sundayRow} tone={TONE.sunday.text}>{""}</Row>}
      <Row icon={<PartyPopper size={15} />} label={t.festivals} tone={TONE.festival.text}>
        {marks.fests.length ? marks.fests.map((f) => festLabel(f, lang)).join(" · ") : t.none}
      </Row>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button" aria-pressed={owner} onClick={onToggleOwner}
          className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition focus-visible:outline focus-visible:outline-2",
            owner ? "border-[#CBB9EC] bg-[#F2ECFB] text-[#6B4FB3]" : "border-[var(--omni-line)] text-[var(--omni-muted)] hover:text-[var(--omni-ink)]")}
        >
          <Star size={12} fill={owner ? TONE.owner : "none"} aria-hidden />
          {owner ? t.unmark : t.markYours}
        </button>
      </div>

      {(score !== undefined || owner) && (
        <Row icon={<Gem size={15} />} label={t.muhurtham} tone={TONE.suggested.text}>
          {score !== undefined ? (score === 1 ? t.muhApprox + ". " + t.approxNote : t.suggestedFor(ta ? "திருமணம்" : "weddings") + (score >= STRONG_SCORE ? ` · ${t.strong}` : "")) : t.yours}
        </Row>
      )}
      {!pg.ready && <p className="text-[11px] text-[var(--omni-muted)]">{t.loading}</p>}
      {d && (
        <div className="space-y-2.5">
          <Row icon={<Sunrise size={15} />} label={t.sun} tone={TONE.festival.text}>
            <span className="inline-flex flex-wrap items-center gap-x-2"><span>{d.sunrise}</span><Sunset size={12} aria-hidden /><span>{d.sunset}</span></span>
          </Row>
          <Row icon={<Ban size={15} />} label={t.avoid} tone={TONE.gov.text}>
            <div>{t.rahu}: {d.rahu}</div>
            <div>{t.yama}: {d.yama}</div>
            <div>{t.gulika}: {d.gulika}</div>
          </Row>
          <Row icon={<Sparkles size={15} />} label={t.good} tone={TONE.suggested.text}>
            <div>{t.abhijit}: {d.abhijit}</div>
            <div className="inline-flex items-start gap-1"><Clock size={11} className="mt-0.5 shrink-0" aria-hidden /><span>{t.gowri}: {d.gowriGood.map((g) => g.range).join(", ")}</span></div>
          </Row>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ month picker (matches YearPicker glass pill) ------------------------------ */
export function MonthPicker({
  value,
  months,
  onChange,
  label,
}: {
  value: number;
  months: string[];
  onChange: (m: number) => void;
  label: string;
}) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <span ref={box} className="relative inline-block">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3.5 text-[18px] font-black tracking-tight text-white transition hover:bg-white/25 focus-visible:outline focus-visible:outline-2"
      >
        <span>{months[value]}</span>
        <span aria-hidden className="text-[11px] opacity-85">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-40 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl">
          <div role="listbox" aria-label={label} className="max-h-[260px] overflow-y-auto">
            {months.map((m, i) => (
              <button
                key={m}
                type="button"
                role="option"
                aria-selected={i === value}
                onClick={() => {
                  onChange(i);
                  setOpen(false);
                }}
                className={cn(
                  "block w-full px-3.5 py-2 text-left text-[13.5px] font-bold transition",
                  i === value
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}

/* ------------------------------ year picker: short list, scrolls for the rest ------------------------------ */
export function YearPicker({ value, onChange, label, min = 2000, max = 2100 }: { value: number; onChange: (y: number) => void; label: string; min?: number; max?: number }) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLSpanElement>(null);
  const cur = React.useRef<HTMLButtonElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const ROW = 32;
  React.useEffect(() => {
    if (!open) return;
    if (list.current && cur.current) list.current.scrollTop = cur.current.offsetTop - ROW * 1.5;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const years = React.useMemo(() => Array.from({ length: max - min + 1 }, (_, i) => min + i), [min, max]);
  return (
    <span ref={box} className="relative inline-block">
      <button
        type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3.5 text-[18px] font-black tracking-tight text-white transition hover:bg-white/25 focus-visible:outline focus-visible:outline-2"
      >
        <span>{value}</span>
        <span aria-hidden className="text-[11px] opacity-85">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-30 w-full min-w-[88px] overflow-hidden rounded-xl border border-[#E7D6C1] bg-white shadow-lg">
          <button type="button" aria-label="Earlier years" onClick={() => list.current?.scrollBy({ top: -ROW, behavior: "smooth" })}
            className="flex h-7 w-full items-center justify-center border-b border-[#F0E6D8] text-[#6E5340] hover:bg-[#FAF6F0]"><ChevronUp size={16} aria-hidden /></button>
          <div ref={list} role="listbox" aria-label={label} className="relative max-h-[128px] overflow-y-auto">
            {years.map((y) => (
              <button
                key={y} ref={y === value ? cur : undefined} type="button" role="option" aria-selected={y === value}
                onClick={() => { onChange(y); setOpen(false); }}
                className={cn("block h-8 w-full px-3 text-left text-[14px] font-bold hover:bg-[#FAF6F0]", y === value ? "bg-[#F4EFE8] text-[#1C0D06]" : "text-[#6E5340]")}
              >
                {y}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Later years" onClick={() => list.current?.scrollBy({ top: ROW, behavior: "smooth" })}
            className="flex h-7 w-full items-center justify-center border-t border-[#F0E6D8] text-[#6E5340] hover:bg-[#FAF6F0]"><ChevronDown size={16} aria-hidden /></button>
        </div>
      )}
    </span>
  );
}
