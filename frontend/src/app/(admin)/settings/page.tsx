"use client";
import * as React from "react";
import Link from "next/link";
import { WhatsAppSettings } from "@/components/whatsapp-settings";
import { MessageTemplates } from "@/components/message-templates";
import { useSearchParams } from "next/navigation";
import { Plus, RotateCcw, Search, Trash2, MessageCircle, MessageSquare, Sheet, CreditCard, Mail, CheckCircle2, AlertTriangle, BellRing, Users, UsersRound, Package, Palette, Building2, Plug, HardDrive, User, Printer, Video, Image as ImageIcon, Save, Phone, MapPin, Globe } from "lucide-react";
import { useStore } from "@/lib/store";
import * as seed from "@/lib/seed";
import { cn, rupee, uid } from "@/lib/format";
import type { Deliverable, Preset, RateType } from "@/lib/types";
import { Badge, Button, Card, Confirm, DynIcon, Field, IconButton, InfoBar, Input, ItemCard, Modal, PageHeader, PillTabs, Progress, SectionTitle, Select, Stepper, Textarea, Toggle, toast } from "@/components/ui";
import { SettingsNav } from "@/components/layout/settings-nav";
import { OmniPrismMark } from "@/components/omni-icons";

type Tab = "brand" | "business" | "presets" | "deliverables" | "messages" | "integrations" | "storage";
const ICONS = ["Heart", "Sparkles", "Cake", "Baby", "Gift", "Briefcase", "Package", "Star", "Camera", "Building2", "User", "Music"];
const STATES = ["Tamil Nadu", "Kerala", "Karnataka", "Andhra Pradesh", "Telangana", "Puducherry", "Maharashtra", "Other"];

