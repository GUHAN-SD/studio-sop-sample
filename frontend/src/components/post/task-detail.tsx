"use client";
import * as React from "react";
import { Mic } from "lucide-react";
import { useStore } from "@/lib/store";
import { dShort, ago } from "@/lib/format";
import { consolidate, roundsUsed } from "@/lib/post";
import { taskStatus } from "@/lib/meta";
import type { Task } from "@/lib/types";
import { Badge, Button, Field, InfoBar, Input, Modal, Select, toast } from "@/components/ui";
import { TemplateGrid, TemplatePreview } from "./album-templates";
import { getTaskVersion } from "@/lib/uploads";

/** Instruction list (numbered, linked to sheet / time-stamp) · original text · audio — what the editor sees (Ch 12.2). */
export function Instructions({ task }: { task: Task }) {
  const s = useStore();
  const comments = s.proofComments.filter((c) => c.taskId === task.id);
  const isVideo = task.kind === "video" || task.kind === "highlight";
  const list = consolidate(comments, task.unitLabel, isVideo);
  if (!comments.length) return <p className="text-sm text-muted">No client comments yet.</p>;
  return (
    <div className="space-y-3">
      {list.length > 0 && <div><div className="mb-1.5 flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">Instructions for the editor <Badge tone="violet">auto summary</Badge></div>
        <ol className="space-y-1.5 rounded-2xl border border-[#E7D6C1] bg-[#E7D6C1] p-3.5 text-sm text-[#1C0D06]">{list.map((x) => <li key={x.n}><b className="text-[#1C0D06]">{x.n})</b> <span className="font-semibold text-[#6E5340]">{x.ref}:</span> {x.text}</li>)}</ol></div>}
      <div className="space-y-2">{comments.map((c) => (
        <div key={c.id} className={`rounded-2xl border border-[#E7D6C1] bg-white p-3 text-sm text-[#1C0D06] ${c.resolved ? "opacity-60" : ""}`}>
          <div className="mb-1 flex items-center justify-between text-xs text-[#6E5340]"><span>{task.unitLabel} {c.unit}{c.timestamp !== undefined ? ` · ${Math.floor(c.timestamp / 60)}:${String(c.timestamp % 60).padStart(2, "0")}` : ""}{c.version ? ` · v${c.version}` : ""} · {ago(c.createdAt)}</span>{c.resolved && <Badge tone="ok">Fixed</Badge>}</div>
          <p>{c.transcript || c.text}</p>
          {c.audio ? <audio controls src={c.audio} className="mt-1.5 h-9 w-full" /> : c.voiceSeconds ? <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-[#C48A5A]"><Mic size={12} />Voice note 0:{String(c.voiceSeconds).padStart(2, "0")} (audio not stored on this device)</div> : null}
        </div>))}</div>
    </div>
  );
}

/** R10: side-by-side compare of two sent versions' real pages/video (freshly signed on open). */
function CompareVersions({ taskId, versions, onClose }: { taskId: string; versions: { v: number; at: string }[]; onClose: () => void }) {
  const [a, setA] = React.useState(versions[1]?.v ?? versions[0]?.v);
  const [b, setB] = React.useState(versions[0]?.v);
  const [unit, setUnit] = React.useState(1);
  const [dataA, setDataA] = React.useState<{ unitUrls?: string[]; videoUrl?: string; link?: string } | null>(null);
  const [dataB, setDataB] = React.useState<{ unitUrls?: string[]; videoUrl?: string; link?: string } | null>(null);
  React.useEffect(() => { getTaskVersion(taskId, a).then(setDataA).catch(() => setDataA(null)); }, [taskId, a]);
  React.useEffect(() => { getTaskVersion(taskId, b).then(setDataB).catch(() => setDataB(null)); }, [taskId, b]);
  const maxUnits = Math.max(dataA?.unitUrls?.length ?? 0, dataB?.unitUrls?.length ?? 0, 1);
  const Pane = ({ data, label }: { data: typeof dataA; label: string }) => (
    <div className="flex-1 space-y-1.5">
      <div className="text-xs font-semibold text-muted">{label}</div>
      {data?.videoUrl ? (
        <video src={data.videoUrl} controls className="w-full rounded-lg bg-black" />
      ) : data?.unitUrls?.[unit - 1] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.unitUrls[unit - 1]} alt={label} className="w-full rounded-lg border border-line object-cover" />
      ) : data?.link ? (
        <a href={data.link} target="_blank" rel="noreferrer" className="block rounded-lg border border-dashed border-line p-6 text-center text-xs text-brand underline">Open Drive link</a>
      ) : (
        <div className="flex aspect-video items-center justify-center rounded-lg bg-field text-xs text-muted">No real upload for this version — Drive link only</div>
      )}
    </div>
  );
  return (
    <Modal open onClose={onClose} title="Compare versions" width={720}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Field label="Version A"><Select value={String(a)} onChange={(e) => setA(Number(e.target.value))}>{versions.map((v) => <option key={v.v} value={v.v}>v{v.v} · {ago(v.at)}</option>)}</Select></Field>
          <Field label="Version B"><Select value={String(b)} onChange={(e) => setB(Number(e.target.value))}>{versions.map((v) => <option key={v.v} value={v.v}>v{v.v} · {ago(v.at)}</option>)}</Select></Field>
          {maxUnits > 1 && <Field label="Page"><Select value={String(unit)} onChange={(e) => setUnit(Number(e.target.value))}>{Array.from({ length: maxUnits }, (_, i) => i + 1).map((u) => <option key={u} value={u}>{u}</option>)}</Select></Field>}
        </div>
        <div className="flex gap-3">
          <Pane data={dataA} label={`v${a}`} />
          <Pane data={dataB} label={`v${b}`} />
        </div>
      </div>
    </Modal>
  );
}

