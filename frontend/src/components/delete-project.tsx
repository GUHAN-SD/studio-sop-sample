"use client";
import * as React from "react";
import { Download, Trash2 } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { dShort, rupee } from "@/lib/format";
import { Button, Field, InfoBar, Input, Modal, toast } from "./ui";

/** Saves a copy of a project (summary + payments) before it is deleted — GST records usually need to be kept. */
export function downloadProjectCopy(projectId: string) {
  const s = useStore.getState();
  const p = s.projects.find((x) => x.id === projectId);
  if (!p) return;
  const m = projectMoney(s, p);
  const pays = s.payments.filter((x) => x.projectId === projectId);
  const csv = [
    `Client,${JSON.stringify(p.clientName)}`, `Project,${p.number}`, `Phone,${p.clientPhone}`, `Total,${m.budget}`, `Paid,${m.paid}`, `Balance,${m.remaining}`, "",
    "Shoots", "Date,Type,Place,Team",
    ...p.events.map((e) => [e.date, JSON.stringify(e.name), JSON.stringify(e.venue ?? ""), JSON.stringify(e.slots.map((sl) => s.members.find((x) => x.id === sl.memberId)?.name).filter(Boolean).join(" / "))].join(",")),
    "", "Payments", "Date,Type,Amount,Mode,Reference",
    ...pays.map((x) => [x.date, x.type, x.amount, JSON.stringify(x.method), JSON.stringify(x.reference ?? "")].join(",")),
  ].join("\n");
  const a = document.createElement("a");
  const safeSlug = (p.clientName || p.title || p.number || "booking").replace(/[^\w]+/g, "-");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `${p.number}-${safeSlug}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function DeleteProjectModal({ projectId, onClose }: { projectId: string | null; onClose: () => void }) {
  const s = useStore();
  const p = s.projects.find((x) => x.id === projectId);
  const [typed, setTyped] = React.useState("");
  const [saved, setSaved] = React.useState(false);
  React.useEffect(() => { setTyped(""); setSaved(false); }, [projectId]);
  const canDelete = s.session.role === "owner" || s.session.role === "admin";
  if (!p) return null;

  const hasClientName = Boolean(p.clientName && p.clientName.trim().length > 0);
  const displayTitle = hasClientName
    ? p.clientName.trim()
    : `${p.title?.trim() || "Untitled event"} (${p.number})`;
  const normalizedTyped = typed.trim().toLowerCase();
  const matchesConfirmation = !hasClientName
    || normalizedTyped === p.clientName.trim().toLowerCase()
    || normalizedTyped === (p.number ?? "").trim().toLowerCase();

  return (
    <Modal open={!!projectId} onClose={onClose} title={`Delete ${displayTitle}?`} width={460}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" icon={<Trash2 size={15} />} disabled={!canDelete || !matchesConfirmation} onClick={() => { s.deleteProject(p.id); toast("Project deleted"); onClose(); }}>Delete for good</Button></>}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">This removes the booking ({p.number}), {p.events.length} shoot{p.events.length === 1 ? "" : "s"}, all payments and editing tasks. It cannot be undone.</p>
        {!canDelete && <InfoBar tone="bad">Only the studio owner or admin can delete projects.</InfoBar>}
        <div className="flex items-center justify-between rounded-xl bg-page p-3">
          <div><div className="font-medium">Download a copy first</div><div className="text-xs text-muted">Summary, shoots and payments ({rupee(projectMoney(s, p).paid)} received, last on {dShort(s.payments.filter((x) => x.projectId === p.id).map((x) => x.date).sort().pop())})</div></div>
          <Button size="sm" variant={saved ? "ghost" : "secondary"} icon={<Download size={14} />} onClick={() => { downloadProjectCopy(p.id); setSaved(true); }}>{saved ? "Saved" : "Download"}</Button>
        </div>
        {hasClientName ? (
          <Field label={<>Type <b>{p.clientName.trim()}</b> (or <b>{p.number}</b>) to confirm</>}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={p.clientName.trim()} />
          </Field>
        ) : (
          <div className="rounded-xl border border-line bg-field/60 px-3.5 py-2.5 text-xs text-muted">
            This new booking has no client details yet. Click <b>Delete for good</b> below to remove it immediately.
          </div>
        )}
      </div>
    </Modal>
  );
}
