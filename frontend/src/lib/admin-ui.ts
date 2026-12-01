"use client";
export const STATUS_TONE = { active: "ok", trial: "brand", expired: "bad", suspended: "warn", none: "neutral" } as const;

/** Download rows as a CSV file (opens in Excel). */
export function exportCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => JSON.stringify(String(c ?? ""))).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

