"use client";
import { OtpGate } from "@/components/otp-gate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <OtpGate scope="p">{children}</OtpGate>;
}
