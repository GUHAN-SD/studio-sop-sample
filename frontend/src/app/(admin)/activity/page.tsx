"use client";
import * as React from "react";
import Link from "next/link";
import { RefreshCw, Search, Users, FileText, Wallet, CalendarDays, Ban, UserCog, Film, Receipt, LogIn, HardDriveUpload, MessageCircle, FolderKanban, Plus, Pencil, Trash2, Send, CheckCircle2, BadgeCheck, Upload, CircleDollarSign } from "lucide-react";
import { useStore } from "@/lib/store";
import { ago, cn } from "@/lib/format";
import { Button, Card, Input, PageHeader, Select, toast } from "@/components/ui";
import { SettingsNav } from "@/components/layout/settings-nav";

const ENT: Record<string, { icon: React.ReactNode; tint: string }> = {
  Leads: { icon: <Users size={17} />, tint: "bg-brand-soft/70 text-brand" },
  Proposals: { icon: <FileText size={17} />, tint: "bg-teal-soft text-[#6B4A3A]" },
  Projects: { icon: <FolderKanban size={17} />, tint: "bg-brand-soft/70 text-brand" },
  Payments: { icon: <Wallet size={17} />, tint: "bg-ok-soft text-ok" },
  Calendar: { icon: <CalendarDays size={17} />, tint: "bg-info-soft text-info" },
  Blocks: { icon: <Ban size={17} />, tint: "bg-bad-soft text-bad" },
  Team: { icon: <UserCog size={17} />, tint: "bg-field text-muted" },
  Post: { icon: <Film size={17} />, tint: "bg-accent-soft text-accent" },
  Expenses: { icon: <Receipt size={17} />, tint: "bg-warn-soft text-warn" },
  Handover: { icon: <HardDriveUpload size={17} />, tint: "bg-teal-soft text-[#6B4A3A]" },
  Messages: { icon: <MessageCircle size={17} />, tint: "bg-ok-soft text-ok" },
  Login: { icon: <LogIn size={17} />, tint: "bg-field text-muted" },
};
const ACT: Record<string, { icon: React.ReactNode; cls: string }> = {
  Created: { icon: <Plus size={12} />, cls: "bg-ok-soft text-ok" },
  Updated: { icon: <Pencil size={12} />, cls: "text-brand" },
  Deleted: { icon: <Trash2 size={12} />, cls: "bg-bad-soft text-bad" },
  Sent: { icon: <Send size={12} />, cls: "bg-brand-soft text-brand" },
  Accepted: { icon: <CheckCircle2 size={12} />, cls: "bg-ok-soft text-ok" },
  Approved: { icon: <BadgeCheck size={12} />, cls: "bg-ok-soft text-ok" },
  Submitted: { icon: <Upload size={12} />, cls: "bg-teal-soft text-[#6B4A3A]" },
  Settled: { icon: <CircleDollarSign size={12} />, cls: "bg-ok-soft text-ok" },
  Login: { icon: <LogIn size={12} />, cls: "bg-field text-muted" },
};
const ENTITIES = ["Leads", "Proposals", "Projects", "Payments", "Calendar", "Blocks", "Team", "Post", "Expenses", "Handover", "Messages", "Login"];
const ACTIONS = ["Created", "Updated", "Deleted", "Sent", "Accepted", "Approved", "Submitted", "Settled"];

const Pill = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} className={cn("h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-colors", active ? "bg-ink text-white" : "bg-field text-ink/70 hover:bg-line")}>{children}</button>
);

