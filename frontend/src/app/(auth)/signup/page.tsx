"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Lock, User } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui";

export default function SignupPage() {
  const router = useRouter();
  const [f, setF] = React.useState({ name: "", email: "", pw: "" });
  const valid = f.name.trim().length > 1 && /\S+@\S+\.\S+/.test(f.email) && f.pw.length >= 8;
  return (
    <Card className="p-6">
      <h1 className="text-xl font-semibold">Start your 14-day free trial</h1>
      <p className="mb-5 mt-1 text-sm text-muted">No card needed. 2 seats, 1 brand, 2 inquiry pages, 500 MB.</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) router.push("/onboarding"); }}>
        <Field label="Your name" required><Input icon={<User size={16} />} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Hari" /></Field>
        <Field label="Email" required><Input icon={<Mail size={16} />} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@studio.in" /></Field>
        <Field label="Password" required helper="At least 8 characters"><Input icon={<Lock size={16} />} type="password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} /></Field>
        <Button type="submit" block size="lg" disabled={!valid}>Create account</Button>
      </form>
      <p className="mt-5 text-center text-[13px] text-muted">Already have an account? <Link href="/login" className="font-medium text-brand">Sign in</Link></p>
    </Card>
  );
}
