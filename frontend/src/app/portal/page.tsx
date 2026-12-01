"use client";
import Link from "next/link";
import { CalendarDays, MapPin, ChevronRight, Info } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { customerStage, reviewable } from "@/lib/customer";
import { TODAY, cn, dLong, dShort, rupee } from "@/lib/format";
import { Badge, Card, Progress } from "@/components/ui";
import { useCustomerProject } from "@/lib/session";

export default function PortalTimeline() {
  const s = useStore();
  const p = useCustomerProject();
  if (!p) {
    return <Card className="p-8 text-center text-muted">No active project found.</Card>;
  }
  const m = projectMoney(s, p);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  const approved = p.deliverables.filter((d) => tasks.find((t) => t.deliverableId === d.id)?.status === "done").length;
  return (
    <>
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-br from-brand to-brand/70 p-5 text-white">
          <div className="text-xs font-semibold uppercase tracking-wider text-white/70">Your project</div>
          <div className="mt-1 text-2xl font-semibold">{p.clientName}</div>
          <div className="mt-1 text-sm text-white/85">Expected delivery {dLong(p.expectedDelivery)}</div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-line">
          <div className="p-4"><div className="text-xs text-muted">Deliverables approved</div><div className="text-lg font-semibold">{approved}/{p.deliverables.length}</div></div>
          <div className="p-4"><div className="text-xs text-muted">Balance</div><div className="text-lg font-semibold">{rupee(Math.max(0, m.remaining))}</div></div>
        </div>
      </Card>

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wider text-muted">Your events</h2>
      <Card className="divide-y divide-line">
        {[...p.events].sort((a, b) => a.date.localeCompare(b.date)).map((e) => (
          <div key={e.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <CalendarDays size={16} className="text-muted" />
            <div className="min-w-0 flex-1"><div className="font-medium">{e.name}</div><div className="flex items-center gap-1 truncate text-xs text-muted"><MapPin size={11} />{e.venue}</div></div>
            <span className="text-muted">{dShort(e.date)}</span>{e.date < TODAY && <Badge tone="ok">Done</Badge>}
          </div>
        ))}
      </Card>

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wider text-muted">Work progress</h2>
      <div className="space-y-3">
        {p.deliverables.map((d) => {
          const t = tasks.find((x) => x.deliverableId === d.id);
          const st = customerStage[t?.status ?? "none"];
          const inner = (
            <Card className={cn("p-4", t && reviewable(t.status) && "hover:shadow-pop")}>
              <div className="flex items-start justify-between gap-2"><div className="font-medium">{d.name}</div><Badge tone={st.tone} dot>{st.label}</Badge></div>
              <div className="mt-3 flex gap-1">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={cn("h-1.5 flex-1 rounded-full", i <= st.step && st.step > 0 ? (st.step === 4 ? "bg-ok" : "bg-brand") : "bg-field")} />)}</div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>{t?.start ? `Work starts ${dShort(t.start)}` : "Will be scheduled after your shoot"}{t?.due ? ` · ready by ${dShort(t.due)}` : ""}</span>
                {t && reviewable(t.status) && <span className="flex items-center font-semibold text-brand">Review<ChevronRight size={14} /></span>}
              </div>
              {t && t.status === "editing" && <Progress value={t.unitsDone.length / t.unitsTotal} className="mt-2 h-1.5" />}
            </Card>
          );
          return t && reviewable(t.status) ? <Link key={d.id} href={`/portal/proof/${t.id}`}>{inner}</Link> : <div key={d.id}>{inner}</div>;
        })}
      </div>
      <p className="mt-4 flex items-start gap-1.5 text-xs text-muted"><Info size={13} className="mt-0.5 shrink-0" />Dates can move a day or two either way; you&apos;ll get a WhatsApp update whenever they change.</p>
    </>
  );
}
