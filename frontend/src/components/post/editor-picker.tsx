"use client";
import * as React from "react";
import { useStore } from "@/lib/store";
import { dShort } from "@/lib/format";
import { POST_TYPES, postTypesOf, typeForKind, workload, type PostType } from "@/lib/post";
import type { Task } from "@/lib/types";
import { Avatar, Badge, Button, Modal } from "@/components/ui";

/** Ch 10.1: allocate a video editor / album designer / retoucher, seeing each person's open tasks and due dates. */
export function EditorPicker({ task, open, onClose, onPick }: { task: Pick<Task, "kind" | "editorId" | "title">; open: boolean; onClose: () => void; onPick: (memberId: string) => void }) {
  const s = useStore();
  const [type, setType] = React.useState<PostType | "all">(typeForKind(task.kind));
  React.useEffect(() => { if (open) setType(typeForKind(task.kind)); }, [open, task.kind]);
  const people = s.members.filter((m) => m.isEditor && m.status !== "inactive" && (type === "all" || postTypesOf(m).includes(type)));
  return (
    <Modal open={open} onClose={onClose} title={`Choose editor — ${task.title}`} width={560}>
      <div className="mb-3 inline-flex flex-wrap gap-1 rounded-2xl bg-[#E7D6C1] p-1.5">
        {([{ value: "all", label: "All" }, ...POST_TYPES] as { value: PostType | "all"; label: string }[]).map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={`rounded-xl px-3.5 py-1.5 text-xs transition ${
              type === t.value
                ? "bg-white font-bold text-[#1C0D06] shadow-[0_4px_12px_rgba(28,13,6,0.07)]"
                : "font-semibold text-[#6E5340] hover:text-[#1C0D06]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        {people.map((m) => {
          const w = workload(s.tasks, m.id);
          return (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 py-3 transition hover:border-[#C48A5A] hover:bg-white">
              <Avatar name={m.name} size={34} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#1C0D06]">{m.name} {m.status === "on_leave" && <Badge tone="warn">On leave</Badge>}</div>
                <div className="truncate text-xs text-[#6E5340]">{m.roleLabel}</div>
                <div className="mt-0.5 text-xs text-[#4A3326]"><b className="font-mono text-[#1C0D06] tabular">{w.count}</b> open task{w.count === 1 ? "" : "s"}{w.dues.length > 0 && <span className="text-[#6E5340]"> · due {w.dues.slice(0, 4).map((d) => dShort(d)).join(", ")}{w.dues.length > 4 ? " …" : ""}</span>}</div>
              </div>
              <button
                type="button"
                disabled={task.editorId === m.id}
                onClick={() => { onPick(m.id); onClose(); }}
                className={
                  task.editorId === m.id
                    ? "rounded-xl border border-[#E7D6C1] bg-white px-3.5 py-1.5 text-xs font-bold text-[#6E5340]"
                    : "rounded-xl bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] px-4 py-1.5 text-xs font-bold text-white shadow-[0_6px_16px_rgba(196,138,90,0.35)] hover:brightness-105"
                }
              >
                {task.editorId === m.id ? "Current" : "Assign"}
              </button>
            </div>
          );
        })}
        {people.length === 0 && <p className="py-6 text-center text-sm text-[#6E5340]">No one of this type yet. Add team members with this role in Team.</p>}
      </div>
    </Modal>
  );
}
