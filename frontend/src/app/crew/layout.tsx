"use client";
import { CalendarDays, Camera, HardDriveUpload, Receipt, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY } from "@/lib/format";
import { OtpGate } from "@/components/otp-gate";
import { MobileShell } from "@/components/layout/mobile-shell";
import { useCrewMember } from "@/lib/session";

export default function CrewLayout({ children }: { children: React.ReactNode }) {
  const s = useStore();
  const me = useCrewMember();
  const pendingReply = s.projects
    .flatMap((p) => p.events.flatMap((e) => e.slots))
    .filter((sl) => sl.memberId === me.id && sl.status === "tentative").length;
  const dueHandover = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events
        .filter((e) => e.date < TODAY && e.slots.some((sl) => sl.memberId === me.id))
        .map((e) => ({ p, e }))
    )
    .filter(
      ({ p, e }) =>
        !s.handovers.some(
          (h) => h.projectId === p.id && h.eventId === e.id && h.memberId === me.id
        ) && !p.released
    ).length;
  const myOpen = s.tasks.filter(
    (t) => t.editorId === me.id && !["done", "upcoming"].includes(t.status)
  ).length;

  return (
    <OtpGate scope="crew">
      <MobileShell
        title={`Vanakkam, ${me.name.split(" ")[0]}`}
        subtitle={`${me.roleLabel} · ${s.brand.name}`}
        install
        tabs={[
          {
            href: "/crew",
            label: "Shoots & Tasks",
            icon: <Camera size={20} />,
            badge: pendingReply + myOpen,
            exact: true,
            alsoMatch: ["/crew/tasks"],
          },
          { href: "/crew/calendar", label: "Calendar", icon: <CalendarDays size={20} /> },
          {
            href: "/crew/handover",
            label: "My Uploads",
            icon: <HardDriveUpload size={20} />,
            badge: dueHandover,
          },
          { href: "/crew/expenses", label: "Expenses", icon: <Receipt size={20} /> },
          { href: "/crew/payouts", label: "Payouts", icon: <Wallet size={20} /> },
        ]}
      >
        {children}
      </MobileShell>
    </OtpGate>
  );
}
