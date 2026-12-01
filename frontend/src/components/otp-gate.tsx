"use client";
import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store";

/**
 * Phone-OTP gate for private links (client portal / review / proposal, crew, freelancer work).
 * Demo mode: the 6-digit code is shown on screen; in production it goes by WhatsApp/SMS.
 * Owner/Admin/Lead manager previewing a link from the studio app skip it.
 */
export function OtpGate({
  scope,
  children,
}: {
  scope: string;
  children: React.ReactNode;
}) {
  const role = useStore((s) => s.session.role);
  const key = `otp-ok:${scope}`;
  const [ok, setOk] = React.useState<boolean | null>(null);
  const [phone, setPhone] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [err, setErr] = React.useState("");
  const demo = React.useMemo(
    () => String(100000 + Math.floor(Math.random() * 900000)),
    []
  );

  React.useEffect(() => {
    let v = false;
    try {
      v = sessionStorage.getItem(key) === "1";
    } catch {}
    setOk(v);
  }, [key]);

  if (["owner", "admin", "staff"].includes(role)) return <>{children}</>;
  if (ok === null) return null;
  if (ok) return <>{children}</>;

  const verify = () => {
    if (code.trim() !== demo) {
      setErr("Wrong code. Please try again.");
      return;
    }
    try {
      sessionStorage.setItem(key, "1");
    } catch {}
    setOk(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF6F0] p-4 text-[#1C0D06]">
      <div className="w-full max-w-md overflow-hidden rounded-[30px] border border-[#E7D6C1] bg-white shadow-[0_24px_60px_-18px_rgba(28,13,6,0.16)]">
        <div className="flex items-center gap-3 bg-[#1C0D06] px-6 py-5 text-[#FAF6F0]">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[#C48A5A]/40 bg-[#6B4A3A]/18 text-[#C48A5A]">
            <ShieldCheck size={20} />
          </span>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#C48A5A]">
              Secure Studio Access
            </div>
            <div className="text-base font-extrabold text-white">
              Verify Your Mobile Number
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          {!sent ? (
            <>
              <p className="text-xs font-semibold text-[#6E5340]">
                Enter your 10-digit mobile number to receive a one-time access
                code.
              </p>
              <input
                inputMode="numeric"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                placeholder="98765 43210"
                className="h-11 w-full rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-5 text-sm font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A] focus:bg-white"
              />
              <button
                type="button"
                disabled={phone.length !== 10}
                onClick={() => setSent(true)}
                className="h-11 w-full rounded-full bg-[#6B4A3A] text-sm font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] disabled:opacity-45"
              >
                Send Verification Code
              </button>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold text-[#6E5340]">
                Code sent to +91 {phone}.{" "}
                <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 font-mono font-extrabold text-[#1C0D06]">
                  Demo code: {demo}
                </span>
              </p>
              <input
                inputMode="numeric"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  setErr("");
                }}
                placeholder="Enter 6-digit code"
                className="h-11 w-full rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-5 font-mono text-sm font-extrabold tracking-widest text-[#1C0D06] outline-none focus:border-[#C48A5A] focus:bg-white"
              />
              {err && (
                <p className="rounded-xl border border-[#C48A5A] bg-[#E7D6C1] px-3 py-1.5 text-xs font-bold text-[#1C0D06]">
                  {err}
                </p>
              )}
              <button
                type="button"
                disabled={code.length !== 6}
                onClick={verify}
                className="h-11 w-full rounded-full bg-[#6B4A3A] text-sm font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(196,138,90,0.5)] transition hover:bg-[#5B3E30] disabled:opacity-45"
              >
                Verify &amp; Open Gallery
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
