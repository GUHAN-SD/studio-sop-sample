"use client";
import * as React from "react";
import { cn } from "@/lib/format";
import { useLang } from "@/lib/lang";

/** English | தமிழ் switch. The choice is remembered in this browser. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label="Language" className={cn("inline-flex rounded-full border border-[var(--omni-line)] bg-transparent p-0.5 text-xs font-bold", className)}>
      {([["en", "English"], ["ta", "தமிழ்"]] as const).map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={lang === v}
          onClick={() => setLang(v)}
          className={cn("rounded-full px-3 py-1 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C6E385]",
            lang === v ? "bg-[var(--omni-ink)] text-white" : "text-[var(--omni-muted)] hover:text-[var(--omni-ink)]")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
