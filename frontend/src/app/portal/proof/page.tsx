"use client";
import Link from "next/link";
import { ChevronRight, Images } from "lucide-react";
import { useStore } from "@/lib/store";
import { customerStage, reviewable } from "@/lib/customer";
import { Badge, Card } from "@/components/ui";
import { useCustomerProject } from "@/lib/session";

export default function ProofList() {
  const s = useStore();
  const p = useCustomerProject();
  if (!p) return <Card className="p-8 text-center text-muted">No active project found.</Card>;
  const list = s.tasks.filter((t) => t.projectId === p.id && reviewable(t.status));
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Review & approve</h1>
      <p className="mb-4 text-sm text-muted">Previews are watermarked and can&apos;t be downloaded. Full-quality files are released after approval and final payment.</p>
      {list.length === 0 && <Card className="flex flex-col items-center p-8 text-center text-sm text-muted"><Images size={22} className="mb-2" />Nothing to review yet. We&apos;ll WhatsApp you when a proof is ready.</Card>}
      <div className="space-y-3">
        {list.map((t) => (
          <Link key={t.id} href={`/portal/proof/${t.id}`}>
            <Card className="flex items-center gap-3 p-4 hover:shadow-pop">
              <div className="min-w-0 flex-1"><div className="font-medium">{t.title}</div><div className="text-xs text-muted">{t.approvedUnits.length}/{t.unitsTotal} {t.unitLabel.toLowerCase()}s approved · v{t.version}</div></div>
              <Badge tone={customerStage[t.status].tone}>{customerStage[t.status].label}</Badge><ChevronRight size={18} className="text-muted" />
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
