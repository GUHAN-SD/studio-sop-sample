"use client";
// Deliverables manage → "Deliverable types": the studio's own list of what it sells, fully editable.
import * as React from "react";
import { Plus, Pencil, Trash2, RotateCcw, Minus, Camera, Film, Package, Gift, Sparkles, HardDrive } from "lucide-react";
import { useCanSeeCosts } from "@/lib/session";
import { cn, rupee, TODAY, dShort } from "@/lib/format";
import { DEFAULT_CATALOG, GROUPS, DELIVERY_TYPE_LABEL, autoPrice, newCatItem, resetCatalog, saveCatalog, useCatalog, type CatGroup, type CatItem, type CatKind, type CatPad, type DeliveryType } from "@/lib/catalog";
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, ItemCard, Modal, Select, toast } from "@/components/ui";

const GROUP_ICON: Record<CatGroup, React.ReactNode> = { Photo: <Camera size={16} />, Video: <Film size={16} />, Print: <Package size={16} />, Digital: <Sparkles size={16} />, Storage: <HardDrive size={16} />, Gifts: <Gift size={16} /> };

/** − 12 + counter */
export function Stepper({ value, onChange, min = 0, step = 1, label }: { value: number; onChange: (n: number) => void; min?: number; step?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-xl border border-line bg-card" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - step))} className="flex h-9 w-9 items-center justify-center rounded-l-xl text-muted hover:bg-field"><Minus size={14} /></button>
      <span className="min-w-[2.5rem] text-center text-sm font-semibold tabular">{value}</span>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(value + step)} className="flex h-9 w-9 items-center justify-center rounded-r-xl text-muted hover:bg-field"><Plus size={14} /></button>
    </div>
  );
}

const summary = (d: CatItem) =>
  d.kind === "album" ? `${d.priceMode === "auto" ? "cost " : ""}${rupee(d.qualities?.[0]?.price ?? d.price)} per sheet · ${d.sheets ?? 0} sheets default · pad ${d.pads?.map((p) => `${p.name} ${rupee(p.price)}`).join(" / ") || "—"} · box ${d.boxes?.length ? d.boxes.map((b) => `${b.name} ${rupee(b.price)}`).join(" / ") : rupee(d.boxPrice ?? 0)}${d.bagPrice ? ` · bag ${rupee(d.bagPrice)}` : ""}`
  : d.kind === "count" ? `${rupee(d.price)} ${d.unit} · default ${d.qty ?? 1}`
  : `${rupee(d.price)} ${d.unit}`;

function ListEditor({ title, rows, unit, onChange, prefix }: { title: string; rows: CatPad[]; unit: string; onChange: (r: CatPad[]) => void; prefix: string }) {
  return (
    <div>
      <div className="mb-1.5 text-[13px] font-medium">{title}</div>
      <div className="space-y-2">
        {rows.map((p, i) => (
          <div key={p.id} className="flex items-center gap-2">
            <Input value={p.name} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" />
            <Input type="number" min={0} value={p.price} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)))} className="w-32" aria-label={unit} />
            <span className="w-14 text-[11px] text-muted">{unit}</span>
            <button type="button" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="rounded-full p-2 text-bad hover:bg-bad-soft"><Trash2 size={15} /></button>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => onChange([...rows, { id: `${prefix}_${Date.now().toString(36)}`, name: "", price: 0 }])}>Add</Button>
      </div>
    </div>
  );
}

