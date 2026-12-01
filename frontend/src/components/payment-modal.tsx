"use client";
import * as React from "react";
import { useStore, projectMoney } from "@/lib/store";
import { TODAY, rupee } from "@/lib/format";
import type { PaymentType } from "@/lib/types";
import { Button, Field, InfoBar, Input, Modal, Select, Textarea, toast } from "./ui";

const METHODS = ["UPI", "Cash", "Bank transfer", "Card", "Cheque", "Other"];

export function PaymentModal({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId?: string }) {
  const s = useStore();
  const active = s.projects.filter((p) => p.stage !== "cancelled" && p.state !== "archived");
  const [f, setF] = React.useState({ projectId: projectId ?? "", type: "partial" as PaymentType, amount: "", method: "UPI", date: TODAY, reference: "", notes: "", receivedBy: "" });
  const [proof, setProof] = React.useState<{ name: string; url: string } | null>(null);
  const [confirmOver, setConfirmOver] = React.useState(false);
  React.useEffect(() => { if (open) { setF((x) => ({ ...x, projectId: projectId ?? x.projectId, amount: "", reference: "", notes: "", receivedBy: x.receivedBy || (s.members.find((m) => m.id === s.session.memberId)?.name ?? "") })); setProof(null); setConfirmOver(false); } }, [open, projectId]);
  const p = s.projects.find((x) => x.id === f.projectId);
  const m = p ? projectMoney(s, p) : null;
  const amt = Number(f.amount) || 0;
  const over = m && f.type !== "refund" && amt > m.remaining ? amt - m.remaining : 0;
  const refundTooBig = m && f.type === "refund" && amt > m.paid;
  const valid = !!p && amt > 0 && !refundTooBig;
  const save = () => {
    if (!valid) return;
    if (over > 0) return setConfirmOver(true);
    const err = s.recordPayment({ projectId: f.projectId, type: f.type, amount: amt, method: f.method, date: f.date, reference: f.reference || undefined, notes: f.notes || undefined, receivedBy: f.receivedBy || undefined, proof: proof?.url, proofName: proof?.name });
    if (err) return toast(err, "bad");
    toast(`Recorded ${rupee(amt)} — receipt sent on WhatsApp`);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Record payment" width={520}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={!valid || over > 0}>Record payment</Button></>}>
      <div className="space-y-4">
        <Field label="Project" required>
          <Select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })} disabled={!!projectId}>
            <option value="">Search project…</option>
            {active.map((x) => <option key={x.id} value={x.id}>{x.clientName} · {x.number}</option>)}
          </Select>
        </Field>
        {m && <div className="rounded-xl bg-page px-3 py-2 text-[13px]">Budget {rupee(m.budget)} · Paid {rupee(m.paid)} · <b className="text-accent">Remaining {rupee(m.remaining)}</b></div>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as PaymentType })}><option value="advance">Advance</option><option value="partial">Partial</option><option value="final">Final</option><option value="refund">Refund</option></Select></Field>
          <Field label="Amount" required error={refundTooBig ? "Refund can't be more than paid" : null}><Input inputMode="numeric" icon={<span>₹</span>} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} className="font-mono" /></Field>
          <Field label="Method"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        </div>
        <Field label="Reference / UTR"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="e.g. UTR 4412…" /></Field>
        <Field label="Notes"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-[64px]" /></Field>
        <Field label="Received by"><Input value={f.receivedBy} onChange={(e) => setF({ ...f, receivedBy: e.target.value })} placeholder="Who received this payment" /></Field>
        <Field label="Proof screenshot (optional)" helper={proof ? `Attached: ${proof.name}` : "UPI / bank screenshot or receipt, max 2 MB"}>
          <input type="file" accept="image/*,application/pdf" className="text-sm" onChange={(e) => {
            const file = e.target.files?.[0]; if (!file) return;
            if (file.size > 2_000_000) return toast("File is too big (max 2 MB)", "bad");
            const r = new FileReader(); r.onload = () => setProof({ name: file.name, url: String(r.result) }); r.readAsDataURL(file);
          }} />
        </Field>
        {over > 0 && <InfoBar tone="bad">This is {rupee(over)} more than the balance. Payments above the balance are not allowed.</InfoBar>}
      </div>
    </Modal>
  );
}
