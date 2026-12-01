"use client";
// The old separate quotation page is gone. Every link to a quotation (list, notifications, project page) now opens it
// in the same 7-step flow that creates it, pre-filled with what was saved.
import * as React from "react";
import { useParams, useRouter } from "next/navigation";

export default function OpenQuotation() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  React.useEffect(() => { router.replace(`/projects/new?proposalId=${encodeURIComponent(id)}`); }, [id, router]);
  return null;
}
