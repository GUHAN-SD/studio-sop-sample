"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  HardDriveUpload,
  ExternalLink,
  Video,
  AlertTriangle,
  Send,
  X,
  ShieldCheck,
  Film,
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  Edit3,
  Copy,
  Search,
  CheckCircle,
  ChevronDown,
  Sparkles,
  Calendar,
  Layers,
  Plus,
  ArrowRight,
  Check,
} from "lucide-react";
import { useAutoSync, usePermissionRequestAlert } from "@/lib/use-auto-sync";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { TODAY, addDays, ago, dShort, nowIso, cn } from "@/lib/format";
import type { Handover, Task, TaskStatus } from "@/lib/types";
import {
  unlockHandoverApi,
  grantHandoverAttemptsApi,
  reviewHandoverCategoryApi,
  linkHandoverToPostApi,
  getStorageUsage,
  getHandoverFileUrls,
} from "@/lib/uploads";
import { api, getToken } from "@/lib/api";
import {
  Avatar,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  Textarea,
  toast,
} from "@/components/ui";
import {
  ProductionNav,
  CloudboardProductionHeader,
  CloudboardPillTabs,
  ProductionPreviewDocCard,
  ProductionShowcaseBanner,
  ProductionSculptedFolderCard,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/production-nav";
import { ClientSelectionHub } from "@/components/handover/client-selection-hub";
import { EditingReview } from "@/components/handover/editing-review";
import { SOPClientCard } from "@/components/handover/sop-card";
import { OmniPrismMark } from "@/components/omni-icons";

function HandoverPageInner() {
  const s = useStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  useAutoSync(15000);
  usePermissionRequestAlert();

  const tabFromUrl = React.useMemo<"crew" | "lowres" | "client">(() => {
    const raw = searchParams.get("tab");
    if (raw === "client" || raw === "review") return "client";
    if (raw === "lowres" || raw === "selection") return "lowres";
    return "crew";
  }, [searchParams]);

  const [mainTab, setMainTabState] = React.useState<"crew" | "lowres" | "client">(tabFromUrl);
  React.useEffect(() => {
    setMainTabState(tabFromUrl);
  }, [tabFromUrl]);

  const setMainTab = React.useCallback(
    (next: "crew" | "lowres" | "client") => {
      setMainTabState(next);
      const url = next === "crew" ? "/handover" : `/handover?tab=${next}`;
      router.replace(url, { scroll: false });
    },
    [router]
  );

  // ---------- Auto-Connect & Deduplicate Handovers from Backend ----------
  const [serverStorageBytes, setServerStorageBytes] = React.useState<number | null>(
    null
  );
  React.useEffect(() => {
    let cancelled = false;
    async function syncAndLoad() {
      await api.ensureAdminSession().catch(() => false);
      if (getToken() && !cancelled) {
        await s.syncFromBackend().catch(() => false);
        try {
          const u = await getStorageUsage();
          if (!cancelled) setServerStorageBytes(u.usedBytes);
        } catch {
          // ignore
        }
      }
    }
    void syncAndLoad();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Editing Videos & Client Corrections State ----------
  const [clientFilter, setClientFilter] = React.useState<
    "all" | "waiting" | "changes" | "approved" | "editing" | "to_edit" | "upcoming"
  >("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [changeTask, setChangeTask] = React.useState<Task | null>(null);
  const [clientComment, setClientComment] = React.useState("");
  const [linkTask, setLinkTask] = React.useState<Task | null>(null);
  const [driveUrl, setDriveUrl] = React.useState("");
  const [linkStatus, setLinkStatus] = React.useState<TaskStatus>("ready");

  // ---------- Crew Handover (SOP File Management) State ----------
  const [crewFilter, setCrewFilter] = React.useState<
    "all" | "pending" | "approved" | "rejected" | "locked" | "completed"
  >("all");
  const [crewSearch, setCrewSearch] = React.useState("");

  // Category / Handover Rejection Modal State
  const [rejectModal, setRejectModal] = React.useState<{
    handover: Handover;
    category: "photo" | "video" | "screenshot" | "all";
  } | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [submittingReview, setSubmittingReview] = React.useState(false);

  // Grant Attempts Modal State
  const [grantModal, setGrantModal] = React.useState<{
    handover: Handover;
    category: "photo" | "video";
  } | null>(null);
  const [grantCount, setGrantCount] = React.useState("1");
  const [grantNote, setGrantNote] = React.useState("");
  const [granting, setGranting] = React.useState(false);

  // Physical copy received modal
  const [recv, setRecv] = React.useState<Handover | null>(null);
  const [disk, setDisk] = React.useState("");

  // Projects map for fast lookup
  const projectsMap = React.useMemo(
    () => new Map(s.projects.map((p) => [p.id, p])),
    [s.projects]
  );
  const activeProjects = React.useMemo(
    () => s.projects.filter((p) => p.state !== "archived" && p.stage !== "cancelled"),
    [s.projects]
  );
  const dedupedHandovers = React.useMemo<Handover[]>(() => {
    return dedupeHandoversClient(s.handovers);
  }, [s.handovers]);

  // ---------- Admin Handover Dashboard Metrics ----------
  const metrics = React.useMemo(() => {
    const hs = dedupedHandovers;
    const totalProjects = activeProjects.length;
    const pendingHandovers = hs.filter(
      (h) => h.status === "pending" || h.status === "received"
    ).length;
    const approvedHandovers = hs.filter(
      (h) => h.status === "approved" || h.status === "verified"
    ).length;
    const rejectedHandovers = hs.filter(
      (h) =>
        h.status === "rejected" ||
        h.photoStatus === "rejected" ||
        h.videoStatus === "rejected"
    ).length;
    const pendingProofs = hs.filter(
      (h) => !h.proofKey && !h.screenshots?.length
    ).length;
    const lockedSessions = hs.filter((h) => !!h.locked).length;
    const permissionRequests = hs.reduce(
      (acc, h) =>
        acc + (h.permissionRequests ?? []).filter((r) => r.status === "pending").length,
      0
    );
    const totalFiles = hs.reduce(
      (acc, h) => acc + (h.photos ?? 0) + (h.videos ?? 0),
      0
    );
    const calcBytes = hs.reduce(
      (acc, h) =>
        acc +
        ((h.files ?? []).reduce((b, f) => b + (f.sizeBytes ?? 0), 0) ||
          Math.round((h.sizeGb ?? 0) * 1024 ** 3)),
      0
    );
    const storageBytes =
      serverStorageBytes !== null && serverStorageBytes > 0
        ? serverStorageBytes
        : calcBytes;
    return {
      totalProjects,
      pendingHandovers,
      approvedHandovers,
      rejectedHandovers,
      pendingProofs,
      lockedSessions,
      permissionRequests,
      totalFiles,
      storageBytes,
    };
  }, [dedupedHandovers, activeProjects.length, serverStorageBytes]);

  // Tasks (Edited Videos & Deliverables)
  const allTasks = s.tasks.filter((t) => {
    const p = projectsMap.get(t.projectId);
    return p && p.state !== "archived";
  });

  const clientTasks = allTasks.filter((t) => {
    const p = projectsMap.get(t.projectId);
    const matchesSearch =
      !searchQuery ||
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p?.clientName ?? "").toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (clientFilter === "waiting")
      return (t.status === "ready" && !!t.sentToClientAt) || t.status === "ready";
    if (clientFilter === "changes") return t.status === "changes";
    if (clientFilter === "approved") return t.status === "done";
    if (clientFilter === "editing") return t.status === "editing";
    if (clientFilter === "to_edit") return t.status === "to_edit";
    if (clientFilter === "upcoming") return t.status === "upcoming";
    return true;
  });

  const countWaiting = allTasks.filter(
    (t) =>
      (t.status === "ready" && !!t.sentToClientAt) ||
      (t.status === "ready" && t.outputLink)
  ).length;
  const countChanges = allTasks.filter((t) => t.status === "changes").length;
  const countApproved = allTasks.filter((t) => t.status === "done").length;
  const countEditing = allTasks.filter(
    (t) => t.status === "editing" || t.status === "to_edit" || t.status === "upcoming"
  ).length;

  // Crew missing handovers
  const missingCrew = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events
        .filter((e) => e.date < TODAY && addDays(e.date, 1) <= TODAY)
        .flatMap((e) =>
          e.slots
            .filter(
              (sl) =>
                sl.memberId &&
                !s.handovers.some(
                  (h) =>
                    h.projectId === p.id &&
                    h.eventId === e.id &&
                    h.memberId === sl.memberId
                )
            )
            .map((sl) => ({ p, e, m: s.members.find((x) => x.id === sl.memberId) }))
        )
    )
    .filter((x) => x.m && !x.p.released) as { p: any; e: any; m: any }[];

  // Filtered Crew Handovers
  const crewList = React.useMemo(() => {
    return dedupedHandovers
      .filter((h) => {
        const p = projectsMap.get(h.projectId);
        const m = s.members.find((x) => x.id === h.memberId);
        const e = p?.events.find((ev) => ev.id === h.eventId);
        if (crewSearch.trim()) {
          const q = crewSearch.toLowerCase();
          const match =
            (p?.clientName ?? "").toLowerCase().includes(q) ||
            (p?.number ?? "").toLowerCase().includes(q) ||
            (m?.name ?? "").toLowerCase().includes(q) ||
            (e?.name ?? "").toLowerCase().includes(q);
          if (!match) return false;
        }
        if (crewFilter === "pending")
          return h.status === "pending" || h.status === "received";
        if (crewFilter === "approved")
          return h.status === "approved" || h.status === "verified";
        if (crewFilter === "rejected")
          return (
            h.status === "rejected" ||
            h.photoStatus === "rejected" ||
            h.videoStatus === "rejected"
          );
        if (crewFilter === "locked") return !!h.locked;
        if (crewFilter === "completed")
          return (
            (h.status === "approved" || h.status === "verified") &&
            !!p &&
            p.state === "completed"
          );
        return true;
      })
      .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
  }, [dedupedHandovers, projectsMap, s.members, crewSearch, crewFilter]);

  // ---------- Admin SOP Action Handlers ----------
  const handleCategoryDecision = async (
    h: Handover,
    category: "photo" | "video" | "screenshot" | "all",
    decision: "approved" | "rejected",
    reasonText?: string
  ) => {
    if (decision === "rejected" && !reasonText?.trim()) {
      setRejectModal({ handover: h, category });
      setRejectReason("");
      return;
    }
    setSubmittingReview(true);
    try {
      await api.ensureAdminSession().catch(() => false);
      if (getToken()) {
        const updated = await reviewHandoverCategoryApi(
          h.id,
          category,
          decision,
          reasonText?.trim()
        );
        s.upsert("handovers", updated);
        await s.syncFromBackend().catch(() => false);
      } else {
        if (category === "all") {
          s.setHandoverStatus(
            h.id,
            decision === "approved" ? "approved" : "rejected",
            reasonText?.trim()
          );
        } else {
          const patch: Partial<Handover> = {};
          if (decision === "rejected") {
            patch.locked = false;
            patch.status = "rejected";
            patch.reason = `[${category.toUpperCase()}] ${reasonText?.trim()}`;
            if (category === "photo") {
              patch.photoStatus = "rejected";
              patch.photoRejectedReason = reasonText?.trim();
              patch.photoReuploadGranted = true;
              if ((h.photoAttemptsUsed ?? 0) >= (h.photoMaxAttempts ?? 3))
                patch.photoMaxAttempts = (h.photoAttemptsUsed ?? 3) + 1;
            } else if (category === "video") {
              patch.videoStatus = "rejected";
              patch.videoRejectedReason = reasonText?.trim();
              patch.videoReuploadGranted = true;
              if ((h.videoAttemptsUsed ?? 0) >= (h.videoMaxAttempts ?? 3))
                patch.videoMaxAttempts = (h.videoAttemptsUsed ?? 3) + 1;
            } else {
              patch.proofStatus = "rejected";
              patch.proofRejectedReason = reasonText?.trim();
            }
          } else {
            if (category === "photo") patch.photoStatus = "approved";
            else if (category === "video") patch.videoStatus = "approved";
            else patch.proofStatus = "approved";
          }
          s.patch("handovers", h.id, patch);
        }
      }
      toast(
        decision === "approved"
          ? `Approved ${category === "all" ? "entire handover" : category + " uploads"}!`
          : `Rejected ${category} — Crew notified & re-upload permission restored!`,
        decision === "approved" ? "ok" : "info"
      );
      setRejectModal(null);
      setRejectReason("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update review status", "bad");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleUnlockSession = async (h: Handover) => {
    try {
      await api.ensureAdminSession().catch(() => false);
      if (getToken()) {
        const updated = await unlockHandoverApi(h.id, "Unlocked by Admin");
        s.upsert("handovers", updated);
        await s.syncFromBackend().catch(() => false);
      } else {
        s.patch("handovers", h.id, {
          locked: false,
          unlockedAt: nowIso(),
          unlockedBy: "Studio Admin",
          permissionRequests: (h.permissionRequests ?? []).map((pr) =>
            pr.status === "pending" && pr.category === "unlock"
              ? {
                  ...pr,
                  status: "granted" as const,
                  resolvedBy: "Studio Admin",
                  resolvedAt: nowIso(),
                }
              : pr
          ),
        });
      }
      toast("Upload session unlocked for Crew Member!", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not unlock session", "bad");
    }
  };

  const handleDirectGrantAttemptAndUnlock = async (
    h: Handover,
    category: "photo" | "video",
    count = 1
  ) => {
    try {
      await api.ensureAdminSession().catch(() => false);
      if (getToken()) {
        const updated = await grantHandoverAttemptsApi(
          h.id,
          category,
          count,
          `Granted +${count} ${category} attempt & unlocked`
        );
        s.upsert("handovers", updated);
        await s.syncFromBackend().catch(() => false);
      } else {
        const now = nowIso();
        const patch: Partial<Handover> = {
          locked: false,
          unlockedAt: now,
          unlockedBy: "Studio Admin",
          permissionRequests: (h.permissionRequests ?? []).map((pr) =>
            pr.status === "pending" &&
            (pr.category === category || pr.category === "unlock")
              ? {
                  ...pr,
                  status: "granted" as const,
                  resolvedBy: "Studio Admin",
                  resolvedAt: now,
                }
              : pr
          ),
        };
        if (category === "photo") {
          patch.photoMaxAttempts =
            Math.max(h.photoMaxAttempts ?? 3, h.photoAttemptsUsed ?? 0) + count;
          patch.photoReuploadGranted = true;
        } else {
          patch.videoMaxAttempts =
            Math.max(h.videoMaxAttempts ?? 3, h.videoAttemptsUsed ?? 0) + count;
          patch.videoReuploadGranted = true;
        }
        s.patch("handovers", h.id, patch);
      }
      toast(
        `Granted +${count} ${
          category === "photo" ? "Photo" : "Video"
        } Attempt & Unlocked for Crew Member!`,
        "ok"
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to grant attempt", "bad");
    }
  };

  const handleGrantAttempts = async () => {
    if (!grantModal) return;
    const count = Math.max(1, Number(grantCount) || 1);
    setGranting(true);
    try {
      await api.ensureAdminSession().catch(() => false);
      if (getToken()) {
        const updated = await grantHandoverAttemptsApi(
          grantModal.handover.id,
          grantModal.category,
          count,
          grantNote.trim() || undefined
        );
        s.upsert("handovers", updated);
        await s.syncFromBackend().catch(() => false);
      } else {
        const h = grantModal.handover;
        const patch: Partial<Handover> = { locked: false };
        if (grantModal.category === "photo") {
          patch.photoMaxAttempts =
            Math.max(h.photoMaxAttempts ?? 3, h.photoAttemptsUsed ?? 0) + count;
          patch.photoReuploadGranted = true;
        } else {
          patch.videoMaxAttempts =
            Math.max(h.videoMaxAttempts ?? 3, h.videoAttemptsUsed ?? 0) + count;
          patch.videoReuploadGranted = true;
        }
        s.patch("handovers", h.id, patch);
      }
      toast(`Granted +${count} ${grantModal.category} upload attempt(s)!`, "ok");
      setGrantModal(null);
      setGrantNote("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed to grant attempts", "bad");
    } finally {
      setGranting(false);
    }
  };

  void linkHandoverToPostApi;
  void getHandoverFileUrls;

  // Actions for Client Tasks
  const handleApprove = (t: Task) => {
    const p = projectsMap.get(t.projectId);
    s.patch("tasks", t.id, {
      status: "done",
      clientComment: undefined,
      approvedUnits: Array.from({ length: t.unitsTotal || 1 }, (_, i) => i + 1),
    });
    s.notify(
      `${p?.clientName ?? "Client"} approved ${t.title}`,
      `/projects/${t.projectId}?tab=delivery`
    );
    s.log(
      "Post",
      "Approved",
      `${p?.clientName ?? "Client"} approved "${t.title}"`,
      `/projects/${t.projectId}`
    );
    toast(`Client Approved: "${t.title}" marked as completed!`, "ok");
  };

  const handleRequestChanges = () => {
    if (!changeTask || !clientComment.trim()) return;
    const p = projectsMap.get(changeTask.projectId);
    s.patch("tasks", changeTask.id, {
      status: "changes",
      clientComment: clientComment.trim(),
      sentToClientAt: undefined,
      version: changeTask.version + 1,
    });
    const ed = s.members.find((m) => m.id === changeTask.editorId);
    if (ed?.phone) {
      s.sendWhatsApp({
        projectId: changeTask.projectId,
        to: ed.phone,
        toName: ed.name,
        template: "client_changes",
        text: `${p?.clientName ?? "Client"} asked for changes on "${
          changeTask.title
        }": ${clientComment.trim()}`,
      });
    }
    s.notify(
      `${p?.clientName ?? "Client"} asked for changes on ${changeTask.title}`,
      `/projects/${changeTask.projectId}?tab=delivery`
    );
    s.log(
      "Post",
      "Updated",
      `${p?.clientName ?? "Client"} requested changes on "${changeTask.title}"`,
      `/projects/${changeTask.projectId}`
    );
    toast("Changes recorded — Editor notified!", "info");
    setChangeTask(null);
    setClientComment("");
  };

  const handleStatusChange = (t: Task, newStatus: string) => {
    if (newStatus === "changes") {
      setChangeTask(t);
      setClientComment(t.clientComment ?? "");
    } else if (newStatus === "done") {
      handleApprove(t);
    } else if (newStatus === "waiting" || newStatus === "ready") {
      s.patch("tasks", t.id, {
        status: "ready",
        sentToClientAt: t.sentToClientAt || nowIso(),
      });
      s.notify(
        `"${t.title}" marked as Waiting for Client Approval`,
        `/projects/${t.projectId}?tab=delivery`
      );
      toast("Status updated: Waiting for Client Approve", "ok");
    } else {
      s.patch("tasks", t.id, {
        status: newStatus as TaskStatus,
      });
      toast(`Status updated: ${newStatus.replace("_", " ")}`, "ok");
    }
  };

  const handleSendDriveLink = (t: Task) => {
    const p = projectsMap.get(t.projectId);
    if (!p) return;
    if (!t.outputLink && t.status === "ready" && (t.pdfKey || t.videoKey || t.unitKeys?.some(Boolean))) {
      const e = s.sendToClient(t.id); // real send: registers the review link on the server and WhatsApps the client
      toast(e ?? `Sent to ${p.clientName} — waiting for approval`, e ? "bad" : "ok");
      return;
    }
    const token =
      t.reviewToken ?? `rv_${t.id}_${Math.random().toString(36).slice(2, 8)}`;
    s.patch("tasks", t.id, {
      status: "ready",
      reviewToken: token,
      sentToClientAt: nowIso(),
    });
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const reviewUrl = `${origin}/review/${token}`;
    const textMsg = `Hi ${p.clientName}, your edited video "${
      t.title
    }" is ready for review: ${
      t.outputLink ? t.outputLink : reviewUrl
    } — please Approve or Request changes.`;
    if (p.clientPhone) {
      s.sendWhatsApp({
        projectId: p.id,
        to: p.clientPhone,
        toName: p.clientName,
        template: "review_ready",
        text: textMsg,
      });
      toast(
        `Sent to ${p.clientName} on WhatsApp & marked Waiting for Approval!`,
        "ok"
      );
    } else {
      toast("Marked as Sent to Client (Waiting for approval)", "ok");
    }
  };

  const handleSaveDriveUrl = () => {
    if (!linkTask || !driveUrl.trim()) return;
    s.patch("tasks", linkTask.id, {
      outputLink: driveUrl.trim(),
      status: linkStatus,
      sentToClientAt:
        linkStatus === "ready"
          ? linkTask.sentToClientAt || nowIso()
          : linkTask.sentToClientAt,
    });
    toast("Client Drive link and status saved!", "ok");
    setLinkTask(null);
    setDriveUrl("");
  };

  const crewNames = s.members
    .filter((m) => m.isCrew && m.status !== "inactive")
    .map((m) => m.name);
  const editorNames = s.members
    .filter((m) => m.isEditor && m.status !== "inactive")
    .map((m) => m.name);
  const allMemberNames = s.members.map((m) => m.name);

  return (
    <div className="omni-surface min-h-screen pb-12 text-[var(--omni-ink)]">
      {/* Omni Frosted Breadcrumb & Action Top Bar */}
      <div className="border-b border-[var(--omni-line)] bg-white/40 px-5 py-4 backdrop-blur-xl sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--omni-muted)]">
            <OmniPrismMark size={19} className="shrink-0" />
            <Link href="/dashboard" className="transition hover:text-[#6D28D9]">
              Dashboard
            </Link>
            <span className="text-[var(--omni-subtle)]">/</span>
            <Link href="/calendar" className="transition hover:text-[#6D28D9]">
              Production
            </Link>
            <span className="text-[var(--omni-subtle)]">/</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--omni-ink)]">
              <HardDriveUpload size={14} className="text-[#6D28D9]" />
              Data hand-over
            </span>
            <span className="omni-tag-violet ml-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
              {dedupedHandovers.length}
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-semibold tracking-tight text-[var(--omni-ink)]">
              Studio SOP Handover &amp; File Management
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[var(--omni-muted)]">
              Crew RAW Handover (SOP) · Client Selection · Editing Video Review &amp; Correction
            </p>
          </div>

          {/* Omni Production Sub-Nav */}
          <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1.5">
            {[
              { href: "/calendar", label: "Shoot Calendar" },
              { href: "/reminders", label: "Reminders & Shoot Board" },
              { href: "/handover", label: "Data Handover (SOP)", active: true },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs transition",
                  item.active
                    ? "omni-btn-dark font-semibold"
                    : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                )}
              >
                {item.active && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-6 px-5 pt-6 sm:px-8">
        {/* ==================== OMNI PILL TABS + WORKSPACE ==================== */}
        <section className="space-y-5">
          <div className="no-scrollbar overflow-x-auto">
            <div className="omni-card inline-flex items-center gap-1.5 rounded-full p-1.5">
              {[
                {
                  value: "crew" as const,
                  label: "Crew RAW Handover & File Management (SOP)",
                  count: dedupedHandovers.length,
                },
                {
                  value: "lowres" as const,
                  label: "Client Selection",
                },
                {
                  value: "client" as const,
                  label: "Editing Video Review & Correction",
                  count: countWaiting + countChanges,
                },
              ].map((tab) => {
                const active = mainTab === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setMainTab(tab.value)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs transition",
                      active
                        ? "omni-btn-dark font-semibold"
                        : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                    )}
                  >
                    {active && (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums",
                          active
                            ? "bg-white/20 text-white"
                            : "omni-tag-violet"
                        )}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ==================== TAB 2: CLIENT SELECTION ==================== */}
          {mainTab === "lowres" && (
            <div>
              <ClientSelectionHub />
            </div>
          )}

          {/* ==================== TAB 1: CREW RAW HANDOVER & ADMIN FILE MANAGEMENT (SOP) ==================== */}
          {mainTab === "crew" && (
            <div className="omni-card mx-auto max-w-[1420px] rounded-[28px] p-4 text-[var(--omni-ink)] sm:p-6">
              {/* Top Filter & Search Bar */}
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="omni-pill grid h-10 w-10 place-items-center rounded-full text-[#6D28D9]">
                    <Layers size={16} />
                  </span>
                  <Link
                    href="/calendar"
                    title="Shoot Calendar"
                    className="omni-pill grid h-10 w-10 place-items-center rounded-full text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40"
                  >
                    <Calendar size={16} />
                  </Link>
                </div>

                {/* Center Segmented Control */}
                <div className="omni-well flex flex-wrap items-center gap-1 rounded-full p-1.5">
                  {[
                    { value: "all" as const, label: "All Projects", count: dedupedHandovers.length },
                    { value: "pending" as const, label: "Pending Review", count: metrics.pendingHandovers },
                    { value: "approved" as const, label: "Approved", count: metrics.approvedHandovers },
                    { value: "rejected" as const, label: "Rejected", count: metrics.rejectedHandovers },
                    { value: "locked" as const, label: "Locked", count: metrics.lockedSessions },
                  ].map((fTab) => {
                    const active = crewFilter === fTab.value;
                    return (
                      <button
                        key={fTab.value}
                        type="button"
                        onClick={() => setCrewFilter(fTab.value)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition",
                          active
                            ? "omni-btn-dark font-semibold"
                            : "font-semibold text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
                        )}
                      >
                        {active && (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                        <span>{fTab.label}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                            active
                              ? "bg-white/20 text-white"
                              : "bg-white/80 text-[var(--omni-ink)]"
                          )}
                        >
                          {fTab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Right Search Pill + Clear + Plan Badge */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-52 sm:w-60">
                    <input
                      aria-label="Search shoots, clients, or crew"
                      value={crewSearch}
                      onChange={(e) => setCrewSearch(e.target.value)}
                      placeholder="Search client, event, crew…"
                      className="h-10 w-full rounded-full border pl-4 pr-9 text-xs font-medium outline-none transition"
                    />
                    <Search
                      size={14}
                      className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
                    />
                  </div>

                  {(crewSearch || crewFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setCrewSearch("");
                        setCrewFilter("all");
                      }}
                      title="Reset Filters"
                      className="omni-pill grid h-10 w-10 place-items-center rounded-full text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40"
                    >
                      <X size={14} />
                    </button>
                  )}

                  <span className="omni-btn-dark inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[11px] font-semibold">
                    <ShieldCheck size={14} className="text-[#A95EF7]" />
                    {(s.subscription?.planId ?? "business").toUpperCase()} · 3/3
                  </span>
                </div>
              </div>

              {/* Main Body Content */}
              <div className="flex gap-4 sm:gap-6">
                <div className="min-w-0 flex-1 space-y-6">
                  {/* Overdue Crew Handovers Alert (Omni Obsidian Card) */}
                  {missingCrew.length > 0 && (
                    <div className="omni-card-dark space-y-2.5 rounded-[24px] p-4 text-white">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <AlertTriangle size={15} className="shrink-0 text-[#E9A554]" />
                        Overdue Crew Handovers ({missingCrew.length}) — cameramen haven&apos;t
                        uploaded shoot files yet
                      </div>
                      <div className="divide-y divide-white/10">
                        {missingCrew.map(({ p, e, m }) => (
                          <div
                            key={p.id + e.id + m.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-2.5 text-[#E7D6C1]">
                              <Avatar name={m.name} size={28} />
                              <span>
                                <b className="text-[#FAF6F0]">{m.name}</b> · {p.clientName} —{" "}
                                {e.name} ({dShort(e.date)})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                s.sendWhatsApp({
                                  projectId: p.id,
                                  to: m.phone,
                                  toName: m.name,
                                  template: "handover_missing",
                                  text: `Reminder: please submit your RAW data for ${p.clientName} — ${e.name} in the crew upload portal.`,
                                });
                                toast(`Reminder sent to ${m.name}`);
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-3.5 text-[11px] font-bold text-white shadow-[0_6px_16px_rgba(196,138,90,0.35)] transition hover:bg-[#5B3E30]"
                            >
                              <Send size={12} /> Remind on WhatsApp
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SOP Client Cards — one per client */}
                  {crewList.length === 0 ? (
                    <div className="rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] p-10 text-center text-[#6E5340]">
                      <EmptyState
                        icon={<HardDriveUpload size={26} />}
                        title="No handover records match this filter"
                        text="Try clearing the search, or ask your crew to upload their RAW photos & videos in /crew/handover."
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-6">
                      {Array.from(new Set(crewList.map((x) => x.projectId))).map((pid) => (
                        <SOPClientCard
                          key={pid}
                          project={projectsMap.get(pid)}
                          handovers={crewList.filter((x) => x.projectId === pid)}
                          members={s.members}
                          onApprove={(hh, cat) =>
                            void handleCategoryDecision(hh, cat, "approved")
                          }
                          onReject={(hh, cat) =>
                            setRejectModal({ handover: hh, category: cat })
                          }
                          onGrantCustom={(hh, cat) =>
                            setGrantModal({ handover: hh, category: cat })
                          }
                          onQuickGrant={(hh, cat) =>
                            void handleDirectGrantAttemptAndUnlock(hh, cat, 1)
                          }
                          onUnlock={(hh) => void handleUnlockSession(hh)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 3: EDITING VIDEO REVIEW & CORRECTION ==================== */}
          {mainTab === "client" && <EditingReview />}
        </section>
      </div>

      {/* ==================== MODAL: REJECT CATEGORY OR HANDOVER ==================== */}
      <Modal
        open={!!rejectModal}
        onClose={() => !submittingReview && setRejectModal(null)}
        title={
          rejectModal
            ? `Reject ${
                rejectModal.category === "all"
                  ? "Entire Handover"
                  : rejectModal.category === "photo"
                  ? "Photos Upload"
                  : rejectModal.category === "video"
                  ? "Videos Upload"
                  : "Proof Screenshot"
              }`
            : "Reject Upload"
        }
        width={460}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={submittingReview}
              onClick={() => setRejectModal(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={submittingReview || !rejectReason.trim()}
              onClick={() => {
                if (rejectModal) {
                  void handleCategoryDecision(
                    rejectModal.handover,
                    rejectModal.category,
                    "rejected",
                    rejectReason
                  );
                }
              }}
            >
              {submittingReview
                ? "Rejecting…"
                : "Reject & Restore Re-Upload Permission"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-2xl border border-[#C48A5A]/40 bg-[#1C0D06] p-3.5 text-xs text-[#FAF6F0]">
            <b>Studio Rejection SOP:</b> Rejecting{" "}
            <b>
              {rejectModal?.category === "all"
                ? "this handover"
                : `${rejectModal?.category} uploads`}
            </b>{" "}
            will:
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>Record your rejection reason &amp; admin name in the SOP Audit Log</li>
              <li>Notify the Crew Member immediately</li>
              <li>
                Automatically unlock and restore re-upload permission for that category
                (even if 3 attempts were used)
              </li>
              <li>
                Preserve the other category&apos;s upload status and keep existing files
                in history
              </li>
            </ul>
          </div>
          <Field label="Mandatory Rejection Reason" required>
            <Textarea
              autoFocus
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Reception candid photos from 2nd camera card are missing / video audio out of sync."
            />
          </Field>
        </div>
      </Modal>

      {/* ==================== MODAL: GRANT ADDITIONAL UPLOAD ATTEMPTS ==================== */}
      <Modal
        open={!!grantModal}
        onClose={() => !granting && setGrantModal(null)}
        title={
          grantModal
            ? `Grant Additional ${
                grantModal.category === "photo" ? "Photo" : "Video"
              } Upload Attempts`
            : "Grant Attempts"
        }
        width={420}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={granting}
              onClick={() => setGrantModal(null)}
            >
              Cancel
            </Button>
            <Button disabled={granting} onClick={handleGrantAttempts}>
              {granting ? "Granting…" : `Grant +${grantCount} Attempt(s)`}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Number of additional attempts to grant" required>
            <Input
              type="number"
              min={1}
              max={10}
              value={grantCount}
              onChange={(e) => setGrantCount(e.target.value)}
            />
          </Field>
          <Field label="Admin Note (Optional)">
            <Input
              value={grantNote}
              onChange={(e) => setGrantNote(e.target.value)}
              placeholder="e.g. Approved extra batch for reception card 2"
            />
          </Field>
        </div>
      </Modal>

      {/* ==================== MODAL: PHYSICAL COPY RECEIVED ==================== */}
      <Modal
        open={!!recv}
        onClose={() => setRecv(null)}
        title="Physical copy received"
        width={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRecv(null)}>
              Cancel
            </Button>
            <Button
              disabled={!disk.trim()}
              onClick={() => {
                if (recv) {
                  s.markHandoverReceived(recv.id, disk.trim());
                  toast("Marked received — time recorded");
                }
                setRecv(null);
              }}
            >
              Mark received
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted">
          The exact date and time of this click is stored as the receipt time.
        </p>
        <Field label="Which disk / folder was it copied to?" required>
          <Input
            autoFocus
            value={disk}
            onChange={(e) => setDisk(e.target.value)}
            placeholder="e.g. Studio HDD-03 / 2026 / CCM-2026-0019"
          />
        </Field>
      </Modal>

      {/* ==================== MODAL: CLIENT CHANGES REQUEST ==================== */}
      <Modal
        open={!!changeTask}
        onClose={() => setChangeTask(null)}
        title="Changes for Client (Revisions)"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setChangeTask(null)}>
              Cancel
            </Button>
            <Button
              className="bg-[#6B4A3A] text-white hover:bg-[#5B3E30]"
              disabled={!clientComment.trim()}
              onClick={handleRequestChanges}
            >
              Save Changes &amp; Notify Editor
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Record what corrections or modifications the client asked for on &ldquo;
            {changeTask?.title}&rdquo;. The editor will be notified to revise this
            deliverable.
          </p>
          <Field label="What changes did the client request?" required>
            <Textarea
              autoFocus
              value={clientComment}
              onChange={(e) => setClientComment(e.target.value)}
              placeholder="e.g. Change background song in intro, remove slow-motion at 1:20, colour tone too warm."
              className="h-28"
            />
          </Field>
        </div>
      </Modal>

      {/* ==================== MODAL: UPDATE GOOGLE DRIVE LINK & STATUS ==================== */}
      <Modal
        open={!!linkTask}
        onClose={() => setLinkTask(null)}
        title="Update Client Google Drive Link & Status"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setLinkTask(null)}>
              Cancel
            </Button>
            <Button disabled={!driveUrl.trim()} onClick={handleSaveDriveUrl}>
              Save Link &amp; Status
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Paste the Google Drive folder or video link for &ldquo;{linkTask?.title}
            &rdquo;. Clients will view or download the edited video from this link.
          </p>
          <Field label="Google Drive URL" required>
            <Input
              autoFocus
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
            />
          </Field>
          <Field label="Status Mention (Deliverable Status)">
            <div className="relative">
              <select
                aria-label="Modal status select"
                value={linkStatus}
                onChange={(e) => setLinkStatus(e.target.value as TaskStatus)}
                className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-[#D4CFC2] bg-[#FAF6F0] px-3.5 pr-9 text-sm font-medium text-[#1C0D06] focus:border-[#C48A5A] focus:outline-none focus:ring-2 focus:ring-[#C48A5A]/25"
              >
                <option value="ready">Waiting for Client Approve</option>
                <option value="editing">In Editing / Production</option>
                <option value="to_edit">Ready for Editing</option>
                <option value="changes">Changes for Client</option>
                <option value="done">Client Approved</option>
                <option value="upcoming">Upcoming</option>
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
              />
            </div>
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export default function HandoverPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#FAF6F0]" />}>
      <HandoverPageInner />
    </React.Suspense>
  );
}
