"use client";
import Link from "next/link";
import { Mic, MessageSquare } from "lucide-react";
import { useStore } from "@/lib/store";
import { ago } from "@/lib/format";
import { Card } from "@/components/ui";
import { useEditor } from "@/lib/session";

export default function Corrections() {
  const s = useStore();
  const me = useEditor();
  const tasks = s.tasks.filter((t) => t.editorId === me.id);
  const list = s.proofComments.filter((c) => !c.resolved && tasks.some((t) => t.id === c.taskId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Open corrections</h1>
      {list.length === 0 && <Card className="flex flex-col items-center p-8 text-center text-sm text-muted"><MessageSquare size={22} className="mb-2" />No open corrections.</Card>}
      <div className="space-y-2">
        {list.map((c) => { const t = tasks.find((x) => x.id === c.taskId)!; return (
          <Link key={c.id} href={`/work/tasks/${t.id}`}>
            <Card className="p-4 text-sm hover:shadow-pop">
              <div className="text-xs text-muted">{s.projects.find((p) => p.id === t.projectId)?.clientName} · {t.title} · {t.unitLabel} {c.unit} · {ago(c.createdAt)}</div>
              <p className="mt-1 flex items-start gap-1.5">{c.voiceSeconds && <Mic size={14} className="mt-0.5 shrink-0 text-brand" />}{c.text}</p>
            </Card>
          </Link>
        ); })}
      </div>
    </>
  );
}
