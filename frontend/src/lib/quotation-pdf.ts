import type { Brand, Business, Milestone, ProjectDeliverable, ProjectEvent, Proposal } from "./types";

export interface QuotationPdfInput {
  number: string;
  date: string;
  validUntil?: string;
  brand: Brand;
  business: Business;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  occasion?: string;
  address?: string;
  events: ProjectEvent[];
  roleNameOf: (roleId?: string, custom?: string) => string;
  deliverables: ProjectDeliverable[];
  extras: { label: string; amount: number }[];
  calcPrice: number;
  bufferAmt: number;
  discount: number;
  subtotal: number;
  gstAmt: number;
  gstRate: number;
  netPrice: number;
  advanceAmt: number;
  milestones: Milestone[];
  terms: { title: string; content: string }[];
}

function pdfEscape(str: string): string {
  return str
    .replace(/₹/g, "Rs. ")
    .replace(/[—–]/g, "-")
    .replace(/[•·]/g, "-")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function fmtInr(n: number): string {
  return `Rs. ${Math.round(n || 0).toLocaleString("en-IN")}`;
}

function wrapText(text: string, maxChars = 84): string[] {
  const clean = text.replace(/\r/g, "");
  const paragraphs = clean.split("\n");
  const out: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= maxChars) {
        line += " " + w;
      } else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export const FALLBACK_STUDIO_TERMS: { title: string; content: string }[] = [
  {
    title: "Booking & Advance",
    content: "Event dates are confirmed only upon receipt of the booking advance. Advance payments are non-refundable in case of cancellation.",
  },
  {
    title: "Payment Schedule",
    content: "Balance payments must be cleared as per the agreed milestones. Final deliverables and album printing commence after payment confirmation.",
  },
  {
    title: "Delivery & Revisions",
    content: "Edited photos and videos will be delivered within the committed timeline. Up to 2 rounds of reasonable corrections are included.",
  },
  {
    title: "Travel & Outstation",
    content: "Outstation travel, accommodation, and local conveyance for the crew will be borne by the client unless explicitly included in the package.",
  },
];

export function getDefaultStudioTerms(): { title: string; content: string }[] {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("ccm_studio_terms_v2");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed
            .filter((t: any) => t && (t.title || t.content))
            .map((t: any) => ({ title: String(t.title || ""), content: String(t.content || "") }));
          if (valid.length > 0) return valid;
        }
      }
    } catch {}
  }
  return FALLBACK_STUDIO_TERMS;
}

/**
 * Generates a real multi-page A4 PDF Blob in browser memory.
 */
