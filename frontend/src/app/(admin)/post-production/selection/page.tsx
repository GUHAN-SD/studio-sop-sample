"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Sparkles, HardDriveUpload } from "lucide-react";
import { useStore } from "@/lib/store";
import { ClientSelectionHub } from "@/components/handover/client-selection-hub";
import {
  PostProductionNav,
  CloudboardPostHeader,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/post-production-nav";

function SelectionInner() {
  const s = useStore();
  const sp = useSearchParams();
  const projectId = sp.get("projectId") || undefined;

  const activeProjectsCount = s.projects.filter(
    (p) => p.state === "active" && p.stage !== "cancelled"
  ).length;

  return (
    <div className="pb-10 text-[var(--mint-ink)]">
      <CloudboardPostHeader
        title="Client Selection"
        subtitle="Select a client from the sidebar and send their private photo & album selection link"
        breadcrumbLabel="Client Selection"
        breadcrumbCount={activeProjectsCount}
        icon={<Sparkles size={15} />}
        actions={
          <Link href="/handover" className={CLOUDBOARD_BTN_PRIMARY}>
            <HardDriveUpload size={14} />
            <span>Upload in Handover</span>
          </Link>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <PostProductionNav />
        <ClientSelectionHub projectId={projectId} />
      </div>
    </div>
  );
}

export default function PhotoSelectionPage() {
  return (
    <React.Suspense fallback={null}>
      <SelectionInner />
    </React.Suspense>
  );
}
