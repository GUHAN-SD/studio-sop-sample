"use client";
import { HardDriveUpload, ListTodo, MessageSquareWarning } from "lucide-react";
import { useStore } from "@/lib/store";
import { useEditor } from "@/lib/session";
import { OtpGate } from "@/components/otp-gate";
import { MobileShell } from "@/components/layout/mobile-shell";

export default function WorkLayout({ children }: { children: React.ReactNode }) {
  const s = useStore();
  const me = useEditor();
  const myTasks = s.tasks.filter((t) => t.editorId === me.id).map((t) => t.id);
  const openC = s.proofComments.filter((c) => !c.resolved && myTasks.includes(c.taskId)).length;
  return (
    <OtpGate scope="work"><MobileShell title={me.name} subtitle={`${me.roleLabel} · ${s.brand.name}`}
      tabs={[{ href: "/work", label: "My Tasks", icon: <ListTodo size={20} />, exact: true }, { href: "/work/uploads", label: "My Uploads", icon: <HardDriveUpload size={20} /> }, { href: "/work/corrections", label: "Corrections", icon: <MessageSquareWarning size={20} />, badge: openC }]}>
      {children}
    </MobileShell></OtpGate>
  );
}