/** Pull the subject name out of a description for the "· related" sub-line. */
const related = (d: string) => d.match(/(?:for|from|to) ([A-Z][\w&.' -]+?)(?: —| \(| via|$|,)/)?.[1]?.trim();

export default function ActivityPage() {
  const s = useStore();
  const [q, setQ] = React.useState("");
  const [ent, setEnt] = React.useState("all");
  const [act, setAct] = React.useState("all");
  const [who, setWho] = React.useState("all");
  const [limit, setLimit] = React.useState(25);
  // ACT-07: repeated identical updates by the same actor within 60 s merge into one entry
  const merged = React.useMemo(() => {
    const sorted = [...s.activities].sort((a, b) => b.at.localeCompare(a.at));
    return sorted.filter((a, i) => { const prev = sorted[i - 1]; return !(prev && prev.actor === a.actor && prev.description === a.description && Math.abs(Date.parse(prev.at) - Date.parse(a.at)) < 60000); });
  }, [s.activities]);
  const actors = [...new Set(merged.map((a) => a.actor))];
  const list = merged.filter((a) => (ent === "all" || a.entity === ent) && (act === "all" || a.action === act) && (who === "all" || a.actor === who))
    .filter((a) => { const t = q.toLowerCase(); return !t || a.description.toLowerCase().includes(t) || a.actor.toLowerCase().includes(t) || a.entity.toLowerCase().includes(t); });

  return (
    <>
      <PageHeader title="Activity log" subtitle={`${merged.length} entries`} actions={<Button variant="secondary" size="lg" icon={<RefreshCw size={17} />} onClick={() => toast("Up to date")}>Refresh</Button>} />
      <SettingsNav />
      <Card className="overflow-hidden">
        <div className="space-y-4 border-b border-line p-4 sm:p-5">
          <Input icon={<Search size={18} />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description, actor, or entity…" className="h-[52px] border-line bg-page/60" />
          <div className="flex items-center gap-3">
            <div className="scrollbar-thin flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1">
              <Pill active={ent === "all"} onClick={() => setEnt("all")}>All</Pill>
              {ENTITIES.map((e) => <Pill key={e} active={ent === e} onClick={() => setEnt(e)}>{e}</Pill>)}
              <span className="mx-1 h-6 w-px shrink-0 bg-line" />
              <Pill active={act === "all"} onClick={() => setAct("all")}>All actions</Pill>
              {ACTIONS.map((e) => <Pill key={e} active={act === e} onClick={() => setAct(e)}>{e}</Pill>)}
            </div>
            <div className="w-48 shrink-0"><Select value={who} onChange={(e) => setWho(e.target.value)} className="h-11"><option value="all">All members</option>{actors.map((a) => <option key={a}>{a}</option>)}</Select></div>
          </div>
        </div>
        <div className="divide-y divide-line">
          {list.length === 0 && <p className="py-12 text-center text-sm text-muted">No matching activity.</p>}
          {list.slice(0, limit).map((a) => {
            const e = ENT[a.entity] ?? ENT.Leads;
            const actionKey = a.entity === "Login" ? "Login" : a.action;
            const ac = ACT[actionKey] ?? ACT.Updated;
            const rel = related(a.description);
            const row = (
              <div className="flex items-start gap-4 px-4 py-4 hover:bg-page/60 sm:px-6">
                <span className={cn("mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full", e.tint)}>{e.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15.5px] font-medium">{a.description}</div>
                  {a.changes?.map((c) => (
                    <div key={c.field} className="mt-1 text-[13px] text-muted">{c.field}: <span className="line-through">{c.from || "—"}</span> → <span className="font-medium text-ink">{c.to || "—"}</span></div>
                  ))}
                  <div className="mt-0.5 text-[13.5px] text-muted">by <span className="text-ink/80">{a.actor}</span>{rel && <span> · {rel}</span>}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", ac.cls)}>{ac.icon}{actionKey}</span>
                  <span className="whitespace-nowrap text-[13px] text-muted">{ago(a.at)}</span>
                </div>
              </div>
            );
            return a.href ? <Link key={a.id} href={a.href} className="block">{row}</Link> : <div key={a.id}>{row}</div>;
          })}
        </div>
        {list.length > limit && <div className="border-t border-line p-3 text-center"><Button variant="ghost" onClick={() => setLimit(limit + 25)}>Load more</Button></div>}
      </Card>
    </>
  );
}
