"use client";
// Deliverable catalogue — what the studio sells (photos, videos, albums, frames, gifts…), with prices.
// Stored in the browser for now (same as campaigns); edited in Deliverables manage → "Deliverable types"
// and used when a project is created (Requirements → Deliverables → Allocate team).
import * as React from "react";
import { uid } from "@/lib/format";

export type CatGroup = "Photo" | "Video" | "Print" | "Digital" | "Storage" | "Gifts";
export type DeliveryType = "hard" | "digital" | "service";
/** service = one price · count = qty × price · album = sheets × price + pad + box */
export type CatKind = "service" | "count" | "album";

export interface CatPad { id: string; name: string; price: number }
export interface CatSize { id: string; name: string; diff: number }
export interface CatItem {
  id: string;
  name: string;
  group: CatGroup;
  kind: CatKind;
  price: number;          // service: price · count: per piece · album: per sheet
  unit: string;           // "per project", "per photo", "per sheet"…
  qty?: number;           // count: default quantity
  sheets?: number;        // album: default number of sheets
  pads?: CatPad[];        // album: pad options (Basic / Premium / Ultra Premium)
  boxPrice?: number;      // album: optional box
  teamRole?: string;      // crew needed to deliver it, e.g. "Candid videographer"
  teamCount?: number;     // default number of people
  alsoDoes?: string[];    // ids of other items the same person can also shoot
  modes?: string[];       // how it is handed over: Google Drive, Pen drive, Hard disk, Print hand-over
  dueDays?: number;       // due this many days after the last shoot day
  fixedQty?: string;      // text shown instead of a quantity, e.g. "All selected"
  optional?: boolean;     // extra the client may or may not take, e.g. raw data copy
  sizes?: string[];       // frame sizes, e.g. 16×24 · storage capacities, e.g. 64 GB
  // Ch 7.1 — cost behind the price (cost fields are Owner/Admin only)
  deliveryType?: DeliveryType;
  costPrice?: number;     // what it costs the studio (non-album items)
  bufferPct?: number;     // protects against price rises after quoting
  markupPct?: number;
  priceMode?: "manual" | "auto"; // auto: selling = cost × (1 + buffer %) × (1 + markup %)
  priceUpdatedAt?: string;
  // Ch 7.2 — album configurator
  albumSizes?: CatSize[];        // e.g. 12×36, optional cost difference
  qualities?: CatPad[];          // sheet / paper quality → average cost per sheet
  boxes?: CatPad[];              // Basic / Premium / Luxury box tiers
  bagPrice?: number;
  supplied?: boolean;            // storage media: studio or client supplies (client = ₹0)
}

export const GROUPS: CatGroup[] = ["Photo", "Video", "Print", "Digital", "Storage", "Gifts"];
export const DELIVERY_TYPE_LABEL: Record<DeliveryType, string> = { hard: "Hard (physical)", digital: "Digital", service: "Service" };
/** Selling price from cost: cost × (1 + buffer %) × (1 + markup %). */
export const autoPrice = (cost: number, buffer = 0, markup = 0) => Math.round(cost * (1 + buffer / 100) * (1 + markup / 100));

