"use client";
import * as React from "react";
import { create } from "zustand";
import { X, Check, ChevronDown, Info, Pencil, Trash2, Heart, Sparkles, Cake, Baby, Gift, Briefcase, Package, Star, Camera, Building2, User, Music } from "lucide-react";
import { cn, initial } from "@/lib/format";

/* ---------------- Buttons (Ultimate Pro Tactile System) ---------------- */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dark" | "soft";
export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; icon?: React.ReactNode; block?: boolean }>(
  ({ variant = "primary", size = "md", icon, block, className, children, ...rest }, ref) => (
    <button
      ref={ref}
      {...rest}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold tracking-[-0.01em] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 active:scale-[0.985] disabled:cursor-not-allowed whitespace-nowrap",
        size === "sm" && "h-8 px-3 text-[12px]",
        size === "md" && "h-9 px-3.5 text-[12.5px]",
        size === "lg" && "h-11 px-5 text-[13.5px]",
        block && "w-full",
        variant === "primary" && "bg-[#6B4A3A] text-[#FAF6F0] shadow-[0_8px_18px_-4px_rgba(107,74,58,0.42)] hover:bg-[#5B3E30] disabled:opacity-40",
        variant === "secondary" && "border border-line bg-card text-ink shadow-[0_1px_2px_rgba(35,20,11,0.06)] hover:border-brand hover:bg-brand-soft/45 hover:text-ink disabled:opacity-50",
        variant === "ghost" && "text-muted hover:bg-field hover:text-ink disabled:opacity-50",
        variant === "danger" && "bg-[#6B4A3A] text-[#FAF6F0] shadow-[0_4px_12px_rgba(107,74,58,0.25)] hover:bg-[#5B3E30] disabled:opacity-40",
        variant === "dark" && "bg-[#1C0D06] text-[#FAF6F0] shadow-xs hover:bg-[#2E190E] disabled:opacity-40",
        variant === "soft" && "bg-brand-soft/80 text-[#23140B] border border-brand/30 hover:bg-brand-soft disabled:opacity-50",
        className,
      )}
    >
      {icon}
      {children}
    </button>
  ),
);
Button.displayName = "Button";

export const IconButton = ({ label, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button
    aria-label={label}
    title={label}
    {...rest}
    className={cn(
      "inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-card text-muted shadow-[0_1px_2px_rgba(28,13,6,0.03)] hover:border-brand/40 hover:bg-brand-soft/40 hover:text-brand transition-all duration-150 active:scale-95 disabled:opacity-40",
      className
    )}
  >
    {children}
  </button>
);

/* ---------------- Cards & Executive Layout ---------------- */
export const Card = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    {...rest}
    className={cn(
      "rounded-[20px] bg-card border border-line/90 shadow-[0_1px_3px_rgba(28,13,6,0.03),0_8px_24px_-6px_rgba(28,13,6,0.04)] transition-shadow duration-200",
      className
    )}
  >
    {children}
  </div>
);

export const CardHeader = ({ icon, iconTone = "brand", title, subtitle, right }: { icon?: React.ReactNode; iconTone?: "brand" | "accent" | "ok" | "violet" | "warn"; title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode }) => (
  <div className="flex items-start gap-3 px-6 pt-5 pb-3.5">
    {icon && (
      <div
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/5 shadow-2xs",
          iconTone === "brand" && "bg-brand-soft text-brand",
          iconTone === "accent" && "bg-accent-soft text-accent",
          iconTone === "ok" && "bg-ok-soft text-ok",
          iconTone === "violet" && "bg-brand-soft text-brand",
          iconTone === "warn" && "bg-warn-soft text-warn"
        )}
      >
        {icon}
      </div>
    )}
    <div className="min-w-0 flex-1">
      <div className="font-bold text-[15px] tracking-[-0.015em] text-ink">{title}</div>
      {subtitle && <div className="text-[12px] text-muted mt-0.5">{subtitle}</div>}
    </div>
    {right}
  </div>
);

