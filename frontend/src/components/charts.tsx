"use client";
import * as React from "react";
import { cn, rupeeShort } from "@/lib/format";

/** Grouped vertical bar chart. Values in rupees. Colour + legend text, never colour alone. */
export function BarChart({ labels, series, height = 200, format = rupeeShort }: { labels: string[]; series: { name: string; values: number[]; tone: "brand" | "ok" | "accent" | "bad" }[]; height?: number; format?: (n: number) => string }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const toneCls = { brand: "bg-[#CDA9F1]", ok: "bg-[#A4C0EF]", accent: "bg-[#EDD0A4]", bad: "bg-[#EFA1B7]" };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
        {series.map((s) => <span key={s.name} className="flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-sm", toneCls[s.tone])} />{s.name}</span>)}
      </div>
      <div className="relative flex items-end gap-2" style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((g) => <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${g * 100}%` }} />)}
        {labels.map((l, i) => (
          <div key={l} className="relative flex h-full flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {hover === i && (
              <div className="absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[11px] text-white shadow-pop">
                <div className="font-semibold">{l}</div>
                {series.map((s) => <div key={s.name}>{s.name}: {format(s.values[i])}</div>)}
              </div>
            )}
            <div className="flex h-full items-end justify-center gap-1">
              {series.map((s) => (
                <div key={s.name} className={cn("w-full max-w-[22px] rounded-t-[4px] transition-opacity", toneCls[s.tone], hover !== null && hover !== i && "opacity-40")} style={{ height: `${Math.max(s.values[i] > 0 ? 2 : 0, (Math.max(0, s.values[i]) / max) * 100)}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">{labels.map((l) => <div key={l} className="flex-1 text-center text-[11px] text-muted">{l}</div>)}</div>
    </div>
  );
}

const PASTEL_BARS = [
  "bg-[#CDA9F1]",
  "bg-[#EFA1B7]",
  "bg-[#A4C0EF]",
  "bg-[#EDD0A4]",
  "bg-[#F0B9A4]",
  "bg-[#EEA3E6]",
];

/** Funnel as horizontal bars with stage-to-stage conversion. */
export function Funnel({ stages }: { stages: { label: string; value: number }[] }) {
  const max = Math.max(1, stages[0]?.value ?? 1);
  return (
    <div className="space-y-2.5">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].value : null;
        return (
          <div key={s.label}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span>{s.label}</span>
              <span className="tabular text-muted"><b className="text-ink">{s.value}</b>{prev ? ` · ${Math.round((s.value / Math.max(1, prev)) * 100)}%` : ""}</span>
            </div>
            <div className="h-6 overflow-hidden rounded-lg bg-field"><div className={cn("h-full rounded-lg", PASTEL_BARS[i % PASTEL_BARS.length])} style={{ width: `${(s.value / max) * 100}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars for category splits. */
export function HBars({ rows, format = rupeeShort }: { rows: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={r.label} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 text-[13px]">
          <span className="truncate">{r.label}</span>
          <div className="h-2.5 rounded-full bg-field"><div className={cn("h-full rounded-full", PASTEL_BARS[i % PASTEL_BARS.length])} style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="text-right font-mono tabular">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
