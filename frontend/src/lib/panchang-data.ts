/**
 * Published yearly panchangam data. Muhurtham days, government holidays, Vastu days, Kari days and the Tamil month
 * starts cannot be calculated: the panchangam publisher chooses them each year. Add one pack per year, copied from the
 * printed Tamil calendar. A year without a pack shows no muhurtham suggestions.
 * Dates are "MM-DD" in India time.
 */
export type VirathamKey =
  | "amavasai"
  | "pournami"
  | "karthigai"
  | "thiruvonam"
  | "ekadashi"
  | "sashti"
  | "sankatahara"
  | "shivaratri"
  | "pradosham"
  | "chaturthi";

export interface YearPack {
  year: number;
  /** Where the data came from, shown in the day panel. */
  source: string;
  /** Subha muhurtham days; `valar` marks the highlighted Valarpirai (waxing moon) muhurtham days. */
  muhurtham: { d: string; valar?: boolean }[];
  vastu: { d: string; time: string }[];
  /** Kari days: avoid auspicious functions. */
  kari: string[];
  /** Tamil Nadu government holidays: [date, id]. Ids are the keys of GOV in panchang.ts. */
  gov: [string, string][];
  /** First day of each Tamil month: [date, month index] (0 = Chithirai … 11 = Panguni). */
  monthStarts: [string, number][];
  /** Days printed with the full-moon / new-moon mark. */
  pournami: string[];
  amavasai: string[];
  /** Exact printed Viratha days (MM-DD) from the PDF calendar. */
  viratham?: Partial<Record<Exclude<VirathamKey, "amavasai" | "pournami">, string[]>>;
}

const days = (m: number, list: (number | string)[]) =>
  list.map((x) => {
    const valar = typeof x === "string";
    const n = valar ? Number(String(x).slice(1)) : (x as number);
    return { d: `${String(m).padStart(2, "0")}-${String(n).padStart(2, "0")}`, valar };
  });
const md = (m: number, list: number[]) => list.map((n) => `${String(m).padStart(2, "0")}-${String(n).padStart(2, "0")}`);

/** Exact 2026 Subha Muhurtham days from Tamil Monthly Calendar 2026 PDF ("vN" = Valarpirai). */
const MUH_2026 = [
  ...days(1, ["v2", 5, 7, 9, 14, "v28"]),
  ...days(2, [6, 8, 13, 15, 16, "v20", "v22"]),
  ...days(3, [5, 6, 8, 15, 16, "v25"]),
  ...days(4, ["v1", 3, 6, 12, 13, 16, "v20", "v23", "v30"]),
  ...days(5, [8, 13, 14, 15, "v18", "v25", "v27", "v28", "v29"]),
  ...days(6, [4, 7, 11, "v17", "v18", "v24", "v25"]),
  ...days(7, [1, 2, 5, 9, 12, "v19", "v20", "v24", "v27", 31]),
  ...days(8, [3, 9, "v16", "v17", "v23", 30, 31]),
  ...days(9, [7, "v13", "v17", "v23", "v24", "v25", 28]),
  ...days(10, [2, 5, 7, 9, "v12", "v14", "v25", 30]),
  ...days(11, [1, 4, "v11", "v13", "v15", "v16", "v20", "v22", 29]),
  ...days(12, [4, 6, "v10", "v13", "v14", "v20"]),
].map((x) => ({ d: x.d, ...(x.valar ? { valar: true } : {}) }));

/** Plain numbers are normal muhurtham days; "v8" is a highlighted Valarpirai muhurtham day. */
const MUH_2027 = [
  ...days(1, [4, 10, 11, 14, 20, 28, 29]),
  ...days(2, [1, 5, "v8", "v10", "v11", "v12", "v18", 25, 26]),
  ...days(3, [4, "v10", "v11", "v17", "v18", 24, 25]),
  ...days(4, [1, 4, "v11", "v12", "v18", 23, 26]),
  ...days(5, [3, "v9", "v12", "v16", "v17", "v19", 23, 26, 27]),
  ...days(6, ["v7", "v10", "v13", "v17", 24, 25]),
  ...days(7, [5, 9, 14]),
  ...days(8, [20, 29]),
  ...days(9, ["v3", "v5", "v12", "v13", 17]),
  ...days(10, [20, 22, 27, 28]),
  ...days(11, [1, 5, 10, 11, 18, 25]),
  ...days(12, ["v2", "v8", "v9", 16]),
].map((x) => ({ d: x.d, ...(x.valar ? { valar: true } : {}) }));

