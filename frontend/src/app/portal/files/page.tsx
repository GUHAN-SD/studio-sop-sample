"use client";
import Link from "next/link";
import { Lock, FolderDown, CheckCircle2, Circle, Package } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { cn, rupee } from "@/lib/format";
import { Badge, Button, Card } from "@/components/ui";
import { useCustomerProject } from "@/lib/session";

export default function PortalFiles() {
  const s = useStore();
  const p = useCustomerProject();
  if (!p) return <Card className="p-8 text-center text-muted">No active project found.</Card>;
  const m = projectMoney(s, p);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  const approved = p.deliverables.every((d) => tasks.find((t) => t.deliverableId === d.id)?.status === "done");
  const label = { pending: "Being prepared", ready: "Ready to collect", handed: "Handed over", couriered: "Couriered" } as const;
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Final files</h1>
      {p.released && p.driveLink ? (
        <Card className="p-6 text-center">
          <FolderDown size={32} className="mx-auto text-ok" />
          <div className="mt-2 text-lg font-semibold">Your photos & videos are ready!</div>
          <p className="mt-1 text-sm text-muted">Full-quality files in Google Drive. Download and keep a backup.</p>
          <a href={p.driveLink} target="_blank" rel="noreferrer"><Button block size="lg" className="mt-4" icon={<FolderDown size={17} />}>Open Google Drive</Button></a>
        </Card>
      ) : (
        <Card className="p-6">
          <div className="text-center"><Lock size={30} className="mx-auto text-muted" /><div className="mt-2 font-semibold">Unlocks after approval and full payment</div></div>
          <div className="mt-4 space-y-2">
            {[{ ok: approved, text: "All deliverables approved", href: "/portal/proof" }, { ok: m.remaining <= 0, text: m.remaining > 0 ? `Balance ${rupee(m.remaining)} pending` : "Balance paid", href: "/portal/pay" }].map((c) => (
              <Link key={c.text} href={c.href} className={cn("flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm", c.ok ? "bg-ok-soft text-ok" : "bg-page")}>{c.ok ? <CheckCircle2 size={16} /> : <Circle size={16} className="text-muted" />}{c.text}</Link>
            ))}
          </div>
        </Card>
      )}
      {p.physical.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wider text-muted">Albums & prints</h2>
          <Card className="divide-y divide-line">
            {p.physical.map((x) => <div key={x.id} className="flex items-center gap-3 px-4 py-3 text-sm"><Package size={16} className="text-muted" /><span className="flex-1">{x.item}</span><Badge tone={x.status === "pending" ? "neutral" : "ok"}>{label[x.status]}</Badge></div>)}
          </Card>
        </>
      )}
    </>
  );
}
