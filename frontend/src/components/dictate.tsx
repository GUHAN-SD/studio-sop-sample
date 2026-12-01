"use client";
import * as React from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui";

type SR = { lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

/** Speech-to-text with the browser's own recogniser (Chrome/Edge). Tamil, English or mixed — pick the language. Falls back to a hint when unsupported. */
export function Dictate({ onText, className }: { onText: (t: string) => void; className?: string }) {
  const [on, setOn] = React.useState(false);
  const [lang, setLang] = React.useState("ta-IN");
  const rec = React.useRef<SR | null>(null);
  const supported = typeof window !== "undefined" && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition);
  React.useEffect(() => () => rec.current?.stop(), []);
  if (!supported) return <span className={className ?? "text-[11px] text-muted"}>Speech-to-text needs Chrome / Edge — type the words instead.</span>;
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition!;
    const r = new R(); r.lang = lang; r.interimResults = false; r.continuous = true;
    r.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript + " "; if (t.trim()) onText(t.trim()); };
    r.onend = () => setOn(false);
    rec.current = r; r.start(); setOn(true);
  };
  return (
    <span className={className ?? "inline-flex items-center gap-1.5"}>
      <select aria-label="Speech language" value={lang} onChange={(e) => setLang(e.target.value)} disabled={on} className="h-8 rounded-lg border border-line bg-card px-1.5 text-xs"><option value="ta-IN">Tamil</option><option value="en-IN">English</option></select>
      <Button size="sm" variant={on ? "danger" : "secondary"} icon={on ? <Square size={12} fill="currentColor" /> : <Mic size={14} />} onClick={toggle}>{on ? "Stop" : "Speak to type"}</Button>
    </span>
  );
}
