"use client";
import * as React from "react";
import { Plus, MessageCircle, Mail, FileText, Pencil, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { fillTemplate, uid } from "@/lib/format";
import type { Template } from "@/lib/types";
import { Badge, Button, Card, Confirm, Field, IconButton, Input, Modal, PageHeader, Select, Tabs, Textarea, toast } from "@/components/ui";
import { SettingsNav } from "@/components/layout/settings-nav";

const VARS = ["client_name", "event_name", "event_date", "proposal_link", "amount_due", "pay_link", "drive_link", "studio_name"];
const icon = { proposal: <FileText size={16} />, whatsapp: <MessageCircle size={16} />, email: <Mail size={16} /> };

export default function TemplatesPage() {
  const s = useStore();
  const [tab, setTab] = React.useState<"whatsapp" | "email" | "proposal">("whatsapp");
  const [edit, setEdit] = React.useState<Template | null>(null);
  const [del, setDel] = React.useState<Template | null>(null);
  const sample = { client_name: "Priya", event_name: "Wedding", event_date: "15 Nov", proposal_link: "https://app/p/…", amount_due: "45,000", pay_link: "https://rzp.io/l/…", drive_link: "https://drive.google.com/…", studio_name: s.brand.name };
  const list = s.templates.filter((t) => t.kind === tab);
  return (
    <>
      <PageHeader title="Templates" subtitle="Reusable proposals and messages with variables" actions={<Button icon={<Plus size={16} />} onClick={() => setEdit({ id: uid("tp"), kind: tab, name: "", body: "" })}>New template</Button>} />
      <SettingsNav />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "whatsapp", label: "WhatsApp", count: s.templates.filter((t) => t.kind === "whatsapp").length }, { value: "email", label: "Email", count: s.templates.filter((t) => t.kind === "email").length }, { value: "proposal", label: "Proposal", count: s.templates.filter((t) => t.kind === "proposal").length }]} />
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((t) => (
          <Card key={t.id} className="p-5">
            <div className="mb-2 flex items-center gap-2"><span className="text-muted">{icon[t.kind]}</span><span className="flex-1 font-semibold">{t.name}</span>
              <IconButton label="Edit" onClick={() => setEdit(t)}><Pencil size={15} /></IconButton><IconButton label="Delete" onClick={() => setDel(t)}><Trash2 size={15} /></IconButton></div>
            <p className="whitespace-pre-line text-sm text-muted">{t.kind === "proposal" ? t.body : fillTemplate(t.body, sample)}</p>
          </Card>
        ))}
        {list.length === 0 && <Card className="p-8 text-center text-sm text-muted md:col-span-2">No templates yet.</Card>}
      </div>
      <p className="mt-4 text-xs text-muted">Crew reminder messages (D-5 … D-1) live in <a href="/reminders" className="text-brand">Reminders</a>. Contract templates with PDF generation are planned for P2.</p>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.name ? "Edit template" : "New template"} width={540}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit?.name || !edit?.body} onClick={() => { if (edit) { s.upsert("templates", edit); toast("Template saved"); setEdit(null); } }}>Save</Button></>}>
        {edit && <div className="space-y-3">
          <Field label="Name"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Type"><Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Template["kind"] })}><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="proposal">Proposal</option></Select></Field>
          <Field label="Body"><Textarea value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} className="min-h-[120px]" /></Field>
          <div className="flex flex-wrap gap-1.5">{VARS.map((v) => <button key={v} onClick={() => setEdit({ ...edit, body: `${edit.body}{${v}}` })} className="rounded-md bg-brand-soft px-2 py-1 font-mono text-[11px] text-brand">{`{${v}}`}</button>)}</div>
          {edit.kind !== "proposal" && <div className="rounded-xl bg-page p-3 text-sm"><Badge tone="neutral">Preview</Badge><p className="mt-2 whitespace-pre-line">{fillTemplate(edit.body, sample)}</p></div>}
        </div>}
      </Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} danger title="Delete template?" text={del?.name} confirmLabel="Delete" onConfirm={() => { if (del) { s.remove("templates", del.id); toast("Deleted"); } }} />
    </>
  );
}
