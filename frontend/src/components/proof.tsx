"use client";
import * as React from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { cn } from "@/lib/format";
import { Button } from "./ui";

/**
 * Placeholder "photo" for a proof unit. In production this is a low-res, watermarked JPEG/HLS
 * served from R2 via a 5-minute signed URL. Originals never reach the browser before final payment.
 */
export function ProofImage({ seed, label, watermark, aspect = "3/2", className, hideLabel, src }: { seed: number; label: string; watermark: string; aspect?: string; className?: string; hideLabel?: boolean; src?: string }) {
  const h1 = (seed * 47) % 360, h2 = (h1 + 40 + (seed % 5) * 12) % 360;
  const sunX = 20 + ((seed * 13) % 60);
  return (
    <div className={cn("no-select relative overflow-hidden bg-field", className)} style={{ aspectRatio: aspect }} onContextMenu={(e) => e.preventDefault()} onDragStart={(e) => e.preventDefault()}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={label} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <svg viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-label={label}>
          <defs><linearGradient id={`g${seed}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={`hsl(${h1} 55% 78%)`} /><stop offset="1" stopColor={`hsl(${h2} 45% 42%)`} /></linearGradient></defs>
          <rect width="300" height="200" fill={`url(#g${seed})`} />
          <circle cx={sunX * 3} cy="60" r="26" fill={`hsl(${h1 + 20} 90% 92%)`} opacity=".8" />
          <path d={`M0 150 Q 75 ${110 + (seed % 20)} 150 140 T 300 ${125 + (seed % 15)} V200 H0Z`} fill={`hsl(${h2} 35% 30%)`} opacity=".8" />
          <g fill={`hsl(${h2} 30% 18%)`} opacity=".85">
            <circle cx="132" cy="112" r="9" /><rect x="123" y="122" width="18" height="40" rx="8" />
            <circle cx="166" cy="110" r="9" /><rect x="157" y="120" width="18" height="44" rx="8" />
          </g>
        </svg>
      )}
      {/* tiled watermark — burned into real previews server-side */}
      <div className="pointer-events-none absolute inset-0 flex flex-wrap content-start gap-x-10 gap-y-8 overflow-hidden p-4 opacity-30" style={{ transform: "rotate(-24deg) scale(1.5)" }}>
        {watermark && Array.from({ length: 30 }, (_, i) => <span key={i} className="whitespace-nowrap text-[11px] font-bold uppercase tracking-widest text-white">{watermark}</span>)}
      </div>
      {!hideLabel && <span className="absolute bottom-2 left-2 rounded-md bg-black/50 px-2 py-0.5 text-[11px] font-medium text-white">{label} · preview</span>}
    </div>
  );
}

/** Blurs protected content when the tab loses focus (deters screen capture tools). */
export function useBlurOnHide() {
  const [hidden, setHidden] = React.useState(false);
  React.useEffect(() => {
    const on = () => setHidden(true), off = () => setHidden(false);
    const vis = () => setHidden(document.hidden);
    window.addEventListener("blur", on); window.addEventListener("focus", off); document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("blur", on); window.removeEventListener("focus", off); document.removeEventListener("visibilitychange", vis); };
  }, []);
  return hidden;
}

/** F12: blocks Ctrl/Cmd+S (save page), Ctrl/Cmd+P (print) and the browser's "Save image as" shortcut while this screen is mounted. Not a real guarantee (screenshots still exist), just a deterrent paired with the watermark. */
export function useBlockSaveShortcuts() {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === "s" || k === "p")) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Records a voice note in the browser (MediaRecorder). Returns duration in seconds. Falls back to a simulated recording. */
export function VoiceRecorder({ onDone, onAudio }: { onDone: (seconds: number | null) => void; onAudio?: (dataUrl: string | null) => void }) {
  const [rec, setRec] = React.useState(false);
  const [secs, setSecs] = React.useState(0);
  const [done, setDone] = React.useState<number | null>(null);
  const mr = React.useRef<MediaRecorder | null>(null);
  const timer = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = () => { if (timer.current) clearInterval(timer.current); };
  React.useEffect(() => () => { stopTimer(); mr.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  const start = async () => {
    setSecs(0); setRec(true);
    timer.current = setInterval(() => setSecs((x) => (x >= 59 ? x : x + 1)), 1000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec2 = new MediaRecorder(stream); const chunks: Blob[] = [];
      rec2.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec2.onstop = () => { if (!onAudio || !chunks.length) return; const fr = new FileReader(); fr.onload = () => onAudio(String(fr.result)); fr.readAsDataURL(new Blob(chunks, { type: rec2.mimeType })); };
      mr.current = rec2; rec2.start(); // upload the blob to R2 in production (kept in the browser in this demo)
    } catch { /* no mic permission — keep simulated timer */ }
  };
  const stop = () => {
    stopTimer(); setRec(false);
    mr.current?.stop(); mr.current?.stream.getTracks().forEach((t) => t.stop()); mr.current = null;
    const d = Math.max(1, secs); setDone(d); onDone(d);
  };
  if (done) return (
    <div className="flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-sm text-brand"><Mic size={14} />Voice note · 0:{String(done).padStart(2, "0")}
      <button aria-label="Delete voice note" onClick={() => { setDone(null); onDone(null); onAudio?.(null); }} className="ml-1 text-muted hover:text-bad"><Trash2 size={13} /></button></div>
  );
  return rec ? (
    <Button size="sm" variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={stop}>Stop · 0:{String(secs).padStart(2, "0")}</Button>
  ) : (
    <Button size="sm" variant="secondary" icon={<Mic size={14} />} onClick={start}>Voice note</Button>
  );
}
