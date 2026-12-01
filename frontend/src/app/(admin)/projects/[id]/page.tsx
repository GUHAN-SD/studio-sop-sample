"use client";
import { Suspense, useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { rupee, dShort, TODAY } from "@/lib/format";
import { openQuotationPdf, getDefaultStudioTerms } from "@/lib/quotation-pdf";
import { toast } from "@/components/ui";
import type { Project, ProjectStage } from "@/lib/types";
import {
  ArrowLeft,
  Pencil,
  FileText,
  Receipt,
  ClipboardList,
  Save,
  Check,
  SlidersHorizontal,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  Eye,
  EyeOff,
  RotateCcw,
  Printer,
  X,
  Sun,
  Moon,
} from "lucide-react";

import { EventDetailsTab } from "@/components/project/booking-tabs/event-details-tab";
import { EventDaysTab } from "@/components/project/booking-tabs/event-days-tab";
import { DeliverablesTab } from "@/components/project/booking-tabs/deliverables-tab";
import { PaymentsTab } from "@/components/project/booking-tabs/payments-tab";
import { ClientNotesTab } from "@/components/project/booking-tabs/client-notes-tab";
import { CrewSchedulingTab } from "@/components/project/booking-tabs/crew-scheduling-tab";
import { DataHandoverTab } from "@/components/project/booking-tabs/data-handover-tab";
import { PostProductionTab } from "@/components/project/booking-tabs/post-production-tab";
import { ExpenseTab } from "@/components/project/booking-tabs/expense-tab";
import { AnalyticsTab } from "@/components/project/booking-tabs/analytics-tab";
import {
  CloudboardProjectHeader,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/project-management-nav";

interface WorkflowTabDef {
  id: string;
  label: string;
  optional?: boolean;
}

const DEFAULT_BOOKING_TABS: WorkflowTabDef[] = [
  { id: "event_details", label: "Event Details" },
  { id: "event_days", label: "Event Days & Coverage" },
  { id: "deliverables", label: "Deliverables & Extras" },
  { id: "payments", label: "Payments" },
  { id: "client_notes", label: "Client Requests & Notes" },
  { id: "crew_scheduling", label: "Crew Scheduling" },
  { id: "data_handover", label: "Data Handover & Storage" },
  { id: "post_production", label: "Post Production" },
  { id: "expense", label: "Expense", optional: true },
  { id: "analytics", label: "Analytics", optional: true },
];

function BookingDetailContent() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const sp = useSearchParams();
  const s = useStore();
  const p = s.projects.find((x) => x.id === id);
  const [hydrated, setHydrated] = useState(() => useStore.persist?.hasHydrated?.() ?? false);

  useEffect(() => {
    if (!useStore.persist) {
      setHydrated(true);
      return;
    }
    if (useStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  const [activeTab, setActiveTab] = useState<string>("event_details");
  const [editingHeader, setEditingHeader] = useState(false);
  const [numDraft, setNumDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [docModal, setDocModal] = useState<"quotation" | "invoice" | "brief" | null>(null);
  const [colorMode, setColorMode] = useState<"light" | "dark">("light");

  useEffect(() => {
    try {
      const m = (localStorage.getItem("studio_crm_color_mode") as "light" | "dark") || "light";
      setColorMode(m);
    } catch { }
    const onSync = () => {
      try {
        const m = (localStorage.getItem("studio_crm_color_mode") as "light" | "dark") || "light";
        setColorMode(m);
      } catch { }
    };
    window.addEventListener("studio_crm_mode_change", onSync);
    return () => window.removeEventListener("studio_crm_mode_change", onSync);
  }, []);

  const toggleColorMode = () => {
    const next = colorMode === "dark" ? "light" : "dark";
    setColorMode(next);
    try {
      localStorage.setItem("studio_crm_color_mode", next);
      document.documentElement.setAttribute("data-mode", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      window.dispatchEvent(new Event("studio_crm_mode_change"));
    } catch { }
  };

  useEffect(() => {
    const t = sp.get("tab");
    const step = sp.get("step");
    const doc = sp.get("doc");
    if (t) {
      const map: Record<string, string> = {
        money: "payments",
        shoots: "event_days",
        delivery: "post_production",
      };
      setActiveTab(map[t] ?? t);
    } else if (step) {
      const stepMap: Record<string, string> = {
        client: "event_details",
        shoot_date: "event_days",
        requirements: "event_days",
        allocate_team: "crew_scheduling",
        deliverables: "deliverables",
      };
      if (stepMap[step]) setActiveTab(stepMap[step]);
    }
    if (doc === "quotation" || doc === "invoice" || doc === "brief") {
      setDocModal(doc);
    }
  }, [sp]);

  if (!p) {
    if (!hydrated) {
      return (
        <div className="p-8 text-center text-sm text-muted">
          Loading booking…
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-4xl px-5 py-16 text-center">
        <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-10 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          <h2 className="text-xl font-bold text-[#1C0D06]">Booking Not Found</h2>
          <p className="mt-2 text-sm text-[#6E5340]">
            This booking does not exist or has been removed.
          </p>
          <Link href="/projects" className={`mt-5 ${CLOUDBOARD_BTN_PRIMARY}`}>
            <ArrowLeft className="h-4 w-4" /> Back to Bookings
          </Link>
        </div>
      </div>
    );
  }

  // Compute ordered tabs, hidden tabs, and skipped tabs
  const orderedIds: string[] = (() => {
    const base = p.workflowOrder && p.workflowOrder.length > 0
      ? [...p.workflowOrder]
      : DEFAULT_BOOKING_TABS.map((t) => t.id);
    DEFAULT_BOOKING_TABS.forEach((t) => {
      if (!base.includes(t.id)) base.push(t.id);
    });
    return base;
  })();

  const hiddenIds = new Set(p.hiddenTabs ?? []);
  const skippedIds = new Set(p.skippedTabs ?? []);

  const allOrderedTabs = orderedIds
    .map((tid) => DEFAULT_BOOKING_TABS.find((d) => d.id === tid))
    .filter((x): x is WorkflowTabDef => !!x);

  const visibleTabs = allOrderedTabs.filter((t) => !hiddenIds.has(t.id));
  const currentTabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : visibleTabs[0]?.id || "event_details";
  const currentIndex = visibleTabs.findIndex((t) => t.id === currentTabId);

  const moveTab = (tabId: string, dir: -1 | 1) => {
    const list = [...orderedIds];
    const idx = list.indexOf(tabId);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [removed] = list.splice(idx, 1);
    list.splice(targetIdx, 0, removed);
    s.patchProject(p.id, (proj) => {
      proj.workflowOrder = list;
    });
  };

  const toggleHideTab = (tabId: string) => {
    s.patchProject(p.id, (proj) => {
      const set = new Set(proj.hiddenTabs ?? []);
      if (set.has(tabId)) {
        set.delete(tabId);
      } else {
        if (visibleTabs.length <= 1) return; // keep at least 1 tab visible
        set.add(tabId);
      }
      proj.hiddenTabs = Array.from(set);
    });
    if (currentTabId === tabId) {
      const next = visibleTabs.find((t) => t.id !== tabId);
      if (next) setActiveTab(next.id);
    }
  };

  const toggleSkipTab = (tabId: string, jumpNext = false) => {
    const wasSkipped = skippedIds.has(tabId);
    s.patchProject(p.id, (proj) => {
      const set = new Set(proj.skippedTabs ?? []);
      if (set.has(tabId)) set.delete(tabId);
      else set.add(tabId);
      proj.skippedTabs = Array.from(set);
    });
    if (!wasSkipped && jumpNext && currentIndex < visibleTabs.length - 1) {
      setActiveTab(visibleTabs[currentIndex + 1].id);
    }
  };

  const resetWorkflow = () => {
    s.patchProject(p.id, (proj) => {
      proj.workflowOrder = DEFAULT_BOOKING_TABS.map((t) => t.id);
      proj.hiddenTabs = [];
      proj.skippedTabs = [];
    });
  };

  const handleSaveBooking = () => {
    setSavedFlash(true);
    toast(`Booking ${p.number} saved!`);
    setTimeout(() => setSavedFlash(false), 2000);
  };

  const handleOpenProjectQuotationPdf = () => {
    const linkedProp = s.proposals.find((pr) => pr.projectId === p.id || pr.id === p.proposalId);
    const v2 = linkedProp?.builder?.v2;
    const extrasList = [
      ...(v2?.extras ?? []),
      ...p.changes.map((c) => ({ label: c.desc, amount: c.delta })),
    ];
    const extrasTotal = extrasList.reduce((sum, x) => sum + (x.amount || 0), 0);
    const delivSum = p.deliverables.reduce((sum, d) => sum + (d.price || 0) * (d.units || 1), 0);
    const baseBudget = p.budget || delivSum;
    const subtotal = baseBudget + extrasTotal;
    const gstRate = linkedProp?.gstPct ?? s.business.gstPct ?? 0;
    const gstAmt = gstRate > 0 ? Math.round((subtotal * gstRate) / 100) : 0;
    const netPrice = subtotal + gstAmt;
    const terms =
      v2?.terms && v2.terms.length > 0 ? v2.terms : getDefaultStudioTerms();

    openQuotationPdf({
      number: linkedProp?.number || p.number,
      date: TODAY,
      brand: s.brand,
      business: s.business,
      clientName: p.clientName || "Client",
      clientPhone: p.clientPhone,
      clientEmail: p.clientEmail,
      occasion: p.occasion || p.title || "Event",
      address: p.address,
      events: p.events,
      roleNameOf: (roleId, custom) =>
        custom || s.crewRoles.find((r) => r.id === roleId)?.name || "Crew",
      deliverables: p.deliverables,
      extras: extrasList,
      calcPrice: baseBudget,
      bufferAmt: 0,
      discount: linkedProp?.discount || 0,
      subtotal,
      gstAmt,
      gstRate,
      netPrice,
      advanceAmt: p.advance?.amount ?? linkedProp?.advance?.amount ?? 0,
      milestones: linkedProp?.builder?.ms ?? s.business.milestones ?? [],
      terms,
    });
  };

  const startHeaderEdit = () => {
    setNumDraft(p.number);
    setTitleDraft(p.title || p.occasion || "Untitled event");
    setEditingHeader(true);
  };

  const saveHeaderEdit = () => {
    s.patchProject(p.id, (proj) => {
      if (numDraft.trim()) proj.number = numDraft.trim();
      proj.title = titleDraft.trim() || "Untitled event";
    });
    setEditingHeader(false);
  };

  const statusDropdownValue = (() => {
    if (p.stage === "cancelled") return "cancelled";
    if (p.state === "completed" || p.stage === "closed" || p.stage === "delivered") return "completed";
    if (p.stage === "post") return "post";
    if (p.stage === "in_progress") return "in_progress";
    return "active";
  })();

  const handleStatusChange = (val: string) => {
    s.patchProject(p.id, (proj) => {
      if (val === "cancelled") {
        proj.stage = "cancelled";
      } else if (val === "completed") {
        proj.state = "completed";
        proj.stage = "delivered";
      } else if (val === "post") {
        proj.state = "active";
        proj.stage = "post" as ProjectStage;
      } else if (val === "in_progress") {
        proj.state = "active";
        proj.stage = "in_progress";
      } else {
        proj.state = "active";
        proj.stage = "booked";
      }
    });
  };

  return (
    <div className="pb-12 text-[var(--ink)]">
      <CloudboardProjectHeader
        backHref="/projects"
        backLabel="Projects"
        title={`Booking ${p.number}`}
        subtitle={
          p.title ||
          (p.clientName
            ? `${p.clientName} · ${p.occasion || "Wedding"}`
            : "Untitled event")
        }
        breadcrumbLabel={p.number}
        actions={
          <>
            <button
              type="button"
              onClick={startHeaderEdit}
              className={CLOUDBOARD_BTN_SECONDARY}
              title="Edit Booking Title & Number"
            >
              <Pencil className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Rename</span>
            </button>

            <button
              type="button"
              onClick={toggleColorMode}
              className={CLOUDBOARD_BTN_SECONDARY}
              title="Toggle Light / Dark Theme"
            >
              {colorMode === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-violet-600" />
                  <span>Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDocModal("quotation")}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <FileText className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Quotation</span>
            </button>

            <button
              type="button"
              onClick={() => setDocModal("invoice")}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <Receipt className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Invoice</span>
            </button>

            <button
              type="button"
              onClick={() => setDocModal("brief")}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <ClipboardList className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Event Brief</span>
            </button>

            <select
              value={statusDropdownValue}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="omni-pill h-9 rounded-full px-3.5 text-xs font-bold text-[var(--ink)] outline-none focus:border-violet-500"
            >
              <option value="active">Active</option>
              <option value="in_progress">In Progress</option>
              <option value="post">Post Production</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <button
              type="button"
              onClick={() => setCustomizeOpen((v) => !v)}
              className={
                customizeOpen
                  ? "omni-btn-dark inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold"
                  : CLOUDBOARD_BTN_SECONDARY
              }
              title="Reorder, Skip, or Hide Workflow Sections"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Edit Flow</span>
            </button>

            <button
              type="button"
              onClick={handleSaveBooking}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              {savedFlash ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Saved
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" /> Save
                </>
              )}
            </button>
          </>
        }
      />

      <div className="mx-auto max-w-[1320px] space-y-6 px-5 pt-6 sm:px-8">
        {/* Optional Inline Booking Title/Number Editor */}
        {editingHeader && (
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-4">
            <input
              value={numDraft}
              onChange={(e) => setNumDraft(e.target.value)}
              placeholder="BKG-2026-0001"
              className="h-10 w-48 rounded-xl border border-[#E7D6C1] bg-white px-3 text-sm font-extrabold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
            />
            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="Event subtitle (e.g. Untitled event)"
              className="h-10 min-w-[220px] flex-1 rounded-xl border border-[#E7D6C1] bg-white px-3 text-xs font-medium text-[#1C0D06] outline-none focus:border-[#C48A5A]"
            />
            <button
              type="button"
              onClick={saveHeaderEdit}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingHeader(false)}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              Cancel
            </button>
          </div>
        )}

        {/* CUSTOMIZE WORKFLOW DRAWER */}
        {customizeOpen && (
          <div className="rounded-[24px] border border-[#E7D6C1] bg-[#FAF6F0] p-5 shadow-md">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-[14px] font-extrabold text-[#1C0D06]">
                  <ArrowLeftRight className="h-4 w-4 text-[#C48A5A]" />
                  Customize Booking Workflow Order, Skip &amp; Optional Sections
                </h3>
                <p className="text-[12px] text-[#6E5340]">
                  Move any section forward/backward (← / →), mark sections as
                  Skipped, or Hide/Show optional sections like Expense &amp;
                  Analytics.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetWorkflow}
                  className={CLOUDBOARD_BTN_SECONDARY}
                >
                  <RotateCcw className="h-3 w-3" /> Reset Default Order
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(false)}
                  className={CLOUDBOARD_BTN_PRIMARY}
                >
                  Done
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {allOrderedTabs.map((tab, idx) => {
                const isHidden = hiddenIds.has(tab.id);
                const isSkipped = skippedIds.has(tab.id);
                return (
                  <div
                    key={tab.id}
                    className={`flex flex-col justify-between rounded-2xl border p-3 transition ${isHidden
                      ? "border-dashed border-[#E7D6C1] bg-white/50 opacity-60"
                      : isSkipped
                        ? "border-amber-200 bg-amber-50/40"
                        : "border-[#E7D6C1] bg-white"
                      }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div>
                        <span className="text-[10.5px] font-bold uppercase text-[#C48A5A]">
                          Step {idx + 1} {tab.optional ? "· Optional" : ""}
                        </span>
                        <div className="text-[12.5px] font-bold text-[#1C0D06]">
                          {tab.label}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-1 border-t border-[#E7D6C1] pt-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTab(tab.id, -1)}
                          className="rounded-lg border border-[#E7D6C1] bg-white p-1 text-[#4A3326] hover:bg-[#E7D6C1] hover:text-[#1C0D06] disabled:opacity-30"
                          title="Move Left (Earlier)"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === allOrderedTabs.length - 1}
                          onClick={() => moveTab(tab.id, 1)}
                          className="rounded-lg border border-[#E7D6C1] bg-white p-1 text-[#4A3326] hover:bg-[#E7D6C1] hover:text-[#1C0D06] disabled:opacity-30"
                          title="Move Right (Later)"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleSkipTab(tab.id)}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-bold ${isSkipped
                            ? "bg-amber-500 text-white"
                            : "border border-[#E7D6C1] bg-white text-[#6E5340] hover:bg-amber-50"
                            }`}
                          title="Skip or unskip this section"
                        >
                          {isSkipped ? "Skipped" : "Skip"}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleHideTab(tab.id)}
                          className={`rounded-lg p-1 ${isHidden
                            ? "bg-[#1C0D06] text-white"
                            : "border border-[#E7D6C1] bg-white text-[#6E5340] hover:bg-[#E7D6C1]"
                            }`}
                          title={isHidden ? "Show Tab" : "Hide Tab"}
                        >
                          {isHidden ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* OMNI WORKFLOW PILL TRAY */}
        <div className="no-scrollbar overflow-x-auto">
          <div className="omni-card inline-flex min-w-max items-center gap-1 rounded-full p-1.5">
            {visibleTabs.map((tab) => {
              const isActive = tab.id === currentTabId;
              const isSkipped = skippedIds.has(tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition-all ${isActive
                    ? "bg-[#111318] text-white shadow-[0_6px_18px_-6px_rgba(17,19,24,0.45)]"
                    : isSkipped
                      ? "text-[var(--muted)] line-through hover:text-[var(--ink)]"
                      : "text-[var(--muted)] hover:bg-white/60 hover:text-[var(--ink)]"
                    }`}
                >
                  {isActive && (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                  <span>{tab.label}</span>
                  {isSkipped && (
                    <span className="omni-tag-amber rounded-full px-2 py-0.5 text-[10px] font-bold no-underline">
                      Skipped
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ACTIVE TAB CONTENT */}
        <div>
          {currentTabId === "event_details" && <EventDetailsTab p={p} />}
          {currentTabId === "event_days" && <EventDaysTab p={p} />}
          {currentTabId === "deliverables" && <DeliverablesTab project={p} />}
          {currentTabId === "payments" && <PaymentsTab project={p} />}
          {currentTabId === "client_notes" && <ClientNotesTab project={p} />}
          {currentTabId === "crew_scheduling" && <CrewSchedulingTab project={p} />}
          {currentTabId === "data_handover" && <DataHandoverTab project={p} />}
          {currentTabId === "post_production" && <PostProductionTab project={p} />}
          {currentTabId === "expense" && (
            <ExpenseTab project={p} onHideTab={() => toggleHideTab("expense")} />
          )}
          {currentTabId === "analytics" && (
            <AnalyticsTab project={p} onHideTab={() => toggleHideTab("analytics")} />
          )}
        </div>

        {/* BOTTOM WORKFLOW NAVIGATION & QUICK REORDER BAR */}
        <div className="omni-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-6 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIndex <= 0}
              onClick={() =>
                currentIndex > 0 && setActiveTab(visibleTabs[currentIndex - 1].id)
              }
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <ChevronLeft className="h-4 w-4" /> Previous Section
            </button>

            <button
              type="button"
              onClick={() => toggleSkipTab(currentTabId, true)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition ${skippedIds.has(currentTabId)
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "omni-btn-ghost"
                }`}
            >
              <SkipForward className="h-3.5 w-3.5" />
              {skippedIds.has(currentTabId) ? "Unskip Section" : "Skip Section"}
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className="font-medium">Move this section:</span>
            <button
              type="button"
              onClick={() => moveTab(currentTabId, -1)}
              className="omni-pill rounded-full px-3 py-1 font-semibold text-[var(--ink)] transition hover:border-violet-400"
            >
              ← Move Back
            </button>
            <button
              type="button"
              onClick={() => moveTab(currentTabId, 1)}
              className="omni-pill rounded-full px-3 py-1 font-semibold text-[var(--ink)] transition hover:border-violet-400"
            >
              Move Forward →
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIndex >= visibleTabs.length - 1}
              onClick={() =>
                currentIndex < visibleTabs.length - 1 &&
                setActiveTab(visibleTabs[currentIndex + 1].id)
              }
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              Next Section <ChevronRight className="h-4 w-4" />
            </button>
            {currentTabId === "deliverables" && (
              <button
                type="button"
                onClick={handleOpenProjectQuotationPdf}
                className={CLOUDBOARD_BTN_PRIMARY}
              >
                <FileText className="h-4 w-4" />
                <span>Create Quotation</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* PRINTABLE DOCUMENT PREVIEW MODAL (Quotation / Invoice / Event Brief) */}
      {docModal && (
        <BookingDocumentModal
          project={p}
          kind={docModal}
          onOpenPdf={handleOpenProjectQuotationPdf}
          onClose={() => setDocModal(null)}
        />
      )}
    </div>
  );
}

function BookingDocumentModal({
  project: p,
  kind,
  onOpenPdf,
  onClose,
}: {
  project: Project;
  kind: "quotation" | "invoice" | "brief";
  onOpenPdf: () => void;
  onClose: () => void;
}) {
  const s = useStore();
  const extrasTotal = p.changes.reduce((sum, c) => sum + c.delta, 0);
  const grandTotal = (p.budget || 0) + extrasTotal;
  const payments = s.payments.filter((x) => x.projectId === p.id);
  const received = payments.reduce((sum, x) => sum + x.amount, 0);
  const pdfNotes = (p.clientNotes ?? []).filter((n) => n.includeInPdf);
  const linkedProp = s.proposals.find((pr) => pr.projectId === p.id || pr.id === p.proposalId);
  const terms =
    linkedProp?.builder?.v2?.terms && linkedProp.builder.v2.terms.length > 0
      ? linkedProp.builder.v2.terms
      : getDefaultStudioTerms();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center justify-between border-b border-[#E7D6C1] pb-4">
          <div>
            <span className="rounded-full bg-[#E7D6C1] px-3 py-1 text-[11px] font-bold uppercase text-[#1C0D06]">
              {kind === "quotation"
                ? "Booking Quotation"
                : kind === "invoice"
                  ? "Tax Invoice & Payment Summary"
                  : "Crew & Event Brief Sheet"}
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-[#1C0D06]">
              {s.brand.name} — {p.number}
            </h2>
            <p className="text-xs text-[#6E5340]">
              Client: {p.clientName} ({p.clientPhone}) · {p.occasion || "Event"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {kind === "quotation" && (
              <button
                type="button"
                onClick={onOpenPdf}
                className={CLOUDBOARD_BTN_PRIMARY}
              >
                <FileText className="h-3.5 w-3.5" /> Open PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className={kind === "quotation" ? CLOUDBOARD_BTN_SECONDARY : CLOUDBOARD_BTN_PRIMARY}
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#E7D6C1] p-2 text-[#6E5340] hover:bg-[#E7D6C1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Event Days */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Event Schedule &amp; Crew Coverage
          </h3>
          {p.events.map((ev, i) => (
            <div key={ev.id} className="rounded-2xl border border-slate-200 p-4 text-sm">
              <div className="flex justify-between font-bold text-slate-900">
                <span>{ev.name || `Day ${i + 1}`}</span>
                <span>{dShort(ev.date)}</span>
              </div>
              {ev.venue && <div className="text-xs text-slate-500">Venue: {ev.venue}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ev.slots.map((sl) => {
                  const role =
                    sl.customRole ||
                    s.crewRoles.find((r) => r.id === sl.roleId)?.name ||
                    "Crew";
                  const mem = s.members.find((m) => m.id === sl.memberId);
                  return (
                    <span
                      key={sl.id}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700"
                    >
                      {role}
                      {kind === "brief" && mem ? ` (${mem.name})` : ""}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Deliverables */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Deliverables ({p.deliverables.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {p.deliverables.map((d) => (
                <span
                  key={d.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  {d.name} ({d.units} {d.unitLabel})
                </span>
              ))}
            </div>
          </div>

          {/* Financials for Quotation & Invoice */}
          {kind !== "brief" && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Package Amount</span>
                <span className="font-bold text-slate-900">{rupee(p.budget || 0)}</span>
              </div>
              {p.changes.map((c) => (
                <div key={c.id} className="flex justify-between text-xs">
                  <span className="text-slate-600">+ Extra: {c.desc}</span>
                  <span className="font-semibold text-slate-800">{rupee(c.delta)}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                <span>Total Due</span>
                <span>{rupee(grandTotal)}</span>
              </div>
              {kind === "invoice" && (
                <>
                  <div className="flex justify-between text-[#6B4A3A] font-bold">
                    <span>Received Paid</span>
                    <span>{rupee(received)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-bold">
                    <span>Balance Pending</span>
                    <span>{rupee(Math.max(0, grandTotal - received))}</span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Terms & Conditions (shown in Quotation) */}
          {kind === "quotation" && terms.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                Terms &amp; Conditions
              </h3>
              <ol className="space-y-2 text-xs text-slate-700">
                {terms.map((t, idx) => (
                  <li key={`${t.title}-${idx}`} className="leading-relaxed">
                    {t.title && (
                      <span className="font-bold text-slate-900">
                        {idx + 1}. {t.title}:{" "}
                      </span>
                    )}
                    <span>{t.content}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Client Requests & Internal Notes included in PDF */}
          {pdfNotes.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Client Requests &amp; Event Brief Notes (Included in PDF)
              </h3>
              <div className="space-y-2">
                {pdfNotes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-bold uppercase text-[#1C0D06]">
                      [{n.kind === "request" ? "Client Request" : "Team Note"} · {n.category}]
                    </span>{" "}
                    <span className="font-medium text-[#1C0D06]">{n.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function BookingDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-muted">
          Loading booking…
        </div>
      }
    >
      <BookingDetailContent />
    </Suspense>
  );
}
