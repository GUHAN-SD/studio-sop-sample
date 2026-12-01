"use client";
import * as React from "react";
import { useParams, useRouter } from "next/navigation";

export default function OpenQuotation() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  React.useEffect(() => { router.replace(`/projects/new?proposalId=${encodeURIComponent(id)}`); }, [id, router]);
  return null;
}
