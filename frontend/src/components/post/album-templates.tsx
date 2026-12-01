"use client";
import * as React from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  Check,
  FileText,
  Eye,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Download,
} from "lucide-react";
import { API_BASE, getToken } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn, uid } from "@/lib/format";
import type { AlbumTemplate } from "@/lib/types";
import { Field, Input, Modal, toast } from "@/components/ui";

const PDFJS_VER = "4.10.38";
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VER}/build`;
const MAX_PDF_PAGES = 60;
const MAX_PDF_BYTES = 9_000_000; // all pages together must stay under the server's 12 MB request limit
/* eslint-disable @typescript-eslint/no-explicit-any */
let pdfjsPromise: Promise<any> | null = null;

/** Loads pdf.js on demand (only when the admin uploads a PDF), so the rest of the app is unaffected. */
function loadPdfjs(): Promise<any> {
  pdfjsPromise ??= (async () => {
    const lib = await import(/* webpackIgnore: true */ `${PDFJS_BASE}/pdf.min.mjs`);
    const code = await (await fetch(`${PDFJS_BASE}/pdf.worker.min.mjs`)).text();
    lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(
      new Blob([code], { type: "text/javascript" })
    );
    return lib;
  })().catch((e) => {
    pdfjsPromise = null;
    throw e;
  });
  return pdfjsPromise;
}

/** Renders every page of a PDF to a compressed JPEG data-URL (≈900px wide); the whole list becomes ONE album template. */
async function pdfToPreviews(
  file: File,
  onPage: (done: number, total: number) => void
): Promise<string[]> {
  const lib = await loadPdfjs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    .promise;
  const total = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const out: string[] = [];
  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 900 / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    out.push(canvas.toDataURL("image/jpeg", 0.62));
    page.cleanup();
    onPage(i, total);
  }
  await pdf.destroy();
  return out;
}

/** Sends the ORIGINAL PDF to the server (streamed, with progress). */
function uploadOriginalPdf(
  id: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", `${API_BASE}/album-templates/${encodeURIComponent(id)}/pdf`);
    const tk = getToken();
    if (tk) x.setRequestHeader("Authorization", `Bearer ${tk}`);
    x.setRequestHeader("Content-Type", "application/pdf");
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resolve();
      let m = "Upload failed";
      try {
        m = JSON.parse(x.responseText).error || m;
      } catch {
        /* keep */
      }
      reject(new Error(m));
    };
    x.onerror = () => reject(new Error("Network error while uploading the PDF"));
    x.send(file);
  });
}

async function fetchPdfBlobUrl(id: string): Promise<string> {
  const res = await fetch(
    `${API_BASE}/album-templates/${encodeURIComponent(id)}/pdf`,
    { headers: { Authorization: `Bearer ${getToken() ?? ""}` } }
  );
  if (!res.ok)
    throw new Error(
      res.status === 404
        ? "The original PDF is not stored on the server"
        : "Could not open the PDF"
    );
  return URL.createObjectURL(await res.blob());
}

const finnovaOutlinePill =
  "inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1] hover:text-[#1C0D06] disabled:opacity-40";
const finnovaIndigoPill =
  "mint-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4.5 text-xs font-bold disabled:opacity-40";

/** Opens the original PDF in a big viewer (browser's own PDF reader: zoom, scroll, print). */
export function PdfOpenModal({
  t,
  onClose,
  onChoose,
  chosen,
}: {
  t: AlbumTemplate | null;
  onClose: () => void;
  onChoose?: (id: string) => void;
  chosen?: boolean;
}) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!t) return;
    let live = true,
      made: string | null = null;
    setUrl(null);
    setErr(null);
    fetchPdfBlobUrl(t.id)
      .then((u) => {
        made = u;
        if (live) setUrl(u);
      })
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [t?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal
      open={!!t}
      onClose={onClose}
      title={t ? `${t.code} · ${t.name} (PDF)` : ""}
      width={2400}
      footer={
        <>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className={finnovaOutlinePill}
            >
              <ExternalLink size={14} />
              Open in new tab
            </a>
          )}
          {url && t && (
            <a
              href={url}
              download={t.pdfName || `${t.name}.pdf`}
              className={finnovaOutlinePill}
            >
              <Download size={14} />
              Download
            </a>
          )}
          <button type="button" onClick={onClose} className={finnovaOutlinePill}>
            Close
          </button>
          {onChoose && t && (
            <button
              type="button"
              disabled={chosen}
              onClick={() => {
                onChoose(t.id);
                onClose();
              }}
              className={finnovaIndigoPill}
            >
              {chosen ? "Chosen" : "Choose this template"}
            </button>
          )}
        </>
      }
    >
      {err ? (
        <p className="py-10 text-center text-sm font-semibold text-rose-600">{err}</p>
      ) : url ? (
        <iframe
          src={url}
          title="Album PDF"
          className="h-[calc(92vh-175px)] min-h-[420px] w-full rounded-[22px] border border-line bg-field"
        />
      ) : (
        <p className="py-10 text-center text-sm font-medium text-muted">
          Opening the PDF…
        </p>
      )}
    </Modal>
  );
}

/** Layout sketch of a double-spread album sheet; replaced by the uploaded preview image when there is one. */
export function TemplatePreview({
  t,
  className,
}: {
  t: AlbumTemplate;
  className?: string;
}) {
  if (t.preview)
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={t.preview}
        alt={t.code}
        className={className}
        style={{ objectFit: "cover" }}
      />
    );
  const n = parseInt(t.code.replace(/\D/g, ""), 10) || 1;
  const h = t.hue;
  const frames = [
    [6, 8, 40, 84],
    [54, 8, 40, 40],
    [54, 52, 18, 40],
    [76, 52, 18, 40],
  ];
  const alt = [
    [6, 8, 88, 84],
    [6, 8, 28, 40],
    [6, 52, 28, 40],
    [38, 8, 56, 84],
  ];
  const set = n % 3 === 0 ? alt : frames;
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={t.code}
    >
      <rect width="100" height="100" fill={`hsl(${h} 30% 94%)`} />
      <line
        x1="50"
        y1="4"
        x2="50"
        y2="96"
        stroke={`hsl(${h} 20% 75%)`}
        strokeDasharray="2 2"
      />
      {set.map((f, i) => (
        <rect
          key={i}
          x={f[0]}
          y={f[1]}
          width={f[2]}
          height={f[3]}
          rx="1.5"
          fill={`hsl(${(h + i * 28) % 360} 45% ${58 + i * 5}%)`}
        />
      ))}
    </svg>
  );
}

/** Full-size preview of a template: every page of the uploaded PDF, with next/previous and a thumbnail strip. */
export function TemplateViewer({
  t,
  onClose,
  onChoose,
  chosen,
}: {
  t: AlbumTemplate | null;
  onClose: () => void;
  onChoose?: (id: string) => void;
  chosen?: boolean;
}) {
  const [i, setI] = React.useState(0);
  const [pdfOpen, setPdfOpen] = React.useState(false);
  const [hi, setHi] = React.useState<string | null>(null);
  const [total, setTotal] = React.useState(0);
  const docRef = React.useRef<{ id: string; doc: any } | null>(null);

  React.useEffect(() => {
    setI(0);
    setHi(null);
    setTotal(0);
    docRef.current = null;
  }, [t?.id]);

  const pages = t ? (t.pages?.length ? t.pages : t.preview ? [t.preview] : []) : [];
  const n = total || pages.length;
  const lowOk = !total || pages.length === total;

  React.useEffect(() => {
    if (!t?.pdfSize) return;
    let live = true;
    setHi(null);
    (async () => {
      try {
        if (docRef.current?.id !== t.id) {
          const lib = await loadPdfjs();
          const doc = await lib.getDocument({
            url: `${API_BASE}/album-templates/${encodeURIComponent(t.id)}/pdf`,
            httpHeaders: { Authorization: `Bearer ${getToken() ?? ""}` },
            rangeChunkSize: 1 << 20,
          }).promise;
          docRef.current = { id: t.id, doc };
          if (live) setTotal(doc.numPages);
        }
        const page = await docRef.current!.doc.getPage(i + 1);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(2400 / base.width, 3) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (live) setHi(canvas.toDataURL("image/jpeg", 0.9));
        page.cleanup();
      } catch {
        /* keep the saved preview */
      }
    })();
    return () => {
      live = false;
    };
  }, [t?.id, t?.pdfSize, i]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = React.useCallback(
    (d: number) => setI((x) => Math.min(Math.max(x + d, 0), Math.max(n - 1, 0))),
    [n]
  );

  React.useEffect(() => {
    if (!t) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [t, go]);

  const shown = hi ?? (lowOk ? pages[i] : undefined);

  return (
    <Modal
      open={!!t}
      onClose={onClose}
      title={t ? `${t.code} · ${t.name}` : ""}
      width={1500}
      footer={
        <>
          {t?.pdfSize ? (
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              className={finnovaOutlinePill}
            >
              <FileText size={14} /> Open full PDF
            </button>
          ) : null}
          {onChoose && t ? (
            <>
              <button type="button" onClick={onClose} className={finnovaOutlinePill}>
                Close
              </button>
              <button
                type="button"
                disabled={chosen}
                onClick={() => {
                  onChoose(t.id);
                  onClose();
                }}
                className={finnovaIndigoPill}
              >
                {chosen ? "Chosen" : "Choose this template"}
              </button>
            </>
          ) : (
            <button type="button" onClick={onClose} className={finnovaOutlinePill}>
              Close
            </button>
          )}
        </>
      }
    >
      {t &&
        (n ? (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-[22px] border border-line bg-[#1C0D06]">
              {shown ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={shown}
                  alt={`${t.code} page ${i + 1}`}
                  className="mx-auto max-h-[calc(92vh-290px)] w-full object-contain"
                />
              ) : (
                <div className="flex h-[40vh] items-center justify-center text-sm text-white/70">
                  Loading page…
                </div>
              )}
              {n > 1 && (
                <>
                  <button
                    aria-label="Previous page"
                    disabled={i === 0}
                    onClick={() => go(-1)}
                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 disabled:opacity-30"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    aria-label="Next page"
                    disabled={i === n - 1}
                    onClick={() => go(1)}
                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 disabled:opacity-30"
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
              <span className="absolute bottom-3 right-3 rounded-full bg-[#1C0D06]/85 px-3 py-1 text-xs font-bold text-white backdrop-blur-md">
                {i + 1} / {n}
              </span>
            </div>
            {n > 1 && lowOk && pages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {pages.map((src, k) => (
                  <button
                    key={k}
                    onClick={() => setI(k)}
                    className={cn(
                      "h-14 w-20 shrink-0 overflow-hidden rounded-xl transition",
                      k === i ? "ring-2 ring-brand" : "opacity-75 hover:opacity-100"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <TemplatePreview t={t} className="aspect-[2/1] w-full rounded-[22px]" />
        ))}
      <PdfOpenModal t={pdfOpen ? t : null} onClose={() => setPdfOpen(false)} />
    </Modal>
  );
}

/** Pick one design — used on the album task card. */
export function TemplateGrid({
  value,
  onPick,
  readOnly,
}: {
  value?: string;
  onPick: (id: string) => void;
  readOnly?: boolean;
}) {
  const s = useStore();
  const [tag, setTag] = React.useState("all");
  const list = s.albumTemplates.filter((t) => t.active);
  const [view, setView] = React.useState<AlbumTemplate | null>(null);
  const tags = [...new Set(list.flatMap((t) => t.tags))];

  return (
    <div className="space-y-3.5">
      <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-[#E7D6C1] p-1.5">
        {["all", ...tags].map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setTag(g)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs transition-all",
              tag === g
                ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
            )}
          >
            {tag === g && (
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1C0D06] text-white">
                <Check size={10} strokeWidth={3} />
              </span>
            )}
            <span>{g === "all" ? "All" : g}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
        {list
          .filter((t) => tag === "all" || t.tags.includes(tag))
          .map((t) => {
            const active = value === t.id;
            return (
              <button
                key={t.id}
                type="button"
                disabled={readOnly}
                onClick={() => onPick(t.id)}
                className={cn(
                  "group relative overflow-hidden rounded-[22px] bg-field p-1.5 text-left transition hover:-translate-y-0.5 hover:bg-card",
                  active
                    ? "ring-2 ring-brand shadow-[0_16px_34px_-12px_rgb(var(--brand)/0.28)]"
                    : "ring-1 ring-line"
                )}
              >
                <div className="relative overflow-hidden rounded-[17px]">
                  <TemplatePreview t={t} className="aspect-[2/1] w-full" />
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="Preview all pages"
                    onClick={(e) => {
                      e.stopPropagation();
                      setView(t);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.stopPropagation();
                        setView(t);
                      }
                    }}
                    className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#1C0D06]/80 px-2.5 py-0.5 text-[10.5px] font-bold text-white backdrop-blur-md"
                  >
                    <Eye size={11} />
                    {t.pages?.length ? `${t.pages.length} pages` : "Preview"}
                  </span>
                  {active && (
                    <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-gradient-to-r from-[rgb(var(--t-500))] to-[rgb(var(--brand))] text-white shadow-sm">
                      <Check size={12} />
                    </span>
                  )}
                </div>
                <div className="p-2.5">
                  <div className="text-xs font-extrabold text-ink">{t.code}</div>
                  <div className="truncate text-[11px] font-medium text-muted">
                    {t.name}
                  </div>
                </div>
              </button>
            );
          })}
      </div>

      <TemplateViewer
        t={view}
        onClose={() => setView(null)}
        onChoose={readOnly ? undefined : onPick}
        chosen={!!view && value === view.id}
      />
    </div>
  );
}

/** Ch 10.3 template library: code, preview image, style tags. */
export function AlbumTemplateLibrary() {
  const s = useStore();
  const [edit, setEdit] = React.useState<AlbumTemplate | null>(null);
  const [tag, setTag] = React.useState("all");
  const tags = [...new Set(s.albumTemplates.flatMap((t) => t.tags))];
  const list = s.albumTemplates.filter((t) => tag === "all" || t.tags.includes(tag));
  const nextCode = () =>
    `AT-${String(
      s.albumTemplates.reduce(
        (m, t) => Math.max(m, parseInt(t.code.replace(/\D/g, ""), 10) || 0),
        0
      ) + 1
    ).padStart(3, "0")}`;
  const [view, setView] = React.useState<AlbumTemplate | null>(null);
  const [pdfBusy, setPdfBusy] = React.useState<string | null>(null);
  const [pdfOpen, setPdfOpen] = React.useState<AlbumTemplate | null>(null);

  const onPdf = async (f?: File | null) => {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf")
      return toast("Choose a PDF file", "bad");
    try {
      const id = uid("at");
      setPdfBusy("Uploading original PDF… 0%");
      await uploadOriginalPdf(id, f, (p) =>
        setPdfBusy(`Uploading original PDF… ${p}%`)
      );
      const n =
        s.albumTemplates.reduce(
          (m, t) => Math.max(m, parseInt(t.code.replace(/\D/g, ""), 10) || 0),
          0
        ) + 1;
      const base: AlbumTemplate = {
        id,
        code: `AT-${String(n).padStart(3, "0")}`,
        name: f.name.replace(/\.pdf$/i, "").trim(),
        tags: ["PDF"],
        hue: Math.floor(Math.random() * 360),
        pdfSize: f.size,
        pdfName: f.name,
        active: true,
      };
      s.upsert("albumTemplates", base);
      setPdfBusy("Reading PDF…");
      let pages: string[] = [];
      try {
        pages = await pdfToPreviews(f, (d, t) =>
          setPdfBusy(`Making previews ${d} of ${t}… (don't reload)`)
        );
      } catch {
        /* the original is stored; previews are optional */
      }
      while (
        pages.length > 1 &&
        pages.reduce((a, x) => a + x.length, 0) > MAX_PDF_BYTES
      )
        pages = pages.filter((_, i) => i % 2 === 0);
      if (pages.length)
        s.upsert("albumTemplates", { ...base, preview: pages[0], pages });
      toast("Album template created — original PDF saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not upload this PDF", "bad");
    } finally {
      setPdfBusy(null);
    }
  };

  const onFile = (f?: File | null) => {
    if (!f || !edit) return;
    if (f.size > 400_000)
      return toast(
        "Use an image under 400 KB (real previews go to object storage)",
        "bad"
      );
    const fr = new FileReader();
    fr.onload = () =>
      setEdit((x) =>
        x ? { ...x, preview: String(fr.result), pages: undefined } : x
      );
    fr.readAsDataURL(f);
  };

  const iconCircBtn =
    "grid h-7 w-7 place-items-center rounded-full border border-[#E7D6C1] bg-white text-[#6E5340] transition hover:border-[#C48A5A] hover:bg-[#6B4A3A] hover:text-white";

  return (
    <div className="space-y-5 rounded-[28px] border border-[#E7D6C1] bg-white p-5 text-[#1C0D06] shadow-[0_16px_42px_-16px_rgba(28,13,6,0.08)] sm:p-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] p-4">
        <p className="flex-1 text-sm font-semibold text-[#6E5340]">
          <b className="font-extrabold text-[#1C0D06]">
            {s.albumTemplates.length} designs
          </b>{" "}
          · you choose one on each album task. Album design starts only after a
          template is set.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className={cn(
              finnovaOutlinePill,
              "!bg-white cursor-pointer",
              pdfBusy && "pointer-events-none opacity-60"
            )}
          >
            <FileText size={14} className="text-[#C48A5A]" />
            <span>{pdfBusy ?? "Upload PDF (1 PDF = 1 template)"}</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                void onPdf(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>

          <button
            type="button"
            onClick={() =>
              setEdit({
                id: uid("at"),
                code: nextCode(),
                name: "",
                tags: [],
                hue: Math.floor(Math.random() * 360),
                active: true,
              })
            }
            className={finnovaIndigoPill}
          >
            <Plus size={15} /> New design
          </button>
        </div>
      </div>

      {/* Style Tag Filter Capsule (only shown when tags exist) */}
      {tags.length > 0 && (
        <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-[#E7D6C1] p-1.5">
          {["all", ...tags].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setTag(g)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs transition-all",
                tag === g
                  ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                  : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
              )}
            >
              {tag === g && (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#6B4A3A] text-white">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
              <span>{g === "all" ? "All" : g}</span>
            </button>
          ))}
        </div>
      )}

      {/* Album Templates Grid */}
      {list.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] p-12 text-center text-sm font-medium text-[#6E5340]">
          No album templates yet. Click <b className="text-[#1C0D06]">Upload PDF</b> or{" "}
          <b className="text-[#1C0D06]">+ New design</b> above to add album templates for clients.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
          {list.map((t) => (
            <div
              key={t.id}
              className={cn(
                "group overflow-hidden rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] p-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C48A5A] hover:bg-white hover:shadow-[0_18px_38px_-14px_rgba(28,13,6,0.12)]",
                !t.active && "opacity-55"
              )}
            >
              <button
                type="button"
                className="relative block w-full overflow-hidden rounded-[16px] bg-[#1C0D06]"
                onClick={() => setView(t)}
                aria-label={`Preview ${t.code}`}
              >
                <TemplatePreview
                  t={t}
                  className="aspect-[2/1] w-full transition duration-300 group-hover:scale-105"
                />
                {t.pages && t.pages.length > 1 && (
                  <span className="absolute bottom-2 right-2 rounded-full bg-[#1C0D06]/85 px-2.5 py-0.5 text-[10.5px] font-bold text-white backdrop-blur-md">
                    {t.pages.length} pages
                  </span>
                )}
              </button>

              <div className="space-y-1.5 p-2.5">
                <div className="flex items-center gap-1">
                  <span className="text-sm font-extrabold text-[#1C0D06]">
                    {t.code}
                  </span>
                  <span className="ml-auto flex items-center gap-1">
                    {t.pdfSize ? (
                      <button
                        type="button"
                        title="Open original PDF"
                        onClick={() => setPdfOpen(t)}
                        className={iconCircBtn}
                      >
                        <FileText size={13} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => setEdit(t)}
                      className={iconCircBtn}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => {
                        s.remove("albumTemplates", t.id);
                        toast("Design removed");
                      }}
                      className="grid h-7 w-7 place-items-center rounded-full border border-[#E7D6C1] bg-white text-[#6E5340] transition hover:border-rose-500 hover:bg-rose-500 hover:text-white"
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>

                <div className="truncate text-xs font-semibold text-[#6E5340]">
                  {t.name}
                </div>

                <div className="flex flex-wrap gap-1 pt-0.5">
                  {t.tags.map((g) => (
                    <span
                      key={g}
                      className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[10px] font-bold text-[#1C0D06]"
                    >
                      {g}
                    </span>
                  ))}
                  {!t.active && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Hidden
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <TemplateViewer t={view} onClose={() => setView(null)} />
      <PdfOpenModal t={pdfOpen} onClose={() => setPdfOpen(null)} />

      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title="Album design"
        width={480}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEdit(null)}
              className={finnovaOutlinePill}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!edit?.name.trim() || !edit?.code.trim()}
              onClick={() => {
                if (edit) {
                  s.upsert("albumTemplates", {
                    ...edit,
                    name: edit.name.trim(),
                    code: edit.code.trim(),
                  });
                  toast("Design saved");
                  setEdit(null);
                }
              }}
              className={finnovaIndigoPill}
            >
              Save
            </button>
          </>
        }
      >
        {edit && (
          <div className="space-y-3.5">
            <TemplatePreview t={edit} className="aspect-[2/1] w-full rounded-[20px]" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Code" required>
                <Input
                  value={edit.code}
                  onChange={(e) => setEdit({ ...edit, code: e.target.value })}
                />
              </Field>
              <Field label="Name" required>
                <Input
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Style tags" helper="Comma separated, e.g. Classic, Floral">
              <Input
                value={edit.tags.join(", ")}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    tags: e.target.value
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className={cn(finnovaOutlinePill, "cursor-pointer")}>
                <Upload size={14} /> Preview image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onFile(e.target.files?.[0])}
                />
              </label>
              {edit.preview && (
                <button
                  type="button"
                  className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
                  onClick={() =>
                    setEdit({ ...edit, preview: undefined, pages: undefined })
                  }
                >
                  Remove image
                </button>
              )}
              <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-full border border-line bg-field px-3.5 py-1.5 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={edit.active}
                  onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
                  className="h-4 w-4 accent-[#6B4A3A]"
                />
                Show to clients
              </label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
