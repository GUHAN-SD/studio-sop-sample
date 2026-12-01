"use client";
import * as React from "react";
import Link from "next/link";
import {
  Lock,
  Printer,
  Truck,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
} from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { cn, dShort, rupee } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui";
import {
  PostProductionNav,
  CloudboardPostHeader,
  PostSculptedFolderCard,
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/post-production-nav";

type PrintTab = "all" | "ready" | "orders";

/** Ch 13 — every project waiting to print and every print order in one list. Actions stay on the project (Delivery tab). */
export default function PrintingPage() {
  const s = useStore();
  const [tab, setTab] = React.useState<PrintTab>("all");

  const projects = s.projects.filter((p) => p.state !== "archived");
  const waiting = projects.filter((p) => p.stage === "ready_for_print");
  const unlockedCount = waiting.filter((p) => {
    const m = projectMoney(s, p);
    return !!p.finalPay?.confirmedAt && m.remaining <= 0;
  }).length;
  const orders = s.printOrders.filter((o) =>
    projects.some((p) => p.id === o.projectId)
  );
  const passedCount = orders.filter((o) => o.quality === "passed").length;
  const name = (id: string) =>
    projects.find((p) => p.id === id)?.clientName ?? "";
  const allMemberNames = s.members.map((m) => m.name);

  return (
    <div className="pb-10 text-[var(--ink)]">
      <CloudboardPostHeader
        title="Printing"
        subtitle="Albums and frames unlock after final balance confirmation"
        breadcrumbLabel="Printing"
        breadcrumbCount={waiting.length + orders.length}
        icon={<Printer size={15} />}
        actions={
          <Link href="/projects" className={CLOUDBOARD_BTN_PRIMARY}>
            <Printer size={14} />
            <span>Open Project Delivery Tab</span>
          </Link>
        }
      />

      <div className="space-y-6 px-5 pt-5 sm:px-8">
        <PostProductionNav />

        {/* Omni Print Unlock Steps Strip */}
        <div className="omni-card flex flex-wrap items-center gap-2 rounded-[22px] px-4 py-3 text-xs font-medium text-[var(--muted)]">
          <span className="rounded-full bg-[#111318] px-3 py-1 font-bold text-white">
            Print Steps
          </span>
          <span className="text-[var(--ink)]">1. All deliverables approved</span>
          <ChevronRight size={13} className="text-[var(--muted)]" />
          <span className="text-[var(--ink)]">2. Confirm final payment</span>
          <ChevronRight size={13} className="text-[var(--muted)]" />
          <span className="font-bold text-violet-600 dark:text-violet-400">
            3. Send to print unlocks
          </span>
          <ChevronRight size={13} className="text-[var(--muted)]" />
          <span className="text-[var(--ink)]">4. Track vendor &amp; quality</span>
        </div>

        {/* 4 Sculpted 3D Studio Printing Folders */}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <PostSculptedFolderCard
            featured={tab === "all" || tab === "ready"}
            title="Ready for print"
            metric={waiting.length}
            sub="Approved by client · waiting for payment"
            avatars={allMemberNames.slice(0, 3)}
            extraCount={waiting.length}
            onClick={() => setTab(tab === "ready" ? "all" : "ready")}
          />

          <PostSculptedFolderCard
            title="Print unlocked"
            metric={unlockedCount}
            sub="Final balance ₹0 · ready to send vendor"
            avatars={allMemberNames.slice(0, 3)}
            extraCount={unlockedCount}
            onClick={() => setTab("ready")}
          />

          <PostSculptedFolderCard
            featured={tab === "orders"}
            title="Print orders"
            metric={orders.length}
            sub="Albums, frames & vendor dispatches"
            avatars={allMemberNames.slice(0, 3)}
            extraCount={orders.length}
            onClick={() => setTab(tab === "orders" ? "all" : "orders")}
          />

          <PostSculptedFolderCard
            title="Quality check passed"
            metric={passedCount}
            sub="Verified & ready for client delivery"
            avatars={allMemberNames.slice(0, 3)}
            extraCount={passedCount}
            onClick={() => setTab("orders")}
          />
        </div>

        {/* Cloudboard Pill Tabs + Ready for Print + Print Orders Table */}
        <section className="space-y-5">
          <CloudboardPillTabs<PrintTab>
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "all",
                label: "All Print Queue",
                count: waiting.length + orders.length,
              },
              {
                value: "ready",
                label: "Ready for print",
                count: waiting.length,
              },
              {
                value: "orders",
                label: "Print orders",
                count: orders.length,
              },
            ]}
          />

          {(tab === "all" || tab === "ready") && (
            <div className="omni-card rounded-[24px] p-5">
              <div className="mb-4 flex items-center gap-3">
                <span className="omni-tag-violet flex h-10 w-10 items-center justify-center rounded-xl">
                  <Lock size={18} />
                </span>
                <div>
                  <h3 className="text-[15.5px] font-bold text-[var(--ink)]">
                    Ready for print ({waiting.length})
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    Approved by client — waiting for final payment
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {waiting.length === 0 && (
                  <EmptyState
                    icon={<Printer size={22} />}
                    title="Nothing waiting"
                    text="Projects appear here once every deliverable is approved."
                  />
                )}
                {waiting.map((p, idx) => {
                  const m = projectMoney(s, p);
                  const ok = !!p.finalPay?.confirmedAt && m.remaining <= 0;
                  return (
                    <Link
                      key={p.id}
                      href={`/projects/${p.id}?tab=delivery`}
                      className="omni-well flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-4 py-3 text-sm transition hover:border-violet-400/50"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white",
                            idx % 2 === 0 ? "bg-[#111318]" : "bg-violet-600"
                          )}
                        >
                          {(p.clientName || "C").charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <div className="font-bold text-[var(--ink)]">
                            {p.clientName}
                          </div>
                          <div className="text-xs text-[var(--muted)]">
                            {p.number} · Open Delivery tab
                          </div>
                        </div>
                      </div>
                      <span className="flex items-center gap-2">
                        {ok ? (
                          <Badge tone="ok">
                            Payment confirmed · print unlocked
                          </Badge>
                        ) : (
                          <Badge tone="warn">
                            Balance {rupee(m.remaining)} · print locked
                          </Badge>
                        )}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {(tab === "all" || tab === "orders") && (
            <div className="omni-card overflow-hidden rounded-[24px]">
              <div className="flex items-center gap-3 border-b border-[var(--line)] px-5 py-4">
                <span className="omni-tag-mint flex h-10 w-10 items-center justify-center rounded-xl">
                  <Truck size={18} />
                </span>
                <div>
                  <h3 className="text-[15.5px] font-bold text-[var(--ink)]">
                    Print orders ({orders.length})
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    Vendor, items, dates, cost &amp; quality check
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-white/40 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--muted)] dark:bg-white/5">
                      <th className="py-3.5 pl-5 pr-4">Client</th>
                      <th className="py-3.5 pr-4">Vendor</th>
                      <th className="py-3.5 pr-4">Items</th>
                      <th className="py-3.5 pr-4">Sent</th>
                      <th className="py-3.5 pr-4">Expected</th>
                      <th className="py-3.5 pr-4">Received</th>
                      <th className="py-3.5 pr-4">Vendor Cost</th>
                      <th className="py-3.5 pr-5">Quality</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {orders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-10 text-center text-xs font-medium text-[var(--muted)]"
                        >
                          No print orders yet.
                        </td>
                      </tr>
                    ) : (
                      orders.map((o, idx) => (
                        <tr
                          key={o.id}
                          className="group transition hover:bg-white/50 dark:hover:bg-white/5"
                        >
                          <td className="py-3.5 pl-5 pr-4">
                            <Link
                              href={`/projects/${o.projectId}?tab=delivery`}
                              className="inline-flex items-center gap-2.5 font-bold text-[var(--ink)] hover:text-violet-600 dark:hover:text-violet-400"
                            >
                              <span
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white",
                                  idx % 2 === 0 ? "bg-[#111318]" : "bg-violet-600"
                                )}
                              >
                                {(name(o.projectId) || "C")
                                  .charAt(0)
                                  .toUpperCase()}
                              </span>
                              <span>{name(o.projectId)}</span>
                              <ExternalLink
                                size={12}
                                className="text-[var(--muted)]"
                              />
                            </Link>
                          </td>
                          <td className="py-3.5 pr-4 font-medium text-[var(--ink)]">
                            {o.vendor || "—"}
                          </td>
                          <td className="py-3.5 pr-4 text-[var(--muted)]">
                            {o.items.map((i) => i.name).join(", ") || "—"}
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs text-[var(--muted)]">
                            {o.sentDate ? (
                              dShort(o.sentDate)
                            ) : (
                              <Badge tone="neutral">Not sent</Badge>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs text-[var(--muted)]">
                            {o.expectedDate ? dShort(o.expectedDate) : "—"}
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs text-[var(--muted)]">
                            {o.receivedDate ? dShort(o.receivedDate) : "—"}
                          </td>
                          <td className="py-3.5 pr-4 font-mono text-xs font-bold text-[var(--ink)] tabular">
                            {o.vendorCost ? rupee(o.vendorCost) : "—"}
                          </td>
                          <td className="py-3.5 pr-5">
                            {o.quality === "passed" ? (
                              <Badge tone="ok">
                                <CheckCircle2 size={11} /> Passed
                              </Badge>
                            ) : o.quality === "failed" ? (
                              <Badge tone="bad">Failed</Badge>
                            ) : (
                              <Badge tone="neutral">Pending</Badge>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