export const DEFAULT_CATALOG: CatItem[] = [
  { id: "cat_candid_photo", name: "Candid photography", group: "Photo", kind: "service", price: 25000, unit: "per project", teamRole: "Candid photographer", teamCount: 1 },
  { id: "cat_trad_photo", name: "Traditional photography", group: "Photo", kind: "service", price: 15000, unit: "per project", teamRole: "Traditional photographer", teamCount: 1 },
  { id: "cat_candid_video", name: "Candid videography", group: "Video", kind: "service", price: 25000, unit: "per project", teamRole: "Candid videographer", teamCount: 1, modes: ["Google Drive", "Pen drive"], dueDays: 30, alsoDoes: ["cat_candid_photo"] },
  { id: "cat_trad_video", name: "Traditional videography", group: "Video", kind: "service", price: 20000, unit: "per project", teamRole: "Traditional videographer", teamCount: 1, modes: ["Google Drive", "Pen drive"], dueDays: 30, alsoDoes: ["cat_trad_photo"] },
  { id: "cat_full_film", name: "Full Film", group: "Video", kind: "count", price: 0, unit: "per film", qty: 1, modes: ["Google Drive", "Pen drive", "Hard disk"], dueDays: 30 },
  { id: "cat_reel", name: "Instagram Reels", group: "Video", kind: "count", price: 0, unit: "per reel", qty: 1, modes: ["Google Drive"], dueDays: 15 },
  { id: "cat_insta_stories", name: "Instagram Stories", group: "Digital", kind: "count", price: 0, unit: "per story", qty: 1, modes: ["Google Drive"], dueDays: 7 },
  { id: "cat_insta_posts", name: "Instagram Posts", group: "Digital", kind: "count", price: 0, unit: "per post", qty: 1, modes: ["Google Drive"], dueDays: 10 },
  { id: "cat_sde", name: "Same-Day Editing", group: "Video", kind: "count", price: 0, unit: "per event", qty: 1, modes: ["Google Drive", "Pen drive"], dueDays: 1 },
  { id: "cat_edited", name: "Edited Photos", group: "Digital", kind: "count", price: 0, unit: "per set", qty: 1, modes: ["Google Drive", "Pen drive"], dueDays: 20 },
  {
    id: "cat_album", name: "Album", group: "Print", kind: "album", price: 0, unit: "per sheet", sheets: 30,
    pads: [{ id: "pad_basic", name: "Basic", price: 1500 }, { id: "pad_premium", name: "Premium", price: 3000 }, { id: "pad_ultra", name: "Ultra Premium", price: 5000 }],
    boxPrice: 2000, modes: ["Print hand-over"], dueDays: 45,
  },
  { id: "cat_raw", name: "Raw Data", group: "Storage", kind: "count", price: 0, unit: "per drive", qty: 1, modes: ["Hard disk", "Pen drive"], dueDays: 10 },
  { id: "cat_ai_face", name: "AI Face Recognition Photos Link", group: "Digital", kind: "count", price: 0, unit: "per link", qty: 1, modes: ["Google Drive"], dueDays: 7 },
];

const KEY = "ccm_deliverable_catalog_v3";
let cache: CatItem[] | null = null;
const listeners = new Set<() => void>();

function read(): CatItem[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as CatItem[];
      if (Array.isArray(p) && p.length > 0) {
        return (cache = p);
      }
    }
  } catch {}
  return (cache = DEFAULT_CATALOG);
}
export function saveCatalog(items: CatItem[]) {
  cache = items;
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  listeners.forEach((l) => l());
}
export const resetCatalog = () => saveCatalog(DEFAULT_CATALOG);
export const newCatItem = (): CatItem => ({ id: uid("cat"), name: "", group: "Photo", kind: "service", price: 0, unit: "per project" });

/** Live catalogue (re-renders on change; defaults on the server render). */
export function useCatalog(): CatItem[] {
  return React.useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    read,
    () => DEFAULT_CATALOG,
  );
}

/** Price of one catalogue line as chosen in a project. */
export interface CatChoice { itemId: string; qty: number; sheets?: number; padId?: string; box?: boolean; people?: number; copies?: number; size?: string; mode?: string; due?: string; albumSizeId?: string; qualityId?: string; boxId?: string; bag?: boolean; differentDesigns?: boolean; clientSupplied?: boolean }
export function lineCost(item: CatItem, c: CatChoice): number {
  if (item.kind === "album") {
    // Album cost = albums × (sheets × cost per sheet + pad + box + bag) (+ size difference); auto mode adds buffer % and markup %
    const pad = item.pads?.find((p) => p.id === c.padId)?.price ?? 0;
    const perSheet = (item.qualities?.find((q) => q.id === c.qualityId) ?? item.qualities?.[0])?.price ?? item.price;
    const box = item.boxes?.length ? (c.boxId ? item.boxes.find((b) => b.id === c.boxId)?.price ?? 0 : 0) : c.box ? item.boxPrice ?? 0 : 0;
    const bag = c.bag ? item.bagPrice ?? 0 : 0;
    const diff = item.albumSizes?.find((z) => z.id === c.albumSizeId)?.diff ?? 0;
    const total = ((c.sheets ?? item.sheets ?? 0) * perSheet + pad + box + bag + diff) * Math.max(1, c.copies ?? 1);
    return item.priceMode === "auto" ? autoPrice(total, item.bufferPct, item.markupPct) : total;
  }
  if (c.clientSupplied) return 0; // client brings their own drive: ₹0, hand-over still tracked
  if (item.kind === "count") return c.qty * item.price;
  return item.price * Math.max(1, c.qty || 1);
}
/** Bigger orders get a discount: 2 items 3% · 3 items 5% · 4+ items 8% · 6+ items 10% (of the deliverables total). */
export const discountPctFor = (itemCount: number) => (itemCount >= 6 ? 10 : itemCount >= 4 ? 8 : itemCount >= 3 ? 5 : itemCount >= 2 ? 3 : 0);
