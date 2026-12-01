"use client";
import * as React from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Ban,
  IndianRupee,
  ArrowUpRight,
  Sparkles,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";
import {
  useAdmin,
  liveStudio,
  studioStatus,
  allPurchases,
  LIVE_ID,
} from "@/lib/admin-store";
import { useStore } from "@/lib/store";
import { TODAY, addDays, dShort, rupee, monthName } from "@/lib/format";
import { BarChart } from "@/components/charts";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  Stat,
  Td,
  Th,
} from "@/components/ui";

export default function AdminDashboard() {
  const a = useAdmin();
  // Subscribe to live studio changes so Settings / Billing updates reflect immediately
  useStore((s) => s.subscription);
  useStore((s) => s.brand);
  useStore((s) => s.business);
  useStore((s) => s.members);

  const live = liveStudio();
  const studios = [live, ...a.studios];
  const pays = allPurchases(a);
  const month = TODAY.slice(0, 7);
  const thisMonth = pays.filter((p) => p.paidAt.slice(0, 7) === month);
  const st = (k: string) => studios.filter((x) => studioStatus(x) === k).length;
  const months = Array.from({ length: 6 }, (_, i) =>
    new Date(
      Date.UTC(Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)) - 6 + i, 1)
    )
      .toISOString()
      .slice(0, 7)
  );
  const byPlan = (m: string, plan: string) =>
    pays
      .filter((p) => p.paidAt.slice(0, 7) === m && p.planId === plan)
      .reduce((x, p) => x + p.amount, 0);
  const ending = studios
    .filter(
      (x) =>
        ["active", "trial"].includes(studioStatus(x)) &&
        x.ends <= addDays(TODAY, 7)
    )
    .sort((x, y) => x.ends.localeCompare(y.ends));

  const livePlan =
    live.planId === "trial"
      ? "14-Day Trial"
      : a.plans.find((p) => p.id === live.planId)?.name ?? "No Plan";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Super Admin"
        subtitle={`Manage all photo studio owners, Settings data, login accounts & subscriptions · ${dShort(
          TODAY
        )} ${TODAY.slice(0, 4)}`}
        actions={
          <Link href="/admin/studios">
            <Button icon={<Building2 size={15} />}>Manage All Studios</Button>
          </Link>
        }
      />

      {/* 6 Signature Pastel KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-6">
        <Stat
          label="Total Studios"
          value={studios.length}
          sub="registered owners"
          pastel="honey"
        />
        <Stat
          label="Active Paid"
          value={st("active")}
          sub="active subscriptions"
          pastel="sky"
        />
        <Stat
          label="Free Trial"
          value={st("trial")}
          sub="14-day trial"
          pastel="lavender"
        />
        <Stat
          label="Suspended"
          value={st("suspended")}
          sub="by admin"
          pastel="peach"
        />
        <Stat
          label={`Revenue ${monthName(Number(month.slice(5)) - 1)}`}
          value={rupee(thisMonth.reduce((x, p) => x + p.amount, 0))}
          sub={`${thisMonth.length} purchases`}
          pastel="orchid"
        />
        <Stat
          label="Expired"
          value={st("expired")}
          sub="renewal needed"
          pastel="rose"
        />
      </div>

      {/* Live Synced Studio Spotlight (Reads live from Studio Settings & Auth) */}
      <Card className="mint-card overflow-hidden p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#6B4A3A] text-[#FAF6F0]">
              <Sparkles size={19} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15.5px] font-extrabold text-[var(--mint-ink)]">
                  {live.name}
                </span>
                <span className="pastel-pill-sky rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold">
                  {live.studioCode} · LIVE SYNC
                </span>
                <Badge tone={studioStatus(live) === "active" ? "ok" : "brand"}>
                  {livePlan}
                </Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--mint-muted)]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck size={13} />
                  Owner: <b className="text-[var(--mint-ink)]">{live.ownerName}</b>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mail size={13} />
                  {live.email}
                </span>
                {live.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone size={13} />
                    {live.phone}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11.5px] text-[var(--mint-muted)]">
                Automatically synced from this studio&apos;s{" "}
                <b>Settings → Brand &amp; Business</b>, <b>Billing</b>, and{" "}
                <b>Login Accounts</b> ({live.users.length} users ·{" "}
                {live.usage.leads} leads · {live.usage.projects} projects).
              </p>
            </div>
          </div>

          <Link href={`/admin/studios/${LIVE_ID}`}>
            <Button icon={<ArrowUpRight size={15} />}>
              Inspect &amp; Manage Studio
            </Button>
          </Link>
        </div>
      </Card>

      {/* Charts + Revenue Table */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            icon={<IndianRupee size={18} />}
            title="Subscription revenue by plan (6 months)"
            subtitle="Before GST"
          />
          <div className="px-5 pb-5">
            <BarChart
              labels={months.map((m) => monthName(Number(m.slice(5)) - 1))}
              series={a.plans.map((p, i) => ({
                name: p.name,
                values: months.map((m) => byPlan(m, p.id)),
                tone: (["accent", "brand", "ok"] as const)[i % 3],
              }))}
            />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="This month by plan"
            subtitle={`${monthName(Number(month.slice(5)) - 1)} ${month.slice(0, 4)}`}
          />
          <table className="w-full text-sm">
            <thead className="border-y border-line bg-page/50">
              <tr>
                <Th>Plan</Th>
                <Th className="text-right">Purchases</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {a.plans.map((p) => {
                const rows = thisMonth.filter((x) => x.planId === p.id);
                return (
                  <tr key={p.id}>
                    <Td>
                      {p.name}{" "}
                      <span className="text-xs text-muted">
                        {rupee(p.monthly)}/mo
                      </span>
                    </Td>
                    <Td className="text-right tabular">{rows.length}</Td>
                    <Td className="text-right font-mono">
                      {rupee(rows.reduce((x, r) => x + r.amount, 0))}
                    </Td>
                  </tr>
                );
              })}
              <tr className="font-semibold">
                <Td>Total</Td>
                <Td className="text-right">{thisMonth.length}</Td>
                <Td className="text-right font-mono">
                  {rupee(thisMonth.reduce((x, r) => x + r.amount, 0))}
                </Td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>

      {/* Renewals + Latest Purchases */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={<Clock size={18} />}
            iconTone="warn"
            title="Ending in the next 7 days"
            subtitle="Send a renewal reminder"
          />
          <div className="divide-y divide-line px-5 pb-3">
            {ending.length === 0 && (
              <p className="py-4 text-sm text-muted">No studios expiring soon.</p>
            )}
            {ending.map((x) => (
              <Link
                key={x.id}
                href={`/admin/studios/${x.id}`}
                className="flex items-center gap-3 py-2.5 text-sm hover:opacity-80"
              >
                <Building2 size={16} className="text-muted" />
                <span className="flex-1 font-medium">{x.name}</span>
                <Badge tone={studioStatus(x) === "trial" ? "brand" : "warn"}>
                  {studioStatus(x) === "trial"
                    ? "Trial"
                    : a.plans.find((p) => p.id === x.planId)?.name}
                </Badge>
                <span className="text-muted">ends {dShort(x.ends)}</span>
                <ArrowUpRight size={14} className="text-muted" />
              </Link>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<CheckCircle2 size={18} />}
            iconTone="ok"
            title="Latest subscription purchases"
            right={
              <Link href="/admin/payments" className="text-[13px] font-semibold text-brand">
                All payments →
              </Link>
            }
          />
          <div className="divide-y divide-line px-5 pb-3">
            {pays.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 py-2.5 text-sm"
              >
                <span className="flex-1">
                  <b className="font-medium">{p.studioName}</b> ·{" "}
                  {a.plans.find((x) => x.id === p.planId)?.name} × {p.months}
                </span>
                <span className="font-mono">{rupee(p.total)}</span>
                <span className="w-16 text-right text-xs text-muted">
                  {dShort(p.paidAt.slice(0, 10))}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {st("expired") + st("suspended") > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          {st("expired") > 0 && (
            <>
              <AlertTriangle size={14} className="text-bad" />
              {st("expired")} expired
            </>
          )}
          {st("suspended") > 0 && (
            <>
              <Ban size={14} className="ml-3 text-warn" />
              {st("suspended")} suspended
            </>
          )}{" "}
          — manage in Photo Studios.
        </p>
      )}
    </div>
  );
}
