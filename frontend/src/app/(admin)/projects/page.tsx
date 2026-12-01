"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Wallet,
  FolderKanban,
  CheckCircle2,
  Trash2,
  Users,
  CalendarDays,
  AlertTriangle,
  Plus,
  Film,
  Package,
  FileText,
  MoreVertical,
  Download,
  Copy,
  MessageCircle,
  Pencil,
} from "lucide-react";
import {
  useStore,
  projectMoney,
  needsCrew,
  paymentDue,
  shootThisWeek,
  nextEvent,
  completionBlockers,
} from "@/lib/store";
import { TODAY, addDays, cn, dShort, rupee, uid, waLink } from "@/lib/format";
import type { Project } from "@/lib/types";
import { EmptyState, toast } from "@/components/ui";
import { PaymentModal } from "@/components/payment-modal";
import { DeleteProjectModal } from "@/components/delete-project";
import { downloadQuotationPdf } from "@/lib/quotation-pdf";
import {
  ProjectManagementNav,
  CloudboardProjectHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/project-management-nav";

type Tab = "active" | "completed";
type Smart = "all" | "team" | "advance" | "due" | "week";

function ProjectsPage() {
  const s = useStore();
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = React.useState<Tab>(
    (sp.get("tab") as Tab) === "completed" ? "completed" : "active"
  );
  const [q, setQ] = React.useState("");
  const [smart, setSmart] = React.useState<Smart>("all");
  const [pay, setPay] = React.useState<string | null>(null);
  const [del, setDel] = React.useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);

  const byTab = (t: Tab) =>
    s.projects.filter((p) =>
      t === "completed" ? p.state === "completed" : p.state === "active"
    );
  const active = byTab("active");
  const completedList = byTab("completed");
  const advPending = (p: Project) =>
    p.advance?.status === "pending" && (p.advance?.amount ?? 0) > 0;
  const filters: Record<Smart, (p: Project) => boolean> = {
    all: () => true,
    team: needsCrew,
    advance: advPending,
    due: (p) => paymentDue(s, p),
    week: shootThisWeek,
  };
  const list = byTab(tab)
    .filter(tab === "active" ? filters[smart] : () => true)
    .filter(
      (p) =>
        !q ||
        (p.clientName ?? "").toLowerCase().includes(q.toLowerCase()) ||
        (p.number ?? "").toLowerCase().includes(q.toLowerCase())
    )
    .sort((a, b) =>
      tab === "active"
        ? (nextEvent(a)?.date ?? "9").localeCompare(nextEvent(b)?.date ?? "9")
        : (b.completedAt ?? "").localeCompare(a.completedAt ?? "")
    );
  const go = (t: Tab) => {
    setTab(t);
    router.replace(`/projects${t === "active" ? "" : `?tab=${t}`}`);
  };

  const handleCreateNewProject = () => {
    const currentProjects = useStore.getState().projects;
    const maxBkg = currentProjects.reduce((max, pr) => {
      const match = (pr.number ?? "").match(/BKG-\d{4}-(\d+)/i);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    const bookingNumber = `BKG-2026-${String(maxBkg + 1).padStart(4, "0")}`;
    const newProjId = uid("p");
    const defaultRoles = ["cr_tp", "cr_tv", "cr_cp", "cr_cv"].filter((rid) =>
      s.crewRoles.some((c) => c.id === rid)
    );
    const defaultCoverage = defaultRoles.map((rid) => {
      const cr = s.crewRoles.find((c) => c.id === rid);
      return {
        id: uid("cv"),
        roleId: rid,
        dayType: "full" as const,
        qty: 1,
        price: cr?.full ?? 0,
      };
    });
    const defaultSlots = defaultRoles.map((rid) => {
      const cr = s.crewRoles.find((c) => c.id === rid);
      return {
        id: uid("s"),
        roleId: rid,
        status: "empty" as const,
        advance: 0,
        payout: cr?.payout ?? 0,
      };
    });
    const newProject: Project = {
      id: newProjId,
      number: bookingNumber,
      title: "Untitled event",
      clientName: "",
      clientPhone: "",
      occasion: "Wedding",
      stage: "booked",
      state: "active",
      finalDue: "after_editing",
      budget: 0,
      events: [
        {
          id: uid("pe"),
          name: "Event day",
          date: addDays(TODAY, 14),
          venue: "",
          dayType: "full",
          functions: [{ id: uid("fn"), name: "", start: "", end: "" }],
          coverage: defaultCoverage,
          slots: defaultSlots,
        },
      ],
      advance: { amount: 0, status: "pending" },
      schedule: [],
      steps: [
        { id: uid("st"), label: "Project Created", date: TODAY, done: true },
      ],
      equipment: [],
      contract: { status: "not_started", link: "" },
      changes: [],
      deliverables: [],
      expectedDelivery: addDays(TODAY, 45),
      physical: [],
      workflowOrder: [
        "event_details",
        "event_days",
        "deliverables",
        "payments",
        "client_notes",
        "crew_scheduling",
        "data_handover",
        "post_production",
        "expense",
        "analytics",
      ],
      hiddenTabs: [],
      skippedTabs: [],
    };
    s.upsert("projects", newProject);
    toast(`New booking ${bookingNumber} created!`);
    const targetUrl = `/projects/${newProjId}?tab=event_details`;
    window.setTimeout(() => {
      router.push(targetUrl);
    }, 0);
  };

  const smartChips: {
    id: Smart;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "All", count: active.length },
    {
      id: "team",
      label: "Team not assigned",
      count: active.filter(needsCrew).length,
    },
    {
      id: "advance",
      label: "Advance pending",
      count: active.filter(advPending).length,
    },
    {
      id: "due",
      label: "Payment due",
      count: active.filter((p) => paymentDue(s, p)).length,
    },
    {
      id: "week",
      label: "Shoot this week",
      count: active.filter(shootThisWeek).length,
    },
  ];

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title="Project Management"
        subtitle={`${active.length} active · ${completedList.length} completed`}
        breadcrumbLabel="Projects"
        breadcrumbCount={list.length}
        icon={<FolderKanban size={15} />}
        actions={
          <button
            type="button"
            onClick={handleCreateNewProject}
            className={CLOUDBOARD_BTN_PRIMARY}
          >
            <Plus size={15} />
            <span>+ New Project</span>
          </button>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <ProjectManagementNav />

        <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CloudboardPillTabs<Tab>
              value={tab}
              onChange={go}
              tabs={[
                {
                  value: "active",
                  label: "Active",
                  icon: <FolderKanban size={15} />,
                  count: active.length,
                },
                {
                  value: "completed",
                  label: "Completed",
                  icon: <CheckCircle2 size={15} />,
                  count: completedList.length,
                },
              ]}
            />

            <div className="relative min-w-[250px] flex-1 sm:max-w-md">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search client or project number…"
                className="h-[42px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] pl-10 pr-4 text-[13px] font-medium text-[#1C0D06] placeholder:text-[#6E5340] outline-none transition focus:border-[#C48A5A] focus:bg-white"
              />
            </div>
          </div>

          {tab === "active" && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#E7D6C1] pt-3.5">
              <span className="mr-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                Filter:
              </span>
              {smartChips.map((ch) => {
                const isActive = smart === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSmart(ch.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-all",
                      isActive
                        ? ch.id === "all"
                          ? "border-transparent bg-gradient-to-r from-[#1C0D06] to-[#1C0D06] text-white shadow-[0_6px_16px_-4px_rgba(28,13,6,0.45)]"
                          : "border-transparent bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-white shadow-[0_6px_16px_-4px_rgba(196,138,90,0.45)]"
                        : "border-[#E7D6C1] bg-[#FAF6F0] text-[#4A3326] hover:border-[#C48A5A] hover:text-[#1C0D06]"
                    )}
                  >
                    <span>{ch.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-white text-[#4A3326]"
                      )}
                    >
                      {ch.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === "completed" && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs text-[#1C0D06]">
              <CheckCircle2
                size={15}
                className="mt-0.5 shrink-0 text-[#C48A5A]"
              />
              <div>
                A project moves here when every shoot is done, every editing
                task is approved and the balance is fully paid
                {s.business.autoComplete
                  ? " (automatic — change in Settings › Business)"
                  : ""}
                .
              </div>
            </div>
          )}
        </div>

        <div className="overflow-visible rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          {list.length === 0 ? (
            <EmptyState
              icon={<FolderKanban size={22} />}
              title="No projects here"
              text={
                tab === "active"
                  ? "A client moves here when you mark their proposal as Booked."
                  : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-[24px]">
              <table className="w-full min-w-[1020px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    <th className="px-5 py-3.5">Client</th>
                    <th className="px-4 py-3.5">Shoot date</th>
                    <th className="px-4 py-3.5">Requirements</th>
                    <th className="px-4 py-3.5">Allocate Team</th>
                    <th className="px-4 py-3.5">Deliverables</th>
                    <th className="px-4 py-3.5">Payment</th>
                    <th className="px-5 py-3.5 text-right">Quotation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {list.map((p, idx) => {
                    const ne = nextEvent(p);
                    const firstShoot = p.events[0];
                    const allSlots = p.events.flatMap((e) => e.slots);
                    const assignedSlots = allSlots.filter((sl) => sl.memberId);
                    const totalSlotsCount = allSlots.length;
                    const assignedCount = assignedSlots.length;
                    const isFullyAssigned =
                      allSlots.length > 0 && assignedCount === allSlots.length;
                    const delivCount = p.deliverables?.length ?? 0;
                    const linkedProp = s.proposals.find(
                      (pr) => pr.projectId === p.id || pr.id === p.proposalId
                    );

                    const handleDownloadQuotation = () => {
                      downloadQuotationPdf({
                        number: linkedProp?.number || p.number,
                        date: TODAY,
                        validUntil: linkedProp?.validUntil,
                        brand: s.brand,
                        business: s.business,
                        clientName: p.clientName,
                        clientPhone: p.clientPhone,
                        clientEmail: p.clientEmail,
                        occasion: p.occasion,
                        address: p.address,
                        events: p.events,
                        roleNameOf: (roleId, custom) =>
                          custom ||
                          s.crewRoles.find((r) => r.id === roleId)?.name ||
                          "Coverage",
                        deliverables: p.deliverables,
                        extras: p.changes
                          .filter((c) => c.delta > 0)
                          .map((c) => ({ label: c.desc, amount: c.delta })),
                        calcPrice: p.budget || 0,
                        bufferAmt: 0,
                        discount: Math.abs(
                          p.changes
                            .filter((c) => c.delta < 0)
                            .reduce((a, c) => a + c.delta, 0)
                        ),
                        subtotal:
                          (p.budget || 0) +
                          p.changes.reduce((a, c) => a + c.delta, 0),
                        gstAmt: 0,
                        gstRate: s.business.gstPct || 18,
                        netPrice:
                          (p.budget || 0) +
                          p.changes.reduce((a, c) => a + c.delta, 0),
                        advanceAmt: p.advance?.amount ?? 0,
                        milestones: (p.schedule ?? []).map((sr) => ({
                          label: sr.label,
                          pct: sr.pct ?? 0,
                          trigger: sr.trigger ?? "booking",
                          days: sr.days,
                        })),
                        terms: linkedProp?.builder?.v2?.terms ?? [],
                      });
                      toast(`Downloaded quotation PDF for ${p.clientName}`);
                    };

                    const mm = projectMoney(s, p);
                    const due = paymentDue(s, p);

                    return (
                      <tr
                        key={p.id}
                        className="group cursor-pointer transition-colors hover:bg-[#FAF6F0]"
                        onClick={() =>
                          router.push(`/projects/${p.id}?tab=event_details`)
                        }
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CloudboardClientTile
                              name={p.clientName || p.title || "N"}
                              index={idx}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13.5px] font-bold text-[#1C0D06] transition group-hover:text-[#1C0D06]">
                                {p.clientName || p.title || "Untitled event"}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6E5340]">
                                <span className="font-mono text-[11px] font-semibold">
                                  {p.number}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/projects/${p.id}?tab=event_days`);
                          }}
                        >
                          {p.events.length > 0 ? (
                            <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#1C0D06]">
                              <CalendarDays
                                size={14}
                                className="shrink-0 text-[#C48A5A]"
                              />
                              <span>
                                {ne
                                  ? dShort(ne.date)
                                  : firstShoot
                                  ? dShort(firstShoot.date)
                                  : "—"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs italic text-[#6E5340]">
                              No shoot set
                            </span>
                          )}
                        </td>

                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/projects/${p.id}?tab=event_days`);
                          }}
                        >
                          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]">
                            <Film size={13} className="shrink-0 text-[#C48A5A]" />
                            <span>
                              {totalSlotsCount} Crew Role
                              {totalSlotsCount === 1 ? "" : "s"}
                            </span>
                          </div>
                        </td>

                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(
                              `/projects/${p.id}?tab=crew_scheduling`
                            );
                          }}
                        >
                          <div className="flex items-center gap-1.5">
                            {isFullyAssigned ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#6B4A3A]">
                                <CheckCircle2 size={12} />
                                <span>
                                  {assignedCount}/{allSlots.length} Assigned
                                </span>
                              </span>
                            ) : allSlots.length > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                                <Users size={12} />
                                <span>
                                  {assignedCount} / {allSlots.length} assigned
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold text-[#6E5340]">
                                <Users size={12} />
                                <span>No slots yet</span>
                              </span>
                            )}
                          </div>
                        </td>

                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/projects/${p.id}?tab=deliverables`);
                          }}
                        >
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C0D06] transition hover:text-[#C48A5A]">
                              <Package
                                size={14}
                                className="shrink-0 text-[#C48A5A]"
                              />
                              <span>
                                {delivCount} Deliverable
                                {delivCount === 1 ? "" : "s"}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-xs">
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10.5px] font-bold",
                                  p.stage === "delivered" ||
                                    p.state === "completed"
                                    ? "bg-[#FAF6F0] text-[#6B4A3A]"
                                    : "bg-[#E7D6C1] text-[#1C0D06]"
                                )}
                              >
                                {p.stage === "delivered" ||
                                p.state === "completed"
                                  ? "Ready"
                                  : "In Progress"}
                              </span>
                              {p.expectedDelivery && (
                                <span className="text-[11px] text-[#6E5340]">
                                  Due {dShort(p.expectedDelivery)}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/projects/${p.id}?tab=payments`);
                          }}
                        >
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                              mm.remaining <= 0 && mm.budget > 0
                                ? "bg-[#FAF6F0] text-[#6B4A3A]"
                                : due
                                ? "bg-rose-50 text-rose-600"
                                : mm.paid > 0
                                ? "bg-amber-50 text-amber-700"
                                : "bg-[#FAF6F0] text-[#6E5340]"
                            )}
                          >
                            {mm.remaining <= 0 && mm.budget > 0
                              ? "Paid"
                              : due
                              ? "Payment due"
                              : mm.paid > 0
                              ? "Part paid"
                              : "Pending"}
                          </span>
                          <div className="mt-1 font-mono text-[11px] text-[#6E5340] tabular">
                            Due {rupee(mm.budget)} · Bal{" "}
                            {rupee(Math.max(0, mm.remaining))}
                          </div>
                        </td>

                        <td
                          className="px-5 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              title="Edit Booking / Quotation"
                              onClick={() => {
                                if (linkedProp) {
                                  router.push(
                                    `/projects/new?proposalId=${linkedProp.id}`
                                  );
                                } else {
                                  router.push(`/projects/${p.id}`);
                                }
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#4A3326] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                            >
                              <Pencil size={14} />
                            </button>

                            <button
                              type="button"
                              title="More Quotation Options"
                              onClick={() =>
                                setOpenMenuId(
                                  openMenuId === p.id ? null : p.id
                                )
                              }
                              className={cn(
                                "inline-flex h-8 w-8 items-center justify-center rounded-lg transition",
                                openMenuId === p.id
                                  ? "bg-[#E7D6C1] text-[#1C0D06]"
                                  : "bg-[#FAF6F0] text-[#4A3326] hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                              )}
                            >
                              <MoreVertical size={15} />
                            </button>

                            {openMenuId === p.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={() => setOpenMenuId(null)}
                                />
                                <div className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-2xl border border-[#E7D6C1] bg-white p-1.5 text-left shadow-[0_20px_50px_-12px_rgba(28,13,6,0.22)]">
                                  <div className="mb-1 border-b border-[#E7D6C1] px-2.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                                    Quotation &amp; Booking Actions
                                  </div>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-bold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      if (linkedProp) {
                                        router.push(
                                          `/projects/new?proposalId=${linkedProp.id}`
                                        );
                                      } else {
                                        router.push(
                                          `/projects/${p.id}?doc=quotation`
                                        );
                                      }
                                    }}
                                  >
                                    <FileText size={15} />
                                    <span>
                                      {linkedProp
                                        ? "Edit Quotation"
                                        : "View Quotation"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleDownloadQuotation();
                                    }}
                                  >
                                    <Download
                                      size={15}
                                      className="text-[#C48A5A]"
                                    />
                                    <span>Download Quotation PDF</span>
                                  </button>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      const msg = `Hi ${p.clientName}, here is your customized photography quotation from ${s.brand.name}. View quotation details here: ${
                                        typeof window !== "undefined"
                                          ? window.location.origin
                                          : ""
                                      }/projects/${p.id}?doc=quotation`;
                                      window.open(
                                        waLink(p.clientPhone ?? "", msg),
                                        "_blank"
                                      );
                                      toast(
                                        "Opening WhatsApp to share quotation"
                                      );
                                    }}
                                  >
                                    <MessageCircle
                                      size={15}
                                      className="text-[#6B4A3A]"
                                    />
                                    <span>Share via WhatsApp</span>
                                  </button>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      if (typeof window !== "undefined") {
                                        navigator.clipboard.writeText(
                                          `${window.location.origin}/projects/${p.id}?doc=quotation`
                                        );
                                      }
                                      toast(
                                        "Quotation link copied to clipboard!"
                                      );
                                    }}
                                  >
                                    <Copy
                                      size={15}
                                      className="text-[#6E5340]"
                                    />
                                    <span>Copy Quotation Link</span>
                                  </button>

                                  <div className="my-1 border-t border-[#E7D6C1]" />

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      router.push(`/projects/${p.id}`);
                                    }}
                                  >
                                    <FolderKanban
                                      size={15}
                                      className="text-[#C48A5A]"
                                    />
                                    <span>Open Booking Workflow</span>
                                  </button>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#1C0D06] transition-colors hover:bg-[#FAF6F0]"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      router.push(
                                        `/projects/${p.id}?tab=payments`
                                      );
                                    }}
                                  >
                                    <Wallet
                                      size={15}
                                      className="text-amber-600"
                                    />
                                    <span>Record Payment</span>
                                  </button>

                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDel(p.id);
                                    }}
                                  >
                                    <Trash2 size={15} />
                                    <span>Delete Project</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {tab === "active" &&
          list.some((p) => completionBlockers(s, p).length === 0) && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-[#6B4A3A]">
              <CheckCircle2 size={15} />
              <span>
                Some projects are finished and can move to Completed.
              </span>
            </p>
          )}
        {tab === "active" &&
          active.some(
            (p) =>
              p.advance?.status === "pending" &&
              (p.advance.expectedDate ?? "9") < TODAY
          ) && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-rose-600">
              <AlertTriangle size={15} />
              <span>
                Some clients have not paid the advance on the promised date —
                see Advance.
              </span>
            </p>
          )}
      </div>

      <PaymentModal
        open={!!pay}
        projectId={pay ?? undefined}
        onClose={() => setPay(null)}
      />
      <DeleteProjectModal projectId={del} onClose={() => setDel(null)} />
    </div>
  );
}

export default function Page() {
  return (
    <React.Suspense fallback={null}>
      <ProjectsPage />
    </React.Suspense>
  );
}