export const PACKS: Record<number, YearPack> = {
  2026: {
    year: 2026,
    source: "Tamil Calendar 2026 (printed PDF)",
    muhurtham: MUH_2026,
    vastu: [
      { d: "01-26", time: "10:41 AM – 11:17 AM" },
      { d: "03-06", time: "10:32 AM – 11:08 AM" },
      { d: "04-23", time: "8:54 AM – 9:30 AM" },
      { d: "06-04", time: "9:58 AM – 10:34 AM" },
      { d: "07-27", time: "7:44 AM – 8:20 AM" },
      { d: "08-23", time: "7:23 AM – 7:59 AM" },
      { d: "10-28", time: "7:44 AM – 8:20 AM" },
      { d: "11-24", time: "11:29 AM – 12:05 PM" },
    ],
    kari: [
      ...md(1, [15, 16, 17, 25, 31]), ...md(2, [27, 28]), ...md(3, [1, 20, 29]), ...md(4, [2, 19, 28]),
      ...md(5, [21, 30, 31]), ...md(6, [15, 20]), ...md(7, [18, 26]), ...md(8, [5, 19, 26]),
      ...md(9, [14]), ...md(10, [3, 16, 23]), ...md(11, [6, 17, 26]), ...md(12, [3, 21, 24, 26]),
    ],
    gov: [
      ["01-01", "newyear"], ["01-15", "pongal"], ["01-16", "thiruvalluvar"], ["01-17", "uzhavar"], ["01-26", "republic"],
      ["02-01", "thaipoosam"], ["03-19", "telugu"], ["03-21", "ramzan"], ["03-31", "mahavir"], ["04-03", "goodfriday"],
      ["04-14", "tamilny"], ["05-01", "mayday"], ["05-28", "bakrid"], ["06-26", "muharram"], ["08-15", "independence"],
      ["08-26", "milad"], ["09-04", "krishna"], ["09-14", "vinayagar"], ["10-02", "gandhi"], ["10-19", "ayudha"],
      ["10-20", "vijayadasami"], ["11-08", "deepavali"], ["12-25", "christmas"],
    ],
    monthStarts: [
      ["01-15", 9], ["02-13", 10], ["03-15", 11], ["04-14", 0], ["05-15", 1], ["06-15", 2],
      ["07-17", 3], ["08-18", 4], ["09-18", 5], ["10-18", 6], ["11-17", 7], ["12-16", 8],
    ],
    pournami: ["01-02", "01-03", "02-01", "03-02", "03-03", "04-01", "05-01", "05-30", "05-31", "06-29", "07-28", "07-29", "08-27", "08-28", "09-26", "10-25", "10-26", "11-24", "12-23"],
    amavasai: ["01-18", "02-17", "03-18", "04-16", "04-17", "05-16", "06-14", "07-13", "07-14", "08-12", "09-10", "09-11", "10-10", "11-08", "11-09", "12-08"],
    viratham: {
      karthigai: [...md(1, [27]), ...md(2, [23, 24]), ...md(3, [23]), ...md(4, [19]), ...md(5, [16, 17]), ...md(6, [13]), ...md(7, [10]), ...md(8, [6, 7]), ...md(9, [3, 30]), ...md(10, [27, 28]), ...md(11, [24]), ...md(12, [21])],
      thiruvonam: [...md(1, [19]), ...md(2, [16]), ...md(3, [15]), ...md(4, [11]), ...md(5, [9]), ...md(6, [5]), ...md(7, [2, 30]), ...md(8, [26]), ...md(9, [22]), ...md(10, [19]), ...md(11, [16]), ...md(12, [13])],
      ekadashi: [...md(1, [14, 28, 29]), ...md(2, [12, 13, 27]), ...md(3, [14, 15, 28, 29]), ...md(4, [13, 27]), ...md(5, [12, 13, 26, 27]), ...md(6, [11, 25]), ...md(7, [10, 24, 25]), ...md(8, [8, 9, 23]), ...md(9, [7, 22]), ...md(10, [6, 21, 22]), ...md(11, [4, 5, 20]), ...md(12, [4, 20])],
      sashti: [...md(1, [8, 9, 24]), ...md(2, [7, 22]), ...md(3, [9, 24]), ...md(4, [8, 22]), ...md(5, [7, 21, 22]), ...md(6, [6, 20]), ...md(7, [5, 6, 19]), ...md(8, [4, 18]), ...md(9, [2, 16, 17]), ...md(10, [1, 2, 16, 31]), ...md(11, [15, 29]), ...md(12, [15, 29])],
      sankatahara: [...md(1, [6]), ...md(2, [5]), ...md(3, [6]), ...md(4, [5]), ...md(5, [5]), ...md(6, [4]), ...md(7, [3]), ...md(8, [2, 31]), ...md(9, [29]), ...md(10, [29]), ...md(11, [27]), ...md(12, [27])],
      shivaratri: [...md(1, [17]), ...md(2, [15]), ...md(3, [17]), ...md(4, [15]), ...md(5, [15]), ...md(6, [13]), ...md(7, [12]), ...md(8, [11]), ...md(9, [9]), ...md(10, [8]), ...md(11, [7]), ...md(12, [7])],
      pradosham: [...md(1, [1, 16, 30]), ...md(2, [14]), ...md(3, [1, 16, 30]), ...md(4, [15, 29]), ...md(5, [14, 28]), ...md(6, [12, 27]), ...md(7, [12, 26]), ...md(8, [10, 25]), ...md(9, [8, 24]), ...md(10, [8, 23]), ...md(11, [6, 22]), ...md(12, [6, 21])],
      chaturthi: [...md(1, [22]), ...md(2, [21]), ...md(3, [22]), ...md(4, [20]), ...md(5, [20]), ...md(6, [18]), ...md(7, [17]), ...md(8, [16]), ...md(9, [14]), ...md(10, [14]), ...md(11, [13]), ...md(12, [5, 13])],
    },
  },
  2027: {
    year: 2027,
    source: "Tamil Calendar 2027 (printed PDF)",
    muhurtham: MUH_2027,
    vastu: [
      { d: "01-26", time: "10:41 AM – 11:17 AM" }, { d: "03-06", time: "10:32 AM – 11:08 AM" }, { d: "04-23", time: "8:54 AM – 9:30 AM" },
      { d: "06-04", time: "9:58 AM – 10:34 AM" }, { d: "07-27", time: "7:44 AM – 8:20 AM" }, { d: "08-23", time: "7:23 AM – 7:59 AM" },
      { d: "10-28", time: "7:44 AM – 8:20 AM" }, { d: "11-24", time: "11:29 AM – 12:05 PM" },
    ],
    kari: [
      ...md(1, [15, 16, 17, 25, 31]), ...md(2, [27, 28]), ...md(3, [1, 20, 29]), ...md(4, [2, 19, 28]), ...md(5, [21, 30, 31]), ...md(6, [16, 21]),
      ...md(7, [18, 26]), ...md(8, [5, 19, 26]), ...md(9, [14]), ...md(10, [3, 16, 23]), ...md(11, [6, 17, 26]), ...md(12, [3, 22, 25, 27]),
    ],
    gov: [
      ["01-01", "newyear"], ["01-15", "pongal"], ["01-16", "thiruvalluvar"], ["01-17", "uzhavar"], ["01-22", "thaipoosam"], ["01-26", "republic"],
      ["03-10", "ramzan"], ["03-26", "goodfriday"], ["04-07", "telugu"], ["04-14", "tamilny"], ["04-19", "mahavir"], ["05-01", "mayday"],
      ["05-17", "bakrid"], ["06-16", "muharram"], ["08-15", "indmilad"], ["08-24", "krishna"], ["09-04", "vinayagar"], ["10-02", "gandhi"],
      ["10-08", "ayudha"], ["10-09", "vijayadasami"], ["10-28", "deepavali"], ["12-25", "christmas"],
    ],
    monthStarts: [
      ["01-15", 9], ["02-13", 10], ["03-15", 11], ["04-14", 0], ["05-15", 1], ["06-16", 2],
      ["07-17", 3], ["08-18", 4], ["09-18", 5], ["10-18", 6], ["11-17", 7], ["12-17", 8],
    ],
    pournami: ["01-21", "01-22", "02-20", "03-22", "04-20", "05-20", "06-18", "07-18", "08-16", "09-15", "10-15", "11-13", "12-13"],
    amavasai: ["01-07", "02-06", "03-08", "04-06", "05-05", "05-06", "06-04", "07-03", "08-02", "08-31", "09-29", "10-29", "11-27", "12-27"],
  },
};
export const packOf = (year: number): YearPack | undefined => PACKS[year];
