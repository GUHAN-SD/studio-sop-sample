"use client";
import * as React from "react";
import { useStore } from "@/lib/store";
import { useAdmin } from "@/lib/admin-store";
import { TODAY, nowIso, phoneE164, uid } from "@/lib/format";
import { Toaster } from "./ui";
import { LANG_KEY, LangContext, readSavedLang, setCurrentLang, type Lang } from "@/lib/lang";

function parseSheetCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          q = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      q = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const sourceFromPlatform = (p?: string) => {
  const t = (p ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (/(^|[^a-z])(ig|fb)([^a-z]|$)|insta|facebook|meta/.test(t)) return "Meta Ads";
  if (/google|youtube|adwords/.test(t)) return "Google Ads";
  return undefined;
};

const hexToRgb = (hex: string) => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (rgb: number[], w: number) => rgb.map((c) => Math.round(c + (255 - c) * w));

/** White-label theming: keeps CSS variables in sync with the selected unique studio theme. */
function ThemeSync() {
  const { primary, accent } = useStore((s) => s.brand);
  const setBrand = useStore((s) => s.setBrand);
  React.useEffect(() => {
    const root = document.documentElement;
    // Upgrade legacy blue/purple brand colors to Royal Teal & Ocean Cyan
    const pUp = (primary || "").toUpperCase();
    if (!primary || pUp === "#C48A5A" || pUp === "#C48A5A" || pUp === "#C48A5A" || pUp === "#C48A5A") {
      setBrand({ primary: "#C48A5A", accent: "#C48A5A" });
      return;
    }
    // Only set inline --brand if no preset data-theme is active
    if (!root.getAttribute("data-theme")) {
      root.setAttribute("data-theme", "teal");
    }
    try {
      const savedOmniTheme = localStorage.getItem("studio_crm_omni_theme") || "violet";
      root.setAttribute("data-omni-theme", savedOmniTheme);
    } catch {}
  }, [primary, accent, setBrand]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  // First render is always English (matches the server HTML); the saved choice is applied right after mount.
  const [lang, setLangState] = React.useState<Lang>("en");
  setCurrentLang(lang);
  React.useEffect(() => { const l = readSavedLang(); setLangState(l); document.documentElement.lang = l; }, []);
  const setLang = React.useCallback((l: Lang) => {
    try { localStorage.setItem(LANG_KEY, l); } catch { /* private mode: the choice lasts until the tab closes */ }
    setCurrentLang(l);
    setLangState(l);
    document.documentElement.lang = l;
  }, []);
  React.useEffect(() => {
    Promise.all([useStore.persist?.rehydrate?.(), useAdmin.persist?.rehydrate?.()]).finally(() => {
      const st = useStore.getState();
      let changed = false;
      const fixCandidate = (str?: string) => {
        if (!str) return str || "";
        const next = str.replace(/Candid(ate)*/gi, "Candidate");
        if (next !== str) changed = true;
        return next;
      };
      const nextMembers = st.members.map((m) => {
        const nextRole = fixCandidate(m.roleLabel);
        return nextRole !== m.roleLabel ? { ...m, roleLabel: nextRole } : m;
      });
      const nextCrewRoles = st.crewRoles.map((cr) => {
        const nextName = fixCandidate(cr.name);
        return nextName !== cr.name ? { ...cr, name: nextName } : cr;
      });
      const nextPresets = (st.presets || []).map((ps) => {
        const nextName = fixCandidate(ps.name);
        return nextName !== ps.name ? { ...ps, name: nextName } : ps;
      });
      if (changed) {
        useStore.setState({ members: nextMembers, crewRoles: nextCrewRoles, presets: nextPresets });
      }

      // Database is single source of truth — do not auto-recover deleted leads or auto-import sheet rows on startup.
      if (st.lastDailyRun !== TODAY) st.runDailyJobs();
      // test hook (used by the automated journey tests)
      (window as unknown as Record<string, unknown>).__studio = useStore;
      (window as unknown as Record<string, unknown>).__admin = useAdmin;
      setReady(true);
    });
  }, []);
  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading studio…</div>;
  }
  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <ThemeSync />
      <React.Fragment key={lang}>{children}</React.Fragment>
      <Toaster />
    </LangContext.Provider>
  );
}
