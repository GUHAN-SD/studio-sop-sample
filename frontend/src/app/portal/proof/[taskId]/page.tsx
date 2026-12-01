"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { Card } from "@/components/ui";
import { ProofViewer } from "@/components/proof-viewer";
import { useCustomerProject } from "@/lib/session";

export default function ProofPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const s = useStore();
  const p = useCustomerProject();
  if (!p) return <Card className="p-8 text-center text-sm text-muted">No active project found. <Link href="/portal/proof" className="text-brand">Back</Link></Card>;
  const t = s.tasks.find((x) => x.id === taskId && x.projectId === p.id);
  if (!t) return <Card className="p-8 text-center text-sm text-muted">This proof isn&apos;t available. <Link href="/portal/proof" className="text-brand">Back</Link></Card>;
  return <ProofViewer task={t} p={p} backHref="/portal/proof" backLabel="Review" />;
}