function SettingsInner() {
  const s = useStore();
  const params = useSearchParams();
  const [tab, setTab] = React.useState<Tab>((params.get("tab") as Tab) || "brand");
  React.useEffect(() => { const t = params.get("tab") as Tab | null; if (t) setTab(t); }, [params]);
  const [q, setQ] = React.useState("");
  const [reset, setReset] = React.useState(false);
  const [dl, setDl] = React.useState<Deliverable | null>(null);
  const [ps, setPs] = React.useState<Preset | null>(null);
  const [del, setDel] = React.useState<{ kind: "deliverables" | "presets"; id: string; name: string } | null>(null);
  const [brand, setBrand] = React.useState(s.brand);
  const [biz, setBiz] = React.useState(s.business);
  const [danger, setDanger] = React.useState("");
  const [dangerOpen, setDangerOpen] = React.useState(false);
  const match = (x: string) => x.toLowerCase().includes(q.toLowerCase());
  const gstOk = !biz.gstin || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(biz.gstin);

  const addLabel: Partial<Record<Tab, () => void>> = {
    deliverables: () => setDl({ id: uid("d"), category: "Print", type: "toggle", text: "" }),
    presets: () => setPs({ id: uid("ps"), name: "", roles: [] }),
  };

  const perBrand = ["deliverables", "presets", "brand"].includes(tab);
  const listTab = ["deliverables", "presets"].includes(tab);
  const subtitle: Record<Tab, string> = {
    brand: "Logo, colours and studio identity",
    business: "Account-wide business details",
    presets: `${s.presets.length} preset${s.presets.length === 1 ? "" : "s"}`,
    deliverables: `${s.deliverables.length} deliverables`,
    messages: "WhatsApp texts in Tamil and English",
    integrations: "4 connections",
    storage: `${(s.subscription.storageUsedMb / 1024).toFixed(1)} GB used`,
  };
  const addName: Partial<Record<Tab, string>> = { deliverables: "Add deliverable", presets: "Add preset" };
  const searchPh: Partial<Record<Tab, string>> = { deliverables: "Search deliverables…", presets: "Search presets…" };
  const catIcon = { Print: <Printer size={20} />, Video: <Video size={20} />, Digital: <ImageIcon size={20} /> } as const;
  const fillText = (d: Deliverable) => d.text.replace(/\{(\w+)\}/g, (_, k) => d.fields?.find((f) => f.key === k)?.default || k);
  const colorField = (k: "primary" | "accent", label: string) => (
    <Field label={label}>
      <div className="flex gap-3">
        <label className="flex h-12 w-[72px] shrink-0 cursor-pointer items-center justify-center rounded-field border border-line bg-field">
          <span className="h-6 w-12 rounded-md border border-black/10" style={{ background: brand[k] }} />
          <input type="color" value={brand[k]} onChange={(e) => setBrand({ ...brand, [k]: e.target.value.toUpperCase() })} className="sr-only" aria-label={label} />
        </label>
        <Input value={brand[k]} onChange={(e) => setBrand({ ...brand, [k]: e.target.value })} className="font-mono uppercase" />
      </div>
    </Field>
  );
  const social = (obj: { instagram?: string; youtube?: string; facebook?: string; twitter?: string; website?: string }, set: (p: Partial<typeof obj>) => void) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Instagram"><Input value={obj.instagram ?? ""} onChange={(e) => set({ instagram: e.target.value })} placeholder="https://instagram.com/yourstudio" /></Field>
      <Field label="YouTube"><Input value={obj.youtube ?? ""} onChange={(e) => set({ youtube: e.target.value })} placeholder="https://youtube.com/@yourchannel" /></Field>
      <Field label="Facebook"><Input value={obj.facebook ?? ""} onChange={(e) => set({ facebook: e.target.value })} placeholder="https://facebook.com/yourpage" /></Field>
      <Field label="Twitter / X"><Input value={obj.twitter ?? ""} onChange={(e) => set({ twitter: e.target.value })} placeholder="https://x.com/yourhandle" /></Field>
      <Field label="Website" className="sm:col-span-2"><Input value={obj.website ?? ""} onChange={(e) => set({ website: e.target.value })} placeholder="https://yourstudio.com" /></Field>
    </div>
  );
  const iconLabel = (icon: React.ReactNode, text: string) => <span className="inline-flex items-center gap-1.5">{icon}{text}</span>;

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="omni-pill flex h-10 w-10 items-center justify-center rounded-full">
            <OmniPrismMark size={20} />
          </span>
          <div>
            <h1 className="font-semibold tracking-tight text-[var(--omni-ink)]">Settings</h1>
            <p className="text-xs font-medium text-[var(--omni-muted)]">{subtitle[tab]}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReset(true)}
            className="omni-btn-ghost inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            <RotateCcw size={15} className="text-[#6D28D9]" />
            <span>Reset &amp; Seed</span>
          </button>
          {addLabel[tab] && (
            <button
              type="button"
              onClick={addLabel[tab]}
              className="omni-btn-dark inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
            >
              <Plus size={16} />
              <span>{addName[tab]}</span>
            </button>
          )}
        </div>
      </div>

      <SettingsNav />

      <div className="omni-card overflow-hidden rounded-[28px]">
        <div className="px-4 pt-4 sm:px-6 sm:pt-6">
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <div className="omni-well inline-flex gap-1.5 rounded-full p-1.5">
              {([
                { value: "brand", label: "Brand", icon: <Palette size={15} /> },
                { value: "business", label: "Business", icon: <Building2 size={15} /> },
                { value: "presets", label: "Presets", icon: <UsersRound size={15} /> },
                { value: "messages", label: "Messages", icon: <MessageSquare size={15} /> },
                { value: "integrations", label: "Integrations", icon: <Plug size={15} /> },
                { value: "storage", label: "Storage", icon: <HardDrive size={15} /> },
              ] as { value: Tab; label: string; icon: React.ReactNode }[]).map((t) => (
                <button key={t.value} type="button" onClick={() => { setTab(t.value); setQ(""); }}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition-all",
                    tab === t.value ? "omni-btn-dark" : "text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]")}>
                  {t.icon}{t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {listTab && (
          <div className="border-b border-line px-4 pb-5 pt-4 sm:px-6">
            <Input icon={<Search size={18} />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPh[tab]} className="h-[52px] border-line bg-page/60" />
          </div>
        )}
        <div className={cn("px-4 pb-6 sm:px-6", listTab ? "pt-5" : "pt-5")}>
          {perBrand && <div className="mb-5"><InfoBar tone="soft" icon={<Palette size={16} />}>Applies to <b>{s.brand.name}</b> only — switch brands to configure another.</InfoBar></div>}
          {tab === "business" && <div className="mb-5"><InfoBar tone="neutral" icon={<Building2 size={16} />}>Account-wide — shared across all your brands. Per-brand name, phone &amp; socials live in the <b>Brand</b> tab.</InfoBar></div>}

          {tab === "deliverables" && (["Print", "Video", "Digital"] as const).map((cat) => {
            const items = s.deliverables.filter((d) => d.category === cat && match(d.text));
            if (!items.length) return null;
            return (
              <div key={cat} className="mb-6 last:mb-0">
                <div className="mb-3 flex items-center gap-2 text-[15px] font-medium text-ink/80">{cat === "Print" ? <Printer size={17} /> : cat === "Video" ? <Video size={17} /> : <ImageIcon size={17} />}{cat}</div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((d) => (
                    <ItemCard key={d.id} icon={catIcon[cat]} iconClass="border-transparent bg-ok-soft text-ok" title={fillText(d)}
                      onEdit={() => setDl(d)} onDelete={() => setDel({ kind: "deliverables", id: d.id, name: d.text.slice(0, 40) })}>
                      <div className="mt-3"><span className="rounded-full border border-line bg-page px-2.5 py-0.5 text-xs text-muted">{d.type === "counter" ? "Counter" : "Toggle"}</span></div>
                    </ItemCard>
                  ))}
                </div>
              </div>
            );
          })}

          {tab === "presets" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {s.presets.filter((p) => match(p.name)).map((p) => (
                <ItemCard key={p.id} icon={<UsersRound size={20} />} iconClass="border-transparent bg-teal-soft text-[#6B4A3A]" title={p.name}
                  onEdit={() => setPs(p)} onDelete={() => setDel({ kind: "presets", id: p.id, name: p.name })}>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.roles.map((r, i) => <span key={i} className="rounded-full border border-brand/20 bg-brand-soft/60 px-2.5 py-0.5 text-xs font-medium text-brand">{r.qty > 1 ? `${r.qty}× ` : ""}{s.crewRoles.find((x) => x.id === r.roleId)?.name}</span>)}
                  </div>
                </ItemCard>
              ))}
            </div>
          )}

          {tab === "brand" && (
            <div className="max-w-[780px]">
              <SectionTitle icon={<ImageIcon size={18} />} title="Business Logo" />
              <label className="flex h-56 max-w-[580px] cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-line bg-page/40 text-muted hover:bg-field">
                {brand.logo ? <img src={brand.logo} alt="" className="h-28 w-28 rounded-2xl object-cover" /> : <ImageIcon size={40} strokeWidth={1.5} />}
                <span className="text-[15px]">{brand.logo ? "Click to change logo" : "Click to upload logo"}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = () => setBrand({ ...brand, logo: String(r.result) }); r.readAsDataURL(f); } }} />
              </label>
              <p className="mt-2 text-[13.5px] text-muted">Square image, at least 200×200px. Appears on invoices and public pages.</p>

              <div className="mt-7">
                <SectionTitle icon={<Palette size={18} />} title="App Color Theme (5 Presets)" text="Primary changes the full body & background; Secondary changes all buttons across the app." />
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {([
                    { id: "violet", name: "Omni Violet", primary: "#E9E6F2", glow: "#8D1FE4", secondary: "#111318", desc: "Lavender Glass · Obsidian Buttons", swatches: undefined },
                    { id: "emerald", name: "Royal Emerald", primary: "#E5F3EC", glow: "#10B981", secondary: "#047857", desc: "Mint Glass · Emerald Buttons", swatches: undefined },
                    { id: "ocean", name: "Ocean Sapphire", primary: "#E6EFFA", glow: "#2563EB", secondary: "#1D4ED8", desc: "Ice Blue Glass · Royal Blue Buttons", swatches: undefined },
                    { id: "sunset", name: "Warm Sunset", primary: "#FBEFE8", glow: "#F43F5E", secondary: "#BE123C", desc: "Peach Rose Glass · Crimson Buttons", swatches: undefined },
                    { id: "heritage", name: "Burgundy Sage", primary: "#E8D2B5", glow: "#A5A798", secondary: "#590907", desc: "Sage & Sand Glass · Burgundy Buttons", swatches: ["#A5A798", "#E8D2B5", "#590907"] as const },
                  ] as const).map((th) => {
                    const currentTheme = typeof document !== "undefined" ? (document.documentElement.getAttribute("data-omni-theme") || "violet") : "violet";
                    const active = currentTheme === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => {
                          try {
                            localStorage.setItem("studio_crm_omni_theme", th.id);
                            document.documentElement.setAttribute("data-omni-theme", th.id);
                          } catch {}
                          setBrand({ ...brand, primary: th.primary, accent: th.secondary });
                          toast(`${th.name} theme applied!`);
                        }}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all",
                          active
                            ? "border-[#111318] bg-white shadow-md ring-2 ring-[#111318]/15 dark:border-white dark:bg-[#1A1F2E]"
                            : "border-line bg-white/75 hover:bg-white dark:bg-white/5"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-ink">{th.name}</div>
                          <div className="mt-0.5 text-[11.5px] text-muted">{th.desc}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {th.swatches ? (
                            th.swatches.map((hex) => (
                              <span
                                key={hex}
                                title={hex}
                                className="h-7 w-7 rounded-full border border-black/10 shadow-xs"
                                style={{ backgroundColor: hex }}
                              />
                            ))
                          ) : (
                            <>
                              <span
                                title="Primary (Body & Background)"
                                className="h-7 w-7 rounded-full border border-black/10 shadow-xs"
                                style={{ background: `linear-gradient(135deg, ${th.primary} 0%, ${th.glow} 100%)` }}
                              />
                              <span
                                title="Secondary (Buttons)"
                                className="h-7 w-7 rounded-full border border-black/10 shadow-xs"
                                style={{ backgroundColor: th.secondary }}
                              />
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Button className="mt-5" size="lg" icon={<Save size={17} />} onClick={() => { s.setBrand({ logo: brand.logo, primary: brand.primary, accent: brand.accent }); toast("Brand settings saved"); }}>Save Brand Settings</Button>

              <div className="my-8 border-t border-line" />
              <SectionTitle icon={<Building2 size={18} />} title="Studio Identity" text={<>Shown to clients on proposals from <b className="text-ink">{s.brand.name}</b>. Each brand keeps its own — switch brands to set another.</>} />
              <div className="space-y-4">
                <Field label="Business Name"><Input value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={iconLabel(<Phone size={14} />, "Phone")}><Input value={brand.phone} onChange={(e) => setBrand({ ...brand, phone: e.target.value })} placeholder="+91 98765 43210" /></Field>
                  <Field label={iconLabel(<Mail size={14} />, "Email")}><Input value={brand.email} onChange={(e) => setBrand({ ...brand, email: e.target.value })} /></Field>
                </div>
                {social(brand, (p) => setBrand({ ...brand, ...p }))}
              </div>
              <Button className="mt-5" size="lg" icon={<Save size={17} />} onClick={() => { s.setBrand({ name: brand.name, phone: brand.phone, email: brand.email, instagram: brand.instagram, youtube: brand.youtube, facebook: brand.facebook, twitter: brand.twitter, website: brand.website }); toast("Studio identity saved"); }}>Save Studio Identity</Button>
            </div>
          )}

          {tab === "business" && (
            <div className="max-w-[780px]">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={iconLabel(<Phone size={15} />, "Business Phone")}><Input value={biz.phone} onChange={(e) => setBiz({ ...biz, phone: e.target.value })} /></Field>
                <Field label={iconLabel(<Mail size={15} />, "Business Email")} helper="Linked to your account"><Input value={biz.email} readOnly className="text-muted" /></Field>
              </div>
              <Field label={iconLabel(<MapPin size={15} />, "Business Address")} className="mt-4"><Input value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} placeholder="Full address including city and PIN" /></Field>
              <Field label="State" className="mt-4" helper="Used for subscription tax (CGST+SGST vs IGST) and on your client invoices.">
                <Select value={biz.state} onChange={(e) => setBiz({ ...biz, state: e.target.value })}><option value="">e.g. Tamil Nadu, Kerala</option>{STATES.map((x) => <option key={x}>{x}</option>)}</Select>
              </Field>
              <Field label="GSTIN (Optional)" className="mt-4" error={gstOk ? null : "15 characters, e.g. 33ABCDE1234F1Z5"} helper="15-character GST Identification Number. Leave blank if not registered.">
                <Input value={biz.gstin} maxLength={15} onChange={(e) => setBiz({ ...biz, gstin: e.target.value.toUpperCase() })} placeholder="22AAAAA0000A1Z5" className="font-mono" />
              </Field>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="UPI ID" helper="Shown to clients after they accept a proposal"><Input value={biz.upi} onChange={(e) => setBiz({ ...biz, upi: e.target.value })} /></Field>
                <Field label="Bank details"><Input value={biz.bank} onChange={(e) => setBiz({ ...biz, bank: e.target.value })} /></Field>
              </div>

              <div className="mt-5 rounded-card border border-line bg-page/50 p-5 text-[14px]">
                <div className="mb-2 text-[16px] font-semibold">Invoice Preview</div>
                {[["Business", s.brand.name], ["Phone", biz.phone], ["Email", biz.email], ["Address", biz.address], ["State", biz.state], ["GSTIN", biz.gstin], ["Tax", biz.state ? (biz.state === "Tamil Nadu" ? "CGST 9% + SGST 9%" : "IGST 18%") : ""]].map(([k, v]) => (
                  <div key={k} className="leading-7"><b className="font-semibold">{k}:</b> <span className={v ? "text-brand" : "text-muted"}>{v || "Not set"}</span></div>
                ))}
              </div>

              <div className="mt-8"><SectionTitle icon={<Globe size={18} />} title="Social Media & Website" text="These links appear on proposals shared with clients (a brand's own links override them)." /></div>
              {social(biz, (p) => setBiz({ ...biz, ...p }))}
              <Button className="mt-5" size="lg" icon={<Save size={17} />} disabled={!gstOk} onClick={() => { s.setBusiness(biz); toast("Business details saved"); }}>Save Business Details</Button>

              <div className="my-8 border-t border-line" />
              <SectionTitle title="Proposal Defaults" text="Pre-fill values when creating new proposals." />
              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Advance Payment %"><Input type="number" value={biz.advancePct} onChange={(e) => setBiz({ ...biz, advancePct: Number(e.target.value) })} /></Field>
                <Field label="Default GST %"><Input type="number" value={biz.gstPct} onChange={(e) => setBiz({ ...biz, gstPct: Number(e.target.value) })} /></Field>
                <Field label="Proposal validity (days)" helper="Valid until = sent date + this"><Input type="number" min={1} value={biz.expiryDays} onChange={(e) => setBiz({ ...biz, expiryDays: Number(e.target.value) })} /></Field>
                <Field label="Studio markup %"><Input type="number" value={biz.markupPct} onChange={(e) => setBiz({ ...biz, markupPct: Number(e.target.value) })} /></Field>
              </div>
              <Button className="mt-5" size="lg" icon={<Save size={17} />} onClick={() => { s.setBusiness(biz); toast("Proposal defaults saved"); }}>Save Proposal Defaults</Button>

              <div className="my-8 border-t border-line" />
              <SectionTitle title="Project defaults" text="How finished work and footage hand-off behave." />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl border border-line p-4">
                  <Toggle checked={!!biz.autoComplete} onChange={(v) => setBiz({ ...biz, autoComplete: v })} label="Move to Completed automatically" />
                  <div><div className="text-sm font-medium">Move to Completed automatically</div><div className="text-xs text-muted">When every shoot is done, every edit is approved and the balance is fully paid.</div></div>
                </div>
                <Field label="Footage reaches the editor at" helper="On the day after the shoot (India time)."><Input type="time" value={biz.footageHandoffTime ?? "09:00"} onChange={(e) => setBiz({ ...biz, footageHandoffTime: e.target.value })} /></Field>
              </div>
              <Button className="mt-5" size="lg" icon={<Save size={17} />} onClick={() => { s.setBusiness(biz); toast("Project defaults saved"); }}>Save Project Defaults</Button>

              <div className="mt-6 flex flex-wrap items-center gap-4 rounded-card border border-warn/30 bg-warn-soft/50 p-5">
                <div className="min-w-[240px] flex-1">
                  <div className="flex items-center gap-2 text-[16px] font-semibold text-[#7a3f0c]"><RotateCcw size={18} className="text-accent" />Reset &amp; Reseed Starter Setup</div>
                  <p className="mt-1.5 text-[13.5px] text-[#9a5a1a]">Tried custom edits and feeling confused with your setup? Restore the clean, recommended wedding starter kit.</p>
                </div>
                <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={() => setReset(true)}>Reset &amp; Seed</Button>
              </div>

              <div className="mt-6 border-t border-bad/20 pt-6">
                <div className="flex items-center gap-2 text-[16px] font-semibold text-bad"><AlertTriangle size={18} />Danger zone</div>
                <p className="mt-2 text-[13.5px] text-muted">Deleting your account is permanent. All studio data, leads, proposals, and crew records will be removed after a 48-hour review period.</p>
                <Button className="mt-4 border-bad/40 text-bad hover:bg-bad-soft" variant="secondary" icon={<Trash2 size={16} />} onClick={() => { setDanger(""); setDangerOpen(true); }}>Delete account</Button>
              </div>
            </div>
          )}

          {tab === "messages" && <MessageTemplates />}

          {tab === "integrations" && (
            <div className="grid gap-4 md:grid-cols-2">
              <WhatsAppSettings />
              {[
                { icon: <Sheet size={20} />, name: "Google (Sheets + Drive)", desc: "Lead sync, handover scans, delivery folders", status: "ok", detail: "studio@colourcubemedia.in", href: "/lead-list/sources" },
                { icon: <CreditCard size={20} />, name: "Razorpay", desc: "Customer payment links + receipts", status: "warn", detail: "Test mode — add live keys before launch" },
                { icon: <Mail size={20} />, name: "Resend (email)", desc: "Proposals, invites, receipts", status: "ok", detail: "Sender: studio@colourcubemedia.in" },
              ].map((x) => (
                <div key={x.name} className="rounded-card border border-line p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line/70 text-brand">{x.icon}</span>
                    <div className="flex-1"><div className="font-medium">{x.name}</div><div className="text-sm text-muted">{x.desc}</div><div className="mt-2 text-xs text-muted">{x.detail}</div></div>
                    {x.status === "ok" ? <Badge tone="ok"><CheckCircle2 size={12} />Connected</Badge> : <Badge tone="warn"><AlertTriangle size={12} />Test mode</Badge>}
                  </div>
                  <div className="mt-4">{x.href ? <Link href={x.href}><Button size="sm" variant="secondary">Manage</Button></Link> : <Button size="sm" variant="secondary" onClick={() => toast("Opens provider connect flow (backend)", "info")}>Manage</Button>}</div>
                </div>
              ))}
              <div className="flex items-center gap-3 rounded-card border border-line p-5 md:col-span-2"><BellRing size={18} className="text-brand" /><span className="flex-1 text-sm">Crew reminder schedule and message text</span><Link href="/reminders"><Button size="sm" variant="secondary">Open Reminders</Button></Link></div>
            </div>
          )}

          {tab === "storage" && (
            <div className="max-w-[780px] space-y-5">
              <div className="rounded-card border border-line p-5"><div className="flex justify-between text-sm"><span className="font-semibold">Storage used</span><span className="font-mono">{(s.subscription.storageUsedMb / 1024).toFixed(1)} GB of {(s.subscription.storageLimitMb / 1024).toFixed(0)} GB</span></div><Progress value={s.subscription.storageUsedMb / s.subscription.storageLimitMb} className="mt-3" /></div>
              <div className="rounded-card border border-line p-5"><div className="mb-3 font-semibold">By category</div><div className="space-y-2 text-sm">{[["Proof previews (watermarked)", 2900], ["Receipts & bills", 280], ["Logos & inquiry images", 140], ["Voice notes", 100]].map(([k, v]) => <div key={String(k)} className="flex justify-between"><span>{k}</span><span className="font-mono text-muted">{(Number(v) / 1024).toFixed(2)} GB</span></div>)}</div></div>
              <div className="rounded-card border border-line p-5"><div className="font-semibold">Clean up</div><p className="mt-1 text-sm text-muted">Previews of delivered projects older than 90 days can be removed. Originals stay in Google Drive.</p><Button className="mt-3" variant="secondary" onClick={() => toast("Removed previews for 1 delivered project (demo)")}>Delete old previews</Button></div>
            </div>
          )}

          {listTab && ((tab === "deliverables" && !s.deliverables.some((d) => match(d.text))) || (tab === "presets" && !s.presets.some((p) => match(p.name)))) && (
            <p className="py-10 text-center text-sm text-muted">Nothing matches “{q}”.</p>
          )}
        </div>
      </div>

      <Modal open={dangerOpen} onClose={() => setDangerOpen(false)} title="Delete account" width={460}
        footer={<><Button variant="secondary" onClick={() => setDangerOpen(false)}>Cancel</Button><Button variant="danger" disabled={danger !== s.brand.name} onClick={() => { setDangerOpen(false); toast("Deletion requested — 48-hour review (demo)", "bad"); }}>Delete account</Button></>}>
        <p className="mb-3 text-sm text-muted">Type <b className="text-ink">{s.brand.name}</b> to confirm. Your data is purged after a 48-hour review.</p>
        <Input value={danger} onChange={(e) => setDanger(e.target.value)} placeholder={s.brand.name} />
      </Modal>

      <Modal open={!!dl} onClose={() => setDl(null)} title="Deliverable" width={540} footer={<><Button variant="secondary" onClick={() => setDl(null)}>Cancel</Button><Button disabled={!dl?.text.trim()} onClick={() => { if (dl) {
        const keys = [...dl.text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
        const fields = dl.type === "counter" ? keys.map((k) => dl.fields?.find((f) => f.key === k) ?? { key: k, label: k.replace(/_/g, " "), default: "" }) : undefined;
        s.upsert("deliverables", { ...dl, fields }); setDl(null); toast("Saved"); } }}>Save</Button></>}>
        {dl && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3"><Field label="Category"><Select value={dl.category} onChange={(e) => setDl({ ...dl, category: e.target.value as Deliverable["category"] })}><option>Print</option><option>Video</option><option>Digital</option></Select></Field>
            <Field label="Type"><Select value={dl.type} onChange={(e) => setDl({ ...dl, type: e.target.value as Deliverable["type"] })}><option value="toggle">Toggle (on/off)</option><option value="counter">Counter (fill-in values)</option></Select></Field></div>
          <Field label="Sentence" helper={dl.type === "counter" ? "Use {placeholders} for values, e.g. You shall receive {count} albums of {size}." : undefined}><Textarea value={dl.text} onChange={(e) => setDl({ ...dl, text: e.target.value })} /></Field>
          {dl.type === "counter" && [...dl.text.matchAll(/\{(\w+)\}/g)].map((m) => { const f = dl.fields?.find((x) => x.key === m[1]); return (
            <div key={m[1]} className="grid grid-cols-[100px_1fr_1fr] items-center gap-2 text-sm"><code className="text-brand">{`{${m[1]}}`}</code>
              <Input className="h-9" placeholder="Label" value={f?.label ?? ""} onChange={(e) => setDl({ ...dl, fields: [...(dl.fields ?? []).filter((x) => x.key !== m[1]), { key: m[1], label: e.target.value, default: f?.default ?? "" }] })} />
              <Input className="h-9" placeholder="Default" value={f?.default ?? ""} onChange={(e) => setDl({ ...dl, fields: [...(dl.fields ?? []).filter((x) => x.key !== m[1]), { key: m[1], label: f?.label ?? m[1], default: e.target.value }] })} /></div>); })}
          <div className="rounded-xl bg-page p-3 text-sm"><Badge tone="neutral">Preview</Badge><p className="mt-2">{dl.text.replace(/\{(\w+)\}/g, (_, k) => dl.fields?.find((f) => f.key === k)?.default || `[${k}]`)}</p></div>
        </div>}
      </Modal>
      <Modal open={!!ps} onClose={() => setPs(null)} title="Crew preset" width={520} footer={<><Button variant="secondary" onClick={() => setPs(null)}>Cancel</Button><Button disabled={!ps?.name.trim() || !ps?.roles.length} onClick={() => { if (ps) { s.upsert("presets", ps); setPs(null); toast("Saved"); } }}>Save</Button></>}>
        {ps && <div className="space-y-3"><Field label="Name"><Input value={ps.name} onChange={(e) => setPs({ ...ps, name: e.target.value })} placeholder="e.g. Wedding — Platinum" /></Field>
          {ps.roles.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-page p-2">
              <div className="min-w-[180px] flex-1"><Select value={r.roleId} onChange={(e) => setPs({ ...ps, roles: ps.roles.map((x, j) => (j === i ? { ...x, roleId: e.target.value } : x)) })} className="h-9">{s.crewRoles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
              <Stepper value={r.qty} onChange={(v) => setPs({ ...ps, roles: ps.roles.map((x, j) => (j === i ? { ...x, qty: v } : x)) })} />
              <Select value={r.rateType} onChange={(e) => setPs({ ...ps, roles: ps.roles.map((x, j) => (j === i ? { ...x, rateType: e.target.value as RateType } : x)) })} className="h-9 w-28"><option value="full">Full day</option><option value="single">Single</option></Select>
              <IconButton label="Remove" onClick={() => setPs({ ...ps, roles: ps.roles.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => setPs({ ...ps, roles: [...ps.roles, { roleId: s.crewRoles[0].id, qty: 1, rateType: "full" }] })}>Add role</Button></div>}
      </Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} danger title="Delete?" text={`${del?.name} — existing proposals keep their copy (soft delete).`} confirmLabel="Delete" onConfirm={() => { if (del) { s.remove(del.kind, del.id); toast("Deleted"); } }} />
      <Confirm open={reset} onClose={() => setReset(false)} title="Reset & reseed starter setup?" confirmLabel="Reset"
        text={<>This replaces: <b>{seed.eventTypes.length} event types, {seed.crewRoles.length} crew roles, {seed.deliverables.length} deliverables, {seed.presets.length} presets</b>. Leads, proposals, projects and payments are not touched.</>}
        onConfirm={() => { useStore.setState({ eventTypes: structuredClone(seed.eventTypes), crewRoles: structuredClone(seed.crewRoles), deliverables: structuredClone(seed.deliverables), presets: structuredClone(seed.presets) }); toast("Starter setup restored"); }} />
    </div>
  );
}

export default function SettingsPage() { return <React.Suspense fallback={null}><SettingsInner /></React.Suspense>; }