export const PageHeader = ({ title, subtitle, actions, back }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      {back}
      <div className="flex items-center gap-2.5">
        <span className="h-5 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-[rgb(var(--t-400))] to-[rgb(var(--brand))]" />
        <h1 className="text-[24px] font-extrabold tracking-[-0.025em] text-ink leading-tight">{title}</h1>
      </div>
      {subtitle && <p className="mt-1 pl-4 text-[12.5px] font-medium text-muted">{subtitle}</p>}
    </div>
    {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
  </div>
);

export const EmptyState = ({ icon, title, text, action }: { icon: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) => (
  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft/80 text-brand shadow-2xs ring-1 ring-brand/15">{icon}</div>
    <div className="font-bold text-[14.5px] text-ink">{title}</div>
    {text && <p className="mt-1 max-w-sm text-xs text-muted">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const InfoBar = ({ children, tone = "info", icon }: { children: React.ReactNode; tone?: "info" | "warn" | "bad" | "ok" | "neutral" | "soft"; icon?: React.ReactNode }) => (
  <div className={cn("flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13px] shadow-2xs",
    tone === "info" && "bg-brand-soft/60 text-brand border border-brand/20",
    tone === "warn" && "bg-amber-50 text-amber-800 border border-amber-200/80",
    tone === "bad" && "bg-rose-50 text-rose-800 border border-rose-200/80",
    tone === "ok" && "bg-[#FAF6F0] text-emerald-800 border border-[#E7D6C1]/80",
    tone === "neutral" && "border border-line bg-field/70 text-ink",
    tone === "soft" && "border border-brand/20 bg-brand-soft/40 text-ink")}>
    <span className={cn("mt-0.5 shrink-0", tone === "soft" && "text-brand", tone === "neutral" && "text-muted")}>{icon ?? <Info size={15} />}</span>
    <div className="min-w-0">{children}</div>
  </div>
);

/* ---------------- Form fields ---------------- */
export const Label = ({ children, required, htmlFor }: { children: React.ReactNode; required?: boolean; htmlFor?: string }) => (
  <label htmlFor={htmlFor} className="mb-1.5 block text-[12px] font-bold tracking-[-0.01em] text-ink/80">
    {children}{required && <span className="text-rose-500"> *</span>}
  </label>
);

export const Field = ({ label, required, helper, error, children, className }: { label?: React.ReactNode; required?: boolean; helper?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string }) => (
  <div className={className}>
    {label && <Label required={required}>{label}</Label>}
    {children}
    {error ? <p className="mt-1 text-xs text-rose-600">{error}</p> : helper ? <p className="mt-1 text-xs text-muted">{helper}</p> : null}
  </div>
);

const fieldCls = "w-full rounded-xl border border-line bg-card px-3.5 text-[13px] text-ink placeholder:text-muted/70 shadow-[0_1px_2px_rgba(28,13,6,0.02)] transition-all focus:border-brand focus:bg-card focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode; suffix?: React.ReactNode }>(
  ({ className, icon, suffix, ...rest }, ref) => (
    <div className="relative">
      {icon && <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">{icon}</span>}
      <input ref={ref} {...rest} className={cn(fieldCls, "h-10", icon && "pl-10", suffix && "pr-12", className)} />
      {suffix && <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[12px] text-muted">{suffix}</span>}
    </div>
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...rest }, ref) => (
  <textarea ref={ref} {...rest} className={cn("w-full rounded-2xl border border-line bg-card px-4 text-[13px] text-ink placeholder:text-muted/70 shadow-[0_1px_2px_rgba(28,13,6,0.02)] transition-all focus:border-brand focus:bg-card focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60 min-h-[84px] resize-y py-3", className)} />
));
Textarea.displayName = "Textarea";

export const Select = ({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className="relative">
    <select {...rest} className={cn(fieldCls, "h-10 appearance-none pr-9 font-medium", className)}>{children}</select>
    <ChevronDown size={15} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted" />
  </div>
);

export const Toggle = ({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
    className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand" : "bg-line")}>
    <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-0.5")} />
  </button>
);

export const Checkbox = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode }) => (
  <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
    <span onClick={(e) => { e.preventDefault(); onChange(!checked); }} className={cn("flex h-5 w-5 items-center justify-center rounded-md border transition-colors", checked ? "border-brand bg-brand text-white" : "border-line bg-card")}>
      {checked && <Check size={13} strokeWidth={3} />}
    </span>
    {label && <span onClick={(e) => { e.preventDefault(); onChange(!checked); }}>{label}</span>}
  </label>
);

export function Segmented<T extends string>({ value, onChange, options, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; size?: "sm" | "md" }) {
  return (
    <div className="inline-flex rounded-xl border border-line/70 bg-field/80 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn("rounded-lg font-semibold transition-all", size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-[13px]",
            value === o.value ? "bg-card text-ink shadow-xs ring-1 ring-line/60" : "text-muted hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Stepper = ({ value, onChange, min = 1 }: { value: number; onChange: (v: number) => void; min?: number }) => (
  <div className="inline-flex h-9 items-center rounded-xl bg-card border border-line shadow-2xs">
    <button type="button" className="h-full w-8 text-muted hover:text-ink" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Decrease">−</button>
    <span className="w-6 text-center text-sm font-semibold tabular">{value}</span>
    <button type="button" className="h-full w-8 text-muted hover:text-ink" onClick={() => onChange(value + 1)} aria-label="Increase">+</button>
  </div>
);

/* ---------------- Chips, badges, pills ---------------- */
export type Tone = "neutral" | "brand" | "ok" | "warn" | "bad" | "info" | "violet" | "accent" | "dark";
export type PastelTone = "honey" | "sky" | "lavender" | "peach" | "orchid" | "rose";
const toneCls: Record<Tone, string> = {
  neutral: "bg-field text-muted ring-1 ring-inset ring-line/70",
  brand: "pastel-pill-lavender",
  ok: "pastel-pill-honey",
  warn: "pastel-pill-peach",
  bad: "pastel-pill-rose",
  info: "pastel-pill-sky",
  violet: "pastel-pill-orchid",
  accent: "pastel-pill-orchid",
  dark: "bg-ink text-white",
};
const dotCls: Record<Tone, string> = {
  neutral: "bg-muted", brand: "bg-[#1C0D06]", ok: "bg-[#1C0D06]", warn: "bg-[#1C0D06]", bad: "bg-[#1C0D06]", info: "bg-[#1C0D06]", violet: "bg-[#1C0D06]", accent: "bg-[#1C0D06]", dark: "bg-white",
};

export const Badge = ({ tone = "neutral", children, dot, className }: { tone?: Tone; children: React.ReactNode; dot?: boolean; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", toneCls[tone], className)}>
    {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotCls[tone])} />}
    {children}
  </span>
);

export const Chip = ({ active, onClick, children, tone, count }: { active?: boolean; onClick?: () => void; children: React.ReactNode; tone?: Tone; count?: number }) => (
  <button type="button" onClick={onClick}
    className={cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-semibold transition-all duration-150",
      active ? "border-ink bg-ink text-white shadow-xs" : "border-line/80 bg-field/80 text-ink/80 hover:border-line hover:bg-field")}>
    {tone && <span className={cn("h-2 w-2 rounded-full", dotCls[tone])} />}
    {children}
    {count !== undefined && count > 0 && <span className={cn("tabular text-xs font-bold", active ? "text-white/75" : "text-muted")}>{count}</span>}
  </button>
);

export const ChipRow = ({ children }: { children: React.ReactNode }) => <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">{children}</div>;

export const Avatar = ({ name, size = 36, tone = "brand" }: { name: string; size?: number; tone?: "brand" | "accent" | "violet" | "ok" | "neutral" }) => (
  <span style={{ width: size, height: size, fontSize: size * 0.4 }}
    className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold ring-1 ring-inset ring-black/5",
      tone === "brand" && "bg-brand-soft text-brand", tone === "accent" && "bg-accent-soft text-accent", tone === "violet" && "bg-brand-soft text-brand",
      tone === "ok" && "bg-ok-soft text-ok", tone === "neutral" && "bg-field text-muted")}>
    {initial(name)}
  </span>
);

export const Progress = ({ value, tone = "brand", className }: { value: number; tone?: "brand" | "ok" | "warn" | "bad"; className?: string }) => (
  <div className={cn("h-2.5 w-full overflow-hidden rounded-full bg-field", className)}>
    <div className={cn("h-full rounded-full transition-all", tone === "brand" && "bg-[#CDA9F1]", tone === "ok" && "bg-[#A4C0EF]", tone === "warn" && "bg-[#F0B9A4]", tone === "bad" && "bg-[#EFA1B7]")} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
  </div>
);

const pastelCardCls: Record<PastelTone, string> = {
  honey: "pastel-card-honey",
  sky: "pastel-card-sky",
  lavender: "pastel-card-lavender",
  peach: "pastel-card-peach",
  orchid: "pastel-card-orchid",
  rose: "pastel-card-rose",
};

export const Stat = ({ label, value, sub, tone, pastel }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ok" | "warn" | "bad" | "brand"; pastel?: PastelTone }) => {
  const resolvedPastel: PastelTone =
    pastel ??
    (tone === "brand"
      ? "honey"
      : tone === "ok"
      ? "sky"
      : tone === "warn"
      ? "peach"
      : tone === "bad"
      ? "rose"
      : "lavender");
  return (
    <Card className={cn("p-5", pastelCardCls[resolvedPastel])}>
      <div className="text-[11px] font-bold uppercase tracking-[0.06em] opacity-75">{label}</div>
      <div className="mt-1.5 font-mono text-[23px] font-extrabold tracking-tight tabular">{value}</div>
      {sub && <div className="mt-0.5 text-xs font-medium opacity-75">{sub}</div>}
    </Card>
  );
};

/* ---------------- Tabs ---------------- */
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: React.ReactNode; count?: React.ReactNode }[] }) {
  return (
    <div className="scrollbar-thin mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.value} type="button" onClick={() => onChange(t.value)}
          className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors",
            value === t.value ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>
          {t.label}
          {t.count !== undefined && <span className={cn("rounded-full px-1.5 text-xs font-bold tabular", value === t.value ? "bg-brand-soft text-brand" : "bg-field text-muted")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Pill tabs (segmented, matches user's preferred design) ---------------- */
export function PillTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: React.ReactNode; icon?: React.ReactNode; dot?: boolean; count?: React.ReactNode }[] }) {
  return (
    <div className="scrollbar-thin max-w-full overflow-x-auto">
      <div className="inline-flex gap-1 rounded-[14px] border border-line/70 bg-field/80 p-1 shadow-[inset_0_1px_2px_rgba(28,13,6,0.03)]">
        {tabs.map((t) => (
          <button key={t.value} type="button" onClick={() => onChange(t.value)}
            className={cn("flex items-center gap-2 whitespace-nowrap rounded-[11px] px-3.5 py-2 text-[13.5px] font-semibold transition-all duration-150",
              value === t.value ? "bg-card text-ink shadow-[0_2px_8px_rgba(28,13,6,0.07)] ring-1 ring-line/80" : "text-muted hover:text-ink")}>
            {t.icon && <span className={value === t.value ? "text-brand" : "text-muted"}>{t.icon}</span>}
            {t.label}
            {t.count !== undefined && <span className="rounded-full bg-brand-soft px-1.5 text-[11px] font-bold text-brand tabular">{t.count}</span>}
            {t.dot && <span className="h-1.5 w-1.5 rounded-full bg-ok" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Card with icon, body and an Edit / Delete footer (Settings lists). */
export function ItemCard({ icon, iconClass, title, subtitle, children, onEdit, onDelete }: { icon: React.ReactNode; iconClass?: string; title: React.ReactNode; subtitle?: React.ReactNode; children?: React.ReactNode; onEdit?: () => void; onDelete?: () => void }) {
  return (
    <div className="flex flex-col rounded-[20px] border border-line bg-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card">
      <div className="flex flex-1 items-start gap-3.5 px-5 pb-4 pt-5">
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line/70 bg-brand-soft/40 text-brand", iconClass)}>{icon}</span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="text-[15.5px] font-bold leading-snug text-ink">{title}</div>
          {subtitle && <div className="mt-0.5 text-[13px] text-muted">{subtitle}</div>}
          {children}
        </div>
      </div>
      <div className="mx-5 border-t border-line" />
      <div className="flex items-center justify-between px-3 py-2">
        {onEdit ? <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted hover:bg-field hover:text-ink"><Pencil size={14} />Edit</button> : <span />}
        {onDelete && <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={14} />Delete</button>}
      </div>
    </div>
  );
}

/** Section title inside a settings tab: icon + bold label + muted description. */
export const SectionTitle = ({ icon, title, text }: { icon?: React.ReactNode; title: string; text?: React.ReactNode }) => (
  <div className="mb-4">
    <div className="flex items-center gap-2 text-[16px] font-bold text-ink">{icon && <span className="text-brand">{icon}</span>}{title}</div>
    {text && <p className="mt-1 text-[13px] text-muted">{text}</p>}
  </div>
);

/* ---------------- Overlays ---------------- */
export function Modal({ open, onClose, title, children, footer, width = 560 }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: width }}
        className="flex max-h-[92vh] w-full flex-col rounded-t-[22px] border border-line bg-card shadow-pop sm:rounded-[22px]">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 pb-3.5 pt-4">
          <h2 className="text-[17px] font-bold tracking-[-0.015em] text-ink">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5 bg-field/30 rounded-b-[22px]">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, children, footer, width = 460 }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: width }} className="flex h-full w-full flex-col border-l border-line bg-card shadow-pop">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 className="text-[17px] font-bold text-ink">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5 bg-field/30">{footer}</div>}
      </div>
    </div>
  );
}

export function Menu({ trigger, children, align = "right", width = 220 }: { trigger: (toggle: () => void) => React.ReactNode; children: (close: () => void) => React.ReactNode; align?: "left" | "right"; width?: number }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="relative inline-block" ref={ref}>
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div style={{ width }} className={cn("absolute z-40 mt-1.5 overflow-hidden rounded-2xl border border-line bg-card py-1.5 shadow-pop", align === "right" ? "right-0" : "left-0")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export const MenuItem = ({ onClick, children, danger, icon, checked }: { onClick?: () => void; children: React.ReactNode; danger?: boolean; icon?: React.ReactNode; checked?: boolean }) => (
  <button type="button" onClick={onClick} className={cn("flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium hover:bg-field transition-colors", danger ? "text-bad hover:bg-bad-soft/50" : "text-ink")}>
    {icon && <span className="text-muted">{icon}</span>}
    <span className="flex-1">{children}</span>
    {checked && <Check size={14} className="text-brand" />}
  </button>
);
export const MenuLabel = ({ children }: { children: React.ReactNode }) => <div className="px-3.5 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-wider text-muted">{children}</div>;
export const MenuDivider = () => <div className="my-1.5 h-px bg-line" />;

export function Confirm({ open, onClose, onConfirm, title, text, confirmLabel = "Confirm", danger }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; text: React.ReactNode; confirmLabel?: string; danger?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} width={440}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={danger ? "danger" : "primary"} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button></>}>
      <div className="text-sm text-muted">{text}</div>
    </Modal>
  );
}

/* ---------------- Toasts ---------------- */
interface ToastItem { id: number; text: string; tone: "ok" | "bad" | "info" }
const useToasts = create<{ items: ToastItem[]; push: (t: Omit<ToastItem, "id">) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => { const id = Date.now() + Math.random(); set((s) => ({ items: [...s.items, { ...t, id }] })); setTimeout(() => set((s) => ({ items: s.items.filter((x) => x.id !== id) })), 3200); },
  drop: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));
export const toast = (text: string, tone: ToastItem["tone"] = "ok") => useToasts.getState().push({ text, tone });
export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <div key={t.id} className={cn("pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-pop", t.tone === "ok" && "bg-ink", t.tone === "bad" && "bg-bad", t.tone === "info" && "bg-brand")}>
          {t.tone === "ok" && <Check size={15} />}{t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Icon by name (event types) — explicit map keeps the bundle small ---------------- */
const ICONS: Record<string, React.ComponentType<{ size?: number }>> = { Heart, Sparkles, Cake, Baby, Gift, Briefcase, Package, Star, Camera, Building2, User, Music };
export const DynIcon = ({ name, size = 18 }: { name: string; size?: number }) => {
  const C = ICONS[name] ?? Camera;
  return <C size={size} />;
};

/* ---------------- Table helpers ---------------- */
export const Th = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
  <th className={cn("whitespace-nowrap px-4 py-3 text-left text-[11px] font-bold uppercase tracking-[0.06em] text-muted", className)}>{children}</th>
);
export const Td = ({ children, className, ...rest }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td {...rest} className={cn("px-4 py-3.5 align-middle", className)}>{children}</td>
);
