"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, Settings, CreditCard, LogOut } from "lucide-react";

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

/** Signature Omni Faceted Violet→Amber Prism Mark */
export function OmniPrismMark({ size = 22, className, ...props }: IconProps) {
  const id = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id={`${id}-l`} x1="4" y1="3" x2="14" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C2AE8" />
          <stop offset="100%" stopColor="#A95EF7" />
        </linearGradient>
        <linearGradient id={`${id}-r`} x1="14" y1="3" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D97CE5" />
          <stop offset="100%" stopColor="#E9A554" />
        </linearGradient>
      </defs>
      <path
        d="M12.5 3.5L5.2 8.2C4.4 8.7 4 9.5 4 10.4V17.6C4 18.5 4.4 19.3 5.2 19.8L12.5 24.5V16.8L8.6 14L12.5 11.2V3.5Z"
        fill={`url(#${id}-l)`}
      />
      <path
        d="M15.5 3.5L22.8 8.2C23.6 8.7 24 9.5 24 10.4V17.6C24 18.5 23.6 19.3 22.8 19.8L15.5 24.5V16.8L19.4 14L15.5 11.2V3.5Z"
        fill={`url(#${id}-r)`}
      />
    </svg>
  );
}

/** Omni Target / Bullseye Icon (Task Completion / Highlights) */
export function OmniTargetIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="9" strokeOpacity="0.32" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
      <path d="M16.5 7.5L20 4" />
    </svg>
  );
}

/** Omni 4-Orb Cluster Icon (Insights / Highlights) */
export function OmniGridOrbsIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="8" cy="8" r="3" />
      <circle cx="16" cy="8" r="3" strokeOpacity="0.45" />
      <circle cx="8" cy="16" r="3" strokeOpacity="0.45" />
      <circle cx="16" cy="16" r="3" fill="currentColor" fillOpacity="0.18" />
    </svg>
  );
}

/** Omni Rounded-Frame Bar Chart Icon (Performance / Funnel) */
export function OmniBarsFrameIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" strokeOpacity="0.35" />
      <path d="M8.5 16V12" />
      <path d="M12 16V8.5" />
      <path d="M15.5 16V10.5" />
    </svg>
  );
}

/** Omni Minimalist Document / Overview Icon */
export function OmniDocIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M14.5 3.5H7.5C6.1 3.5 5 4.6 5 6V18C5 19.4 6.1 20.5 7.5 20.5H16.5C17.9 20.5 19 19.4 19 18V8L14.5 3.5Z" strokeOpacity="0.45" />
      <path d="M14 3.5V8.5H19" />
      <path d="M8.5 13H15.5" />
      <path d="M8.5 16.5H13" />
    </svg>
  );
}

/** Omni Thin-Stroke Circle Plus Icon (Add Task ⊕) */
export function OmniCirclePlusIcon({ size = 17, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8.5V15.5" />
      <path d="M8.5 12H15.5" />
    </svg>
  );
}

