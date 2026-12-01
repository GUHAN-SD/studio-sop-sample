"use client";
import * as React from "react";
import Link from "next/link";
import {
  UserPlus, Search, MoreHorizontal, Pencil, Send, UserX, Trash2, Users,
  ShieldCheck, Check
} from "lucide-react";
import { useStore, seatLimit, PLAN_OF } from "@/lib/store";
import { phoneE164, phonePretty, uid, cn, rupee, TODAY } from "@/lib/format";
import type { Member, MemberType, AccessRole, Department, RateEntry } from "@/lib/types";
import { ACCESS_ROLES, OTHER_ROLES, accessRoleOf, typeForAccess, canSeeCosts } from "@/lib/session";
import { useSearchParams } from "next/navigation";
import {
  Badge, Button, Confirm, Field, Input, Menu, MenuDivider,
  MenuItem, Modal, toast
} from "@/components/ui";
import {
  CloudboardProjectHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/project-management-nav";
import { SettingsNav } from "@/components/layout/settings-nav";

const Pill = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-colors",
      active ? "bg-ink text-white" : "bg-field text-ink/70 hover:bg-line"
    )}
  >
    {children}
  </button>
);

const PERMS = [
  "Manage team members",
  "Leads view & edit",
  "Proposals edit / send",
  "See crew cost & margin",
  "Projects & Shoots edit",
  "Payments view & record",
  "Expenses approve",
  "Post-production board",
  "Calendar edit",
  "Data Handover access",
];

const ROLES = [
  { name: "Owner", locked: true, perms: PERMS },
  { name: "Admin", locked: true, perms: PERMS },
  { name: "Event Manager", locked: false, perms: ["Projects & Shoots edit", "Calendar edit", "Data Handover access", "Expenses approve"] },
  { name: "Post Production Manager", locked: false, perms: ["Post-production board", "Projects & Shoots edit", "Data Handover access", "Calendar edit"] },
  { name: "Sales / Telecaller", locked: false, perms: ["Leads view & edit", "Proposals edit / send", "Calendar edit"] },
];

// Clean text-only roles requested by user (no icons)
const EVENT_CREW_ROLES = [
  { id: "event_manager", label: "Event Manager" },
  { id: "trad_photo", label: "Traditional Photographer" },
  { id: "trad_video", label: "Traditional Videographer" },
  { id: "candidate_photo", label: "Candidate Photographer" },
  { id: "candidate_video", label: "Candidate Videographer" },
  { id: "drone_pilot", label: "Drone Pilot" },
  { id: "spot_video_editor", label: "Spot Video Editor" },
  { id: "spot_photo_editor", label: "Spot Photo Editor" },
  { id: "album_designer_event", label: "Album Designer" },
];

const POST_PROD_ROLES = [
  { id: "post_prod_manager", label: "Post Production Manager" },
  { id: "trad_video_editor", label: "Traditional Video Editor" },
  { id: "candidate_video_editor", label: "Candidate Video Editor" },
  { id: "retoucher", label: "Retoucher" },
  { id: "album_designer_post", label: "Album Designer" },
];

const OFFICE_ADMIN_ROLES = [
  { id: "admin", label: "Admin", sub: "Full studio access & manage team members" },
  { id: "sales_telecaller", label: "Sales / Telecaller", sub: "Leads, calls & proposals" },
];

