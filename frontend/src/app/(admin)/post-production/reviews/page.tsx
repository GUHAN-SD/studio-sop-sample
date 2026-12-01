"use client";
import * as React from "react";
import Link from "next/link";
import {
  Send,
  MessageSquareWarning,
  CheckCircle2,
  Hourglass,
  ExternalLink,
  MoreHorizontal,
  ChevronRight,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn, dShort, ago } from "@/lib/format";
import { roundsUsed } from "@/lib/post";
import type { Task } from "@/lib/types";
import { Badge, EmptyState } from "@/components/ui";
import { Instructions, TaskDetail } from "@/components/post/task-detail";
import {
  PostProductionNav,
  CloudboardPostHeader,
  PostAvatarCluster,
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/post-production-nav";

type ReviewFilter = "all" | "changes" | "waiting" | "approved";

/** Ch 12 — one place to see what is with the client, what they want changed, and what they approved. */
export default function ReviewsPage() {
  const s = useStore();
  const [open, setOpen] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<ReviewFilter>("all");

  const live = (t: Task) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    return !!p && p.state !== "archived";
  };
  const tasks = s.tasks.filter(live);
  const waiting = tasks.filter((t) => t.status === "ready" && t.sentToClientAt);
  const changes = tasks.filter((t) => t.status === "changes");
  const approved = tasks
    .filter((t) => t.status === "done" && t.approvedAt)
    .sort((a, b) => (b.approvedAt ?? "").localeCompare(a.approvedAt ?? ""))
    .slice(0, 12);
  const client = (t: Task) =>
    s.projects.find((p) => p.id === t.projectId)?.clientName ?? "";
  const free = s.business.freeRounds ?? 2;
  const allMemberNames = s.members.map((m) => m.name);

  const Row = ({ t, children }: { t: Task; children?: React.ReactNode }) => {
    const ed = s.members.find((m) => m.id === t.editorId);
    return (
      <div className="rounded-[20px] border border-[#E7D6C1] bg-[#FAF6F0] p-4 transition hover:border-[#E7D6C1] hover:bg-white">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setOpen(t.id)}
              className="text-left text-[14.5px] font-bold text-[#1C0D06] hover:text-[#C48A5A]"
            >
              {t.title}
            </button>
            <div className="mt-0.5 text-xs font-medium text-[#6E5340]">
              <Link
                href={`/projects/${t.projectId}`}
                className="font-semibold text-[#4A3326] hover:text-[#C48A5A]"
              >
                {client(t)}
              </Link>{" "}
              · version <b className="text-[#1C0D06]">v{t.version}</b>
              {ed ? ` · ${ed.name}` : ""}
              {roundsUsed(t) > 0
                ? ` · correction round ${roundsUsed(t)} of ${free} free`
                : ""}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {t.extraRound && (
              <Badge tone="bad">Beyond {free} free rounds</Badge>
            )}
            {t.reviewToken && (
              <a
                href={`/review/${t.reviewToken}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E7D6C1] bg-[#E7D6C1] px-3 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1]"
              >
                <ExternalLink size={12} />
                Client link
              </a>
            )}
          </div>
        </div>
        {children}
      </div>
    );
  };

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardPostHeader
        title="Reviews & corrections"
        subtitle="Finished work goes to the client, corrections come back, and it repeats until they click Approve"
        breadcrumbLabel="Reviews & corrections"
        breadcrumbCount={changes.length + waiting.length}
        icon={<MessageSquareWarning size={15} />}
        actions={
          <Link href="/post-production" className={CLOUDBOARD_BTN_PRIMARY}>
            <span>Open Editing Board</span>
          </Link>
        }
      />

      <div className="space-y-6 px-5 pt-5 sm:px-8">
        <PostProductionNav />

        {/* Studio Review Loop Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-medium text-[#4A3326]">
          <span className="rounded-full bg-[#1C0D06] px-2.5 py-0.5 font-bold text-white">
            How it works
          </span>
          <span>Editor finishes</span>
          <ChevronRight size={13} className="text-[#967963]" />
          <span>You approve on Editing board</span>
          <ChevronRight size={13} className="text-[#967963]" />
          <span>Client gets WhatsApp link</span>
          <ChevronRight size={13} className="text-[#967963]" />
          <span className="font-bold text-[#C48A5A]">
            Client approves or sends changes (typed / voice)
          </span>
          <ChevronRight size={13} className="text-[#967963]" />
          <span>Editor fixes &amp; sends new version</span>
        </div>

        {/* Cloudboard Pill Tabs + Corrections / Waiting / Approved */}
        <section className="space-y-5">
          <CloudboardPillTabs<ReviewFilter>
            value={filter}
            onChange={setFilter}
            tabs={[
              {
                value: "all",
                label: "All Reviews",
                count: changes.length + waiting.length + approved.length,
              },
              {
                value: "changes",
                label: "Client Asked for Changes",
                count: changes.length,
              },
              {
                value: "waiting",
                label: "Waiting for Client",
                count: waiting.length,
              },
              {
                value: "approved",
                label: "Recently Approved",
                count: approved.length,
              },
            ]}
          />

          {(filter === "all" || filter === "changes" || filter === "waiting") && (
            <div
              className={cn(
                "grid gap-5",
                filter === "all" ? "lg:grid-cols-2" : "grid-cols-1"
              )}
            >
              {(filter === "all" || filter === "changes") && (
                <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                      <MessageSquareWarning size={18} />
                    </span>
                    <div>
                      <h3 className="text-[15.5px] font-bold text-[#1C0D06]">
                        Client asked for changes ({changes.length})
                      </h3>
                      <p className="text-xs text-[#6E5340]">
                        The editor needs to fix these — instructions are listed
                        below
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {changes.length === 0 && (
                      <EmptyState
                        icon={<CheckCircle2 size={22} />}
                        title="No pending corrections"
                        text="When a client asks for changes, the instructions appear here."
                      />
                    )}
                    {changes.map((t) => (
                      <Row key={t.id} t={t}>
                        <div className="mt-3">
                          <Instructions task={t} />
                        </div>
                      </Row>
                    ))}
                  </div>
                </div>
              )}

              {(filter === "all" || filter === "waiting") && (
                <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
                      <Hourglass size={18} />
                    </span>
                    <div>
                      <h3 className="text-[15.5px] font-bold text-[#1C0D06]">
                        Waiting for the client ({waiting.length})
                      </h3>
                      <p className="text-xs text-[#6E5340]">
                        Sent for review — no answer yet
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {waiting.length === 0 && (
                      <EmptyState
                        icon={<Send size={22} />}
                        title="Nothing is with a client"
                        text="Approve a finished deliverable on the Editing board to send it."
                      />
                    )}
                    {waiting.map((t) => (
                      <Row key={t.id} t={t}>
                        <div className="mt-1.5 text-xs font-medium text-[#6E5340]">
                          Sent {ago(t.sentToClientAt!)}
                        </div>
                      </Row>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Crisp Cloudboard 5-Column Recently Approved Table */}
          {(filter === "all" || filter === "approved") && (
            <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
              <div className="flex items-center justify-between border-b border-[#E7D6C1] px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#6B4A3A]">
                    <CheckCircle2 size={17} />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-bold text-[#1C0D06]">
                      Recently approved ({approved.length})
                    </h3>
                    <p className="text-xs text-[#6E5340]">
                      Approval time and version are stored
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                      <th className="py-3.5 pl-5 pr-4">Deliverable / Client</th>
                      <th className="py-3.5 pr-4">Editor</th>
                      <th className="py-3.5 pr-4">Approved Date</th>
                      <th className="py-3.5 pr-4">Version</th>
                      <th className="py-3.5 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7D6C1]">
                    {approved.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-xs font-medium text-[#6E5340]"
                        >
                          Nothing approved yet.
                        </td>
                      </tr>
                    ) : (
                      approved.map((t, idx) => {
                        const ed = s.members.find((m) => m.id === t.editorId);
                        return (
                          <tr
                            key={t.id}
                            onClick={() => setOpen(t.id)}
                            className="group cursor-pointer transition hover:bg-[#FAF6F0]"
                          >
                            <td className="py-3.5 pl-5 pr-4">
                              <div className="flex items-center gap-3">
                                <span
                                  className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white shadow-2xs",
                                    idx % 2 === 0
                                      ? "bg-[#6B4A3A]"
                                      : "bg-[#6B4A3A]"
                                  )}
                                >
                                  ✓
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-bold text-[#1C0D06] group-hover:text-[#1C0D06]">
                                    {t.title}
                                  </div>
                                  <div className="text-[11px] font-medium text-[#6E5340]">
                                    {client(t)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 pr-4">
                              <PostAvatarCluster
                                names={ed ? [ed.name] : allMemberNames.slice(0, 2)}
                              />
                            </td>
                            <td className="py-3.5 pr-4 font-mono text-[12.5px] font-medium text-[#4A3326]">
                              {dShort(t.approvedAt!.slice(0, 10))}
                            </td>
                            <td className="py-3.5 pr-4">
                              <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-mono text-xs font-bold text-[#6B4A3A]">
                                v{t.approvedVersion ?? t.version} Approved
                              </span>
                            </td>
                            <td className="py-3.5 pr-5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpen(t.id);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6E5340] hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                              >
                                <MoreHorizontal size={16} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      <TaskDetail
        task={s.tasks.find((x) => x.id === open) ?? null}
        onClose={() => setOpen(null)}
        onPickEditor={() => {}}
      />
    </div>
  );
}
