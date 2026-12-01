"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, BookOpen, Film } from "lucide-react";
import { useStore } from "@/lib/store";
import { Card } from "@/components/handover/editing-review";

/** Main page of one editing task: every detail, upload history, corrections, and all client links (Link 1 · Round 1, Link 2 · Round 2 …). */
function ReviewMainInner() {
  const { taskId } = useParams<{ taskId: string }>();
  const searchParams = useSearchParams();
  const s = useStore();
  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const t = s.tasks.find((x) => x.id === taskId);
  const from = searchParams.get("from");
  const backHref =
    from === "post-reviews"
      ? "/post-production/reviews"
      : "/handover?tab=client";
  const backLabel =
    from === "post-reviews"
      ? "Back to Client Reviews"
      : "Back to Editing Review & Correction";
  const isAlbum = t?.kind === "album";

  return (
    <div className="min-h-screen bg-[#FAF6F0] pb-12 text-[#1C0D06]">
      <div className="border-b border-[#E7D6C1] bg-[#FAF6F0] px-5 py-4 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={backHref}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#CFC9BA] bg-[#FAF6F0] px-4 text-xs font-bold text-[#1C0D06] transition hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
            >
              <ArrowLeft size={14} /> {backLabel}
            </Link>
            <div>
              <h1 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#1C0D06]">
                {isAlbum ? (
                  <BookOpen size={16} className="text-[#C48A5A]" />
                ) : (
                  <Film size={16} className="text-[#C48A5A]" />
                )}
                {t?.title ?? "Editing Video & Wedding Album Review"}
              </h1>
              <p className="text-xs font-medium text-[#6E5340]">
                Upload history, correction rounds, and secure client review
                links.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1180px] space-y-4 px-5 pb-12 pt-6 sm:px-8">
        {t ? (
          <Card t={t} fromSource={from ?? "handover-client"} />
        ) : (
          <div className="rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] p-10 text-center text-sm text-[#6E5340]">
            Task not found.
          </div>
        )}
      </div>
    </div>
  );
}

export default function ReviewMainPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#FAF6F0]" />}>
      <ReviewMainInner />
    </React.Suspense>
  );
}