/** Omni Gradient Cloud Storage Icon (Photo & Drive Storage) */
export function OmniCloudIcon({ size = 20, className, ...props }: IconProps) {
  const id = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id={id} x1="3" y1="6" x2="21" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8D1FE4" />
          <stop offset="60%" stopColor="#D97CE5" />
          <stop offset="100%" stopColor="#E9A554" />
        </linearGradient>
      </defs>
      <path
        d="M7.5 18.5H17C19.2 18.5 21 16.7 21 14.5C21 12.4 19.4 10.7 17.4 10.5C16.8 7.4 14.1 5 10.8 5C7.1 5 4.2 8 4.2 11.7C4.2 12.1 4.2 12.5 4.3 12.8C3.5 13.5 3 14.5 3 15.6C3 17.2 4.3 18.5 5.9 18.5H7.5Z"
        fill={`url(#${id})`}
        fillOpacity="0.18"
        stroke={`url(#${id})`}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Exact Omni Kanban Stage Progress Ring Icons:
 * - upcoming / to_edit: crisp circle with center dot (Omni "To do")
 * - editing: amber partial-arc progress ring (Omni "In progress")
 * - internal / sent: violet three-quarter arc ring with dot (Omni "In review")
 * - changes: coral/rose alert ring
 * - approved / done: emerald check-circle ring (Omni "Completed")
 */
export function OmniStageRingIcon({
  stage,
  size = 18,
  className,
}: {
  stage: string;
  size?: number;
  className?: string;
}) {
  if (stage === "done" || stage === "approved") {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8" fill="#E3F7ED" stroke="#16A34A" strokeWidth="1.6" />
        <path d="M6.8 10.2L9 12.4L13.5 7.8" stroke="#16A34A" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (stage === "changes") {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8" fill="#FEECEB" stroke="#E11D48" strokeWidth="1.6" strokeDasharray="32 8" />
        <circle cx="10" cy="10" r="2.2" fill="#E11D48" />
      </svg>
    );
  }
  if (stage === "internal" || stage === "sent") {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="#8D1FE4" strokeOpacity="0.22" strokeWidth="1.7" />
        <path d="M10 2A8 8 0 1 1 3.4 14.5" stroke="#8D1FE4" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="10" cy="10" r="2.2" fill="#8D1FE4" />
      </svg>
    );
  }
  if (stage === "editing") {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="#E9A554" strokeOpacity="0.25" strokeWidth="1.7" />
        <path d="M10 2A8 8 0 0 1 18 10" stroke="#E9A554" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="10" cy="10" r="2.1" fill="#E9A554" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="8" stroke="#111318" strokeOpacity="0.24" strokeWidth="1.6" />
      <circle cx="10" cy="10" r="2.3" fill="#111318" />
    </svg>
  );
}

/** Exact Omni Top-Right User Profile Pill (Avatar + Name + Role + Chevron + Interactive Menu) */
export function OmniProfilePill({
  name,
  roleLabel,
  isLeadManager = false,
}: {
  name: string;
  roleLabel: string;
  isLeadManager?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const initial = (name || "S").trim().charAt(0).toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="omni-pill inline-flex items-center gap-2.5 rounded-full py-1 pl-1.5 pr-3 text-left transition hover:border-[#6D28D9]/35"
        aria-expanded={open}
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D28D9] via-[#A21CAF] to-[#D97706] text-xs font-bold text-white shadow-xs">
          {initial}
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#16A34A]" />
        </span>
        <span className="hidden min-w-0 leading-tight sm:block">
          <span className="block max-w-[116px] truncate text-[12.5px] font-semibold text-[var(--omni-ink)]">
            {name || "Studio Owner"}
          </span>
          <span className="block max-w-[116px] truncate text-[10.5px] font-medium text-[var(--omni-muted)]">
            {roleLabel}
          </span>
        </span>
        <ChevronDown
          size={14}
          className="hidden shrink-0 text-[var(--omni-muted)] sm:block"
        />
      </button>

      {open && (
        <div className="omni-card absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-[20px] p-1.5 shadow-xl">
          <div className="border-b border-[var(--omni-line)] px-3 py-2">
            <div className="truncate text-xs font-semibold text-[var(--omni-ink)]">
              {name || "Studio Owner"}
            </div>
            <div className="truncate text-[11px] text-[var(--omni-muted)]">
              {roleLabel}
            </div>
          </div>
          {!isLeadManager && (
            <>
              <Link
                href="/settings"
                onClick={() => setOpen(false)}
                className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--omni-ink)] transition hover:bg-white/75"
              >
                <Settings size={14} className="text-[#6D28D9]" />
                <span>Studio Settings</span>
              </Link>
              <Link
                href="/billing"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--omni-ink)] transition hover:bg-white/75"
              >
                <CreditCard size={14} className="text-[#D97706]" />
                <span>Plan &amp; Billing</span>
              </Link>
            </>
          )}
          <Link
            href="/login"
            onClick={() => setOpen(false)}
            className="mt-0.5 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50/80"
          >
            <LogOut size={14} />
            <span>Log out</span>
          </Link>
        </div>
      )}
    </div>
  );
}