function AddMemberModal({ open, onClose, edit }: { open: boolean; onClose: () => void; edit?: Member }) {
  const s = useStore();
  const [f, setF] = React.useState({
    name: "",
    phone: "",
    email: "",
    access: "crew" as AccessRole,
    selectedRoles: [] as string[],
    payoutSingle: "",
    payoutFull: "",
    capacity: "1",
    external: false, // false = In-house Team, true = Freelancer
    status: "active" as "active" | "invited" | "inactive" | "on_leave",
    address: "", aadhaarLast4: "", aadhaarCopy: "", departments: [] as Department[], bankUpi: "", lang: "en" as "ta" | "en" | "both",
    leaveFrom: "", leaveTo: "", salary: "", pkg2: "", postAmount: "", postMode: "unit" as "unit" | "day", effective: new Date().toISOString().slice(0, 10),
  });
  const costs = canSeeCosts(s.session.role);

  React.useEffect(() => {
    if (open) {
      if (edit) {
        const parts = edit.roleLabel ? edit.roleLabel.split(" · ").map((p) => p.trim()) : [];
        const selected = new Set<string>();
        if (edit.type === "admin") selected.add("Admin");
        parts.forEach((p) => {
          if (p === "Admin") selected.add("Admin");
          if (p.includes("Sales") || p.includes("Telecaller")) selected.add("Sales / Telecaller");
          if (p.includes("Event Manager")) selected.add("Event Manager");
          if (p.includes("Traditional Photo")) selected.add("Traditional Photographer");
          if (p.includes("Traditional Video") && !p.includes("Editor")) selected.add("Traditional Videographer");
          if (p.includes("Traditional Video Editor")) selected.add("Traditional Video Editor");
          if (p.includes("Candidate Photo") || p.includes("Candid Photo")) selected.add("Candidate Photographer");
          if ((p.includes("Candidate Video") || p.includes("Candid Video")) && !p.includes("Editor")) selected.add("Candidate Videographer");
          if (p.includes("Candidate Video Editor") || p.includes("Candid Video Editor")) selected.add("Candidate Video Editor");
          if (p.includes("Drone")) selected.add("Drone Pilot");
          if (p.includes("Spot Video")) selected.add("Spot Video Editor");
          if (p.includes("Spot Photo")) selected.add("Spot Photo Editor");
          if (p.includes("Album Designer")) selected.add("Album Designer");
          if (p.includes("Retouch")) selected.add("Retoucher");
          if (p.includes("Post Production Manager")) selected.add("Post Production Manager");
        });
        edit.crewRoleIds?.forEach((id) => {
          const cr = s.crewRoles.find((r) => r.id === id);
          if (cr) {
            if (cr.name.includes("Traditional Photo")) selected.add("Traditional Photographer");
            if (cr.name.includes("Traditional Video")) selected.add("Traditional Videographer");
            if (cr.name.includes("Candidate Photo") || cr.name.includes("Candid Photo")) selected.add("Candidate Photographer");
            if (cr.name.includes("Candidate Video") || cr.name.includes("Candid Video")) selected.add("Candidate Videographer");
            if (cr.name.includes("Drone")) selected.add("Drone Pilot");
            if (cr.name.includes("Spot Video")) selected.add("Spot Video Editor");
            if (cr.name.includes("Spot Photo")) selected.add("Spot Photo Editor");
            if (cr.name.includes("Album Designer")) selected.add("Album Designer");
            if (cr.name.includes("Event Manager")) selected.add("Event Manager");
          }
        });
        if (selected.size === 0 && edit.roleLabel) {
          selected.add(edit.roleLabel);
        }
        setF({
          name: edit.name,
          phone: edit.phone.replace(/^\+91/, ""),
          email: edit.email ?? "",
          access: accessRoleOf(edit),
          selectedRoles: Array.from(selected),
          payoutSingle: String(edit.payoutSingle ?? ""),
          payoutFull: String(edit.payoutFull ?? ""),
          capacity: String(edit.capacity ?? 1),
          external: !!edit.external,
          status: edit.status,
          address: edit.address ?? "", aadhaarLast4: edit.aadhaarLast4 ?? "", aadhaarCopy: edit.aadhaarCopy ?? "", departments: edit.departments ?? (edit.isCrew ? ["production"] : edit.isEditor ? ["post"] : edit.type === "staff" ? ["sales"] : edit.type === "admin" || edit.type === "owner" ? ["admin"] : []),
          lang: edit.lang ?? "en", bankUpi: edit.bankUpi ?? "", leaveFrom: edit.leaveFrom ?? "", leaveTo: edit.leaveTo ?? "", salary: String(edit.salary ?? ""), pkg2: String(edit.payoutPackage2 ?? ""),
          postAmount: String(edit.postAmount ?? ""), postMode: edit.postMode ?? "unit", effective: new Date().toISOString().slice(0, 10),
        });
      } else {
        setF({
          name: "",
          phone: "",
          email: "",
          access: "crew",
          selectedRoles: ["Traditional Photographer"],
          payoutSingle: "",
          payoutFull: "",
          capacity: "1",
          external: false,
          status: "active",
          address: "", aadhaarLast4: "", aadhaarCopy: "", departments: ["production"], bankUpi: "", lang: "en", leaveFrom: "", leaveTo: "", salary: "", pkg2: "", postAmount: "", postMode: "unit", effective: new Date().toISOString().slice(0, 10),
        });
      }
    }
  }, [open, edit, s.crewRoles]); // eslint-disable-line react-hooks/exhaustive-deps

  const digits = f.phone.replace(/\D/g, "");
  const hasCrewRole = f.selectedRoles.some((r) => EVENT_CREW_ROLES.some((ec) => ec.label === r));
  const hasEditorRole = f.selectedRoles.some((r) => POST_PROD_ROLES.some((pp) => pp.label === r));
  const hasAdminRole = f.selectedRoles.includes("Admin");
  const hasSalesRole = f.selectedRoles.includes("Sales / Telecaller");
  const isDualRole = hasCrewRole && hasEditorRole;

  const valid = f.name.trim().length > 1 && digits.length === 10 && f.selectedRoles.length > 0;

  const toggleRole = (roleLabel: string) => {
    setF((prev) => {
      const exists = prev.selectedRoles.includes(roleLabel);
      if (exists) {
        return { ...prev, selectedRoles: prev.selectedRoles.filter((r) => r !== roleLabel) };
      } else {
        return { ...prev, selectedRoles: [...prev.selectedRoles, roleLabel] };
      }
    });
  };

  const save = () => {
    const isCrew = hasCrewRole;
    const isEditor = hasEditorRole;
    const isAdmin = hasAdminRole;
    const isSales = hasSalesRole;

    const memberType: MemberType = f.access !== "crew" || edit?.accessRole ? typeForAccess(f.access) : isAdmin
      ? "admin"
      : isSales && !isCrew && !isEditor
      ? "staff"
      : isCrew || isEditor
      ? "production"
      : "staff";

    const roleLabel = f.selectedRoles.join(" · ") || (isAdmin ? "Admin" : isCrew ? "Crew" : isEditor ? "Editor" : "Staff");

    const crewRoleIds = s.crewRoles
      .filter((cr) =>
        f.selectedRoles.some(
          (r) => r.toLowerCase().includes(cr.name.toLowerCase()) || cr.name.toLowerCase().includes(r.toLowerCase())
        )
      )
      .map((cr) => cr.id);

    const m: Member = {
      id: edit?.id ?? uid("m"),
      name: f.name.trim(),
      email: f.email.trim() || undefined,
      phone: digits ? phoneE164(digits) : "",
      type: memberType,
      isCrew,
      isEditor,
      roleLabel,
      status: f.status,
      crewRoleIds,
      capacity: Number(f.capacity) || 1,
      payoutSingle: Number(f.payoutSingle) || undefined,
      payoutFull: Number(f.payoutFull) || undefined,
      external: f.external || f.access === "freelancer",
      accessRole: f.access,
      address: f.address.trim() || undefined,
      aadhaarLast4: f.aadhaarLast4 || undefined,
      aadhaarCopy: f.aadhaarCopy || undefined,
      departments: f.departments,
      bankUpi: f.bankUpi.trim() || undefined,
      lang: f.lang,
      leaveFrom: f.status === "on_leave" ? f.leaveFrom || undefined : undefined,
      leaveTo: f.status === "on_leave" ? f.leaveTo || undefined : undefined,
      salary: Number(f.salary) || undefined,
      payoutPackage2: Number(f.pkg2) || undefined,
      postAmount: Number(f.postAmount) || undefined,
      postMode: f.postMode,
      rateHistory: edit?.rateHistory,
    };
    // Ch 6.2: every rate change keeps history with an effective date
    const changed = (edit?.payoutSingle ?? 0) !== (m.payoutSingle ?? 0) || (edit?.payoutFull ?? 0) !== (m.payoutFull ?? 0) || (edit?.payoutPackage2 ?? 0) !== (m.payoutPackage2 ?? 0) || (edit?.salary ?? 0) !== (m.salary ?? 0) || (edit?.postAmount ?? 0) !== (m.postAmount ?? 0);
    if (edit && changed) {
      const old: RateEntry = { effective: "1970-01-01", half: edit.payoutSingle, full: edit.payoutFull, pkg2: edit.payoutPackage2, salary: edit.salary, postAmount: edit.postAmount, postMode: edit.postMode };
      const hist = edit.rateHistory?.length ? edit.rateHistory : [old];
      m.rateHistory = [...hist, { effective: f.effective, half: m.payoutSingle, full: m.payoutFull, pkg2: m.payoutPackage2, salary: m.salary, postAmount: m.postAmount, postMode: m.postMode }];
    } else if (!edit && (m.payoutFull || m.salary || m.postAmount)) {
      m.rateHistory = [{ effective: f.effective, half: m.payoutSingle, full: m.payoutFull, pkg2: m.payoutPackage2, salary: m.salary, postAmount: m.postAmount, postMode: m.postMode }];
    }

    s.upsert("members", m);
    // On leave (with dates) blocks the person on the calendar so they cannot be allocated
    if (m.status === "on_leave" && m.leaveFrom && m.leaveTo) s.upsert("blocks", { id: `leave_${m.id}`, type: "personal", title: "On leave", start: m.leaveFrom, end: m.leaveTo, memberId: m.id });
    else if (s.blocks.some((b) => b.id === `leave_${m.id}`)) s.remove("blocks", `leave_${m.id}`);

    if (!edit) {
      if (m.phone) {
        s.sendWhatsApp({
          to: m.phone,
          toName: m.name,
          template: "team_invite",
          text: `Hi ${m.name}, you have been added to ${s.brand.name} as ${roleLabel}. Login to your studio portal: ${typeof window !== "undefined" ? window.location.origin : ""}/login`,
        });
      }
      s.log("Team", "Created", `Added team member ${m.name} (${f.external ? "Freelancer" : "In-house"}) as ${roleLabel}`, "/team");
    } else {
      s.log("Team", "Updated", `Updated team member ${m.name} (${f.external ? "Freelancer" : "In-house"}) - ${roleLabel}`, "/team", [
        ...(edit.roleLabel !== roleLabel ? [{ field: "Skills", from: edit.roleLabel ?? "", to: roleLabel }] : []),
        ...(accessRoleOf(edit) !== f.access ? [{ field: "Access role", from: ACCESS_ROLES.find((r) => r.id === accessRoleOf(edit))?.label ?? "", to: ACCESS_ROLES.find((r) => r.id === f.access)?.label ?? "" }] : []),
      ]);
    }

    toast(edit ? "Member updated successfully!" : "Team member added successfully!", "ok");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={edit ? "Edit Team Member" : "Add Team Member"}
      width={620}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid}>
            {edit ? "Save Changes" : "Add Member"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {/* Name & Phone (No icons) */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full Name" required>
            <Input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="e.g. Rahul Sharma"
              autoFocus
            />
          </Field>
          <Field label="Phone (WhatsApp Number)" required>
            <Input
              inputMode="tel"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
              placeholder="98765 43210"
            />
          </Field>
        </div>

        {/* Email (No icon) */}
        <Field label="Email Address" helper="Required for Admin & Staff dashboard login">
          <Input
            type="email"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            placeholder="member@example.com"
          />
        </Field>

        {/* Access role: one per member (spec Ch 2). Skills below are separate. */}
        <Field label="Access role" helper={ACCESS_ROLES.find((r) => r.id === f.access)?.can}>
          <select
            value={f.access}
            disabled={edit?.type === "owner"}
            onChange={(e) => {
              const a = e.target.value as AccessRole;
              setF({ ...f, access: a, external: a === "freelancer" ? true : a === "owner" || a === "admin" || a === "lead_manager" ? false : f.external });
            }}
            className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm"
          >
            {ACCESS_ROLES.filter((r) => r.id !== "owner" || edit?.type === "owner").map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </Field>

        <Field label="Reminder language" helper="Language of the WhatsApp shoot reminders sent to this person">
          <select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value as typeof f.lang })} className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm">
            <option value="en">English</option><option value="ta">தமிழ் (Tamil)</option><option value="both">Tamil + English</option>
          </select>
        </Field>
        <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Optional" /></Field>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-gray-800">Department <span className="font-normal text-muted">(can be more than one)</span></div>
          <div className="flex flex-wrap gap-2">
            {([["production", "Production"], ["post", "Post-production"], ["sales", "Sales (lead manager)"], ["admin", "Admin"]] as [Department, string][]).map(([id, label]) => {
              const on = f.departments.includes(id);
              return <button key={id} type="button" onClick={() => setF({ ...f, departments: on ? f.departments.filter((d) => d !== id) : [...f.departments, id] })} className={cn("rounded-full border px-3 py-1.5 text-[13px]", on ? "border-brand bg-brand-soft text-brand" : "border-line")}>{label}</button>;
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status">
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as typeof f.status })} className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm">
              <option value="active">Active</option><option value="invited">Invited</option><option value="inactive">Inactive</option><option value="on_leave">On leave</option>
            </select>
          </Field>
          {f.status === "on_leave" && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="From"><Input type="date" value={f.leaveFrom} onChange={(e) => setF({ ...f, leaveFrom: e.target.value })} /></Field>
              <Field label="To"><Input type="date" value={f.leaveTo} min={f.leaveFrom} onChange={(e) => setF({ ...f, leaveTo: e.target.value })} /></Field>
            </div>
          )}
        </div>

        {costs && (
          <div className="space-y-3 rounded-xl border border-line bg-page/40 p-3.5">
            <div className="text-xs font-semibold text-gray-800">Aadhaar &amp; payout details <span className="font-normal text-muted">(visible to Owner/Admin only)</span></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Aadhaar — last 4 digits" helper="Store only the last 4; collect with written consent">
                <Input inputMode="numeric" maxLength={4} value={f.aadhaarLast4} onChange={(e) => setF({ ...f, aadhaarLast4: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="1234" />
              </Field>
              <Field label="Masked copy (image/PDF)" helper={f.aadhaarCopy ? "Copy attached" : "Number must be masked, max 2 MB"}>
                <input type="file" accept="image/*,application/pdf" className="text-xs" onChange={(e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  if (file.size > 2_000_000) return toast("File is too big (max 2 MB)", "bad");
                  const r = new FileReader(); r.onload = () => setF((x) => ({ ...x, aadhaarCopy: String(r.result) })); r.readAsDataURL(file);
                }} />
              </Field>
            </div>
            <Field label="Bank / UPI for payouts"><Input value={f.bankUpi} onChange={(e) => setF({ ...f, bankUpi: e.target.value })} placeholder="UPI id or bank account (optional)" /></Field>
          </div>
        )}

        {/* Team Type (In-house Team / Freelancer) placed right after Email Address */}
        <div className="rounded-xl border border-line bg-page/40 p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-gray-800">Team Type:</div>
          <div className="flex flex-wrap items-center gap-6 pt-0.5">
            <label
              onClick={() => setF({ ...f, external: false })}
              className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-800 select-none hover:text-brand transition-colors"
            >
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-md border transition-colors",
                  !f.external ? "border-brand bg-brand text-white" : "border-gray-300 bg-white"
                )}
              >
                {!f.external && <Check size={13} strokeWidth={3} />}
              </span>
              <span>In-house Team</span>
            </label>

            <label
              onClick={() => setF({ ...f, external: true })}
              className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-800 select-none hover:text-brand transition-colors"
            >
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-md border transition-colors",
                  f.external ? "border-brand bg-brand text-white" : "border-gray-300 bg-white"
                )}
              >
                {f.external && <Check size={13} strokeWidth={3} />}
              </span>
              <span>Freelancer</span>
            </label>
          </div>
        </div>

        {/* Dual Role Alert (No icon) */}
        {isDualRole && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-900">
            <span className="font-semibold">Dual Role Active:</span> This team member shoots at events and also handles post-production editing.
          </div>
        )}

        {hasAdminRole && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
            <span className="font-semibold">Admin Access:</span> This member can view, edit, and change all team members, manage projects, and oversee studio operations.
          </div>
        )}

        {/* 1. Event & Shoot Crew Section (No icons) */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-700">
            <span>1. Event & Shoot Crew</span>
            <span className="text-[11px] font-normal text-muted lowercase">click to toggle</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EVENT_CREW_ROLES.map((r) => {
              const selected = f.selectedRoles.includes(r.label);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRole(r.label)}
                  className={cn(
                    "rounded-xl border p-2.5 text-center text-xs font-medium transition-all cursor-pointer truncate",
                    selected
                      ? "border-brand bg-brand-soft text-brand font-semibold shadow-xs ring-1 ring-brand/30"
                      : "border-line bg-card text-ink hover:bg-field"
                  )}
                >
                  <span className="truncate">{r.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Post Production Section (No icons) */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-700">
            <span>2. Post Production</span>
            <span className="text-[11px] font-normal text-muted lowercase">click to toggle</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {POST_PROD_ROLES.map((r) => {
              const selected = f.selectedRoles.includes(r.label);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRole(r.label)}
                  className={cn(
                    "rounded-xl border p-2.5 text-center text-xs font-medium transition-all cursor-pointer truncate",
                    selected
                      ? "border-violet bg-teal-soft text-[#6B4A3A] font-semibold shadow-xs ring-1 ring-violet/30"
                      : "border-line bg-card text-ink hover:bg-field"
                  )}
                >
                  <span className="truncate">{r.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Office & Management Section (No icons) */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-700">
            <span>3. Office, Sales & Management</span>
            <span className="text-[11px] font-normal text-muted lowercase">click to toggle</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {OFFICE_ADMIN_ROLES.map((r) => {
              const selected = f.selectedRoles.includes(r.label);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRole(r.label)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-all cursor-pointer",
                    selected
                      ? "border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-500/30 shadow-xs"
                      : "border-line bg-card text-ink hover:bg-field"
                  )}
                >
                  <div className="text-xs font-semibold">{r.label}</div>
                  <div className="text-[11px] text-muted mt-0.5">{r.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Roles Preview */}
        {f.selectedRoles.length > 0 && (
          <div className="rounded-xl border border-line bg-page/60 p-3 space-y-1">
            <div className="text-[11px] font-medium text-muted uppercase tracking-wider">Designation Preview:</div>
            <div className="text-xs font-semibold text-gray-900">
              {f.external ? "Freelancer" : "In-house"} · {f.selectedRoles.join(" · ")}
            </div>
          </div>
        )}

        {/* Rate card = cost to the studio (Ch 6.2) — Owner/Admin only */}
        {costs && (
          <div className="rounded-xl border border-line bg-page/40 p-3.5 space-y-3">
            <div className="text-xs font-semibold text-gray-800">Rate card (cost to the studio)</div>
            {!f.external && (
              <Field label="Monthly salary (₹)" helper="Project P&amp;L uses salary ÷ 26 working days × days on the project (can be switched off in Roles &amp; Permissions)">
                <Input inputMode="numeric" value={f.salary} onChange={(e) => setF({ ...f, salary: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 25000" />
              </Field>
            )}
            {f.external && hasCrewRole && (
              <div className="grid grid-cols-3 gap-3">
                <Field label="Half-day (₹)"><Input inputMode="numeric" value={f.payoutSingle} onChange={(e) => setF({ ...f, payoutSingle: e.target.value.replace(/\D/g, "") })} placeholder="5000" /></Field>
                <Field label="One-day (₹)"><Input inputMode="numeric" value={f.payoutFull} onChange={(e) => setF({ ...f, payoutFull: e.target.value.replace(/\D/g, "") })} placeholder="10000" /></Field>
                <Field label="2-day package (₹)" helper="Applies when they cover consecutive days"><Input inputMode="numeric" value={f.pkg2} onChange={(e) => setF({ ...f, pkg2: e.target.value.replace(/\D/g, "") })} placeholder="17500" /></Field>
              </div>
            )}
            {f.external && hasEditorRole && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Post-production rate (₹)"><Input inputMode="numeric" value={f.postAmount} onChange={(e) => setF({ ...f, postAmount: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 3000" /></Field>
                <Field label="Charged"><select value={f.postMode} onChange={(e) => setF({ ...f, postMode: e.target.value as "unit" | "day" })} className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm"><option value="unit">Per deliverable (album sheet / video / reel)</option><option value="day">Per day</option></select></Field>
              </div>
            )}
            {!f.external && hasCrewRole && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Half-day override (₹)" helper="Optional"><Input inputMode="numeric" value={f.payoutSingle} onChange={(e) => setF({ ...f, payoutSingle: e.target.value.replace(/\D/g, "") })} /></Field>
                <Field label="One-day override (₹)" helper="Optional"><Input inputMode="numeric" value={f.payoutFull} onChange={(e) => setF({ ...f, payoutFull: e.target.value.replace(/\D/g, "") })} /></Field>
              </div>
            )}
            <Field label="New rates apply from" helper="Projects use the rate valid on the shoot date"><Input type="date" value={f.effective} onChange={(e) => setF({ ...f, effective: e.target.value })} /></Field>
            {(edit?.rateHistory?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-line bg-card p-2 text-[11.5px]">
                <div className="mb-1 font-semibold text-muted">Rate history</div>
                {[...(edit?.rateHistory ?? [])].reverse().map((r, i) => (
                  <div key={i} className="flex justify-between py-0.5"><span>{r.effective === "1970-01-01" ? "Earlier" : r.effective}</span><span className="tabular">{[r.half && `½d ${rupee(r.half)}`, r.full && `1d ${rupee(r.full)}`, r.pkg2 && `2d ${rupee(r.pkg2)}`, r.salary && `salary ${rupee(r.salary)}`, r.postAmount && `post ${rupee(r.postAmount)}`].filter(Boolean).join(" · ") || "—"}</span></div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Post Production Daily Capacity (No icons) */}
        {hasEditorRole && (
          <div className="rounded-xl border border-line bg-page/40 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-gray-800">
              Post Production Capacity
            </div>
            <Field label="Daily Capacity" helper="e.g. Album Designer = 15 sheets/day; Video Editor = 2 reels/day">
              <Input
                inputMode="numeric"
                value={f.capacity}
                onChange={(e) => setF({ ...f, capacity: e.target.value.replace(/\D/g, "") })}
                placeholder="1"
              />
            </Field>
          </div>
        )}

      </div>
    </Modal>
  );
}

function TeamInner() {
  const s = useStore();
  const sp = useSearchParams();
  const [tab, setTab] = React.useState<"members" | "roles">(sp.get("tab") === "roles" ? "roles" : "members");
  React.useEffect(() => { if (sp.get("tab") === "roles") setTab("roles"); }, [sp]);
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("all");
  const [type, setType] = React.useState("all");
  const [dept, setDept] = React.useState<"all" | "crew" | "editor" | "sales" | "admin">("all");
  const [detail, setDetail] = React.useState<Member | null>(null);
  const [sub, setSub] = React.useState("all");
  const [role, setRole] = React.useState("all");
  const [addMember, setAddMember] = React.useState<{ open: boolean; edit?: Member }>({ open: false });
  const [upgrade, setUpgrade] = React.useState(false);
  const [remove, setRemove] = React.useState<Member | null>(null);

  const lim = seatLimit(s.subscription);
  const seats = lim === "Unlimited" ? Infinity : lim;
  const planName = s.subscription.planId === "trial" ? "your trial" : PLAN_OF(s.subscription)?.name ?? "your plan";
  const used = s.members.filter((m) => m.status !== "inactive").length;

  const list0 = (ty: string) => s.members.filter((m) => (ty === "crew" ? m.isCrew : m.isEditor)).length;
  const subOptions: { value: string; label: string }[] = dept === "crew"
    ? s.crewRoles.filter((r) => s.members.some((m) => m.isCrew && m.crewRoleIds.includes(r.id))).map((r) => ({ value: r.id, label: r.name }))
    : dept === "editor"
      ? Array.from(new Set(s.members.filter((m) => m.isEditor).map((m) => m.roleLabel).filter(Boolean))).map((l) => ({ value: l as string, label: l as string }))
      : [];

  const list = s.members
    .filter((m) => status === "all" || m.status === status)
    .filter((m) => {
      if (type === "all") return true;
      if (type === "inhouse") return !m.external;
      if (type === "freelancer") return !!m.external;
      if (type === "admin") return m.type === "admin" || m.type === "owner";
      if (type === "staff") return m.type === "staff";
      if (type === "crew") return m.isCrew;
      if (type === "editor") return m.isEditor;
      return true;
    })
    .filter((m) => {
      if (role === "all") return true;
      if (type === "crew") return m.crewRoleIds.includes(role);
      if (type === "editor") return (m.roleLabel ?? "") === role;
      return true;
    })
    .filter((m) => (dept === "all" ? true : dept === "crew" ? m.isCrew || !!m.departments?.includes("production") : dept === "editor" ? m.isEditor || !!m.departments?.includes("post") : dept === "sales" ? m.type === "staff" || !!m.departments?.includes("sales") : m.type === "admin" || m.type === "owner" || !!m.departments?.includes("admin")))
    .filter((m) => (sub === "all" ? true : dept === "crew" ? m.crewRoleIds.includes(sub) : (m.roleLabel ?? "") === sub))
    .filter((m) => {
      const t = q.toLowerCase();
      return (
        !t ||
        m.name.toLowerCase().includes(t) ||
        (m.email ?? "").includes(t) ||
        (m.roleLabel ?? "").toLowerCase().includes(t) ||
        m.phone.includes(t.replace(/\s/g, ""))
      );
    });

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title="Team management"
        subtitle={
          seats === Infinity
            ? `${used} members · unlimited users on Business`
            : `${used}/${seats} members · ${Math.max(0, seats - used)} user${
                seats - used === 1 ? "" : "s"
              } left on ${planName}`
        }
        breadcrumbLabel="Team management"
        breadcrumbCount={s.members.length}
        icon={<Users size={15} />}
        actions={
          <button
            type="button"
            onClick={() =>
              used >= seats ? setUpgrade(true) : setAddMember({ open: true })
            }
            className={CLOUDBOARD_BTN_PRIMARY}
          >
            <UserPlus size={15} />
            <span>Add Member</span>
          </button>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <SettingsNav />

        <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <CloudboardPillTabs<"members" | "roles">
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "members",
                label: "Members",
                icon: <Users size={15} />,
                count: s.members.length,
              },
              {
                value: "roles",
                label: "Roles & Permissions",
                icon: <ShieldCheck size={15} />,
                count: ACCESS_ROLES.length + OTHER_ROLES.length,
              },
            ]}
          />

          {tab === "members" && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
                />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search by name, role, email or phone…"
                  className="h-[42px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] pl-10 pr-4 text-[13px] font-medium text-[#1C0D06] placeholder:text-[#6E5340] outline-none transition focus:border-[#C48A5A] focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:flex-nowrap">
                <div className="w-full sm:w-[140px]">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="h-[42px] w-full cursor-pointer rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
                  >
                    <option value="all">All</option>
                    <option value="active">Active</option>
                    <option value="invited">Invited</option>
                    <option value="inactive">Inactive</option>
                    <option value="on_leave">On leave</option>
                  </select>
                </div>

                <div className="w-full sm:w-[180px]">
                  <select
                    value={dept}
                    onChange={(e) => {
                      setDept(
                        e.target.value as
                          | "all"
                          | "crew"
                          | "editor"
                          | "sales"
                          | "admin"
                      );
                      setSub("all");
                    }}
                    aria-label="Department"
                    className="h-[42px] w-full cursor-pointer rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
                  >
                    <option value="all">All departments</option>
                    <option value="crew">Production</option>
                    <option value="editor">Post-production</option>
                    <option value="sales">Sales (lead manager)</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>

                {(dept === "crew" || dept === "editor") && (
                  <div className="w-full sm:w-[210px]">
                    <select
                      value={sub}
                      onChange={(e) => setSub(e.target.value)}
                      aria-label="Type"
                      className="h-[42px] w-full cursor-pointer rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
                    >
                      <option value="all">
                        {dept === "crew"
                          ? "All production types"
                          : "All post-production types"}
                      </option>
                      {subOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="w-full sm:w-[180px]">
                  <select
                    value={type}
                    onChange={(e) => {
                      setType(e.target.value);
                      setRole("all");
                    }}
                    className="h-[42px] w-full cursor-pointer rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
                  >
                    <option value="all">All types</option>
                    <option value="inhouse">In-house Team</option>
                    <option value="freelancer">Freelancers</option>
                    <option value="admin">Admin / Owner</option>
                    <option value="crew">Production</option>
                    <option value="editor">Post Production</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {tab === "members" ? (
          <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
            {list.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E7D6C1] text-[#C48A5A]">
                  <Users size={28} />
                </span>
                <div className="mt-4 text-[17px] font-bold text-[#1C0D06]">
                  {q || status !== "all" || type !== "all"
                    ? "No matching members"
                    : "No team members yet"}
                </div>
                <p className="mt-1 text-[13.5px] text-[#6E5340]">
                  {q || status !== "all" || type !== "all"
                    ? "Try a different search or filter."
                    : "Add crew, video editors, and managers to collaborate with you."}
                </p>
                <button
                  type="button"
                  onClick={() => setAddMember({ open: true })}
                  className={cn("mt-5", CLOUDBOARD_BTN_PRIMARY)}
                >
                  <UserPlus size={15} />
                  <span>Add Member</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                      <th className="px-5 py-3.5">Member</th>
                      <th className="px-4 py-3.5">Type</th>
                      <th className="px-4 py-3.5">Designation / Roles</th>
                      <th className="px-4 py-3.5">Payout / Capacity</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7D6C1]">
                    {list.map((m, idx) => (
                      <tr
                        key={m.id}
                        className={cn(
                          "group transition-colors hover:bg-[#FAF6F0]",
                          m.status === "inactive" && "opacity-60"
                        )}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CloudboardClientTile name={m.name} index={idx} />
                            <div>
                              <button
                                type="button"
                                onClick={() => setDetail(m)}
                                className="text-left text-[13.5px] font-bold text-[#1C0D06] transition group-hover:text-[#1C0D06] hover:underline"
                              >
                                {m.name}
                              </button>
                              <div className="text-xs text-[#6E5340]">
                                {phonePretty(m.phone)}
                                {m.email && ` · ${m.email}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            {m.external ? (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                                Freelancer
                              </span>
                            ) : (
                              <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-bold text-[#6B4A3A]">
                                In-house
                              </span>
                            )}
                            {m.type === "owner" && (
                              <span className="rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-bold text-white">
                                Owner
                              </span>
                            )}
                            {m.type === "admin" && (
                              <span className="rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-bold text-white">
                                Admin
                              </span>
                            )}
                            {m.type === "staff" && (
                              <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold text-[#1C0D06]">
                                Staff
                              </span>
                            )}
                            {m.isCrew && (
                              <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold text-[#C48A5A]">
                                Crew
                              </span>
                            )}
                            {m.isEditor && (
                              <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold text-[#C48A5A]">
                                Editor
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-[#4A3326]">
                          {m.roleLabel}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#4A3326]">
                          {m.isCrew && m.payoutFull
                            ? `${rupee(m.payoutSingle ?? 0)} / ${rupee(
                                m.payoutFull
                              )}`
                            : ""}
                          {m.isEditor
                            ? `${m.isCrew ? " · " : ""}${m.capacity}/day`
                            : ""}
                          {!m.isCrew && !m.isEditor && "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold",
                              m.status === "active"
                                ? "bg-[#FAF6F0] text-[#6B4A3A]"
                                : m.status === "invited" ||
                                  m.status === "on_leave"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-[#FAF6F0] text-[#6E5340]"
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                m.status === "active"
                                  ? "bg-[#C48A5A]"
                                  : m.status === "invited" ||
                                    m.status === "on_leave"
                                  ? "bg-amber-500"
                                  : "bg-[#6E5340]"
                              )}
                            />
                            {m.status === "on_leave"
                              ? "On leave"
                              : m.status[0].toUpperCase() + m.status.slice(1)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {m.type !== "owner" && (
                            <Menu
                              trigger={(t) => (
                                <button
                                  onClick={t}
                                  aria-label="More"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#4A3326] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                                >
                                  <MoreHorizontal size={16} />
                                </button>
                              )}
                            >
                              {(close) => (
                                <>
                                  <MenuItem
                                    icon={<Pencil size={15} />}
                                    onClick={() => {
                                      close();
                                      setAddMember({ open: true, edit: m });
                                    }}
                                  >
                                    Edit Roles &amp; Details
                                  </MenuItem>
                                  {m.status === "invited" && (
                                    <MenuItem
                                      icon={<Send size={15} />}
                                      onClick={() => {
                                        close();
                                        toast("Invite resent via WhatsApp");
                                      }}
                                    >
                                      Resend Invite
                                    </MenuItem>
                                  )}
                                  {m.status === "invited" && (
                                    <MenuItem
                                      icon={<Check size={15} />}
                                      onClick={() => {
                                        close();
                                        s.patch("members", m.id, {
                                          status: "active",
                                        });
                                        toast("Marked active");
                                      }}
                                    >
                                      Mark Active
                                    </MenuItem>
                                  )}
                                  <MenuItem
                                    icon={<UserX size={15} />}
                                    onClick={() => {
                                      close();
                                      s.patch("members", m.id, {
                                        status:
                                          m.status === "inactive"
                                            ? "active"
                                            : "inactive",
                                      });
                                      s.log(
                                        "Team",
                                        "Updated",
                                        `${
                                          m.status === "inactive"
                                            ? "Reactivated"
                                            : "Deactivated"
                                        } ${m.name}`
                                      );
                                      toast(
                                        m.status === "inactive"
                                          ? "Reactivated"
                                          : "Deactivated — seat freed, history kept"
                                      );
                                    }}
                                  >
                                    {m.status === "inactive"
                                      ? "Reactivate"
                                      : "Deactivate"}
                                  </MenuItem>
                                  <MenuDivider />
                                  <MenuItem
                                    danger
                                    icon={<Trash2 size={15} />}
                                    onClick={() => {
                                      close();
                                      setRemove(m);
                                    }}
                                  >
                                    Remove Member
                                  </MenuItem>
                                </>
                              )}
                            </Menu>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {[...ACCESS_ROLES, ...OTHER_ROLES].map((r) => (
              <div
                key={r.id}
                className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-2 font-bold text-[#1C0D06]">
                    <ShieldCheck size={17} className="text-[#C48A5A]" />
                    {r.label}
                  </span>
                  {["owner", "admin"].includes(r.id) && (
                    <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold text-[#1C0D06]">
                      Default
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#6E5340]">{r.who}</p>
                <p className="mt-2 text-sm text-[#6B4A3A]">{r.can}</p>
                {"owner admin".includes(r.id) && (
                  <p className="mt-2 text-[11px] font-bold text-[#6B4A3A]">
                    Can see costs &amp; P&amp;L
                  </p>
                )}
                <p className="mt-2 text-[11px] font-medium text-[#6E5340]">
                  Members:{" "}
                  <b className="font-mono text-[#1C0D06]">
                    {s.members.filter((m) => accessRoleOf(m) === r.id).length}
                  </b>
                </p>
              </div>
            ))}
            {canSeeCosts(s.session.role) && (
              <label className="flex items-center gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-sm text-[#1C0D06] md:col-span-3">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#C48A5A]"
                  checked={s.business.allocateSalary !== false}
                  onChange={(e) => {
                    s.setBusiness({ allocateSalary: e.target.checked });
                    toast(
                      e.target.checked
                        ? "In-house salary is spread over shoot days for project P&L"
                        : "Salaries are kept in overheads only"
                    );
                  }}
                />
                <span>
                  Allocate in-house salary to projects per shoot day (salary ÷
                  26 × days). Switch off to keep salaries only in overheads.
                </span>
              </label>
            )}
            <p className="text-xs text-[#6E5340] md:col-span-3">
              Each member has one access role. Skills (Photographer, Editor,
              Album designer…) are set separately on the member. Costs are
              visible only to Owner and Admin.
            </p>
          </div>
        )}
      </div>

      {/* Member page: upcoming shoots, open tasks, earnings this month, payout status */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ""} width={560}>
        {detail && (() => {
          const month = TODAY.slice(0, 7);
          const slots = s.projects.filter((p) => p.stage !== "cancelled").flatMap((p) => p.events.filter((e) => !e.cancelled).flatMap((e) => e.slots.filter((x) => x.memberId === detail.id).map((x) => ({ p, e, x }))));
          const upcoming = slots.filter(({ e }) => e.date >= TODAY).sort((a, b) => a.e.date.localeCompare(b.e.date));
          const tasks = s.tasks.filter((tk) => tk.editorId === detail.id && tk.status !== "done");
          const mine = slots.filter(({ e }) => e.date.slice(0, 7) === month);
          const earn = mine.reduce((a, { x }) => a + (x.payout || 0), 0);
          const paid = mine.filter(({ x }) => x.paid).reduce((a, { x }) => a + (x.payout || 0), 0);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{phonePretty(detail.phone)}</span>{detail.email && <span>· {detail.email}</span>}
                <Badge tone="neutral">{ACCESS_ROLES.find((r) => r.id === accessRoleOf(detail))?.label}</Badge>
                {detail.status === "on_leave" && <Badge tone="warn">On leave {detail.leaveFrom} → {detail.leaveTo}</Badge>}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-field p-3"><div className="text-xs text-muted">Upcoming shoots</div><div className="text-xl font-semibold tabular">{upcoming.length}</div></div>
                <div className="rounded-xl bg-field p-3"><div className="text-xs text-muted">Open tasks</div><div className="text-xl font-semibold tabular">{tasks.length}</div></div>
                {canSeeCosts(s.session.role) && <div className="rounded-xl bg-field p-3"><div className="text-xs text-muted">Earnings this month</div><div className="text-xl font-semibold tabular">{rupee(earn)}</div><div className="text-[11px] text-muted">Paid {rupee(paid)} · Pending {rupee(earn - paid)}</div></div>}
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Upcoming shoots</div>
                {upcoming.length === 0 && <p className="text-muted">None scheduled.</p>}
                {upcoming.slice(0, 8).map(({ p, e, x }) => (
                  <div key={x.id} className="flex justify-between border-t border-line py-1.5"><span>{e.date} · {p.clientName} — {e.name}</span><span className="text-xs text-muted">{x.status === "tentative" ? "Requested" : x.status}</span></div>
                ))}
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Open tasks</div>
                {tasks.length === 0 && <p className="text-muted">No open tasks.</p>}
                {tasks.slice(0, 8).map((tk) => <div key={tk.id} className="flex justify-between border-t border-line py-1.5"><span>{tk.title}</span><span className="text-xs text-muted">{tk.due ? `due ${tk.due}` : tk.status}</span></div>)}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Add / Edit Member Modal */}
      <AddMemberModal
        open={addMember.open}
        edit={addMember.edit}
        onClose={() => setAddMember({ open: false })}
      />

      {/* Upgrade Seats Modal */}
      <Modal
        open={upgrade}
        onClose={() => setUpgrade(false)}
        title="No seats left"
        width={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setUpgrade(false)}>
              Cancel
            </Button>
            <Link href="/billing">
              <Button>Upgrade</Button>
            </Link>
          </>
        }
      >
        <p className="text-sm text-muted">
          You&apos;ve used all {seats} users on {planName}. Deactivate a member, or upgrade — Studio 5 users, Pro 10, Business unlimited.
        </p>
      </Modal>

      {/* Confirm Remove */}
      <Confirm
        open={!!remove}
        onClose={() => setRemove(null)}
        danger
        title={`Remove ${remove?.name}?`}
        text="Their past assignments stay in history. They lose access immediately."
        confirmLabel="Remove"
        onConfirm={() => {
          if (remove) {
            s.patch("members", remove.id, { status: "inactive" });
            toast("Removed");
          }
        }}
      />
    </div>
  );
}

export default function TeamPage() {
  return (
    <React.Suspense fallback={null}>
      <TeamInner />
    </React.Suspense>
  );
}
