"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, Download, Building2, Plus } from "lucide-react";
import {
  useAdmin,
  liveStudio,
  studioStatus,
  type StudioAccount,
} from "@/lib/admin-store";
import { useStore } from "@/lib/store";
import { TODAY, cn, daysBetween, dShort, ago } from "@/lib/format";
import { STATUS_TONE, exportCsv } from "@/lib/admin-ui";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ChipRow,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Td,
  Th,
  toast,
} from "@/components/ui";

export default function StudiosPage() {
  const a = useAdmin();
  useStore((s) => s.subscription);
  useStore((s) => s.brand);
  useStore((s) => s.business);
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [plan, setPlan] = React.useState("all");
  const [status, setStatus] = React.useState("all");
  const [addOpen, setAddOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    name: "",
    ownerName: "",
    email: "",
    phone: "",
    city: "",
    state: "Tamil Nadu",
    planId: "pro",
    gstin: "",
  });

  const studios: StudioAccount[] = [liveStudio(), ...a.studios];
  const planName = (id: string | null) =>
    id === "trial" ? "Trial" : a.plans.find((p) => p.id === id)?.name ?? "—";

  const list = studios
    .filter(
      (x) =>
        (plan === "all" || x.planId === plan) &&
        (status === "all" || studioStatus(x) === status)
    )
    .filter((x) => {
      const t = q.toLowerCase();
      return (
        !t ||
        [x.name, x.studioCode ?? x.id, x.ownerName, x.email, x.phone, x.city].some(
          (v) => v.toLowerCase().includes(t)
        )
      );
    })
    .sort((x, y) => (x.live ? -1 : y.live ? 1 : x.ends.localeCompare(y.ends)));

  const used = (x: StudioAccount) => x.users.filter((u) => u.active).length;
  const limit = (x: StudioAccount) =>
    x.planId === "trial"
      ? 10
      : a.plans.find((p) => p.id === x.planId)?.seats ?? "—";

  const handleAddStudio = () => {
    if (!form.name.trim() || !form.ownerName.trim() || !form.email.trim()) {
      toast("Enter studio name, owner name, and email", "bad");
      return;
    }
    const created = a.addStudio(form, "Onboarded from Super Admin Console");
    toast(`Added ${created.name} (${created.studioCode}) ✓`, "ok");
    setAddOpen(false);
    setForm({
      name: "",
      ownerName: "",
      email: "",
      phone: "",
      city: "",
      state: "Tamil Nadu",
      planId: "pro",
      gstin: "",
    });
    router.push(`/admin/studios/${created.id}`);
  };

  return (
    <>
      <PageHeader
        title="Photo Studios"
        subtitle={`${studios.length} photo studio accounts · click any studio to view Brand, Business, Subscriptions & Login IDs`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download size={16} />}
              onClick={() =>
                exportCsv(`studios-${TODAY}.csv`, [
                  [
                    "Studio ID",
                    "Studio",
                    "Owner",
                    "Email",
                    "Phone",
                    "City",
                    "State",
                    "Plan",
                    "Status",
                    "Start",
                    "End",
                    "Users",
                    "GSTIN",
                  ],
                  ...list.map((x) => [
                    x.studioCode ?? x.id,
                    x.name,
                    x.ownerName,
                    x.email,
                    x.phone,
                    x.city,
                    x.state,
                    planName(x.planId),
                    studioStatus(x),
                    x.started,
                    x.ends,
                    used(x),
                    x.gstin,
                  ]),
                ])
              }
            >
              Export CSV
            </Button>
            <Button icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>
              Add Studio
            </Button>
          </>
        }
      />

      <Card className="mb-4 space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <div className="min-w-[240px] flex-1">
            <Input
              icon={<Search size={16} />}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search studio ID, brand name, owner, email, phone, city"
              className="h-10"
            />
          </div>
          <div className="w-44">
            <Select
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              className="h-10"
            >
              <option value="all">All plans</option>
              <option value="trial">Trial</option>
              {a.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <ChipRow>
          {["all", "active", "trial", "expired", "suspended"].map((k) => (
            <Chip
              key={k}
              active={status === k}
              onClick={() => setStatus(k)}
              count={
                k === "all"
                  ? studios.length
                  : studios.filter((x) => studioStatus(x) === k).length
              }
            >
              {k === "all" ? "All" : k[0].toUpperCase() + k.slice(1)}
            </Chip>
          ))}
        </ChipRow>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="border-b border-line bg-page/50">
            <tr>
              <Th>Studio &amp; ID</Th>
              <Th>Owner / Login Email</Th>
              <Th>City</Th>
              <Th>Subscription</Th>
              <Th>Status</Th>
              <Th>Valid</Th>
              <Th className="text-right">Days left</Th>
              <Th className="text-right">Users</Th>
              <Th>Last login</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((x) => {
              const st = studioStatus(x);
              const left = daysBetween(TODAY, x.ends) + 1;
              return (
                <tr
                  key={x.id}
                  className="cursor-pointer transition hover:bg-page/60"
                  onClick={() => router.push(`/admin/studios/${x.id}`)}
                >
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={x.name} size={34} />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span>{x.name}</span>
                          {x.live && (
                            <span className="pastel-pill-sky rounded-full px-2 py-0.5 text-[10px] font-bold">
                              LIVE
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted">
                          {x.studioCode ?? x.id} · since {dShort(x.createdAt)}
                        </div>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <div className="font-medium">{x.ownerName}</div>
                    <div className="text-xs text-muted">
                      {x.email} · {x.phone}
                    </div>
                  </Td>
                  <Td className="text-muted">{x.city || "—"}</Td>
                  <Td>
                    <Badge tone="brand">{planName(x.planId)}</Badge>
                  </Td>
                  <Td>
                    <Badge tone={STATUS_TONE[st]} dot>
                      {st}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-muted">
                    {dShort(x.started)} – {dShort(x.ends)}
                  </Td>
                  <Td
                    className={cn(
                      "text-right font-mono tabular",
                      left <= 3 && st !== "expired"
                        ? "font-semibold text-warn"
                        : st === "expired"
                        ? "text-bad"
                        : ""
                    )}
                  >
                    {st === "expired" ? "0" : left}
                  </Td>
                  <Td className="text-right font-mono tabular">
                    {used(x)}/{limit(x) === "Unlimited" ? "∞" : limit(x)}
                  </Td>
                  <Td className="text-xs text-muted">{ago(x.lastLogin)}</Td>
                </tr>
              );
            })}
            {list.length === 0 && (
              <tr>
                <Td colSpan={9} className="py-10 text-center text-muted">
                  <Building2 size={20} className="mx-auto mb-2" />
                  No studios match.
                </Td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Photo Studio"
        width={520}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddStudio}>Create Studio</Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Studio / Brand Name" required className="col-span-2">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Royal Lens Photography"
            />
          </Field>
          <Field label="Owner Name" required>
            <Input
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              placeholder="e.g. Karthik Raja"
            />
          </Field>
          <Field label="Phone">
            <Input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
            />
          </Field>
          <Field label="Login Email" required className="col-span-2">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="owner@royallens.in"
            />
          </Field>
          <Field label="City">
            <Input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Chennai"
            />
          </Field>
          <Field label="State">
            <Input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              placeholder="Tamil Nadu"
            />
          </Field>
          <Field label="Subscription Plan">
            <Select
              value={form.planId}
              onChange={(e) => setForm({ ...form, planId: e.target.value })}
            >
              <option value="trial">14-Day Free Trial</option>
              {a.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="GSTIN (Optional)">
            <Input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              placeholder="33AAKPR1234L1Z2"
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