/** Admin view of one editing card: deadline, editor, template, versions, corrections. */
export function TaskDetail({ task, onClose, onPickEditor }: { task: Task | null; onClose: () => void; onPickEditor: () => void }) {
  const s = useStore();
  const [tpl, setTpl] = React.useState(false);
  const [compare, setCompare] = React.useState(false);
  const [overrideReason, setOverrideReason] = React.useState("");
  const t = task ? s.tasks.find((x) => x.id === task.id) ?? task : null;
  if (!t) return null;
  const p = s.projects.find((x) => x.id === t.projectId);
  const ed = s.members.find((m) => m.id === t.editorId);
  const tp = s.albumTemplates.find((x) => x.id === t.albumTemplateId);
  const free = s.business.freeRounds ?? 2; const used = roundsUsed(t);
  const versions = [...(t.versions ?? [])].sort((a, b) => b.v - a.v);
  return (
    <>
      <Modal open onClose={onClose} title={`${t.title} · ${p?.clientName ?? ""}`} width={640}
        footer={<>{t.status === "done" && !t.closedAt && <Button variant="secondary" onClick={() => { s.closeTask(t.id); toast("Closed"); onClose(); }}>Mark Done</Button>}<Button onClick={onClose}>Close</Button></>}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={taskStatus[t.status].tone} dot>{t.status === "ready" ? (t.sentToClientAt ? "Sent to client" : "Internal review") : taskStatus[t.status].label}</Badge><Badge tone="neutral">v{t.version}</Badge>
            {used > 0 && <Badge tone={t.extraRound ? "bad" : "info"}>Correction round {used}{t.extraRound ? ` · beyond ${free} free — may be chargeable` : ` of ${free} free`}</Badge>}</div>
          {t.extraRoundAllowed ? (
            <InfoBar tone="info">Extra round allowed — “{t.extraRoundAllowed.reason}”. The client can ask for one more correction.</InfoBar>
          ) : used >= free && (
            <div className="space-y-2 rounded-xl border border-line bg-page/60 p-3">
              <div className="text-xs font-semibold text-ink">Free correction rounds used ({used} of {free})</div>
              <p className="text-[11px] text-muted">The client can&apos;t request more changes unless you allow an extra round. A reason is required.</p>
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-9 flex-1" placeholder="Reason (e.g. client agreed to pay for extra round)" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                <Button size="sm" variant="secondary" disabled={!overrideReason.trim()} onClick={() => { s.patch("tasks", t.id, { extraRoundAllowed: { reason: overrideReason.trim(), at: new Date().toISOString() } }); setOverrideReason(""); toast("Extra round allowed"); }}>Allow extra round</Button>
              </div>
            </div>
          )}
          {t.internalNote && <InfoBar tone="warn">Internal note to the editor: {t.internalNote}</InfoBar>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Editor"><div className="flex items-center gap-2"><span className="flex-1 rounded-lg bg-field px-3 py-2 text-sm">{ed?.name ?? "Not allocated"}</span><Button size="sm" variant="secondary" onClick={onPickEditor}>{ed ? "Change" : "Choose"}</Button></div></Field>
            <Field label="Due date"><Input type="date" value={t.due ?? ""} onChange={(e) => s.patch("tasks", t.id, { due: e.target.value || undefined })} /></Field>
          </div>
          {t.kind === "album" && (
            <div className="rounded-xl border border-line p-3">
              <div className="mb-2 text-sm font-semibold">Album template</div>
              <div className="flex items-center gap-3">
                {tp ? <TemplatePreview t={tp} className="h-14 w-28 rounded-lg" /> : <div className="flex h-14 w-28 items-center justify-center rounded-lg bg-field text-xs text-muted">Not set</div>}
                <div className="flex-1 text-sm">{tp ? <><b>{tp.code}</b> · {tp.name}<div className="text-xs text-muted">chosen by {t.templateBy ?? "admin"}</div></> : <span className="text-muted">Choose a template for this album.</span>}</div>
                <Button size="sm" variant="secondary" onClick={() => setTpl(true)}>{tp ? "Change" : "Choose template"}</Button>
              </div>
              <div className="mt-2 text-xs text-muted">Design starts after: template {tp ? <b className="text-ok">set ✓</b> : <b className="text-warn">not set</b>}</div>
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between"><div className="text-sm font-semibold">Versions (all kept)</div>{versions.length > 1 && <Button size="sm" variant="secondary" onClick={() => setCompare(true)}>Compare versions</Button>}</div>
            {versions.length === 0 ? <p className="text-sm text-muted">Nothing sent to the client yet.</p> : <ul className="space-y-1 text-sm">{versions.map((v) => <li key={v.v} className="flex items-center gap-2"><Badge tone="neutral">v{v.v}</Badge><span className="text-muted">sent {ago(v.at)}</span>{v.link && <a href={v.link} target="_blank" rel="noreferrer" className="text-brand underline">open</a>}{t.approvedVersion === v.v && <Badge tone="ok">Approved {t.approvedAt ? dShort(t.approvedAt.slice(0, 10)) : ""}</Badge>}</li>)}</ul>}
            {t.approvedAt && <p className="mt-1 text-xs text-muted">Approved version v{t.approvedVersion} on {t.approvedAt.slice(0, 16).replace("T", " ")}</p>}
          </div>
          {compare && <CompareVersions taskId={t.id} versions={versions} onClose={() => setCompare(false)} />}
          <div><div className="mb-1 text-sm font-semibold">Client corrections</div><Instructions task={t} /></div>
        </div>
      </Modal>
      <Modal open={tpl} onClose={() => setTpl(false)} title="Choose album template" width={760}>
        <TemplateGrid value={t.albumTemplateId} onPick={(id) => { s.setAlbumTemplate(t.id, id, "admin"); setTpl(false); toast("Template set"); }} />
      </Modal>
    </>
  );
}
