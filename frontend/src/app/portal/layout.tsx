"use client";
import { CalendarClock, Images, CreditCard, FolderDown } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { useCustomerProject } from "@/lib/session";
import { OtpGate } from "@/components/otp-gate";
import { MobileShell } from "@/components/layout/mobile-shell";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = useStore();
  const p = useCustomerProject();
  if (!p) {
    return (
      <OtpGate scope="portal">
        <div className="min-h-screen flex items-center justify-center p-6 text-center text-muted">
          No active customer project found.
        </div>
      </OtpGate>
    );
  }
  const toReview = s.tasks.filter((t) => t.projectId === p.id && t.status === "ready" && !!t.sentToClientAt).length;
  const due = projectMoney(s, p).remaining > 0 ? 1 : 0;
  return (
    <OtpGate scope="portal"><MobileShell title={p.clientName} subtitle={`${s.brand.name} · ${p.number}`}
      tabs={[
        { href: "/portal", label: "Timeline", icon: <CalendarClock size={20} />, exact: true },
        { href: "/portal/proof", label: "Review", icon: <Images size={20} />, badge: toReview },
        { href: "/portal/pay", label: "Payments", icon: <CreditCard size={20} />, badge: due },
        { href: "/portal/files", label: "Final files", icon: <FolderDown size={20} /> },
      ]}>
      {children}
    </MobileShell></OtpGate>
  );
}