export function buildQuotationPdfBlob(data: QuotationPdfInput): Blob {

  type LineCmd = {
    text: string;
    size: number;
    bold?: boolean;
    indent?: number;
    gapAfter?: number;
    ruleAbove?: boolean;
    color?: [number, number, number];
  };

  const cmds: LineCmd[] = [];
  const push = (
    text: string,
    opts?: Partial<Omit<LineCmd, "text">>
  ) => {
    cmds.push({
      text,
      size: opts?.size ?? 10,
      bold: opts?.bold ?? false,
      indent: opts?.indent ?? 0,
      gapAfter: opts?.gapAfter ?? 5,
      ruleAbove: opts?.ruleAbove ?? false,
      color: opts?.color,
    });
  };

  // Header
  push((data.brand.name || "STUDIO CRM").toUpperCase(), {
    size: 18,
    bold: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 4,
  });
  push(
    `${data.business.address || ""} | Phone: ${data.brand.phone || data.business.phone || ""} | Email: ${data.brand.email || data.business.email || ""}`,
    { size: 9, color: [0.35, 0.38, 0.45], gapAfter: 8 }
  );

  push(`QUOTATION: ${data.number}`, {
    size: 14,
    bold: true,
    ruleAbove: true,
    gapAfter: 4,
  });
  push(
    `Date: ${data.date}${data.validUntil ? `   |   Valid Until: ${data.validUntil}` : ""}`,
    { size: 9.5, color: [0.35, 0.38, 0.45], gapAfter: 10 }
  );

  // 1. Client & Lead Details
  push("1. CLIENT & EVENT DETAILS", {
    size: 11,
    bold: true,
    ruleAbove: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 5,
  });
  push(`Client Name: ${data.clientName || "-"}`, { size: 10, bold: true });
  push(
    `Phone: ${data.clientPhone || "-"}   |   Email: ${data.clientEmail || "-"}   |   Occasion: ${data.occasion || "Wedding"}`,
    { size: 9.5 }
  );
  if (data.address) {
    push(`Venue / Address: ${data.address}`, { size: 9.5, gapAfter: 8 });
  }

  // 2. Event Days & Coverage
  push("2. EVENT DAYS & COVERAGE", {
    size: 11,
    bold: true,
    ruleAbove: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 5,
  });
  data.events.forEach((ev, idx) => {
    const fns = (ev.functions ?? [])
      .filter((f) => f.name.trim())
      .map((f) => `${f.name}${f.start ? ` (${f.start}${f.end ? ` - ${f.end}` : ""})` : ""}`)
      .join(", ");
    push(
      `Day ${idx + 1}: ${ev.name || "Event Day"}  |  Date: ${ev.date || "-"}  ${ev.venue ? `|  Venue: ${ev.venue}` : ""}`,
      { size: 10, bold: true, gapAfter: 3 }
    );
    if (fns) {
      push(`Functions: ${fns}`, { size: 9.5, indent: 12, gapAfter: 3 });
    }
    const covs = (ev.coverage ?? []).filter((c) => (c.roleId || (c.custom ?? "").trim()) && c.qty > 0);
    covs.forEach((c) => {
      const rName = data.roleNameOf(c.roleId, c.custom);
      const dayLbl = c.dayType === "half" ? "Half Day" : "Full Day";
      const lineTotal = (Number(c.price) || 0) * (c.qty || 1);
      push(
        `- ${rName} (${dayLbl}) x ${c.qty}   —   ${fmtInr(lineTotal)}`,
        { size: 9.5, indent: 16, gapAfter: 2 }
      );
    });
  });

  // 3. Deliverables & Extras
  push("3. DELIVERABLES & EXTRAS", {
    size: 11,
    bold: true,
    ruleAbove: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 5,
  });
  if (data.deliverables.length === 0) {
    push("Standard digital & print deliverables as per package.", { size: 9.5 });
  } else {
    data.deliverables.forEach((d) => {
      const pricePart = d.price ? ` - ${fmtInr(d.price)}` : "";
      push(
        `- ${d.name} (Qty: ${d.units || 1}${pricePart})${d.due ? ` - Due: ${d.due}` : ""}`,
        { size: 9.5, indent: 10, gapAfter: 3 }
      );
    });
  }
  if (data.extras.length > 0) {
    push("Extra Charges:", { size: 10, bold: true, gapAfter: 3 });
    data.extras.forEach((ex) => {
      if (!ex.label.trim() && !ex.amount) return;
      push(`- ${ex.label || "Extra"}: ${fmtInr(ex.amount)}`, {
        size: 9.5,
        indent: 10,
        gapAfter: 2,
      });
    });
  }

  // 4. Pricing Summary
  push("4. PRICING SUMMARY", {
    size: 11,
    bold: true,
    ruleAbove: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 5,
  });
  push(`Calculated Package Price: ${fmtInr(data.calcPrice)}`, { size: 10 });
  if (data.bufferAmt > 0) {
    push(`Buffer / Markup: + ${fmtInr(data.bufferAmt)}`, { size: 10 });
  }
  if (data.discount > 0) {
    push(`Discount: - ${fmtInr(data.discount)}`, { size: 10 });
  }
  push(`Subtotal: ${fmtInr(data.subtotal)}`, { size: 10, bold: true });
  if (data.gstAmt > 0) {
    push(`GST (${data.gstRate}%): + ${fmtInr(data.gstAmt)}`, { size: 10 });
  }
  push(`TOTAL QUOTED AMOUNT: ${fmtInr(data.netPrice)}`, {
    size: 13,
    bold: true,
    color: [0.1, 0.48, 0.28],
    gapAfter: 4,
  });
  push(`Advance Token Required at Booking: ${fmtInr(data.advanceAmt)}`, {
    size: 10,
    bold: true,
    gapAfter: 8,
  });

  // 5. Payment Schedule
  push("5. PAYMENT SCHEDULE", {
    size: 11,
    bold: true,
    ruleAbove: true,
    color: [0.35, 0.18, 0.78],
    gapAfter: 5,
  });
  data.milestones.forEach((m) => {
    const trig =
      m.trigger === "booking"
        ? "At Booking"
        : m.trigger === "before_event"
        ? `${m.days ?? 0} days before event`
        : m.trigger === "after_event"
        ? `${m.days ?? 0} days after event`
        : "On Delivery";
    const amt = Math.round((data.netPrice * (m.pct || 0)) / 100);
    push(`- ${m.label || "Installment"} (${m.pct}% - ${trig}): ${fmtInr(amt)}`, {
      size: 9.5,
      indent: 10,
      gapAfter: 3,
    });
  });

  // 6. Terms & Conditions (always include — fallback to studio default terms if none explicitly passed)
  const effectiveTerms = data.terms && data.terms.length > 0 ? data.terms : getDefaultStudioTerms();
  if (effectiveTerms.length > 0) {
    push("6. TERMS & CONDITIONS", {
      size: 11,
      bold: true,
      ruleAbove: true,
      color: [0.35, 0.18, 0.78],
      gapAfter: 5,
    });
    effectiveTerms.forEach((t, idx) => {
      if (t.title.trim()) {
        push(`${idx + 1}. ${t.title.trim()}`, { size: 9.5, bold: true, gapAfter: 2 });
      }
      wrapText(t.content, 86).forEach((ln) => {
        if (ln) push(ln, { size: 9, indent: 12, gapAfter: 2 });
      });
    });
  }

  // Paginate onto A4 pages (595 x 842 pt)
  const PAGE_TOP = 795;
  const PAGE_BOTTOM = 50;
  const LEFT = 45;
  const RIGHT = 550;

  const pageStreams: string[] = [];
  let currentStream: string[] = [];
  let y = PAGE_TOP;

  const startNewPage = () => {
    if (currentStream.length > 0) {
      pageStreams.push(currentStream.join("\n"));
    }
    currentStream = [];
    y = PAGE_TOP;
  };

  for (const cmd of cmds) {
    const wrapped = wrapText(cmd.text, 84);
    const neededHeight =
      (cmd.ruleAbove ? 12 : 0) +
      wrapped.length * (cmd.size + 4) +
      (cmd.gapAfter ?? 4);

    if (y - neededHeight < PAGE_BOTTOM) {
      startNewPage();
    }

    if (cmd.ruleAbove) {
      y -= 6;
      currentStream.push("0.85 0.86 0.90 RG 0.7 w");
      currentStream.push(`${LEFT} ${y} m ${RIGHT} ${y} l S`);
      y -= 10;
    }

    const [r, g, b] = cmd.color ?? [0.1, 0.12, 0.16];
    const fontKey = cmd.bold ? "/F2" : "/F1";

    for (const ln of wrapped) {
      y -= cmd.size + 2;
      const x = LEFT + (cmd.indent ?? 0);
      currentStream.push(
        `BT ${fontKey} ${cmd.size} Tf ${r} ${g} ${b} rg ${x} ${y} Td (${pdfEscape(ln)}) Tj ET`
      );
    }
    y -= cmd.gapAfter ?? 4;
  }

  if (currentStream.length > 0 || pageStreams.length === 0) {
    pageStreams.push(currentStream.join("\n"));
  }

  // Assemble PDF objects
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  const catalogObj = addObj(""); // 1: placeholder
  const pagesObj = addObj(""); // 2: placeholder
  const fontRegularObj = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  );
  const fontBoldObj = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"
  );

  const pageObjNums: number[] = [];
  for (const stream of pageStreams) {
    const contentObj = addObj(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
    const pObj = addObj(
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularObj} 0 R /F2 ${fontBoldObj} 0 R >> >> /Contents ${contentObj} 0 R >>`
    );
    pageObjNums.push(pObj);
  }

  objects[catalogObj - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${pageObjNums
    .map((n) => `${n} 0 R`)
    .join(" ")}] /Count ${pageObjNums.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

/**
 * Generates the Quotation PDF and opens it directly in a new browser tab.
 */
export function openQuotationPdf(data: QuotationPdfInput) {
  if (typeof window === "undefined") return;
  const blob = buildQuotationPdfBlob(data);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Generates a real multi-page A4 PDF file in browser memory and triggers an immediate `.pdf` download.
 */
export function downloadQuotationPdf(data: QuotationPdfInput) {
  if (typeof window === "undefined") return;
  const blob = buildQuotationPdfBlob(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeClient = (data.clientName || "Client")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-");
  a.href = url;
  a.download = `${data.number}-${safeClient}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

