"use client";
import * as React from "react";
import Link from "next/link";
import {
  BellRing,
  Clock,
  Send,
  MessageCircle,
  RefreshCw,
  Save,
  Lock,
  Plug,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  XCircle,
  Info,
  ArrowRight,
} from "lucide-react";
import { useStore, hasFeature } from "@/lib/store";
import { reminderRules as defaultRules } from "@/lib/seed";
import { TODAY, cn, dShort } from "@/lib/format";
import {
  syncShootsToServer,
  waApi,
  waMe,
  type JobView,
  type TemplateInfo,
  type WaSettingsView,
} from "@/lib/wa-client";
import type { ReminderRule } from "@/lib/types";
import { ShootBoard } from "@/components/shoot-board";
import { Badge, Toggle, toast } from "@/components/ui";
import { SettingsNav } from "@/components/layout/settings-nav";
import {
  CloudboardProductionHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

const LABEL = (o: number) =>
  o === 0 ? "Shoot day" : o === 1 ? "1 day before" : `${o} days before`;
const KIND = (j: JobView) =>
  j.kind === "assigned"
    ? "Assigned"
    : j.kind === "test"
    ? "Test"
    : LABEL(j.offset_days);
const IST = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const TONE: Record<
  string,
  "ok" | "warn" | "bad" | "neutral" | "brand" | "info"
> = {
  queued: "info",
  sending: "info",
  sent: "brand",
  delivered: "ok",
  read: "ok",
  failed: "bad",
  skipped: "neutral",
  cancelled: "neutral",
};
type Tab = "upcoming" | "sent" | "failed" | "skipped" | "cancelled";

function QueueView({
  onRegisterActions,
}: {
  onRegisterActions?: (node: React.ReactNode) => void;
}) {
  const s = useStore();
  const studio = s.brand.id;
  const auto = hasFeature(s.subscription, "wa_auto");
  const [rules, setRules] = React.useState<ReminderRule[]>(s.reminderRules);
  const [dirty, setDirty] = React.useState(false);
  const [settings, setSettings] = React.useState<WaSettingsView | null>(null);
  const [templates, setTemplates] = React.useState<
    Record<string, TemplateInfo>
  >({});
  const [jobs, setJobs] = React.useState<JobView[]>([]);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [tab, setTab] = React.useState<Tab>("upcoming");
  const [offline, setOffline] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(
    async (t: Tab = tab) => {
      try {
        const [r, j, st] = await Promise.all([
          waApi.rules(studio),
          waApi.jobs(studio, t),
          waApi.settings(studio),
        ]);
        if (!dirty) {
          setRules(r.rules);
          s.setReminderRules(r.rules);
        }
        setJobs(j.jobs);
        setCounts(j.counts);
        setSettings(st.settings);
        setTemplates(st.templates);
        setOffline(false);
        if (st.settings.paused === auto) {
          const n = await waApi.saveSettings(studio, { paused: !auto });
          setSettings(n.settings);
        }
      } catch {
        setOffline(true);
      }
    },
    [studio, tab, dirty, auto] // eslint-disable-line react-hooks/exhaustive-deps
  );

  React.useEffect(() => {
    syncShootsToServer(
      useStore.getState(),
      useStore.getState().projects,
      false,
      true
    ).then(() => load());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    load(tab);
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    try {
      const r = await waApi.saveRules(studio, rules);
      setRules(r.rules);
      s.setReminderRules(r.rules);
      setDirty(false);
      toast("Saved — every upcoming shoot is rescheduled");
      await load();
    } catch (e) {
      toast((e as Error).message, "bad");
    }
    setBusy(false);
  };
  const setRule = (o: number, p: Partial<ReminderRule>) => {
    setRules((rs) => rs.map((r) => (r.offset === o ? { ...r, ...p } : r)));
    setDirty(true);
  };
  const act = async (
    j: JobView,
    action: "retry" | "manual_sent" | "cancel"
  ) => {
    try {
      await waApi.action(studio, j.id, action);
      toast(
        action === "retry"
          ? "Queued again"
          : action === "cancel"
          ? "Cancelled"
          : "Marked as sent"
      );
      load();
    } catch (e) {
      toast((e as Error).message, "bad");
    }
  };
  const runNow = React.useCallback(async () => {
    setBusy(true);
    try {
      const r = await waApi.runNow(studio);
      toast(
        r.sent ? `${r.sent} message(s) sent` : "Nothing due right now",
        r.sent ? "ok" : "info"
      );
      load();
    } catch (e) {
      toast((e as Error).message, "bad");
    }
    setBusy(false);
  }, [load, studio]);

  const sample = (key: string) => {
    const t = templates[key];
    if (!t) return "";
    const v: Record<string, string[]> = {
      assigned: [
        "Karthik",
        "Wedding",
        "Ravi & Priya",
        "2 Jan 2027",
        "6:00 AM",
        "Sri Mahal, Erode",
        s.brand.name,
      ],
      days: [
        "Karthik",
        "3",
        "Wedding",
        "Ravi & Priya",
        "2 Jan 2027",
        "6:00 AM",
        "Sri Mahal, Erode",
      ],
      tomorrow: [
        "Karthik",
        "Wedding",
        "Ravi & Priya",
        "6:00 AM",
        "Sri Mahal, Erode",
      ],
      today: [
        "Karthik",
        "Wedding",
        "Ravi & Priya",
        "6:00 AM",
        "Sri Mahal, Erode",
      ],
    };
    return t.body.replace(
      /\{\{(\d+)\}\}/g,
      (_, n) => v[key]?.[Number(n) - 1] ?? ""
    );
  };
  const mode = settings
    ? settings.paused
      ? "paused"
      : settings.mode === "live" && settings.connected
      ? "live"
      : "mock"
    : "unknown";

  React.useEffect(() => {
    onRegisterActions?.(
      <>
        <button
          type="button"
          onClick={() => load()}
          className={CLOUDBOARD_BTN_SECONDARY}
        >
          <RefreshCw size={14} className="text-[#C48A5A]" />
          <span>Refresh</span>
        </button>
        <button
          type="button"
          disabled={busy || offline || mode === "paused"}
          onClick={runNow}
          className={CLOUDBOARD_BTN_PRIMARY}
        >
          <Send size={14} />
          <span>Send due now</span>
        </button>
      </>
    );
    return () => onRegisterActions?.(null);
  }, [busy, load, mode, offline, onRegisterActions, runNow]);

  return (
    <div className="space-y-5">
      {offline && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" />
          <div>
            The reminder server is not reachable. Start the app with{" "}
            <code>pnpm start</code> (or <code>pnpm dev</code>) — the reminder
            engine runs inside it.
          </div>
        </div>
      )}
      {!offline && mode === "live" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#6B4A3A]" />
          <div>
            Connected to WhatsApp — messages go from your studio number
            automatically.
          </div>
        </div>
      )}
      {!offline && mode === "mock" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs text-[#1C0D06]">
          <Plug size={15} className="mt-0.5 shrink-0 text-[#C48A5A]" />
          <div>
            Test mode: reminders are scheduled and marked “sent”, but nothing
            reaches WhatsApp until you connect your number in{" "}
            <Link
              href="/settings?tab=integrations"
              className="font-bold text-[#1C0D06] underline"
            >
              Settings › Integrations › WhatsApp
            </Link>
            .
          </div>
        </div>
      )}
      {!offline && mode === "paused" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <Lock size={15} className="mt-0.5 shrink-0 text-amber-600" />
          <div>
            Your plan sends reminders by one tap: open <b>Upcoming</b> and press{" "}
            <b>Send</b> on each one. Automatic sending comes with{" "}
            <Link href="/billing" className="font-bold underline">
              Pro or Business
            </Link>
            .
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* When to Send Card */}
        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <div className="flex items-center justify-between gap-3 border-b border-[#E7D6C1] px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
                <BellRing size={18} />
              </span>
              <div>
                <div className="text-[15px] font-bold text-[#1C0D06]">
                  When to send
                </div>
                <div className="text-xs text-[#6E5340]">
                  Switch on the days. Times are India time.
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!dirty || busy || offline}
              onClick={save}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Save size={14} />
              <span>Save</span>
            </button>
          </div>

          <div className="divide-y divide-[#E7D6C1] px-5 pb-3">
            <div className="flex items-center gap-3 py-3.5 text-sm">
              <span className="w-6">
                <CheckCircle2 size={18} className="text-[#6B4A3A]" />
              </span>
              <span className="flex-1 text-[#1C0D06]">
                <b>Assigned</b> — sent right after you save the team
              </span>
              <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-xs font-bold text-[#6B4A3A]">
                Always on
              </span>
            </div>
            {rules
              .slice()
              .sort((a, b) => b.offset - a.offset)
              .map((r) => (
                <div
                  key={r.offset}
                  className="flex flex-wrap items-center gap-3 py-3"
                >
                  <Toggle
                    checked={r.enabled}
                    onChange={(v) => setRule(r.offset, { enabled: v })}
                    label={LABEL(r.offset)}
                  />
                  <div className="min-w-[130px] flex-1">
                    <div
                      className={cn(
                        "text-sm font-semibold",
                        r.enabled ? "text-[#1C0D06]" : "text-[#6E5340]"
                      )}
                    >
                      {LABEL(r.offset)}
                    </div>
                    <div className="text-[11.5px] text-[#6E5340]">
                      Template:{" "}
                      {settings?.templates[
                        r.offset === 0
                          ? "today"
                          : r.offset === 1
                          ? "tomorrow"
                          : "days"
                      ] ?? "—"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock size={15} className="text-[#6E5340]" />
                    <input
                      type="time"
                      value={r.time}
                      disabled={!r.enabled}
                      onChange={(e) =>
                        setRule(r.offset, { time: e.target.value })
                      }
                      className="h-9 w-[124px] rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A] disabled:opacity-45"
                      aria-label={`${LABEL(r.offset)} time`}
                    />
                  </div>
                </div>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#E7D6C1] px-5 py-3 text-xs text-[#6E5340]">
            <Info size={14} className="text-[#C48A5A]" />
            <span>
              A reminder whose time has already passed when you assign someone
              is skipped — never sent late.
            </span>
            <button
              type="button"
              className="ml-auto inline-flex items-center gap-1 font-bold text-[#C48A5A] hover:underline"
              onClick={() => {
                setRules(structuredClone(defaultRules));
                setDirty(true);
              }}
            >
              <RotateCcw size={13} />
              <span>Default days</span>
            </button>
          </div>
        </div>

        {/* Messages Your Team Gets Card */}
        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <div className="flex items-center gap-3 border-b border-[#E7D6C1] px-5 py-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#6B4A3A]">
              <MessageCircle size={18} />
            </span>
            <div>
              <div className="text-[15px] font-bold text-[#1C0D06]">
                Messages your team gets
              </div>
              <div className="text-xs text-[#6E5340]">
                Create these 4 templates in WhatsApp Manager (category Utility)
                with the same names
              </div>
            </div>
          </div>
          <div className="space-y-3 px-5 py-4">
            {Object.values(templates).map((t) => (
              <div key={t.key}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1C0D06]">{t.label}</span>
                  <code className="rounded-lg bg-[#E7D6C1] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1C0D06]">
                    {settings?.templates[t.key] ?? t.defaultName}
                  </code>
                </div>
                <div className="max-w-md rounded-2xl rounded-tl-sm border border-[#E7D6C1] bg-[#E7D6C1] px-3.5 py-2 text-[13px] text-[#1C0D06]">
                  {sample(t.key)}
                </div>
              </div>
            ))}
            {!Object.keys(templates).length && (
              <p className="text-sm text-[#6E5340]">
                {offline ? "Server offline." : "Loading…"}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Jobs Table Card */}
      <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
        <div className="border-b border-[#E7D6C1] p-4 sm:p-5">
          <CloudboardPillTabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "upcoming",
                label: "Upcoming",
                count: counts.queued ?? 0,
              },
              {
                value: "sent",
                label: "Sent",
                count:
                  (counts.sent ?? 0) +
                  (counts.delivered ?? 0) +
                  (counts.read ?? 0),
              },
              {
                value: "failed",
                label: "Failed",
                count: counts.failed ?? 0,
              },
              {
                value: "skipped",
                label: "Skipped",
                count: counts.skipped ?? 0,
              },
              {
                value: "cancelled",
                label: "Cancelled",
                count: counts.cancelled ?? 0,
              },
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                <th className="px-5 py-3.5">
                  {tab === "upcoming" ? "Sends at" : "Time"}
                </th>
                <th className="px-4 py-3.5">To</th>
                <th className="px-4 py-3.5">Shoot</th>
                <th className="px-4 py-3.5">Reminder</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7D6C1]">
              {jobs.length === 0 && (
                <tr>
                  <td
                    className="px-5 py-12 text-center text-sm text-[#6E5340]"
                    colSpan={6}
                  >
                    {offline
                      ? "Server offline."
                      : tab === "upcoming"
                      ? "Nothing queued. Assign a team to a future shoot to schedule reminders."
                      : "Nothing here."}
                  </td>
                </tr>
              )}
              {jobs.map((j, idx) => (
                <tr key={j.id} className="align-top hover:bg-[#FAF6F0]">
                  <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-[#4A3326] tabular">
                    {IST(j.sent_at && tab !== "upcoming" ? j.sent_at : j.send_at)}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <CloudboardClientTile name={j.to_name} index={idx} />
                      <div>
                        <div className="font-bold text-[#1C0D06]">
                          {j.to_name}
                        </div>
                        <div className="font-mono text-xs text-[#6E5340] tabular">
                          +{j.to_phone}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-bold text-[#1C0D06]">
                      {j.client_name}
                    </div>
                    <div className="text-xs text-[#6E5340]">
                      {j.shoot_type} · {dShort(j.shoot_date)}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-[#1C0D06]">{KIND(j)}</div>
                    <div
                      className="max-w-[260px] truncate text-xs text-[#6E5340]"
                      title={j.text}
                    >
                      {j.text}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={TONE[j.status] ?? "neutral"} dot>
                      {j.status}
                    </Badge>
                    {j.last_error && (
                      <div className="mt-0.5 max-w-[200px] text-[11px] text-rose-600">
                        {j.last_error}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {["queued", "failed", "skipped"].includes(j.status) && (
                        <a
                          href={waMe(j.to_phone, j.text)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() =>
                            setTimeout(() => act(j, "manual_sent"), 400)
                          }
                          className={CLOUDBOARD_BTN_SECONDARY}
                        >
                          <MessageCircle
                            size={13}
                            className="text-[#6B4A3A]"
                          />
                          <span>Send</span>
                        </a>
                      )}
                      {["failed", "skipped", "cancelled"].includes(
                        j.status
                      ) && (
                        <button
                          type="button"
                          onClick={() => act(j, "retry")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#C48A5A] hover:bg-[#E7D6C1]"
                        >
                          <RotateCcw size={13} />
                          <span>Retry</span>
                        </button>
                      )}
                      {j.status === "queued" && (
                        <button
                          type="button"
                          onClick={() => act(j, "cancel")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                        >
                          <XCircle size={13} />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function RemindersPage() {
  const s = useStore();
  const [view, setView] = React.useState<"board" | "queue">("board");
  const [queueActions, setQueueActions] =
    React.useState<React.ReactNode>(null);

  const upcomingShoots = s.projects
    .filter((p) => p.state === "active" && p.stage !== "cancelled")
    .flatMap((p) =>
      p.events
        .filter((e) => !e.cancelled && e.date >= TODAY)
        .map((e) => ({ p, e }))
    )
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  const enabledRulesCount = s.reminderRules.filter((r) => r.enabled).length;

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProductionHeader
        title={view === "board" ? "Shoot board" : "Team reminders"}
        breadcrumbLabel="Reminders"
        breadcrumbCount={enabledRulesCount}
        icon={<BellRing size={15} />}
        actions={
          view === "queue" ? (
            queueActions
          ) : (
            <button
              type="button"
              onClick={() => setView("queue")}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <BellRing size={14} />
              <span>Configure Message Queue</span>
            </button>
          )
        }
      />

      <div className="space-y-6 px-5 pt-6 sm:px-8">
        <SettingsNav />
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link
            href="/calendar"
            className="omni-btn-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition"
          >
            <span>View Shoot Calendar</span>
            <ArrowRight size={12} />
          </Link>
        </div>

        {/* ==================== SHOOT BOARD / QUEUE ==================== */}
        <section className="space-y-4">
          <CloudboardPillTabs<"board" | "queue">
            value={view}
            onChange={setView}
            tabs={[
              {
                value: "board",
                label: "Shoot board",
                count: upcomingShoots.length,
              },
              {
                value: "queue",
                label: "Message queue",
                count: s.messages.length,
              },
            ]}
          />

          {view === "board" ? (
            <ShootBoard />
          ) : (
            <QueueView onRegisterActions={setQueueActions} />
          )}
        </section>
      </div>
    </div>
  );
}
