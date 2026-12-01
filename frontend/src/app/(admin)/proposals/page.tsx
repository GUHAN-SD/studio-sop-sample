"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  FileText,
  Download,
  MessageCircle,
  Share2,
  Pencil,
  Eye,
  CalendarCheck,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  CalendarDays,
  MoreHorizontal,
  Clock,
  BarChart3,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { price } from "@/lib/pricing";
import { downloadQuotationPdf, openQuotationPdf } from "@/lib/quotation-pdf";
import { TODAY, addDays, cn, rupee, rupeeShort, waLink } from "@/lib/format";
import {
  Button,
  EmptyState,
  Menu,
  MenuDivider,
  MenuItem,
  Modal,
  toast,
} from "@/components/ui";
import {
  CloudboardLeadsHeader,
  CloudboardFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";
import { OmniPrismMark } from "@/components/omni-icons";

type Mode = "fy" | "cal" | "custom";
type SortKey =
  | "number"
  | "client"
  | "event"
  | "date"
  | "amount"
  | "status"
  | "created";
type StatusF = "all" | "awaiting" | "booked";

export default function QuotationsPage() {
  const s = useStore();
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [st, setSt] = React.useState<StatusF>("all");
  const [mode, setMode] = React.useState<Mode>("fy");
  const nowY = Number(TODAY.slice(0, 4));
  const nowM = Number(TODAY.slice(5, 7));
  const curFy = nowM >= 4 ? nowY : nowY - 1;
  const [year, setYear] = React.useState(curFy);
  const [from, setFrom] = React.useState(`${curFy}-04-01`);
  const [to, setTo] = React.useState(TODAY);
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "created",
    dir: -1,
  });
  const [del, setDel] = React.useState<string | null>(null);

  const link = (token: string) =>
    `${typeof window !== "undefined" ? window.location.origin : ""}/p/${token}`;
  const range =
    mode === "fy"
      ? {
          a: `${year}-04-01`,
          b: `${year + 1}-03-31`,
          label: `FY ${year}-${String(year + 1).slice(2)}`,
        }
      : mode === "cal"
      ? { a: `${year}-01-01`, b: `${year}-12-31`, label: `${year}` }
      : { a: from, b: to, label: "Custom range" };
  const isCurrent = mode === "custom" || year === (mode === "fy" ? curFy : nowY);
  const amount = (p: (typeof s.proposals)[number]) => price(p).grandTotal;

  const isProposalBooked = (p: (typeof s.proposals)[number]) => {
    if (p.status === "booked") return true;
    if (p.leadId) {
      const l = s.leads.find((x) => x.id === p.leadId);
      if (
        l &&
        (l.detailStatus === "Booking Confirmed" ||
          l.detailStatus === "Completed" ||
          l.funnel?.status === "booked" ||
          l.funnel?.status === "complete")
      ) {
        return true;
      }
    }
    return false;
  };

  const inPeriod = s.proposals.filter((p) => {
    const d = p.createdAt.slice(0, 10);
    return d >= range.a && d <= range.b;
  });
  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const list = inPeriod
    .filter((p) => {
      const isBkd = isProposalBooked(p);
      if (st === "booked") return isBkd;
      if (st === "awaiting") return !isBkd;
      return true;
    })
    .filter(
      (p) =>
        !needle ||
        p.clientName.toLowerCase().includes(needle) ||
        p.number.toLowerCase().includes(needle) ||
        p.events.some((e) => e.name.toLowerCase().includes(needle)) ||
        (!!digits &&
          (p.clientPhone ?? "").replace(/\D/g, "").includes(digits))
    )
    .sort((a, b) => {
      const v = (p: typeof a): string | number =>
        sort.key === "number"
          ? p.number
          : sort.key === "client"
          ? p.clientName.toLowerCase()
          : sort.key === "event"
          ? (p.events[0]?.name ?? "").toLowerCase()
          : sort.key === "date"
          ? (p.events[0]?.date ?? "")
          : sort.key === "status"
          ? isProposalBooked(p)
            ? "booked"
            : "awaiting"
          : sort.key === "amount"
          ? amount(p)
          : p.createdAt;
      const x = v(a),
        y = v(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });

  const quoted = inPeriod.reduce((a, p) => a + amount(p), 0);
  const booked = inPeriod.filter((p) => isProposalBooked(p));
  const awaitingList = inPeriod.filter((p) => !isProposalBooked(p));
  const won = booked.reduce((a, p) => a + amount(p), 0);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const shift = (n: number) => setYear((y) => y + n);
  const dmy = (iso: string) =>
    `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

  const Sort = ({
    k,
    children,
    className,
  }: {
    k: SortKey;
    children: React.ReactNode;
    className?: string;
  }) => (
    <th className={cn("px-4 py-3.5", className)}>
      <button
        type="button"
        onClick={() =>
          setSort((x) =>
            x.key === k
              ? { key: k, dir: (x.dir * -1) as 1 | -1 }
              : { key: k, dir: k === "created" || k === "amount" ? -1 : 1 }
          )
        }
        className="inline-flex items-center gap-1 uppercase tracking-[0.08em] text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
      >
        {children}
        {sort.key === k ? (
          sort.dir === 1 ? (
            <ChevronUp size={13} />
          ) : (
            <ChevronDown size={13} />
          )
        ) : (
          <ChevronsUpDown size={13} className="opacity-50" />
        )}
      </button>
    </th>
  );

  const delTarget = s.proposals.find((p) => p.id === del);

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardLeadsHeader
        title="Report"
        subtitle="Every quotation you've built across all leads."
        breadcrumbLabel="Report"
        backHref="/lead-list"
        icon={<BarChart3 size={18} />}
        actions={
          <Link href="/projects/new" className={CLOUDBOARD_BTN_PRIMARY}>
            <Plus size={15} />
            <span>New Quotation</span>
          </Link>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1.5">
          <Link
            href="/sales-reports"
            className="flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold text-[var(--omni-muted)] transition-all hover:bg-white/70 hover:text-[var(--omni-ink)]"
          >
            <BarChart3 size={14} />
            <span>Lead Reports</span>
          </Link>
          <Link
            href="/proposals"
            className="omni-btn-dark flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition-all"
          >
            <FileText size={14} />
            <span>Quotations</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[10.5px] font-bold text-white tabular">
              {s.proposals.length}
            </span>
          </Link>
        </div>

        <div className="omni-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {mode !== "custom" ? (
              <>
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => shift(-1)}
                  className="omni-pill flex h-9 w-9 items-center justify-center rounded-full text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="min-w-[116px] text-center text-[16px] font-semibold tracking-tight text-[var(--omni-ink)]">
                  {range.label}
                </div>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => shift(1)}
                  className="omni-pill flex h-9 w-9 items-center justify-center rounded-full text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => setYear(mode === "fy" ? curFy : nowY)}
                  className={CLOUDBOARD_BTN_SECONDARY}
                >
                  Current
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="h-9 rounded-full border px-3.5 text-xs font-semibold outline-none"
                />
                <span className="text-xs font-medium text-[var(--omni-muted)]">to</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="h-9 rounded-full border px-3.5 text-xs font-semibold outline-none"
                />
              </div>
            )}
          </div>

          <CloudboardPillTabs<Mode>
            value={mode}
            onChange={setMode}
            tabs={[
              { value: "fy", label: "Financial Year" },
              { value: "cal", label: "Calendar Year" },
              { value: "custom", label: "Custom" },
            ]}
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <CloudboardFolderCard
            featured={st === "all"}
            title="Total Quotations"
            metric={inPeriod.length}
            sub={`Created in ${range.label}`}
            avatars={inPeriod.map((p) => p.clientName)}
            onClick={() => setSt("all")}
          />
          <CloudboardFolderCard
            featured={st === "awaiting"}
            title="Quoted Value"
            metric={rupeeShort(quoted)}
            sub={`Avg ${rupee(inPeriod.length ? quoted / inPeriod.length : 0)} · ${
              awaitingList.length
            } awaiting`}
            avatars={awaitingList.map((p) => p.clientName)}
            onClick={() => setSt(st === "awaiting" ? "all" : "awaiting")}
          />
          <CloudboardFolderCard
            featured={st === "booked"}
            title="Converted to Booking"
            metric={booked.length}
            sub={`${pct(booked.length, inPeriod.length)}% conversion rate`}
            avatars={booked.map((p) => p.clientName)}
            onClick={() => setSt(st === "booked" ? "all" : "booked")}
          />
          <CloudboardFolderCard
            title="Won Value"
            metric={rupeeShort(won)}
            sub={`${pct(won, quoted)}% of quoted value`}
            avatars={booked.map((p) => p.clientName)}
            href="/projects"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <CloudboardPillTabs<StatusF>
            value={st}
            onChange={setSt}
            tabs={[
              {
                value: "all",
                label: "All Quotations",
                icon: <FileText size={14} />,
                count: inPeriod.length,
              },
              {
                value: "awaiting",
                label: "Awaiting client",
                icon: <Clock size={14} />,
                count: awaitingList.length,
              },
              {
                value: "booked",
                label: "Booked",
                icon: <CalendarCheck size={14} />,
                count: booked.length,
              },
            ]}
          />

          <div className="relative min-w-[260px] flex-1 sm:max-w-md">
            <Search
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by quotation #, client or event…"
              className="h-[42px] w-full rounded-full border pl-10 pr-4 text-[13px] font-medium outline-none transition"
            />
          </div>
        </div>

        <div className="omni-card overflow-hidden rounded-[24px]">
          {list.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} />}
              title={
                inPeriod.length
                  ? "No quotation matches"
                  : "No quotations in this period"
              }
              text={
                inPeriod.length
                  ? "Try another status or search."
                  : "Click New Quotation, or change the period above."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--omni-line)] bg-white/45 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    <Sort k="number" className="pl-5">
                      Quotation #
                    </Sort>
                    <Sort k="client">Client</Sort>
                    <Sort k="event">Event</Sort>
                    <Sort k="date">Date</Sort>
                    <Sort k="amount">Amount</Sort>
                    <Sort k="status">Status</Sort>
                    <Sort k="created">Created</Sort>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--omni-line)]">
                  {list.map((p, idx) => {
                    const evDate = p.events[0]?.date || "";
                    const isBkd = isProposalBooked(p);
                    const handleStatusChange = (
                      nextVal: "awaiting" | "booked"
                    ) => {
                      if (nextVal === "booked") {
                        const r = s.bookProposal(p.id);
                        if (r.error) {
                          toast(r.error, "bad");
                        } else {
                          toast(`${p.number} moved to Booked`);
                        }
                      } else {
                        s.patch("proposals", p.id, { status: "sent" });
                        if (p.leadId) {
                          const l = s.leads.find((x) => x.id === p.leadId);
                          if (l) {
                            s.patch("leads", l.id, {
                              detailStatus: "Quoted",
                              status: "proposal",
                              funnel: {
                                ...l.funnel,
                                stage: "interested",
                                status: "asked_quote",
                              },
                            });
                          }
                        }
                        toast(`${p.number} moved to Awaiting client`);
                      }
                    };

                    const buildPdfPayload = () => {
                      const v2 = p.builder?.v2;
                      const proj = p.projectId
                        ? s.projects.find((x) => x.id === p.projectId)
                        : undefined;
                      const evsForPdf =
                        v2?.events && v2.events.length > 0
                          ? v2.events
                          : proj?.events && proj.events.length > 0
                          ? proj.events
                          : p.events.map((ev) => ({
                              id: ev.id,
                              name: ev.name,
                              date: ev.date || "",
                              venue: ev.venue,
                              dayType: "full" as const,
                              coverage: ev.crew.map((c) => ({
                                id: c.id,
                                roleId: c.roleId,
                                dayType: c.rateType === "single" ? ("half" as const) : ("full" as const),
                                qty: c.qty,
                                price: c.rate,
                              })),
                              slots: [],
                            }));
                      const prCalc = price(p);
                      return {
                        number: p.number,
                        date: p.createdAt.slice(0, 10) || TODAY,
                        validUntil: addDays(
                          p.createdAt.slice(0, 10) || TODAY,
                          p.expiryDays || 14
                        ),
                        brand: s.brand,
                        business: s.business,
                        clientName: p.clientName,
                        clientPhone: p.clientPhone,
                        clientEmail: p.clientEmail,
                        occasion: p.builder?.occasion || "Wedding",
                        address: p.builder?.address,
                        events: evsForPdf,
                        roleNameOf: (roleId?: string, custom?: string) =>
                          custom ||
                          s.crewRoles.find((r) => r.id === roleId)?.name ||
                          "Coverage",
                        deliverables: proj?.deliverables ?? [],
                        extras: v2?.extras ?? [],
                        calcPrice: p.builder?.basePrice ?? prCalc.clientTotal,
                        bufferAmt: 0,
                        discount: p.discount || 0,
                        subtotal: p.totalOverride ?? prCalc.clientTotal,
                        gstAmt: prCalc.gstAmount,
                        gstRate: p.gstPct || s.business.gstPct || 18,
                        netPrice: prCalc.grandTotal,
                        advanceAmt:
                          p.builder?.advanceAmt ?? p.advance?.amount ?? 0,
                        milestones: p.builder?.ms ?? [],
                        terms: v2?.terms ?? [],
                      };
                    };

                    const handleViewPdf = () => {
                      openQuotationPdf(buildPdfPayload());
                    };

                    const handleDownloadPdf = () => {
                      downloadQuotationPdf(buildPdfPayload());
                      toast(`Quotation ${p.number} PDF downloaded!`);
                    };

                    return (
                      <tr
                        key={p.id}
                        className="group cursor-pointer transition-colors hover:bg-white/60"
                        onClick={() =>
                          router.push(`/projects/new?proposalId=${p.id}`)
                        }
                      >
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFE7FA] px-3 py-1 font-mono text-xs font-semibold text-[#7C3AED]">
                            <FileText size={12} />
                            {p.number}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <CloudboardClientTile
                              name={p.clientName}
                              index={idx}
                            />
                            <span className="font-semibold text-[var(--omni-ink)] group-hover:text-[#8D1FE4]">
                              {p.clientName}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-[var(--omni-ink)]">
                          {p.events[0]?.name || "Event"}
                          {p.events.length > 1 ? (
                            <span className="ml-1.5 rounded-full bg-[#EFE7FA] px-2 py-0.5 text-[11px] font-semibold text-[#7C3AED]">
                              +{p.events.length - 1}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--omni-muted)]">
                            <CalendarDays
                              size={13}
                              className="text-[var(--omni-muted)]"
                            />
                            <span>{evDate ? dmy(evDate) : "—"}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[13.5px] font-semibold text-[var(--omni-ink)] tabular">
                          {rupee(amount(p))}
                        </td>
                        <td
                          className="px-4 py-3.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            value={isBkd ? "booked" : "awaiting"}
                            onChange={(e) =>
                              handleStatusChange(
                                e.target.value as "awaiting" | "booked"
                              )
                            }
                            className={cn(
                              "h-8 rounded-full border px-3 text-xs font-semibold outline-none transition",
                              isBkd
                                ? "border-[#16A34A]/25 text-[#0F766E]"
                                : "border-[#8D1FE4]/20 text-[var(--omni-ink)]"
                            )}
                          >
                            <option value="awaiting">Awaiting client</option>
                            <option value="booked">Booked</option>
                          </select>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-medium text-[var(--omni-muted)]">
                          {dmy(p.createdAt)}
                        </td>
                        <td
                          className="px-5 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Menu
                            align="right"
                            width={215}
                            trigger={(openMenu) => (
                              <button
                                type="button"
                                onClick={openMenu}
                                className="omni-pill inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
                                aria-label={`Actions for ${p.number}`}
                              >
                                <MoreHorizontal size={16} />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <MenuItem
                                  icon={<Eye size={14} />}
                                  onClick={() => {
                                    close();
                                    handleViewPdf();
                                  }}
                                >
                                  View Quotation
                                </MenuItem>

                                <MenuItem
                                  icon={<Pencil size={14} />}
                                  onClick={() => {
                                    close();
                                    router.push(
                                      `/projects/new?proposalId=${p.id}`
                                    );
                                  }}
                                >
                                  Edit Quotation
                                </MenuItem>

                                <MenuItem
                                  icon={
                                    <CalendarCheck
                                      size={14}
                                      className={
                                        isBkd
                                          ? "text-[#6B4A3A]"
                                          : "text-[#C48A5A]"
                                      }
                                    />
                                  }
                                  onClick={() => {
                                    close();
                                    handleStatusChange(
                                      isBkd ? "awaiting" : "booked"
                                    );
                                  }}
                                >
                                  {isBkd
                                    ? "Move to Awaiting client"
                                    : "Mark as Booked"}
                                </MenuItem>

                                <MenuItem
                                  icon={<Download size={14} />}
                                  onClick={() => {
                                    close();
                                    handleDownloadPdf();
                                  }}
                                >
                                  Download PDF
                                </MenuItem>

                                <MenuItem
                                  icon={
                                    <MessageCircle
                                      size={14}
                                      className="text-[#6B4A3A]"
                                    />
                                  }
                                  onClick={() => {
                                    close();
                                    s.sendProposal(p.id, "WhatsApp");
                                    window.open(
                                      waLink(
                                        p.clientPhone ?? "",
                                        `Hi ${p.clientName}, here is your quotation from ${s.brand.name}: ${link(
                                          p.token
                                        )}`
                                      ),
                                      "_blank"
                                    );
                                  }}
                                >
                                  Send on WhatsApp
                                </MenuItem>

                                <MenuItem
                                  icon={<Share2 size={14} />}
                                  onClick={() => {
                                    close();
                                    navigator.clipboard.writeText(link(p.token));
                                    toast("Quotation link copied");
                                  }}
                                >
                                  Copy Quotation Link
                                </MenuItem>

                                <MenuDivider />

                                <MenuItem
                                  icon={
                                    <Trash2 size={14} className="text-rose-600" />
                                  }
                                  onClick={() => {
                                    close();
                                    if (isBkd) {
                                      toast(
                                        "A booked quotation has a project, so it cannot be deleted here",
                                        "bad"
                                      );
                                    } else {
                                      setDel(p.id);
                                    }
                                  }}
                                >
                                  Delete Quotation
                                </MenuItem>
                              </>
                            )}
                          </Menu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={!!delTarget}
        onClose={() => setDel(null)}
        title="Delete quotation?"
        width={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDel(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (delTarget) {
                  s.remove("proposals", delTarget.id);
                  toast(`${delTarget.number} deleted`);
                }
                setDel(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {delTarget?.number} for {delTarget?.clientName} will be removed. This
          cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
