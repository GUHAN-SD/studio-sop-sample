"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Building2,
  Mail,
  Phone,
  MapPin,
  Landmark,
  Eye,
  EyeOff,
  CalendarPlus,
  Layers,
  Ban,
  RotateCcw,
  KeyRound,
  ExternalLink,
  Users,
  Receipt,
  Activity,
  Info,
  Pencil,
  Palette,
  Sliders,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import {
  useAdmin,
  liveStudio,
  liveAuthLogins,
  studioStatus,
  allPurchases,
  maskAcct,
  LIVE_ID,
} from "@/lib/admin-store";
import { STATUS_TONE } from "@/lib/admin-ui";
import { useStore } from "@/lib/store";
import { TODAY, cn, daysBetween, dShort, rupee, ago } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  InfoBar,
  Input,
  Modal,
  PageHeader,
  Select,
  Td,
  Th,
  toast,
} from "@/components/ui";

type Act = {
  kind: "extend" | "plan" | "suspend" | "reactivate" | "reveal" | "reset";
  targetEmail?: string;
} | null;

export default function StudioDetail() {
  const { id } = useParams<{ id: string }>();
  const a = useAdmin();
  useStore((s) => s.subscription);
  useStore((s) => s.brand);
  useStore((s) => s.business);
  useStore((s) => s.members);
  useStore((s) => s.leads);
  useStore((s) => s.projects);

  const x =
    id === LIVE_ID ? liveStudio() : a.studios.find((s) => s.id === id);

  const [act, setAct] = React.useState<Act>(null);
  const [reason, setReason] = React.useState("");
  const [days, setDays] = React.useState("7");
  const [planId, setPlanId] = React.useState("pro");
  const [shown, setShown] = React.useState(false);

  // Edit Brand & Business Modal
  const [editOpen, setEditOpen] = React.useState(false);
  const [editReason, setEditReason] = React.useState("");
  const [draft, setDraft] = React.useState({
    name: "",
    tagline: "",
    website: "",
    instagram: "",
    ownerName: "",
    email: "",
    phone: "",
    address: "",
    state: "",
    gstin: "",
    upi: "",
    bankName: "",
    accountNo: "",
    ifsc: "",
  });

  if (!x) {
    return (
      <Card>
        <EmptyState
          icon={<Building2 size={22} />}
          title="Studio not found"
          action={
            <Link href="/admin/studios">
              <Button>Back to Studios</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const st = studioStatus(x);
  const pays = allPurchases(a).filter((p) => p.studioId === x.id);
  const currentPlan = a.plans.find((p) => p.id === x.planId);
  const planName = (pid: string | null) =>
    pid === "trial" ? "14-Day Free Trial" : a.plans.find((p) => p.id === pid)?.name ?? "—";
  const left = daysBetween(TODAY, x.ends) + 1;
  const recentLogins = x.live ? liveAuthLogins() : [];

  const close = () => {
    setAct(null);
    setReason("");
  };
  const needReason = act && act.kind !== "reveal";

  const openEditModal = () => {
    setDraft({
      name: x.name,
      tagline: x.brand?.tagline ?? "",
      website: x.brand?.website ?? "",
      instagram: x.brand?.instagram ?? "",
      ownerName: x.ownerName,
      email: x.email,
      phone: x.phone,
      address: x.address,
      state: x.state,
      gstin: x.gstin,
      upi: x.upi,
      bankName: x.bankName,
      accountNo: x.accountNo,
      ifsc: x.ifsc,
    });
    setEditReason("");
    setEditOpen(true);
  };

  const saveEdit = () => {
    a.updateStudio(
      x.id,
      {
        name: draft.name,
        ownerName: draft.ownerName,
        email: draft.email,
        phone: draft.phone,
        address: draft.address,
        state: draft.state,
        gstin: draft.gstin,
        upi: draft.upi,
        bankName: draft.bankName,
        accountNo: draft.accountNo,
        ifsc: draft.ifsc,
        brand: {
          tagline: draft.tagline,
          website: draft.website,
          instagram: draft.instagram,
        },
      },
      editReason.trim() || "Updated studio profile from Super Admin"
    );
    toast(`Updated ${draft.name} profile ✓`, "ok");
    setEditOpen(false);
  };

  const run = () => {
    if (!act) return;
    if (act.kind === "extend") {
      a.extend(x.id, Number(days), reason);
      toast(`Validity extended by ${days} days ✓`, "ok");
    }
    if (act.kind === "plan") {
      a.changePlan(x.id, planId, reason);
      toast(`Plan changed to ${planName(planId)} ✓`, "ok");
    }
    if (act.kind === "suspend") {
      a.setSuspended(x.id, true, reason);
      toast("Studio suspended — all users signed out", "bad");
    }
    if (act.kind === "reactivate") {
      a.setSuspended(x.id, false, reason);
      toast("Studio reactivated ✓", "ok");
    }
    if (act.kind === "reset") {
      const target = act.targetEmail || x.email;
      a.audit(`Sent password reset link to ${target}`, x.name, reason);
      toast(`Password reset link sent to ${target} ✓`, "ok");
    }
    if (act.kind === "reveal") {
      a.audit("Revealed bank account number", x.name, reason);
      setShown(true);
    }
    close();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        back={
          <Link
            href="/admin/studios"
            className="mb-2 inline-block text-[13px] font-semibold text-muted hover:text-ink"
          >
            ← Back to Photo Studios
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            <span>{x.name}</span>
            <span className="pastel-pill-honey rounded-full px-2.5 py-0.5 font-mono text-xs font-bold">
              {x.studioCode ?? x.id}
            </span>
            <Badge tone={STATUS_TONE[st]} dot>
              {st}
            </Badge>
            {x.live && (
              <span className="pastel-pill-sky rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                LIVE SETTINGS SYNC
              </span>
            )}
          </span>
        }
        subtitle={`${planName(x.planId)} · valid ${dShort(x.started)} – ${dShort(
          x.ends
        )} ${x.ends.slice(0, 4)}${
          st === "expired"
            ? " · expired"
            : ` · ${left} day${left === 1 ? "" : "s"} left`
        }`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Pencil size={15} />}
              onClick={openEditModal}
            >
              Edit Profile
            </Button>
            <Button
              variant="secondary"
              icon={<CalendarPlus size={15} />}
              onClick={() => setAct({ kind: "extend" })}
            >
              Extend validity
            </Button>
            <Button
              variant="secondary"
              icon={<Layers size={15} />}
              onClick={() => {
                setPlanId(x.planId && x.planId !== "trial" ? x.planId : "pro");
                setAct({ kind: "plan" });
              }}
            >
              Change plan
            </Button>
            {x.suspended ? (
              <Button
                icon={<RotateCcw size={15} />}
                onClick={() => setAct({ kind: "reactivate" })}
              >
                Reactivate
              </Button>
            ) : (
              <Button
                variant="danger"
                icon={<Ban size={15} />}
                onClick={() => setAct({ kind: "suspend" })}
              >
                Suspend
              </Button>
            )}
          </>
        }
      />

      {/* Top 4 Pastel Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="pastel-card-honey rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            Subscription Plan
          </div>
          <div className="mt-1 text-xl font-extrabold">{planName(x.planId)}</div>
          <div className="mt-0.5 text-xs font-medium opacity-75">
            {currentPlan
              ? `${rupee(currentPlan.monthly)}/mo · ${
                  currentPlan.seats === "Unlimited"
                    ? "Unlimited seats"
                    : `${currentPlan.seats} seats`
                }`
              : "14-day evaluation"}
          </div>
        </div>
        <div className="pastel-card-sky rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            Active Users / Seats
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold tabular">
            {x.users.filter((u) => u.active).length} / {x.users.length}
          </div>
          <div className="mt-0.5 text-xs font-medium opacity-75">
            Owner + staff, crew &amp; editors
          </div>
        </div>
        <div className="pastel-card-lavender rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            CRM Activity
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold tabular">
            {x.usage.projects} Projects · {x.usage.leads} Leads
          </div>
          <div className="mt-0.5 text-xs font-medium opacity-75">
            {x.usage.waMessages} WhatsApp messages sent
          </div>
        </div>
        <div className="pastel-card-peach rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            Storage &amp; Total Paid
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold tabular">
            {(x.usage.storageMb / 1024).toFixed(1)} GB
          </div>
          <div className="mt-0.5 text-xs font-medium opacity-75">
            {rupee(pays.reduce((acc, p) => acc + p.total, 0))} lifetime billing
          </div>
        </div>
      </div>

      {/* Main 2-Column Details */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. Brand & Business Details (Pulled from Settings) */}
        <Card>
          <CardHeader
            icon={<Building2 size={18} />}
            title="Brand & Business Profile"
            subtitle="Pulled live from Studio Settings → Brand & Business"
            right={
              <Button
                size="sm"
                variant="secondary"
                icon={<Pencil size={13} />}
                onClick={openEditModal}
              >
                Edit
              </Button>
            }
          />
          <div className="space-y-2.5 px-5 pb-5 text-sm">
            <Row k="Studio ID" v={<span className="font-mono font-bold">{x.studioCode ?? x.id}</span>} />
            <Row k="Brand Name" v={<span className="font-semibold">{x.name}</span>} />
            <Row
              k="Tagline"
              v={
                <span className="inline-flex items-center gap-1.5">
                  <Palette size={13} className="text-muted" />
                  {x.brand?.tagline || "—"}
                </span>
              }
            />
            {(x.brand?.website || x.brand?.instagram) && (
              <Row
                k="Social / Web"
                v={
                  <span className="text-xs">
                    {[x.brand?.website, x.brand?.instagram].filter(Boolean).join(" · ")}
                  </span>
                }
              />
            )}
            <div className="my-2 border-t border-line" />
            <Row k="Owner" v={<span className="font-semibold">{x.ownerName}</span>} />
            <Row
              k="Owner Email"
              v={
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={13} className="text-muted" />
                  {x.email}
                </span>
              }
            />
            <Row
              k="Phone"
              v={
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Phone size={13} className="text-muted" />
                  {x.phone || "—"}
                </span>
              }
            />
            <Row
              k="Address"
              v={
                <span className="inline-flex items-start gap-1.5">
                  <MapPin size={13} className="mt-0.5 shrink-0 text-muted" />
                  {x.address || "—"}
                </span>
              }
            />
            <Row k="State" v={x.state || "—"} />
            <Row
              k="GSTIN"
              v={<span className="font-mono">{x.gstin || "Not registered"}</span>}
            />
            <Row k="UPI ID" v={<span className="font-mono">{x.upi || "—"}</span>} />
            <Row
              k="Bank"
              v={
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Landmark size={13} className="text-muted" />
                  {x.bankName || "—"} ·{" "}
                  <span className="font-mono">
                    {shown ? x.accountNo || "—" : maskAcct(x.accountNo)}
                  </span>
                  {x.ifsc && (
                    <span className="font-mono text-muted">{x.ifsc}</span>
                  )}
                  {x.accountNo && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand"
                      onClick={() =>
                        shown ? setShown(false) : setAct({ kind: "reveal" })
                      }
                    >
                      {shown ? (
                        <>
                          <EyeOff size={12} />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye size={12} />
                          Reveal
                        </>
                      )}
                    </button>
                  )}
                </span>
              }
            />
          </div>
        </Card>

        {/* 2. Login Credentials, User IDs & Password Security */}
        <Card>
          <CardHeader
            icon={<Users size={18} />}
            title={`Login Accounts & User IDs (${x.users.filter((u) => u.active).length} active)`}
            subtitle="Member ID, Login Email/Phone, Role & Password security status"
            right={
              <Button
                size="sm"
                variant="secondary"
                icon={<KeyRound size={14} />}
                onClick={() => setAct({ kind: "reset", targetEmail: x.email })}
              >
                Reset Owner Password
              </Button>
            }
          />
          <div className="max-h-[300px] divide-y divide-line overflow-y-auto px-5 pb-3">
            {x.users.map((u, i) => (
              <div
                key={u.id ?? i}
                className={cn(
                  "flex flex-wrap items-center gap-2.5 py-2.5 text-sm",
                  !u.active && "opacity-50"
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <b className="truncate font-semibold">{u.name}</b>
                    <span className="rounded-md bg-field px-1.5 py-0.5 font-mono text-[10px] font-bold text-muted">
                      ID: {u.id ?? `u_${i + 1}`}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span>{u.email}</span>
                    <span>·</span>
                    <span className="font-mono text-[11px]">
                      Password: •••••••• ({u.passwordStatus ?? "Protected"})
                    </span>
                  </div>
                </div>
                <Badge tone={u.role === "Owner" ? "dark" : "info"}>
                  {u.role}
                </Badge>
                <button
                  type="button"
                  title={`Send reset link to ${u.email}`}
                  onClick={() => setAct({ kind: "reset", targetEmail: u.email })}
                  className="rounded-lg border border-line px-2 py-1 text-[11px] font-semibold text-muted transition hover:border-brand hover:text-ink"
                >
                  Reset
                </button>
              </div>
            ))}
          </div>

          {recentLogins.length > 0 && (
            <div className="border-t border-line px-5 py-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                Recent Studio Logins (Live Auth Audit)
              </div>
              <div className="space-y-1.5">
                {recentLogins.slice(0, 4).map((lg) => (
                  <div
                    key={lg.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-field/70 px-3 py-1.5 text-xs"
                  >
                    <span className="truncate">
                      <b>{lg.name}</b> ({lg.identifier}) ·{" "}
                      <span className="uppercase">{lg.portal}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-muted">
                      {ago(lg.at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="px-5 pb-5 pt-2">
            <InfoBar tone="neutral" icon={<Info size={15} />}>
              Passwords are stored encrypted (hashed) for security so raw
              passwords cannot be leaked. Use <b>Reset</b> to send an instant
              reset link to any studio user.
            </InfoBar>
          </div>
        </Card>

        {/* 3. Subscription Choices & Settings Snapshot */}
        <Card>
          <CardHeader
            icon={<Sliders size={18} />}
            title="Subscription Choices & Settings"
            subtitle="Plan features unlocked & studio workflow configuration"
          />
          <div className="space-y-4 px-5 pb-5 text-sm">
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                Enabled Plan Features ({planName(x.planId)})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(currentPlan?.features ?? [
                  "Leads & Proposals",
                  "Project & Shoot Calendar",
                  "Post-Production Board",
                  "Client Gallery Selection",
                ]).map((feat) => (
                  <span
                    key={feat}
                    className="pastel-pill-honey inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold"
                  >
                    <CheckCircle2 size={12} />
                    <span>{feat}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-xl bg-field/70 p-3">
                <div className="text-[11px] font-semibold text-muted">
                  Footage Handoff Time
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold">
                  {x.settings?.footageHandoffTime || "09:00"} IST
                </div>
              </div>
              <div className="rounded-xl bg-field/70 p-3">
                <div className="text-[11px] font-semibold text-muted">
                  Auto-Complete Projects
                </div>
                <div className="mt-0.5 text-sm font-bold">
                  {x.settings?.autoComplete ? "Enabled" : "Manual"}
                </div>
              </div>
              <div className="rounded-xl bg-field/70 p-3">
                <div className="text-[11px] font-semibold text-muted">
                  Deliverables / Album Presets
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold">
                  {x.settings?.deliverablesCount ?? 0} deliv. ·{" "}
                  {x.settings?.albumTemplatesCount ?? 0} albums
                </div>
              </div>
              <div className="rounded-xl bg-field/70 p-3">
                <div className="text-[11px] font-semibold text-muted">
                  WhatsApp Integration
                </div>
                <div className="mt-0.5 text-sm font-bold">
                  {x.settings?.whatsappConnected ? "Active" : "Not connected"}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* 4. View As Studio */}
        <Card>
          <CardHeader
            icon={<ShieldCheck size={18} />}
            title="Workspace Access & Support"
            subtitle="Open this studio's dashboard (logged in Admin Audit Log)"
          />
          <div className="space-y-4 px-5 pb-5 text-sm">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["Leads", x.usage.leads],
                ["Projects", x.usage.projects],
                ["Storage Used", `${(x.usage.storageMb / 1024).toFixed(1)} GB`],
                ["WhatsApp Sent", x.usage.waMessages],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl bg-field/70 p-3">
                  <div className="text-xs text-muted">{k}</div>
                  <div className="font-mono text-lg font-extrabold tabular">
                    {v}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {x.live ? (
                <Link
                  href="/dashboard"
                  target="_blank"
                  onClick={() =>
                    a.audit("Opened View as studio", x.name, "Support check")
                  }
                >
                  <Button icon={<ExternalLink size={15} />}>
                    Open {x.name} Dashboard
                  </Button>
                </Link>
              ) : (
                <Button
                  variant="secondary"
                  icon={<ExternalLink size={15} />}
                  onClick={() => {
                    a.audit("Opened View as studio", x.name, "Support check");
                    toast(
                      "Opens remote studio workspace (connect backend server)",
                      "info"
                    );
                  }}
                >
                  Open {x.name}
                </Button>
              )}
              <Link href="/settings" target="_blank">
                <Button variant="secondary">Open Studio Settings</Button>
              </Link>
            </div>
          </div>
        </Card>

        {/* 5. Subscription Payments & Invoices */}
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<Receipt size={18} />}
            iconTone="ok"
            title="Subscription Payments & GST Invoices"
            subtitle={`${pays.length} purchase${pays.length === 1 ? "" : "s"} · ${rupee(
              pays.reduce((acc, p) => acc + p.total, 0)
            )} incl. GST`}
          />
          <div className="overflow-x-auto px-1 pb-3">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-y border-line bg-page/50">
                <tr>
                  <Th>Paid on</Th>
                  <Th>Invoice</Th>
                  <Th>Plan</Th>
                  <Th>Months</Th>
                  <Th>Valid</Th>
                  <Th className="text-right">Amount</Th>
                  <Th className="text-right">GST</Th>
                  <Th className="text-right">Total</Th>
                  <Th>Payment ID</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pays.length === 0 && (
                  <tr>
                    <Td colSpan={9} className="py-6 text-center text-muted">
                      No purchases yet{st === "trial" ? " — on trial" : ""}.
                    </Td>
                  </tr>
                )}
                {pays.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      {dShort(p.paidAt.slice(0, 10))} {p.paidAt.slice(0, 4)}
                    </Td>
                    <Td className="font-medium">{p.invoiceNo}</Td>
                    <Td>{planName(p.planId)}</Td>
                    <Td>{p.months}</Td>
                    <Td className="text-muted">
                      {dShort(p.starts)} – {dShort(p.ends)}
                    </Td>
                    <Td className="text-right font-mono">{rupee(p.amount)}</Td>
                    <Td className="text-right font-mono">{rupee(p.gst)}</Td>
                    <Td className="text-right font-mono font-semibold">
                      {rupee(p.total)}
                    </Td>
                    <Td className="font-mono text-xs text-muted">
                      {p.paymentId}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Action Modal (Extend / Plan / Suspend / Reset / Reveal) */}
      <Modal
        open={!!act}
        onClose={close}
        title={
          act?.kind === "extend"
            ? "Extend validity"
            : act?.kind === "plan"
            ? "Change subscription plan"
            : act?.kind === "suspend"
            ? `Suspend ${x.name}?`
            : act?.kind === "reactivate"
            ? `Reactivate ${x.name}?`
            : act?.kind === "reset"
            ? "Send reset-password link"
            : "Reveal bank account"
        }
        width={440}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant={act?.kind === "suspend" ? "danger" : "primary"}
              disabled={!!needReason && reason.trim().length < 3}
              onClick={run}
            >
              {act?.kind === "reveal" ? "Reveal" : "Confirm"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {act?.kind === "extend" && (
            <Field label="Add days">
              <Select value={days} onChange={(e) => setDays(e.target.value)}>
                {["3", "7", "14", "30", "90"].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {act?.kind === "plan" && (
            <Field label="New Subscription Plan">
              <Select
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                {a.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {rupee(p.monthly)}/mo
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {act?.kind === "reset" && (
            <InfoBar tone="info">
              A secure password reset link will be sent to{" "}
              <b>{act.targetEmail || x.email}</b>.
            </InfoBar>
          )}
          {act?.kind === "suspend" && (
            <InfoBar tone="bad">
              All users of {x.name} are signed out immediately. Data is kept
              safely.
            </InfoBar>
          )}
          {act?.kind === "reveal" && (
            <InfoBar tone="warn">
              Revealing the full bank account number is recorded in the admin
              audit log.
            </InfoBar>
          )}
          {needReason && (
            <Field label="Reason (for Admin Audit Log)" required>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Paid via UPI, owner requested reset"
              />
            </Field>
          )}
        </div>
      </Modal>

      {/* Edit Brand & Business Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${x.name} — Brand & Business`}
        width={580}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveEdit}>Save Changes</Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Brand / Studio Name" required>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field label="Tagline">
            <Input
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
            />
          </Field>
          <Field label="Owner Name">
            <Input
              value={draft.ownerName}
              onChange={(e) =>
                setDraft({ ...draft, ownerName: e.target.value })
              }
            />
          </Field>
          <Field label="Owner Login Email">
            <Input
              type="email"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </Field>
          <Field label="Phone">
            <Input
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            />
          </Field>
          <Field label="State">
            <Input
              value={draft.state}
              onChange={(e) => setDraft({ ...draft, state: e.target.value })}
            />
          </Field>
          <Field label="Address" className="col-span-2">
            <Input
              value={draft.address}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            />
          </Field>
          <Field label="GSTIN">
            <Input
              value={draft.gstin}
              onChange={(e) => setDraft({ ...draft, gstin: e.target.value })}
            />
          </Field>
          <Field label="UPI ID">
            <Input
              value={draft.upi}
              onChange={(e) => setDraft({ ...draft, upi: e.target.value })}
            />
          </Field>
          <Field label="Bank Name">
            <Input
              value={draft.bankName}
              onChange={(e) => setDraft({ ...draft, bankName: e.target.value })}
            />
          </Field>
          <Field label="IFSC Code">
            <Input
              value={draft.ifsc}
              onChange={(e) => setDraft({ ...draft, ifsc: e.target.value })}
            />
          </Field>
          <Field label="Update Note (Audit Log)" className="col-span-2">
            <Input
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="e.g. Updated GSTIN & business contact"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="grid grid-cols-[120px_1fr] gap-2">
    <span className="text-muted">{k}</span>
    <span className="min-w-0 break-words">{v}</span>
  </div>
);