export function DeliverableCatalog({ addOnly = false, label = "Add deliverable" }: { addOnly?: boolean; label?: string } = {}) {
  const items = useCatalog();
  const [edit, setEdit] = React.useState<CatItem | null>(null);
  const [isNew, setIsNew] = React.useState(false);
  const [del, setDel] = React.useState<CatItem | null>(null);
  const [reset, setReset] = React.useState(false);
  const canCost = useCanSeeCosts();

  const save = () => {
    if (!edit || !edit.name.trim()) return;
    let price = Math.max(0, Number(edit.price) || 0);
    // auto pricing: selling = cost × (1 + buffer %) × (1 + markup %)
    if (edit.priceMode === "auto" && edit.kind !== "album") price = autoPrice(Number(edit.costPrice) || 0, edit.bufferPct, edit.markupPct);
    const clean: CatItem = { ...edit, name: edit.name.trim(), price };
    const before = items.find((x) => x.id === clean.id);
    const sig = (x?: CatItem) => JSON.stringify([x?.price, x?.costPrice, x?.bufferPct, x?.markupPct, x?.priceMode, x?.pads, x?.boxes, x?.boxPrice, x?.qualities, x?.albumSizes, x?.bagPrice]);
    clean.priceUpdatedAt = isNew || sig(before) !== sig(clean) ? TODAY : before?.priceUpdatedAt;
    saveCatalog(isNew ? [...items, clean] : items.map((x) => (x.id === clean.id ? clean : x)));
    toast(isNew ? "Deliverable added" : "Deliverable saved");
    setEdit(null);
  };
  const setKind = (kind: CatKind) => {
    if (!edit) return;
    const base = { ...edit, kind };
    if (kind === "album") { base.sheets ??= 30; base.unit = "per sheet"; base.pads ??= DEFAULT_CATALOG.find((x) => x.kind === "album")!.pads; base.boxPrice ??= 2000; }
    if (kind === "count") { base.qty ??= 1; if (base.unit === "per project" || base.unit === "per sheet") base.unit = "per piece"; }
    if (kind === "service" && (base.unit === "per sheet" || base.unit === "per piece")) base.unit = "per project";
    setEdit(base);
  };
  const others = edit ? items.filter((x) => x.id !== edit.id) : [];

  return (
    <>
      {addOnly ? <Button type="button" size="sm" icon={<Plus size={15} />} onClick={() => { setEdit(newCatItem()); setIsNew(true); }}>{label}</Button> : (<>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">What your studio sells. Add, edit or delete — prices here are used when a project and its quotation are created.</p>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<RotateCcw size={15} />} onClick={() => setReset(true)}>Reset to starter list</Button>
          <Button icon={<Plus size={16} />} onClick={() => { setEdit(newCatItem()); setIsNew(true); }}>Add deliverable</Button>
        </div>
      </div>

      {items.length === 0 && <Card><EmptyState icon={<Package size={22} />} title="No deliverables" text="Add what your studio sells, or reset to the starter list." action={<Button onClick={() => resetCatalog()}>Load starter list</Button>} /></Card>}

      {GROUPS.map((g) => {
        const list = items.filter((x) => x.group === g);
        if (!list.length) return null;
        return (
          <div key={g} className="mb-6 last:mb-0">
            <div className="mb-3 flex items-center gap-2 text-[15px] font-medium text-ink/80">{GROUP_ICON[g]}{g}</div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((d) => (
                <ItemCard key={d.id} icon={GROUP_ICON[g]} iconClass="border-transparent bg-ok-soft text-ok" title={d.name}
                  subtitle={<span className="text-xs font-medium text-brand">{summary(d)}</span>}
                  onEdit={() => { setEdit(structuredClone(d)); setIsNew(false); }} onDelete={() => setDel(d)}>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
                    {d.deliveryType && <span>{DELIVERY_TYPE_LABEL[d.deliveryType]}</span>}
                    {canCost && d.costPrice ? <span>Cost {rupee(d.costPrice)} · +{d.bufferPct ?? 0}% buffer · +{d.markupPct ?? 0}% markup</span> : null}
                    <span>Price updated {d.priceUpdatedAt ? dShort(d.priceUpdatedAt) : "—"}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {d.teamRole && <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-medium text-gray-700">{d.teamRole} × {d.teamCount ?? 1}</span>}
                    {d.alsoDoes?.length ? <span className="rounded-full border border-line bg-page px-2 py-0.5 text-[11px] text-muted">also shoots {d.alsoDoes.map((id) => items.find((x) => x.id === id)?.name.replace(/ photography| videography/i, "").toLowerCase() ?? "").join(", ")} photos</span> : null}
                    {d.modes?.length ? <span className="rounded-full border border-line bg-page px-2 py-0.5 text-[11px] text-muted">{d.modes.join(" / ")}</span> : null}
                    {d.optional && <span className="rounded-full border border-line bg-page px-2 py-0.5 text-[11px] text-muted">Optional</span>}
                  </div>
                </ItemCard>
              ))}
            </div>
          </div>
        );
      })}

      </>)}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={isNew ? "Add deliverable" : "Edit deliverable"} width={600}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit?.name.trim()} onClick={save}>Save</Button></>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Pre-wedding shoot" autoFocus /></Field>
              <Field label="Group"><Select value={edit.group} onChange={(e) => setEdit({ ...edit, group: e.target.value as CatGroup })}>{GROUPS.map((g) => <option key={g}>{g}</option>)}</Select></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="How it is priced">
                <Select value={edit.kind} onChange={(e) => setKind(e.target.value as CatKind)}>
                  <option value="service">One price (per project / video)</option>
                  <option value="count">Quantity × price (photos, reels, frames, gifts)</option>
                  <option value="album">Album — sheets × price + pad + box</option>
                </Select>
              </Field>
              <Field label={edit.kind === "album" ? "Price per sheet (₹)" : edit.kind === "count" ? "Price per piece (₹)" : "Price (₹)"}><Input type="number" min={0} value={edit.price} onChange={(e) => setEdit({ ...edit, price: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Delivery type">
                <Select value={edit.deliveryType ?? (edit.group === "Digital" ? "digital" : edit.group === "Print" || edit.group === "Storage" || edit.group === "Gifts" ? "hard" : "service")} onChange={(e) => setEdit({ ...edit, deliveryType: e.target.value as DeliveryType })}>
                  {(Object.keys(DELIVERY_TYPE_LABEL) as DeliveryType[]).map((k) => <option key={k} value={k}>{DELIVERY_TYPE_LABEL[k]}</option>)}
                </Select>
              </Field>
              <Field label="Last price update"><div className="flex h-11 items-center text-sm text-muted">{edit.priceUpdatedAt ? dShort(edit.priceUpdatedAt) : "—"}</div></Field>
            </div>
            {canCost && (
              <div className="space-y-3 rounded-xl border border-line bg-page/60 p-3.5">
                <div className="text-xs font-semibold">Cost &amp; pricing <span className="font-normal text-muted">(Owner/Admin only)</span></div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {edit.kind !== "album" && <Field label="Cost price (₹)"><Input type="number" min={0} value={edit.costPrice ?? 0} onChange={(e) => setEdit({ ...edit, costPrice: Number(e.target.value) })} /></Field>}
                  <Field label="Buffer %" helper="Protects against later price rises"><Input type="number" min={0} value={edit.bufferPct ?? 0} onChange={(e) => setEdit({ ...edit, bufferPct: Number(e.target.value) })} /></Field>
                  <Field label="Markup %"><Input type="number" min={0} value={edit.markupPct ?? 0} onChange={(e) => setEdit({ ...edit, markupPct: Number(e.target.value) })} /></Field>
                </div>
                <Field label="Selling price">
                  <Select value={edit.priceMode ?? "manual"} onChange={(e) => setEdit({ ...edit, priceMode: e.target.value as "manual" | "auto" })}>
                    <option value="manual">Manual (type the price)</option>
                    <option value="auto">Automatic — cost × (1 + buffer %) × (1 + markup %)</option>
                  </Select>
                </Field>
                {edit.priceMode === "auto" && edit.kind !== "album" && <p className="text-xs text-ok">Selling price will be {rupee(autoPrice(edit.costPrice ?? 0, edit.bufferPct, edit.markupPct))}.</p>}
                {edit.priceMode === "auto" && edit.kind === "album" && <p className="text-xs text-muted">Enter album costs below; the quoted album price = album cost × (1 + buffer %) × (1 + markup %).</p>}
              </div>
            )}
            {edit.kind !== "album" && <Field label="Unit label"><Input value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} placeholder="per photo / per project…" /></Field>}
            {edit.kind === "count" && <Field label="Default quantity" helper="e.g. 25 retouched photos — can be changed for every project"><Stepper label="default quantity" value={edit.qty ?? 1} onChange={(n) => setEdit({ ...edit, qty: n })} min={1} /></Field>}

            {edit.kind === "album" && (
              <div className="space-y-3 rounded-xl border border-line bg-page/60 p-3.5">
                <Field label="Default number of sheets"><Stepper label="sheets" value={edit.sheets ?? 30} onChange={(n) => setEdit({ ...edit, sheets: n })} min={1} step={2} /></Field>
                <div>
                  <div className="mb-1.5 text-[13px] font-medium">Pad options</div>
                  <div className="space-y-2">
                    {(edit.pads ?? []).map((p, i) => (
                      <div key={p.id} className="flex items-center gap-2">
                        <Input value={p.name} onChange={(e) => setEdit({ ...edit, pads: edit.pads!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Pad name" />
                        <Input type="number" min={0} value={p.price} onChange={(e) => setEdit({ ...edit, pads: edit.pads!.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)) })} className="w-32" aria-label="Pad price" />
                        <button type="button" aria-label="Remove pad" onClick={() => setEdit({ ...edit, pads: edit.pads!.filter((_, j) => j !== i) })} className="rounded-full p-2 text-bad hover:bg-bad-soft"><Trash2 size={15} /></button>
                      </div>
                    ))}
                    <Button type="button" size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => setEdit({ ...edit, pads: [...(edit.pads ?? []), { id: `pad_${Date.now().toString(36)}`, name: "", price: 0 }] })}>Add pad option</Button>
                  </div>
                </div>
                <ListEditor title="Sheet / paper quality (average cost per sheet)" rows={edit.qualities ?? []} unit="₹ / sheet" onChange={(rows) => setEdit({ ...edit, qualities: rows })} prefix="q" />
                <ListEditor title="Album size (optional cost difference)" rows={(edit.albumSizes ?? []).map((z) => ({ id: z.id, name: z.name, price: z.diff }))} unit="₹ extra" onChange={(rows) => setEdit({ ...edit, albumSizes: rows.map((r) => ({ id: r.id, name: r.name, diff: r.price })) })} prefix="sz" />
                <ListEditor title="Box tiers (Basic / Premium / Luxury)" rows={edit.boxes ?? []} unit="₹" onChange={(rows) => setEdit({ ...edit, boxes: rows })} prefix="bx" />
                {!(edit.boxes?.length) && <Field label="Box price (₹)" helper="Single box. Add tiers above to offer Basic / Premium / Luxury"><Input type="number" min={0} value={edit.boxPrice ?? 0} onChange={(e) => setEdit({ ...edit, boxPrice: Number(e.target.value) })} /></Field>}
                <Field label="Bag cost (₹)" helper="0 = no bag offered"><Input type="number" min={0} value={edit.bagPrice ?? 0} onChange={(e) => setEdit({ ...edit, bagPrice: Number(e.target.value) })} /></Field>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Delivery modes" helper="Comma separated, e.g. Google Drive, Pen drive"><Input value={(edit.modes ?? []).join(", ")} onChange={(e) => setEdit({ ...edit, modes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>
              <Field label="Due (days after last shoot)"><Input type="number" min={0} value={edit.dueDays ?? 30} onChange={(e) => setEdit({ ...edit, dueDays: Number(e.target.value) })} /></Field>
              {edit.kind === "count" && <Field label="Sizes (optional)" helper="e.g. 12×18, 16×24"><Input value={(edit.sizes ?? []).join(", ")} onChange={(e) => setEdit({ ...edit, sizes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>}
              <Field label="Optional extra"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.optional} onChange={(e) => setEdit({ ...edit, optional: e.target.checked })} />Client may or may not take it</label></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Crew role needed (optional)" helper="e.g. Candid videographer"><Input value={edit.teamRole ?? ""} onChange={(e) => setEdit({ ...edit, teamRole: e.target.value || undefined })} /></Field>
              <Field label="Default people"><Stepper label="people" value={edit.teamCount ?? 1} onChange={(n) => setEdit({ ...edit, teamCount: n })} min={1} /></Field>
            </div>
            {others.length > 0 && edit.teamRole && (
              <Field label="Same person can also shoot" helper="e.g. a candid videographer can also take candid photos — no extra crew needed">
                <div className="flex flex-wrap gap-2">
                  {others.filter((x) => x.teamRole).map((x) => {
                    const on = edit.alsoDoes?.includes(x.id) ?? false;
                    return (
                      <label key={x.id} className={cn("inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[13px]", on ? "border-brand bg-brand-soft text-brand" : "border-line")}>
                        <input type="checkbox" checked={on} onChange={() => setEdit({ ...edit, alsoDoes: on ? edit.alsoDoes!.filter((id) => id !== x.id) : [...(edit.alsoDoes ?? []), x.id] })} />{x.name}
                      </label>
                    );
                  })}
                </div>
              </Field>
            )}
          </div>
        )}
      </Modal>

      <Confirm open={!!del} onClose={() => setDel(null)} danger confirmLabel="Delete" title={`Delete ${del?.name}?`} text="It will no longer be offered when creating projects. Existing projects are not changed." onConfirm={() => { if (del) { saveCatalog(items.filter((x) => x.id !== del.id)); toast("Deleted"); } }} />
      <Confirm open={reset} onClose={() => setReset(false)} confirmLabel="Reset" title="Reset to the starter list?" text="Your edits to this list are replaced by the starter deliverables." onConfirm={() => { resetCatalog(); toast("Starter list restored"); }} />
    </>
  );
}
