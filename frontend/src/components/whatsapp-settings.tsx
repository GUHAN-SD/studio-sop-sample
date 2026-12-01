"use client";
import * as React from "react";
import Link from "next/link";
import { MessageCircle, CheckCircle2, AlertTriangle, Send, Copy, Plug, ExternalLink, BellRing } from "lucide-react";
import { useStore } from "@/lib/store";
import { waApi, type TemplateInfo, type WaSettingsView } from "@/lib/wa-client";
import { Badge, Button, Card, Field, InfoBar, Input, Segmented, toast } from "./ui";

/** Settings › Integrations › WhatsApp — connects the studio's WhatsApp Business number to the reminder engine. */
export function WhatsAppSettings() {
  const s = useStore();
  const studio = s.brand.id;
  const [f, setF] = React.useState<WaSettingsView | null>(null);
  const [templates, setTemplates] = React.useState<Record<string, TemplateInfo>>({});
  const [offline, setOffline] = React.useState(false);
  const [testTo, setTestTo] = React.useState(s.business.phone.replace(/^\+91/, ""));
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    waApi.settings(studio).then((r) => { setF({ ...r.settings, studioName: r.settings.studioName === "Our studio" ? s.brand.name : r.settings.studioName }); setTemplates(r.templates); }).catch(() => setOffline(true));
  }, [studio]); // eslint-disable-line react-hooks/exhaustive-deps

  const webhook = `${typeof window !== "undefined" ? window.location.origin : ""}/api/wa/webhook?studio=${studio}`;
  if (offline) return <InfoBar tone="bad" icon={<AlertTriangle size={15} />}>The reminder server is not reachable. Run the app with <code>pnpm start</code>.</InfoBar>;
  if (!f) return <Card className="p-6 text-sm text-muted">Loading WhatsApp settings…</Card>;

  const save = async () => {
    setBusy(true);
    try { const r = await waApi.saveSettings(studio, f); setF(r.settings); toast(r.settings.connected ? "Saved — connected to WhatsApp" : "Saved"); }
    catch (e) { toast((e as Error).message, "bad"); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    try { const r = await waApi.test(studio, testTo); toast(r.mode === "live" ? `Test sent to ${testTo} — check WhatsApp` : "Test mode: message built correctly (not sent to WhatsApp)", r.mode === "live" ? "ok" : "info"); }
    catch (e) { toast(`Test failed: ${(e as Error).message}`, "bad"); }
    setBusy(false);
  };

  return (
    <Card className="p-5 md:col-span-2">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ok-soft text-ok"><MessageCircle size={20} /></span>
        <div className="min-w-[220px] flex-1"><div className="font-medium">WhatsApp Business (Cloud API)</div><div className="text-sm text-muted">Sends team reminders from your studio number. Steps 1–3 of the guide are done in Meta; paste the values here.</div></div>
        {f.connected ? <Badge tone="ok"><CheckCircle2 size={12} />Connected</Badge> : <Badge tone="warn"><Plug size={12} />{f.mode === "live" ? "Not connected" : "Test mode"}</Badge>}
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Field label="Mode" helper={f.mode === "mock" ? "Test: everything is scheduled and logged, nothing reaches WhatsApp." : "Live: real messages from your number."}>
          <Segmented value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={[{ value: "mock", label: "Test" }, { value: "live", label: "Live" }]} />
        </Field>
        <Field label="Studio name in messages"><Input value={f.studioName} onChange={(e) => setF({ ...f, studioName: e.target.value })} /></Field>
        <Field label="Phone Number ID" required={f.mode === "live"} helper="WhatsApp Manager › Phone numbers"><Input value={f.phoneNumberId} onChange={(e) => setF({ ...f, phoneNumberId: e.target.value.trim() })} placeholder="e.g. 109876543210987" className="font-mono" /></Field>
        <Field label="WhatsApp Business Account ID"><Input value={f.wabaId} onChange={(e) => setF({ ...f, wabaId: e.target.value.trim() })} className="font-mono" /></Field>
        <Field label="Permanent access token" required={f.mode === "live"} helper="Business settings › System users › Generate token (whatsapp_business_messaging)"><Input type="password" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} placeholder="EAAG…" className="font-mono" /></Field>
        <Field label="App secret (for webhook signature)" helper="Meta app › Settings › Basic"><Input type="password" value={f.appSecret} onChange={(e) => setF({ ...f, appSecret: e.target.value })} className="font-mono" /></Field>
        <Field label="Template language"><Input value={f.language} onChange={(e) => setF({ ...f, language: e.target.value.trim() })} placeholder="en or ta" /></Field>
        <Field label="Graph API version"><Input value={f.apiVersion} onChange={(e) => setF({ ...f, apiVersion: e.target.value.trim() })} /></Field>
      </div>

      <div className="mt-5 text-[13px] font-semibold">Template names (must match WhatsApp Manager exactly)</div>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        {Object.values(templates).map((t) => (
          <Field key={t.key} label={t.label} helper={`${t.params.length} variables: ${t.params.join(", ")}`}>
            <Input value={f.templates[t.key] ?? t.defaultName} onChange={(e) => setF({ ...f, templates: { ...f.templates, [t.key]: e.target.value.trim() } })} className="font-mono" />
          </Field>
        ))}
      </div>

      <div className="mt-5 grid gap-4 rounded-xl bg-page p-4 md:grid-cols-2">
        <Field label="Webhook URL (paste in Meta app › WhatsApp › Configuration)">
          <div className="flex gap-2"><Input readOnly value={webhook} className="font-mono text-xs" /><Button variant="secondary" aria-label="Copy" onClick={() => { navigator.clipboard?.writeText(webhook); toast("Copied"); }}><Copy size={15} /></Button></div>
        </Field>
        <Field label="Verify token">
          <div className="flex gap-2"><Input readOnly value={f.verifyToken} className="font-mono text-xs" /><Button variant="secondary" aria-label="Copy" onClick={() => { navigator.clipboard?.writeText(f.verifyToken); toast("Copied"); }}><Copy size={15} /></Button></div>
        </Field>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <Button disabled={busy} onClick={save}>Save WhatsApp settings</Button>
        <div className="ml-auto flex items-end gap-2">
          <Field label="Send test to"><Input value={testTo} onChange={(e) => setTestTo(e.target.value)} className="w-44" /></Field>
          <Button variant="secondary" icon={<Send size={15} />} disabled={busy || testTo.replace(/\D/g, "").length < 10} onClick={test}>Send test</Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-[13px]">
        <Link href="/reminders" className="inline-flex items-center gap-1 text-brand"><BellRing size={14} />Reminder days & message log</Link>
        <a href="https://business.facebook.com/wa/manage/home/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand"><ExternalLink size={14} />Open WhatsApp Manager</a>
      </div>
    </Card>
  );
}
