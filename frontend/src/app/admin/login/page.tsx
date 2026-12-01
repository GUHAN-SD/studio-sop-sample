"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Mail,
  KeyRound,
  Smartphone,
  Sparkles,
  ArrowLeft,
} from "lucide-react";
import { useAdmin, DEMO_ADMIN } from "@/lib/admin-store";
import { Button, InfoBar, Input, Field } from "@/components/ui";

export default function AdminLogin() {
  const router = useRouter();
  const login = useAdmin((a) => a.login);
  const session = useAdmin((a) => a.session);
  const [f, setF] = React.useState({ email: "", password: "", code: "" });
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    void useAdmin.persist.rehydrate();
  }, []);

  React.useEffect(() => {
    if (session) router.replace("/admin");
  }, [session, router]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = login(f.email, f.password, f.code);
    if (r) setErr(r);
    else router.replace("/admin");
  };

  const fillDemo = () => {
    setErr(null);
    setF({
      email: DEMO_ADMIN.email,
      password: DEMO_ADMIN.password,
      code: DEMO_ADMIN.code,
    });
  };

  return (
    <div className="mint-surface flex min-h-screen items-center justify-center px-4 py-10">
      <div className="mint-card grid w-full max-w-[880px] overflow-hidden rounded-[32px] md:grid-cols-[1.05fr_1fr]">
        {/* Left Brand Panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-[#2C180E] via-[#20110A] to-[#140905] p-8 text-[#FAF6F0]">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#E7D6C1] transition hover:bg-white/15"
            >
              <ArrowLeft size={13} />
              <span>Back to Studio App</span>
            </Link>

            <div className="mt-8 flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6B4A3A] text-[#FAF6F0] shadow-lg">
                <ShieldCheck size={24} />
              </span>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">
                  Platform Super Admin
                </h1>
                <p className="text-xs text-[#E7D6C1]/80">
                  Photo Studio Owners &amp; Subscriptions Console
                </p>
              </div>
            </div>

            <p className="mt-6 text-sm leading-relaxed text-[#E7D6C1]/85">
              Manage every registered photo studio owner, inspect their Brand
              &amp; Business settings, track active subscriptions, review user
              IDs &amp; login history, and control workspace access from one place.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-2xl bg-[#EDD0A4] p-3 text-[#1C0D06]">
              <div className="font-extrabold">Brand &amp; Business</div>
              <div className="mt-0.5 text-[11px] opacity-80">
                Live sync from Settings
              </div>
            </div>
            <div className="rounded-2xl bg-[#C9A3F0] p-3 text-[#1C0D06]">
              <div className="font-extrabold">Subscriptions</div>
              <div className="mt-0.5 text-[11px] opacity-80">
                Plans, seats &amp; renewals
              </div>
            </div>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="p-7 sm:p-9">
          <div className="mb-6 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--mint-ink)]">
                Admin Sign In
              </h2>
              <p className="text-xs text-[var(--mint-muted)]">
                Protected by email, password &amp; 6-digit code
              </p>
            </div>
            <button
              type="button"
              onClick={fillDemo}
              className="pastel-pill-honey inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold transition hover:opacity-90"
            >
              <Sparkles size={12} />
              <span>Fill Demo</span>
            </button>
          </div>

          <form onSubmit={submit} className="space-y-4">
            <Field label="Admin Email">
              <Input
                icon={<Mail size={16} />}
                type="email"
                autoComplete="username"
                placeholder="admin@studiocrm.in"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
              />
            </Field>
            <Field label="Password">
              <Input
                icon={<KeyRound size={16} />}
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={f.password}
                onChange={(e) => setF({ ...f, password: e.target.value })}
              />
            </Field>
            <Field label="6-Digit Security Code" helper="Demo code: 246810">
              <Input
                icon={<Smartphone size={16} />}
                inputMode="numeric"
                maxLength={6}
                placeholder="246810"
                value={f.code}
                onChange={(e) =>
                  setF({ ...f, code: e.target.value.replace(/\D/g, "") })
                }
                className="font-mono tracking-[0.25em]"
              />
            </Field>

            {err && <InfoBar tone="bad">{err}</InfoBar>}

            <Button
              type="submit"
              block
              size="lg"
              disabled={!f.email || !f.password || f.code.length !== 6}
            >
              Sign in to Super Admin
            </Button>
          </form>

          <div className="mint-well mt-5 rounded-2xl p-3.5 text-[11.5px] text-[var(--mint-muted)]">
            <div className="font-bold text-[var(--mint-ink)]">
              Demo Super Admin Credentials
            </div>
            <div className="mt-1 font-mono text-[11px]">
              {DEMO_ADMIN.email} · {DEMO_ADMIN.password} · Code{" "}
              {DEMO_ADMIN.code}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
