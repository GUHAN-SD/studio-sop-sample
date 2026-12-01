"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Camera,
  ShieldCheck,
  Users,
  Sparkles,
  ArrowRight,
  Check,
  Search,
  Film,
  Clapperboard,
  Headset,
  KeyRound,
  ArrowLeft,
  Clock,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { cn, ago } from "@/lib/format";
import {
  getSavedAuthState,
  recordAuthLogin,
  type AuthPortal,
  type LoginAuditEntry,
} from "@/lib/auth-store";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { toast } from "@/components/ui";
import { OmniPrismMark } from "@/components/omni-icons";

type TeamRow = {
  id: string;
  name: string;
  roleLabel: string;
  email?: string;
  phone?: string;
  isCrew: boolean;
  isEditor: boolean;
  isStaff?: boolean;
};

export default function LoginPage() {
  const router = useRouter();
  const s = useStore();
  const members = s.members;
  const brand = s.brand;
  const setSession = s.setSession;
  const syncFromBackend = s.syncFromBackend;

  const [portal, setPortal] = React.useState<AuthPortal>("admin");
  const [email, setEmail] = React.useState("demo@studio.test");
  const [password, setPassword] = React.useState("Demo@1234");
  const [showPw, setShowPw] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [recentLogins, setRecentLogins] = React.useState<LoginAuditEntry[]>([]);

  // Admin 2-step verification state
  const [pending2FA, setPending2FA] = React.useState<{
    role: "owner" | "admin" | "staff";
    memberId: string;
    name: string;
    dest: string;
    server?: boolean;
  } | null>(null);
  const [otpCode, setOtpCode] = React.useState("");

  // Hydrate saved email & recent logins
  React.useEffect(() => {
    const saved = getSavedAuthState();
    if (saved.savedEmail) setEmail(saved.savedEmail);
    setRememberMe(saved.rememberMe);
    setRecentLogins(saved.recentLogins);
  }, []);

  const completeAdminSignIn = (
    role: "owner" | "admin" | "staff",
    memberId: string,
    name: string,
    dest: string,
    source: "server" | "local"
  ) => {
    const roleLabel =
      role === "owner" ? "Studio Owner" : role === "admin" ? "Studio Admin" : "Lead Manager";
    recordAuthLogin(
      {
        memberId,
        name,
        email: email.trim(),
        role,
        roleLabel,
        portal: "admin",
        rememberMe,
        source,
      },
      email.trim()
    );
    s.log("Auth", "Signed in", `${name} (${roleLabel}) signed in via Admin Portal`);
    setSession({ role, memberId });
    toast(`Welcome back, ${name}`);
    router.push(dest);
  };

  const handleAdminSubmit = async (e?: React.FormEvent, withCode?: string) => {
    e?.preventDefault();
    if (loading) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg("Please enter both your email and password.");
      return;
    }
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await api.login(cleanEmail, password, withCode);
      if (res?.token) {
        const rawRole = (res.user?.role as string) || "owner";
        const memberId = res.user?.memberId || "m_owner";
        const matched = members.find((m) => m.id === memberId);
        const name = res.user?.name || matched?.name || brand.name || "Studio Admin";
        await syncFromBackend();
        const dest =
          rawRole === "owner" || rawRole === "admin"
            ? "/dashboard"
            : rawRole === "crew"
            ? "/crew"
            : rawRole === "editor"
            ? "/work"
            : "/lead-list";
        completeAdminSignIn(
          (rawRole === "admin" || rawRole === "staff" ? rawRole : "owner") as
            | "owner"
            | "admin"
            | "staff",
          memberId,
          name,
          dest,
          "server"
        );
        return;
      }
    } catch (err: unknown) {
      const eObj = err as { code?: string; message?: string };
      if (eObj?.code === "two_step_required") {
        setPending2FA({
          role: "owner",
          memberId: "m_owner",
          name: brand.name || "Studio Owner",
          dest: "/dashboard",
          server: true,
        });
        setOtpCode("");
        toast("Enter your 6-digit verification code", "info");
        setLoading(false);
        return;
      }
      if (withCode) {
        setErrorMsg(eObj?.message || "Invalid 6-digit code. Try again.");
        setLoading(false);
        return;
      }
      // Offline / local studio member fallback
      const localMatch = members.find(
        (m) =>
          m.email?.toLowerCase() === cleanEmail.toLowerCase() &&
          (m.type === "owner" || m.type === "admin" || m.type === "staff")
      );
      if (localMatch && password.length >= 4) {
        const role =
          localMatch.type === "owner"
            ? "owner"
            : localMatch.type === "admin"
            ? "admin"
            : "staff";
        const dest = role === "staff" ? "/lead-list" : "/dashboard";
        if (role === "owner" || role === "admin") {
          setPending2FA({
            role,
            memberId: localMatch.id,
            name: localMatch.name,
            dest,
          });
          setOtpCode("");
          toast("2-step verification required (demo: any 6 digits)", "info");
        } else {
          completeAdminSignIn(role, localMatch.id, localMatch.name, dest, "local");
        }
        setLoading(false);
        return;
      }
      // Allow default demo credentials offline
      if (cleanEmail.toLowerCase() === "demo@studio.test" && password.length >= 4) {
        const owner = members.find((m) => m.type === "owner") ?? members[0];
        completeAdminSignIn(
          "owner",
          owner?.id || "m_owner",
          owner?.name || "Studio Owner",
          "/dashboard",
          "local"
        );
        setLoading(false);
        return;
      }
      setErrorMsg(eObj?.message || "Invalid email or password. Please check and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2FA) return;
    if (otpCode.length !== 6) {
      setErrorMsg("Enter all 6 digits to verify.");
      return;
    }
    setErrorMsg("");
    if (pending2FA.server) {
      void handleAdminSubmit(undefined, otpCode);
      return;
    }
    completeAdminSignIn(
      pending2FA.role,
      pending2FA.memberId,
      pending2FA.name,
      pending2FA.dest,
      "local"
    );
  };

  return (
    <div className="omni-surface relative flex min-h-screen w-full flex-col lg:flex-row">
      {/* ==================== LEFT PANEL: OMNI OBSIDIAN STUDIO SHOWCASE ==================== */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#171B28] via-[#111521] to-[#0B0E17] p-10 text-white lg:flex lg:w-[44%] xl:w-[46%] xl:p-14">
        {/* Ambient Violet & Amber Prism Glows */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#6D28D9]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#D97706]/22 blur-3xl" />

        {/* Brand Top */}
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10 shadow-lg backdrop-blur-md">
              <OmniPrismMark size={24} />
            </span>
            <div>
              <div className="text-[17px] font-semibold tracking-tight text-white">
                {brand.name || "Studio CRM"}
              </div>
              <div className="text-[11px] font-medium text-white/60">
                Photography &amp; Production Workspace
              </div>
            </div>
          </Link>
        </div>

        {/* Center Statement & Role Highlights */}
        <div className="relative z-10 my-auto max-w-md space-y-7 py-10">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-white xl:text-[38px]">
              One workspace for studio owners, crew &amp; editors.
            </h1>
            <p className="text-sm leading-relaxed text-white/70">
              Manage enquiries, quotations, shoot schedules, RAW handovers, client
              selections, and post-production reviews in one unified place.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                icon: ShieldCheck,
                chip: "bg-[#6D28D9]/30 text-[#DFC8FB]",
                title: "Admin & Lead Manager Portal",
                desc: "Full pipeline control, finance, P&L, crew payouts, and studio settings.",
              },
              {
                icon: Clapperboard,
                chip: "bg-[#D97706]/25 text-[#F8D9AE]",
                title: "Production Crew & Editors",
                desc: "Instant role-based access to shoot calendars, RAW uploads, and editing tasks.",
              },
              {
                icon: Sparkles,
                chip: "bg-[#A21CAF]/25 text-[#F4C3E3]",
                title: "Synced Session & Audit Trail",
                desc: "Every sign-in is securely stored and tracked in your studio activity log.",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 backdrop-blur-md"
                >
                  <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", feat.chip)}>
                    <Icon size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-white">
                      {feat.title}
                    </div>
                    <div className="mt-0.5 text-xs leading-relaxed text-white/65">
                      {feat.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Studio Summary Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-white/60">
          <span>{members.length} team members active</span>
          <span className="font-mono text-white/80">Studio CRM · Secure Access</span>
        </div>
      </div>

      {/* ==================== RIGHT PANEL: OMNI FROSTED GLASS AUTH CARD ==================== */}
      <div className="relative flex flex-1 flex-col justify-between px-5 py-6 sm:px-10 lg:px-14">
        {/* Top Utility Row */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2.5 lg:hidden"
          >
            <span className="omni-pill flex h-10 w-10 items-center justify-center rounded-2xl">
              <OmniPrismMark size={20} />
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--omni-ink)]">
              {brand.name || "Studio CRM"}
            </span>
          </Link>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2.5">
            <ThemeModeToggle variant="pill" />
            <Link
              href="/signup"
              className="omni-pill rounded-full px-4 py-2 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40"
            >
              Create studio
            </Link>
          </div>
        </div>

        {/* Centered Auth Container */}
        <div className="mx-auto my-auto w-full max-w-[460px] py-8">
          <div className="omni-card rounded-[28px] p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--omni-ink)]">
                {pending2FA
                  ? "Two-step verification"
                  : portal === "admin"
                  ? "Admin sign in"
                  : "Team member sign in"}
              </h2>
              <p className="mt-1 text-[13px] font-medium text-[var(--omni-muted)]">
                {pending2FA
                  ? "Enter the 6-digit security code to continue to your studio."
                  : portal === "admin"
                  ? "Sign in with your studio owner, admin, or manager credentials."
                  : "Select your profile or search your name to open your Crew or Editor workspace."}
              </p>
            </div>

            {!pending2FA && (
              /* Portal Switcher: Admin vs Team Member */
              <div
                role="tablist"
                aria-label="Login portal"
                className="omni-well mb-6 grid grid-cols-2 gap-1.5 rounded-full p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={portal === "admin"}
                  onClick={() => {
                    setPortal("admin");
                    setErrorMsg("");
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-semibold transition-all",
                    portal === "admin"
                      ? "omni-btn-dark"
                      : "text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                  )}
                >
                  <ShieldCheck size={15} />
                  <span>Admin / Owner</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={portal === "team"}
                  onClick={() => {
                    setPortal("team");
                    setErrorMsg("");
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-semibold transition-all",
                    portal === "team"
                      ? "omni-btn-dark"
                      : "text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                  )}
                >
                  <Users size={15} />
                  <span>Team Member</span>
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
              >
                {errorMsg}
              </div>
            )}

            {pending2FA ? (
              /* ==================== 2-STEP VERIFICATION FORM ==================== */
              <form className="space-y-4" onSubmit={handleVerify2FA}>
                <div>
                  <label
                    htmlFor="otp-code"
                    className="mb-1.5 block text-xs font-bold text-[var(--mint-ink)]"
                  >
                    6-digit verification code
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
                    />
                    <input
                      id="otp-code"
                      inputMode="numeric"
                      maxLength={6}
                      autoFocus
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="••••••"
                      className="h-12 w-full rounded-xl pl-10 pr-4 text-center font-mono text-lg font-bold tracking-[0.45em] outline-none"
                    />
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-[var(--mint-muted)]">
                    {pending2FA.server
                      ? "Open your authenticator app and enter the current 6-digit code."
                      : "Demo mode: enter any 6 digits to verify and enter."}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="mint-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-50"
                >
                  <span>{loading ? "Verifying…" : "Verify & Sign in"}</span>
                  <ArrowRight size={16} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPending2FA(null);
                    setErrorMsg("");
                  }}
                  className="flex w-full items-center justify-center gap-1.5 py-2 text-xs font-bold text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                >
                  <ArrowLeft size={14} />
                  <span>Back to email sign in</span>
                </button>
              </form>
            ) : portal === "admin" ? (
              /* ==================== ADMIN / OWNER EMAIL FORM ==================== */
              <form className="space-y-4" onSubmit={(e) => void handleAdminSubmit(e)}>
                <div>
                  <label
                    htmlFor="admin-email"
                    className="mb-1.5 block text-xs font-bold text-[var(--mint-ink)]"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
                    />
                    <input
                      id="admin-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@studio.com"
                      className="h-11 w-full rounded-xl pl-10 pr-3.5 text-[13.5px] font-medium outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="admin-password"
                      className="text-xs font-bold text-[var(--mint-ink)]"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        toast("Password reset instructions sent to your email", "info")
                      }
                      className="text-xs font-bold text-[#C48A5A] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
                    />
                    <input
                      id="admin-password"
                      type={showPw ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-11 w-full rounded-xl pl-10 pr-11 text-[13.5px] font-medium outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showPw ? "Hide password" : "Show password"}
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--mint-muted)]">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={rememberMe}
                    onClick={() => setRememberMe((v) => !v)}
                    className={cn(
                      "flex h-4 w-4 items-center justify-center rounded border transition",
                      rememberMe
                        ? "border-[#6B4A3A] bg-[#6B4A3A] text-[#FAF6F0]"
                        : "border-[var(--mint-line)] bg-[var(--mint-card)]"
                    )}
                  >
                    {rememberMe && <Check size={11} strokeWidth={3} />}
                  </button>
                  <span>Keep me signed in &amp; remember this device</span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="mint-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-50"
                >
                  <span>{loading ? "Signing in…" : "Sign in to Studio"}</span>
                  <ArrowRight size={16} />
                </button>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[var(--mint-line)]" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-[var(--mint-card)] px-3 text-[11px] font-semibold text-[var(--mint-muted)]">
                      or quick demo access
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const owner = members.find((m) => m.type === "owner") ?? members[0];
                    completeAdminSignIn(
                      "owner",
                      owner?.id || "m_owner",
                      owner?.name || "Studio Owner",
                      "/dashboard",
                      "local"
                    );
                  }}
                  className="mint-pill flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                >
                  <Sparkles size={14} className="text-[#C48A5A]" />
                  <span>Continue as Studio Owner (Demo)</span>
                </button>
              </form>
            ) : (
              /* ==================== TEAM MEMBER LOGIN PANEL ==================== */
              <TeamMemberLogin
                rememberMe={rememberMe}
                onLoggedIn={() => {
                  setRecentLogins(getSavedAuthState().recentLogins);
                }}
              />
            )}

            {/* Stored Recent Sign-ins Strip */}
            {recentLogins.length > 0 && !pending2FA && (
              <div className="mt-6 border-t border-[var(--mint-line)] pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-[var(--mint-muted)]">
                  <Clock size={12} className="text-[#C48A5A]" />
                  <span>Recently signed in on this device</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentLogins.slice(0, 3).map((item) => (
                    <span
                      key={item.id}
                      className="mint-well inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--mint-ink)]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#C48A5A]" />
                      <span>{item.name}</span>
                      <span className="text-[var(--mint-muted)]">
                        · {ago(item.at)}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="mt-5 text-center text-xs font-medium text-[var(--mint-muted)]">
            New photography studio?{" "}
            <Link href="/signup" className="font-bold text-[#6B4A3A] hover:underline">
              Start your 14-day free trial
            </Link>
          </p>
        </div>

        {/* Bottom Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--mint-muted)]">
          <span>© {new Date().getFullYear()} {brand.name || "Studio CRM"}</span>
          <Link href="/" className="font-semibold hover:text-[var(--mint-ink)]">
            Portal Directory
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Modern Team Member Login (Crew, Editors, and Staff/Telecallers) with persisted auth storage */
function TeamMemberLogin({
  rememberMe,
  onLoggedIn,
}: {
  rememberMe: boolean;
  onLoggedIn: () => void;
}) {
  const router = useRouter();
  const s = useStore();
  const localMembers = s.members;
  const setSession = s.setSession;
  const syncFromBackend = s.syncFromBackend;

  const [serverList, setServerList] = React.useState<TeamRow[] | null>(null);
  const [search, setSearch] = React.useState("");
  const [selectedId, setSelectedId] = React.useState("");
  const [workspace, setWorkspace] = React.useState<"crew" | "editor">("crew");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    api
      .crewQuickMembers()
      .then((r) => {
        if (alive && Array.isArray(r.members)) setServerList(r.members);
      })
      .catch(() => {
        /* fallback silently to local studio members */
      });
    return () => {
      alive = false;
    };
  }, []);

  const allTeam: TeamRow[] = React.useMemo(() => {
    if (serverList && serverList.length > 0) return serverList;
    return localMembers
      .filter((m) => m.status !== "inactive" && m.type !== "owner" && m.type !== "admin")
      .map((m) => ({
        id: m.id,
        name: m.name,
        roleLabel: m.roleLabel || (m.type === "staff" ? "Lead Manager" : "Team Member"),
        email: m.email,
        phone: m.phone,
        isCrew: !!m.isCrew,
        isEditor: !!m.isEditor,
        isStaff: m.type === "staff",
      }));
  }, [serverList, localMembers]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allTeam;
    return allTeam.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.roleLabel.toLowerCase().includes(q) ||
        (m.phone ?? "").includes(q)
    );
  }, [allTeam, search]);

  const selected = allTeam.find((x) => x.id === selectedId);
  const hasBoth = !!selected && selected.isCrew && selected.isEditor;
  const resolvedRole: "crew" | "editor" | "staff" = !selected
    ? "crew"
    : selected.isStaff && !selected.isCrew && !selected.isEditor
    ? "staff"
    : hasBoth
    ? workspace
    : selected.isCrew
    ? "crew"
    : "editor";

  const handleTeamSignIn = async () => {
    if (!selected || busy) return;
    setBusy(true);
    const dest =
      resolvedRole === "staff"
        ? "/lead-list"
        : resolvedRole === "editor"
        ? "/work"
        : "/crew";

    try {
      if (resolvedRole !== "staff") {
        const res = await api.crewQuick(selected.id, resolvedRole);
        await syncFromBackend();
        const memberId = res.user?.memberId || selected.id;
        recordAuthLogin(
          {
            memberId,
            name: selected.name,
            email: selected.email,
            phone: selected.phone,
            role: resolvedRole,
            roleLabel: selected.roleLabel,
            portal: "team",
            rememberMe,
            source: "server",
          },
          selected.phone || selected.name
        );
        s.log("Auth", "Signed in", `${selected.name} (${selected.roleLabel}) signed in`);
        setSession({ role: resolvedRole, memberId });
        onLoggedIn();
        toast(`Signed in as ${selected.name}`);
        router.push(dest);
        return;
      }
      throw new Error("local_staff");
    } catch {
      recordAuthLogin(
        {
          memberId: selected.id,
          name: selected.name,
          email: selected.email,
          phone: selected.phone,
          role: resolvedRole,
          roleLabel: selected.roleLabel,
          portal: "team",
          rememberMe,
          source: "local",
        },
        selected.phone || selected.name
      );
      s.log("Auth", "Signed in", `${selected.name} (${selected.roleLabel}) signed in`);
      setSession({ role: resolvedRole, memberId: selected.id });
      onLoggedIn();
      toast(`Signed in as ${selected.name}`);
      router.push(dest);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search Team Member */}
      <div className="relative">
        <Search
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
        />
        <input
          type="search"
          aria-label="Search team member"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your name or role…"
          className="h-10 w-full rounded-xl pl-10 pr-3.5 text-[13px] font-medium outline-none"
        />
      </div>

      {/* Scrollable Member Picker Cards */}
      <div className="scrollbar-thin max-h-[232px] space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="mint-well rounded-2xl p-6 text-center text-xs font-medium text-[var(--mint-muted)]">
            No team members match &ldquo;{search}&rdquo;.
          </div>
        ) : (
          filtered.map((m) => {
            const active = m.id === selectedId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all",
                  active
                    ? "border-[#6B4A3A] bg-[#6B4A3A] text-[#FAF6F0] shadow-md"
                    : "mint-well border-transparent text-[var(--mint-ink)] hover:border-[#C48A5A]"
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold",
                    active
                      ? "bg-[#FAF6F0] text-[#6B4A3A]"
                      : "bg-gradient-to-br from-[#C48A5A] to-[#6B4A3A] text-[#FAF6F0]"
                  )}
                >
                  {m.name.trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-bold">
                    {m.name}
                  </div>
                  <div
                    className={cn(
                      "truncate text-[11.5px] font-medium",
                      active ? "text-[#E7D6C1]" : "text-[var(--mint-muted)]"
                    )}
                  >
                    {m.roleLabel}
                  </div>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                    active
                      ? "bg-white/20 text-[#FAF6F0]"
                      : "bg-[var(--mint-card)] text-[var(--mint-muted)]"
                  )}
                >
                  {m.isStaff ? (
                    <>
                      <Headset size={11} /> Staff
                    </>
                  ) : m.isEditor && !m.isCrew ? (
                    <>
                      <Film size={11} /> Editor
                    </>
                  ) : (
                    <>
                      <Camera size={11} /> Crew
                    </>
                  )}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Dual-role Workspace Selector (if member is both Crew & Editor) */}
      {hasBoth && (
        <div className="mint-well grid grid-cols-2 gap-1.5 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setWorkspace("crew")}
            className={cn(
              "rounded-lg py-2 text-xs font-bold transition",
              workspace === "crew"
                ? "mint-btn-primary"
                : "text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
            )}
          >
            Shoots (Crew)
          </button>
          <button
            type="button"
            onClick={() => setWorkspace("editor")}
            className={cn(
              "rounded-lg py-2 text-xs font-bold transition",
              workspace === "editor"
                ? "mint-btn-primary"
                : "text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
            )}
          >
            Editing Workspace
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={!selected || busy}
        onClick={() => void handleTeamSignIn()}
        className="mint-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-45"
      >
        <span>
          {busy
            ? "Signing in…"
            : selected
            ? `Continue as ${selected.name.split(" ")[0]}`
            : "Select your profile to sign in"}
        </span>
        <ArrowRight size={16} />
      </button>
    </div>
  );
}
