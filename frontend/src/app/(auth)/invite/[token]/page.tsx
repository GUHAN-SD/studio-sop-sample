"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button, Card, Field, Input } from "@/components/ui";

export default function InvitePage() {
  const router = useRouter();
  const brand = useStore((s) => s.brand);
  const setSession = useStore((s) => s.setSession);
  const [pw, setPw] = React.useState("");
  return (
    <Card className="p-6">
      <h1 className="text-xl font-semibold">Join {brand.name}</h1>
      <p className="mb-5 mt-1 text-sm text-muted">You&apos;ve been invited as <b>Crew</b> (Candidate Photographer). This link expires in 7 days.</p>
      <Field label="Set a password" helper="Or skip — crew can always sign in with phone OTP"><Input type="password" icon={<Lock size={16} />} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Button className="mt-5" block size="lg" onClick={() => { setSession({ role: "crew", memberId: "m_guhan" }); router.push("/crew"); }}>Accept invite</Button>
    </Card>
  );
}
