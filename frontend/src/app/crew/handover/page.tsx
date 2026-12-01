"use client";
import * as React from "react";
import Link from "next/link";
import {
  Aperture,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Clock,
  HardDrive,
  HardDriveUpload,
  Inbox,
  Loader2,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { useCrewMember } from "@/lib/session";
import { cn, dLong } from "@/lib/format";
import type { Handover } from "@/lib/types";
import { MyEditedUploads } from "@/components/work/my-uploads";
import { UploadStudio } from "@/components/crew/upload-studio";
import { CrewKpiCard } from "@/components/crew/crew-kpi-card";
import {
  CloudboardPillTabs,
} from "@/components/layout/production-nav";

const tagForRole = (roleId: string): NonNullable<Handover["tag"]> =>
  (
    {
      cr_tp: "trad_photo",
      cr_cp: "candid_photo",
      cr_tv: "trad_video",
      cr_cv: "candid_video",
      cr_dr: "drone",
    } as Record<string, NonNullable<Handover["tag"]>>
  )[roleId] ?? "other";

/** "My Uploads": only the shoots the admin allocated to THIS crew member. */
function RawFootage() {
  const s = useStore();
  const me = useCrewMember();
  const [open, setOpen] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<"all" | "pending" | "uploaded">(
    "all"
  );
  const dedupedHandovers = React.useMemo(
    () => dedupeHandoversClient(s.handovers),
    [s.handovers]
  );

  const shoots = s.projects
    .filter((p) => p.stage !== "cancelled" && !p.released)
    .flatMap((p) =>
      p.events
        .filter((e) => !e.cancelled)
        .flatMap((e) => {
          const slot = e.slots.find(
            (x) => x.memberId === me.id && x.status !== "declined"
          );
          if (!slot) return [];
          const h = dedupedHandovers.find(
            (x) =>
              x.projectId === p.id &&
              x.eventId === e.id &&
              x.memberId === me.id
          );
          const role =
            slot.customRole ||
            s.crewRoles.find((r) => r.id === slot.roleId)?.name ||
            me.roleLabel;
          return [{ key: `${p.id}|${e.id}`, p, e, slot, h, role }];
        })
    )
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  const state = (h?: Handover) =>
    !h
      ? "pending"
      : h.status === "approved" || h.status === "verified"
      ? "approved"
      : h.status === "rejected"
      ? "rejected"
      : h.uploadComplete === false
      ? "partial"
      : "uploaded";

  const pendingList = shoots.filter((x) =>
    ["pending", "partial", "rejected"].includes(state(x.h))
  );
  const doneList = shoots.filter(
    (x) => !["pending", "partial", "rejected"].includes(state(x.h))
  );
  const approvedCount = shoots.filter((x) => state(x.h) === "approved").length;

  const sel = shoots.find((x) => x.key === open);
  if (sel) {
    return (
      <UploadStudio
        projectId={sel.p.id}
        eventId={sel.e.id}
        title={sel.e.name}
        client={sel.p.clientName}
        dateLabel={dLong(sel.e.date)}
        roleText={sel.role}
        tag={tagForRole(sel.slot.roleId)}
        onClose={() => setOpen(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 4 Modern Pastel Crew Upload KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CrewKpiCard
          pastel="honey"
          active={filter === "pending"}
          icon={<UploadCloud size={17} />}
          title="Upload Pending"
          metric={pendingList.length}
          sub="Allocated shoots waiting for RAW upload"
          onClick={() => setFilter(filter === "pending" ? "all" : "pending")}
        />

        <CrewKpiCard
          pastel="sky"
          active={filter === "uploaded"}
          icon={<HardDriveUpload size={17} />}
          title="Uploaded & Submitted"
          metric={doneList.length}
          sub="RAW files sent to Studio Google Drive"
          onClick={() => setFilter(filter === "uploaded" ? "all" : "uploaded")}
        />

        <CrewKpiCard
          pastel="lavender"
          icon={<CheckCircle2 size={17} />}
          title="Approved by Admin"
          metric={approvedCount}
          sub="Verified & unlocked for shoot payout"
          href="/crew/payouts"
        />

        <CrewKpiCard
          pastel="peach"
          icon={<HardDrive size={17} />}
          title="Disk / Drive Link"
          metric="Handover"
          sub="Hard disk, memory card or shared Drive URL"
          href="/crew/handover/other"
        />
      </div>

      {/* Filter Bar + Alternative Handover Link */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
        <CloudboardPillTabs<"all" | "pending" | "uploaded">
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: "all", label: "All Shoots", count: shoots.length },
            {
              value: "pending",
              label: "Upload Pending",
              count: pendingList.length,
            },
            {
              value: "uploaded",
              label: "Uploaded",
              count: doneList.length,
            },
          ]}
        />

        <Link
          href="/crew/handover/other"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#E7D6C1] px-3.5 py-2 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1]"
        >
          <HardDrive size={14} />
          <span>Hard disk, memory card or Drive link instead →</span>
        </Link>
      </div>

      {shoots.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] px-6 py-12 text-center text-[#6E5340]">
          <Inbox size={30} className="text-[#C48A5A]/60" />
          <div className="text-sm font-medium">
            Nothing allocated to you right now. When the studio allocates a
            shoot to you, its upload workspace appears here.
          </div>
        </div>
      )}

      {(filter === "all" || filter === "pending") && pendingList.length > 0 && (
        <Section title={`Upload pending (${pendingList.length})`}>
          <div className="grid gap-4 md:grid-cols-2">
            {pendingList.map((x, i) => (
              <Ticket
                key={x.key}
                idx={i}
                p={x.p}
                e={x.e}
                role={x.role}
                h={x.h}
                st={state(x.h)}
                onOpen={() => setOpen(x.key)}
              />
            ))}
          </div>
        </Section>
      )}

      {(filter === "all" || filter === "uploaded") && doneList.length > 0 && (
        <Section title={`Uploaded (${doneList.length})`}>
          <div className="grid gap-4 md:grid-cols-2">
            {doneList.map((x, i) => (
              <Ticket
                key={x.key}
                idx={i}
                p={x.p}
                e={x.e}
                role={x.role}
                h={x.h}
                st={state(x.h)}
                onOpen={() => setOpen(x.key)}
              />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="px-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
        {title}
      </h2>
      {children}
    </section>
  );
}

type TicketProps = {
  idx: number;
  p: { clientName: string };
  e: { name: string; date: string };
  role: string;
  h?: Handover;
  st: string;
  onOpen: () => void;
};

function Ticket({ idx, p, e, role, h, st, onOpen }: TicketProps) {
  const d = new Date(`${e.date}T00:00:00Z`);
  const month = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  const video = /video|drone|cinema/i.test(role);
  const chip =
    st === "pending"
      ? {
          t: "Upload pending",
          c: "border-amber-200 bg-amber-50 text-amber-800",
          i: <UploadCloud size={12} />,
        }
      : st === "partial"
      ? {
          t: "Unfinished",
          c: "border-amber-200 bg-amber-50 text-amber-800",
          i: <Loader2 size={12} />,
        }
      : st === "rejected"
      ? {
          t: "Rejected — Re-upload Open",
          c: "border-rose-200 bg-rose-50 text-rose-700",
          i: <Clock size={12} />,
        }
      : st === "approved"
      ? {
          t: "Approved",
          c: "border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A]",
          i: <ShieldCheck size={12} />,
        }
      : {
          t: h?.locked ? "Locked · Pending Review" : "Uploaded",
          c: "border-[#E7D6C1] bg-[#E7D6C1] text-[#1C0D06]",
          i: <CheckCircle2 size={12} />,
        };

  const total = (h?.photos ?? 0) + (h?.videos ?? 0);
  const pUsed = h?.photoAttemptsUsed ?? ((h?.photos ?? 0) > 0 ? 1 : 0);
  const pMax = h?.photoMaxAttempts ?? 3;
  const vUsed = h?.videoAttemptsUsed ?? ((h?.videos ?? 0) > 0 ? 1 : 0);
  const vMax = h?.videoMaxAttempts ?? 3;
  const proofs = (h?.screenshots?.length ?? 0) || (h?.proofKey ? 1 : 0);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-stretch gap-4 rounded-[24px] border border-[#E7D6C1] bg-white p-4 text-left text-[#1C0D06] shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] transition hover:-translate-y-0.5 hover:border-[#C48A5A]"
    >
      <div
        className={cn(
          "flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl",
          idx === 0 && st === "pending"
            ? "bg-gradient-to-br from-[#1C0D06] to-[#1C0D06] text-white"
            : "bg-[#E7D6C1] text-[#1C0D06]"
        )}
      >
        <div className="font-mono text-2xl font-extrabold leading-none tabular-nums">
          {d.getUTCDate()}
        </div>
        <div
          className={cn(
            "mt-1 text-[10.5px] font-extrabold uppercase tracking-wider",
            idx === 0 && st === "pending" ? "text-white/80" : "text-[#C48A5A]"
          )}
        >
          {month}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[16px] font-bold text-[#1C0D06] group-hover:text-[#1C0D06]">
            {e.name}
          </div>
          <div className="truncate text-xs font-medium text-[#6E5340]">
            {p.clientName}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#4A3326]">
              {video ? <Clapperboard size={12} /> : <Aperture size={12} />}{" "}
              {role}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                chip.c
              )}
            >
              {chip.i} {chip.t}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold text-[#4A3326] tabular-nums">
            <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5">
              Photos {pUsed}/{pMax}
            </span>
            <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5">
              Videos {vUsed}/{vMax}
            </span>
            <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5">
              Proofs {proofs}
            </span>
          </div>

          {total > 0 && (
            <div className="mt-1.5 text-xs font-semibold text-[#C48A5A] tabular-nums">
              {total.toLocaleString("en-IN")} files saved
              {h?.sizeGb ? ` · ${h.sizeGb} GB` : ""}
            </div>
          )}
        </div>

        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-white shadow-[0_8px_18px_-4px_rgba(196,138,90,0.5)] transition group-hover:translate-x-0.5">
          <ChevronRight size={18} />
        </span>
      </div>
    </button>
  );
}

/** My Uploads (crew): edited deliverables (video / album PDF / photos) + raw footage handover. */
export default function CrewUploads() {
  const s = useStore();
  const me = useCrewMember();
  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const hasEdit = s.tasks.some(
    (t) => t.editorId === me.id && (t.status !== "upcoming" || !!t.mediaAccess)
  );
  const [tab, setTab] = React.useState<"edited" | "raw" | null>(null);
  const cur = tab ?? (hasEdit ? "edited" : "raw");

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
            My Uploads
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[#6E5340] sm:text-[13px]">
            Upload your allocated shoot RAW files (Photos, Videos &amp; Proof)
            or assigned edited deliverables
          </p>
        </div>

        <CloudboardPillTabs<"raw" | "edited">
          value={cur}
          onChange={setTab}
          tabs={[
            { value: "raw", label: "Raw footage (SOP)" },
            { value: "edited", label: "Edited uploads" },
          ]}
        />
      </div>

      {cur === "edited" ? <MyEditedUploads /> : <RawFootage />}
    </div>
  );
}
