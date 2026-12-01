"use client";
import * as React from "react";
import { RotateCcw } from "lucide-react";
import { useStore } from "@/lib/store";
import { MESSAGE_DEFAULTS, T1_CHECKLIST, fillMsg } from "@/lib/messages";
import { Badge, Button, Card, InfoBar, Textarea, toast } from "@/components/ui";

const SAMPLE: Record<string, string> = { name: "Karthik", date: "31 Oct", day: "Saturday", client: "Arun & Keerthana", project: "Wedding", event: "Muhurtham", venue: "Anand Mahal, Erode", call_time: "6:00 AM", studio: "Studio", balance: "45,000", digital_list: "Photos, Candid video", hard_list: "Album, Frames", pay_link: "https://rzp.io/l/…" };

/** Ch 15 — default WhatsApp texts in Tamil and English; each studio can edit them. {braces} are filled by the system. */
export function MessageTemplates() {
  const s = useStore();
  const [lang, setLang] = React.useState<"ta" | "en">("en");
  const set = (key: string, l: "ta" | "en", v: string | undefined) => { const cur = s.business.messageTemplates ?? {}; s.setBusiness({ messageTemplates: { ...cur, [key]: { ...cur[key], [l]: v } } }); };
  return (
    <div className="space-y-4">
      <InfoBar tone="neutral">Edit the wording the studio sends. Words in {"{braces}"} are filled by the system — keep them as they are. Changes apply to messages sent from this app. (The separate WhatsApp reminder backend keeps its own Meta-approved copy until it is updated there.)</InfoBar>
      <div className="flex gap-2">{(["en", "ta"] as const).map((l) => <button key={l} onClick={() => setLang(l)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${lang === l ? "bg-ink text-white" : "bg-field"}`}>{l === "en" ? "English" : "தமிழ் (Tamil)"}</button>)}</div>
      {MESSAGE_DEFAULTS.map((d) => {
        const custom = s.business.messageTemplates?.[d.key]?.[lang];
        const val = custom ?? d[lang];
        return (
          <Card key={d.key} className="p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2"><span className="font-semibold">{d.title}</span><Badge tone="neutral">{d.to}</Badge>{custom !== undefined && <Badge tone="info">Edited</Badge>}
              {custom !== undefined && <Button size="sm" variant="ghost" className="ml-auto" icon={<RotateCcw size={13} />} onClick={() => { set(d.key, lang, undefined); toast("Default restored"); }}>Restore default</Button>}</div>
            <Textarea value={val} onChange={(e) => set(d.key, lang, e.target.value)} className="min-h-[110px] text-sm" />
            <div className="mt-1.5 flex flex-wrap gap-1.5">{d.vars.map((v) => <button key={v} type="button" onClick={() => set(d.key, lang, `${val}{${v}}`)} className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-[11px] text-brand">{`{${v}}`}</button>)}</div>
            <div className="mt-2 whitespace-pre-line rounded-xl bg-page p-3 text-sm text-muted"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider">Preview</span>{fillMsg(val, { ...SAMPLE, studio: s.brand.name })}</div>
          </Card>
        );
      })}
      <Card className="p-4"><div className="mb-1 font-semibold">Crew: T-1 call checklist (admin)</div><p className="text-sm text-muted">{T1_CHECKLIST.join(" · ")}</p></Card>
    </div>
  );
}
