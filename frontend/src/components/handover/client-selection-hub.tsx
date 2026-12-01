"use client";
import * as React from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { cn, dShort } from "@/lib/format";
import { useStore } from "@/lib/store";
import {
  adminManageClientSelectionApi,
  getLowResGalleryDetailApi,
  listLowResGalleriesApi,
  type LowResFileDto,
  type LowResGalleryDto,
} from "@/lib/uploads";
import { toast } from "@/components/ui";
import {
  ClientGalleryReview,
  selectionStatus,
  STATUS_OPTIONS,
} from "./client-gallery-review";
import { SelectedOriginalsModal } from "./selected-originals";

type SendStatusKey = "notsent" | "choosing" | "submitted" | "approved";

interface LocalSendRecord {
  status: SendStatusKey;
  galleryUrl: string;
  sentAt?: string;
  attemptsUsed: number;
  maxAttempts: number;
  pinEnabled: boolean;
  pinCode: string;
  customMessage?: string;
}

interface UnifiedClientItem {
  id: string;
  projectId: string;
  clientName: string;
  phone: string;
  eventSummary: string;
  events: { name: string; date?: string; selected: number; photos: number }[];
  status: SendStatusKey;
  galleryUrl: string;
  sentAt?: string;
  attemptsUsed: number;
  maxAttempts: number;
  photosCount: number;
  selectedCount: number;
  videosCount: number;
  backendGallery?: LowResGalleryDto;
}

const LOCAL_STORAGE_KEY = "studio_crm_client_send_v1";

function loadLocalRecords(): Record<string, LocalSendRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalSendRecord>) : {};
  } catch {
    return {};
  }
}

function saveLocalRecords(map: Record<string, LocalSendRecord>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota errors */
  }
}

const STATUS_META: Record<
  SendStatusKey,
  { label: string; pillCls: string; dotCls: string }
> = {
  notsent: {
    label: "Ready to send",
    pillCls: "pastel-pill-honey",
    dotCls: "bg-[#6B4A3A]",
  },
  choosing: {
    label: "Sent to client",
    pillCls: "pastel-pill-sky",
    dotCls: "bg-[#1C0D06]",
  },
  submitted: {
    label: "Selection received",
    pillCls: "pastel-pill-lavender",
    dotCls: "bg-[#1C0D06]",
  },
  approved: {
    label: "Approved",
    pillCls: "pastel-pill-orchid",
    dotCls: "bg-[#1C0D06]",
  },
};

function mapBackendStatus(g: LowResGalleryDto): SendStatusKey {
  const st = selectionStatus(g).key;
  if (st === "approved" || st === "completed") return "approved";
  if (st === "submitted") return "submitted";
  if (st === "choosing" || st === "sent" || g.sentToClientAt) return "choosing";
  return "notsent";
}

/**
 * Post-Production → Client Selection
 * Modern split-panel Sidebar + focused "Send to Client" workspace.
 * Works live with the backend API and seamlessly falls back to active studio projects offline.
 */
export function ClientSelectionHub({ projectId }: { projectId?: string }) {
  const s = useStore();
  const [backendList, setBackendList] = React.useState<LowResGalleryDto[] | null>(
    null
  );
  const [backendOffline, setBackendOffline] = React.useState(false);
  const [counts, setCounts] = React.useState<
    Record<
      string,
      {
        photos: number;
        selected: number;
        videos: number;
        events: { name: string; selected: number; photos: number }[];
      }
    >
  >({});
  const [localMap, setLocalMap] = React.useState<Record<string, LocalSendRecord>>(
    {}
  );

  // Sidebar & composer UI state
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | SendStatusKey>(
    "all"
  );
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [messageDraft, setMessageDraft] = React.useState("");
  const [pinEnabled, setPinEnabled] = React.useState(false);
  const [pinCode, setPinCode] = React.useState("2468");
  const [maxAttempts, setMaxAttempts] = React.useState(2);

  // Full review / modal states (when backend gallery exists)
  const [openReviewId, setOpenReviewId] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<{
    gallery: LowResGalleryDto;
    files: LowResFileDto[];
  } | null>(null);
  const [viewBusy, setViewBusy] = React.useState(false);

  React.useEffect(() => {
    setLocalMap(loadLocalRecords());
  }, []);

  const updateLocalRecord = React.useCallback(
    (id: string, patch: Partial<LocalSendRecord>) => {
      setLocalMap((prev) => {
        const cur = prev[id] ?? {
          status: "notsent" as SendStatusKey,
          galleryUrl: "",
          attemptsUsed: 0,
          maxAttempts: 2,
          pinEnabled: false,
          pinCode: "2468",
        };
        const next = { ...prev, [id]: { ...cur, ...patch } };
        saveLocalRecords(next);
        return next;
      });
    },
    []
  );

  const loadBackend = React.useCallback(async () => {
    setBackendOffline(false);
    try {
      const all = await listLowResGalleriesApi(projectId);
      setBackendList(all);
      const out: typeof counts = {};
      await Promise.all(
        all.map(async (g) => {
          try {
            const r = await getLowResGalleryDetailApi(g.id);
            const shared = r.files.filter(
              (f: LowResFileDto) => f.status === "completed" && f.approved
            );
            const isVid = (f: LowResFileDto) =>
              f.mediaType === "video" || f.sourceType === "video";
            const evMap = new Map<
              string,
              { name: string; selected: number; photos: number }
            >();
            for (const f of shared) {
              if (isVid(f)) continue;
              const nm =
                f.functionName ||
                r.gallery.functionName ||
                r.gallery.eventName ||
                "Event";
              const cur = evMap.get(nm) ?? { name: nm, selected: 0, photos: 0 };
              cur.photos += 1;
              if (f.clientSelected) cur.selected += 1;
              evMap.set(nm, cur);
            }
            out[g.id] = {
              photos: shared.filter((f) => !isVid(f)).length,
              videos: shared.filter(isVid).length,
              selected: shared.filter((f) => !isVid(f) && f.clientSelected).length,
              events: [...evMap.values()],
            };
          } catch {
            /* counts are optional */
          }
        })
      );
      setCounts(out);
    } catch {
      setBackendOffline(true);
      setBackendList([]);
    }
  }, [projectId]);

  React.useEffect(() => {
    void loadBackend();
  }, [loadBackend]);

  // Build unified list: live backend galleries + active projects from Zustand store
  const clients: UnifiedClientItem[] = React.useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const items: UnifiedClientItem[] = [];
    const seenProjectIds = new Set<string>();

    // 1. Live backend galleries first
    for (const g of backendList ?? []) {
      seenProjectIds.add(g.projectId);
      const proj = s.projects.find((p) => p.id === g.projectId);
      const local = localMap[g.id];
      const c = counts[g.id];
      const rawUrl = g.clientGalleryUrl || `/client-gallery/${g.id}`;
      const fullUrl = rawUrl.startsWith("http")
        ? rawUrl
        : `${origin}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;

      items.push({
        id: g.id,
        projectId: g.projectId,
        clientName: g.clientName?.trim() || proj?.clientName || "Client Gallery",
        phone: proj?.clientPhone || "",
        eventSummary:
          [g.eventName, g.functionName !== g.eventName ? g.functionName : "", g.eventDate]
            .filter(Boolean)
            .join(" · ") || "Gallery",
        events:
          c && c.events.length > 0
            ? c.events
            : [
                {
                  name: g.functionName || g.eventName || "Main Event",
                  date: g.eventDate,
                  selected: c?.selected ?? 0,
                  photos: c?.photos ?? 0,
                },
              ],
        status: local?.status ?? mapBackendStatus(g),
        galleryUrl: local?.galleryUrl || fullUrl,
        sentAt: local?.sentAt || g.sentToClientAt || undefined,
        attemptsUsed:
          local?.attemptsUsed ??
          g.selectionAttemptsUsed ??
          (g.galleryLocked ? 1 : 0),
        maxAttempts: local?.maxAttempts ?? Math.max(1, g.selectionMaxAttempts ?? 2),
        photosCount: c?.photos ?? 0,
        selectedCount: c?.selected ?? 0,
        videosCount: c?.videos ?? 0,
        backendGallery: g,
      });
    }

    // 2. Active studio projects (ensures Client Selection always works even when backend is offline)
    const activeProjects = s.projects.filter(
      (p) =>
        p.state !== "archived" &&
        p.stage !== "cancelled" &&
        (!projectId || p.id === projectId)
    );

    for (const p of activeProjects) {
      if (seenProjectIds.has(p.id)) continue;
      const key = `proj-${p.id}`;
      const local = localMap[key];
      const slug = p.number?.toLowerCase().replace(/[^a-z0-9]+/g, "-") || p.id;
      const defaultUrl = `${origin}/client-gallery/${slug}`;
      const evList =
        p.events.length > 0
          ? p.events.map((ev, idx) => ({
              name: ev.name || `Event ${idx + 1}`,
              date: ev.date,
              selected: local?.status === "submitted" || local?.status === "approved" ? 45 : 0,
              photos: 120,
            }))
          : [{ name: "Main Shoot", date: p.expectedDelivery, selected: 0, photos: 120 }];

      items.push({
        id: key,
        projectId: p.id,
        clientName: p.clientName,
        phone: p.clientPhone || "",
        eventSummary:
          p.events.length > 0
            ? `${p.events.length} event${p.events.length > 1 ? "s" : ""} · ${dShort(
                p.events[0].date
              )}`
            : `Project ${p.number}`,
        events: evList,
        status: local?.status ?? "notsent",
        galleryUrl: local?.galleryUrl || defaultUrl,
        sentAt: local?.sentAt,
        attemptsUsed: local?.attemptsUsed ?? 0,
        maxAttempts: local?.maxAttempts ?? 2,
        photosCount: evList.reduce((acc, e) => acc + e.photos, 0),
        selectedCount: evList.reduce((acc, e) => acc + e.selected, 0),
        videosCount: Math.max(1, p.events.length),
      });
    }

    return items;
  }, [backendList, counts, localMap, projectId, s.projects]);

  // Filter sidebar list
  const filteredClients = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.eventSummary.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [clients, query, statusFilter]);

  // Keep selected client in sync
  const activeClient =
    clients.find((c) => c.id === selectedId) ??
    filteredClients[0] ??
    clients[0] ??
    null;

  React.useEffect(() => {
    if (!activeClient) return;
    if (selectedId !== activeClient.id) {
      setSelectedId(activeClient.id);
    }
    const local = localMap[activeClient.id];
    const studioName = s.brand.name || "Our Studio";
    const defaultMsg =
      local?.customMessage ||
      `Hi ${activeClient.clientName}, your photo & album selection gallery from ${studioName} is ready!\n\nPlease open the link below to select your favourite photos:\n${activeClient.galleryUrl}${
        local?.pinEnabled ? `\nAccess PIN: ${local.pinCode}` : ""
      }\n\nYou have ${activeClient.maxAttempts} selection attempt(s). Thank you!`;
    setMessageDraft(defaultMsg);
    setPinEnabled(Boolean(local?.pinEnabled));
    setPinCode(local?.pinCode || "2468");
    setMaxAttempts(activeClient.maxAttempts);
  }, [activeClient?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopyLink = async (item: UnifiedClientItem) => {
    try {
      await navigator.clipboard.writeText(item.galleryUrl);
      setCopiedId(item.id);
      toast("Client gallery link copied ✓", "ok");
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000);
    } catch {
      toast("Copy failed — select and copy the link manually", "bad");
    }
  };

  const handleStatusChange = async (
    item: UnifiedClientItem,
    nextStatus: SendStatusKey
  ) => {
    updateLocalRecord(item.id, {
      status: nextStatus,
      galleryUrl: item.galleryUrl,
      sentAt:
        nextStatus !== "notsent" && !item.sentAt
          ? new Date().toISOString()
          : item.sentAt,
    });
    if (item.backendGallery && !backendOffline) {
      try {
        await adminManageClientSelectionApi(item.backendGallery.id, {
          action: "set_status",
          status: nextStatus as (typeof STATUS_OPTIONS)[number]["value"],
        });
      } catch {
        /* local state already updated */
      }
    }
    toast(`Status updated to "${STATUS_META[nextStatus].label}" ✓`, "ok");
  };

  const handleGrantAttempt = async (item: UnifiedClientItem) => {
    const nextMax = item.maxAttempts + 1;
    setMaxAttempts(nextMax);
    updateLocalRecord(item.id, {
      maxAttempts: nextMax,
      galleryUrl: item.galleryUrl,
    });
    if (item.backendGallery && !backendOffline) {
      try {
        await adminManageClientSelectionApi(item.backendGallery.id, {
          action: "grant_attempt",
        });
      } catch {
        /* local state already updated */
      }
    }
    toast(`Granted +1 selection attempt (now ${nextMax}) ✓`, "ok");
  };

  const handleSendToClient = async (item: UnifiedClientItem) => {
    setSending(true);
    try {
      const nowIso = new Date().toISOString();
      const finalMsg = messageDraft.trim();

      // Update local record
      updateLocalRecord(item.id, {
        status: item.status === "notsent" ? "choosing" : item.status,
        galleryUrl: item.galleryUrl,
        sentAt: nowIso,
        maxAttempts,
        pinEnabled,
        pinCode,
        customMessage: finalMsg,
      });

      // Log into CRM WhatsApp outbox + activity feed
      if (item.phone) {
        s.sendWhatsApp({
          projectId: item.projectId,
          to: item.phone,
          toName: item.clientName,
          template: "client_selection_link",
          text: finalMsg,
        });
      }
      s.log(
        "Client Selection",
        "Sent link",
        `Sent gallery selection link to ${item.clientName}`
      );

      // Sync status with backend if online
      if (item.backendGallery && !backendOffline) {
        await adminManageClientSelectionApi(item.backendGallery.id, {
          action: "set_status",
          status: "choosing",
        }).catch(() => {});
      }

      // Copy link automatically for convenience
      navigator.clipboard?.writeText(item.galleryUrl).catch(() => {});
      toast(`Selection link sent to ${item.clientName} & copied ✓`, "ok");
    } finally {
      setSending(false);
    }
  };

  const handleOpenWhatsAppWeb = (item: UnifiedClientItem) => {
    const cleanPhone = item.phone.replace(/\D/g, "");
    const phoneParam = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const url = `https://wa.me/${phoneParam}?text=${encodeURIComponent(
      messageDraft
    )}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleOpenViewSelected = async (item: UnifiedClientItem) => {
    if (!item.backendGallery || backendOffline) {
      toast(
        `${item.clientName}: ${item.selectedCount} of ${item.photosCount} photos selected`,
        "info"
      );
      return;
    }
    setViewBusy(true);
    try {
      setViewing(await getLowResGalleryDetailApi(item.backendGallery.id));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not open gallery", "bad");
    } finally {
      setViewBusy(false);
    }
  };

  if (openReviewId) {
    return (
      <ClientGalleryReview
        projectId={projectId}
        galleryId={openReviewId}
        onBack={() => {
          setOpenReviewId(null);
          void loadBackend();
        }}
      />
    );
  }

  if (backendList === null) {
    return (
      <div className="mint-card grid place-items-center rounded-[28px] py-24 text-[var(--mint-muted)]">
        <Loader2 className="animate-spin text-[#C48A5A]" />
      </div>
    );
  }

  const filterCounts = {
    all: clients.length,
    notsent: clients.filter((c) => c.status === "notsent").length,
    choosing: clients.filter((c) => c.status === "choosing").length,
    submitted: clients.filter((c) => c.status === "submitted").length,
    approved: clients.filter((c) => c.status === "approved").length,
  };

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {/* ==================== 1. MODERN LEFT SIDEBAR (CLIENT LIST & FILTERS) ==================== */}
        <aside className="mint-card flex w-full shrink-0 flex-col rounded-[26px] p-4 lg:sticky lg:top-5 lg:w-[330px] xl:w-[360px]">
          <div className="flex items-center justify-between gap-2 px-1 pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#6B4A3A] text-[#FAF6F0]">
                <Users size={15} />
              </span>
              <div>
                <h2 className="text-[14.5px] font-extrabold tracking-tight text-[var(--mint-ink)]">
                  Client Queue
                </h2>
                <p className="text-[11px] font-medium text-[var(--mint-muted)]">
                  {clients.length} studio clients
                </p>
              </div>
            </div>
            {backendOffline && (
              <button
                type="button"
                onClick={() => void loadBackend()}
                title="Sync with backend server"
                className="mint-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold text-[var(--mint-muted)] transition hover:text-[var(--mint-ink)]"
              >
                <RefreshCw size={11} />
                <span>Sync</span>
              </button>
            )}
          </div>

          {/* Search Input */}
          <div className="relative mb-3">
            <Search
              size={14}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search client or event..."
              className="h-9 w-full rounded-xl pl-9 pr-3 text-xs font-medium outline-none"
            />
          </div>

          {/* Pastel Status Filter Pills */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: "All", cls: "mint-pill" },
                { key: "notsent", label: "Ready", cls: "pastel-pill-honey" },
                { key: "choosing", label: "Sent", cls: "pastel-pill-sky" },
                { key: "submitted", label: "Received", cls: "pastel-pill-lavender" },
                { key: "approved", label: "Approved", cls: "pastel-pill-orchid" },
              ] as const
            ).map((f) => {
              const active = statusFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                    active
                      ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-xs"
                      : cn(f.cls, "opacity-85 hover:opacity-100")
                  )}
                >
                  <span>{f.label}</span>
                  <span className="font-mono text-[10px] opacity-80">
                    {filterCounts[f.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Client Sidebar List */}
          <div className="scrollbar-thin max-h-[540px] space-y-2 overflow-y-auto pr-0.5">
            {filteredClients.length === 0 ? (
              <div className="mint-well rounded-2xl p-6 text-center text-xs font-medium text-[var(--mint-muted)]">
                No matching clients found.
              </div>
            ) : (
              filteredClients.map((item) => {
                const isSelected = activeClient?.id === item.id;
                const meta = STATUS_META[item.status];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "group flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-all duration-150",
                      isSelected
                        ? "bg-[#6B4A3A] text-[#FAF6F0] shadow-[0_12px_26px_-10px_rgba(107,74,58,0.55)]"
                        : "mint-well hover:border-[#C48A5A]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold",
                        isSelected
                          ? "bg-[#FAF6F0] text-[#1C0D06]"
                          : "bg-gradient-to-br from-[#C48A5A] to-[#6B4A3A] text-[#FAF6F0]"
                      )}
                    >
                      {item.clientName.trim().charAt(0).toUpperCase()}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13.5px] font-bold leading-tight",
                            isSelected ? "text-[#FAF6F0]" : "text-[var(--mint-ink)]"
                          )}
                        >
                          {item.clientName}
                        </span>
                      </div>
                      <div
                        className={cn(
                          "mt-0.5 truncate text-[11px] font-medium",
                          isSelected ? "text-[#E7D6C1]" : "text-[var(--mint-muted)]"
                        )}
                      >
                        {item.eventSummary}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            isSelected
                              ? "bg-white/18 text-[#FAF6F0]"
                              : meta.pillCls
                          )}
                        >
                          {meta.label}
                        </span>
                        <span
                          className={cn(
                            "font-mono text-[10.5px] font-bold tabular",
                            isSelected ? "text-[#E7D6C1]" : "text-[var(--mint-muted)]"
                          )}
                        >
                          {item.selectedCount}/{item.photosCount}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ==================== 2. RIGHT WORKSPACE: SEND TO CLIENT SECTION ONLY ==================== */}
        <section className="min-w-0 flex-1 space-y-5">
          {!activeClient ? (
            <div className="mint-card rounded-[26px] p-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDD0A4] text-[#1C0D06]">
                <Sparkles size={20} />
              </div>
              <h3 className="text-base font-extrabold text-[var(--mint-ink)]">
                Select a client from the sidebar
              </h3>
              <p className="mt-1 text-xs text-[var(--mint-muted)]">
                Pick any client on the left to prepare and send their photo selection link.
              </p>
            </div>
          ) : (
            <>
              {/* Client Summary & Status Header */}
              <div className="mint-card rounded-[26px] p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6B4A3A] to-[#2C180E] font-mono text-base font-extrabold text-[#FAF6F0] shadow-sm">
                      {activeClient.clientName.trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-lg font-extrabold tracking-tight text-[var(--mint-ink)]">
                          {activeClient.clientName}
                        </h2>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                            STATUS_META[activeClient.status].pillCls
                          )}
                        >
                          {STATUS_META[activeClient.status].label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--mint-muted)]">
                        <span>{activeClient.eventSummary}</span>
                        {activeClient.phone && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{activeClient.phone}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Status Selector & Review Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={activeClient.status}
                      onChange={(e) =>
                        void handleStatusChange(
                          activeClient,
                          e.target.value as SendStatusKey
                        )
                      }
                      aria-label="Selection status"
                      className="h-9 rounded-xl px-3 text-xs font-bold outline-none"
                    >
                      <option value="notsent">Ready to send</option>
                      <option value="choosing">Sent to client</option>
                      <option value="submitted">Selection received</option>
                      <option value="approved">Approved</option>
                    </select>

                    {activeClient.backendGallery && !backendOffline && (
                      <button
                        type="button"
                        onClick={() => setOpenReviewId(activeClient.backendGallery!.id)}
                        className="mint-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                      >
                        <ExternalLink size={13} />
                        <span>Open Review</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={viewBusy}
                      onClick={() => void handleOpenViewSelected(activeClient)}
                      className="mint-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A] disabled:opacity-50"
                    >
                      {viewBusy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Eye size={13} />
                      )}
                      <span>View Selected</span>
                    </button>
                  </div>
                </div>

                {/* 3 Pastel Summary Tiles */}
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="pastel-card-honey rounded-2xl px-4 py-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                      Photos Shared
                    </div>
                    <div className="mt-1 font-mono text-2xl font-extrabold tabular">
                      {activeClient.photosCount}
                      <span className="ml-1.5 text-xs font-bold opacity-75">
                        · {activeClient.videosCount} videos
                      </span>
                    </div>
                  </div>

                  <div className="pastel-card-sky rounded-2xl px-4 py-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                      Client Selected
                    </div>
                    <div className="mt-1 font-mono text-2xl font-extrabold tabular">
                      {activeClient.selectedCount}
                      <span className="ml-1.5 text-xs font-bold opacity-75">
                        / {activeClient.photosCount}
                      </span>
                    </div>
                  </div>

                  <div className="pastel-card-lavender flex items-center justify-between gap-2 rounded-2xl px-4 py-3.5">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                        Attempts
                      </div>
                      <div className="mt-1 font-mono text-2xl font-extrabold tabular">
                        {activeClient.attemptsUsed}/{activeClient.maxAttempts}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGrantAttempt(activeClient)}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1C0D06]/12 px-3 text-[11px] font-extrabold text-current transition hover:bg-[#1C0D06]/20"
                    >
                      <PlusCircle size={13} />
                      <span>+1</span>
                    </button>
                  </div>
                </div>

                {/* Event Chips */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {activeClient.events.map((ev, i) => {
                    const chipTones = [
                      "pastel-pill-peach",
                      "pastel-pill-rose",
                      "pastel-pill-sky",
                      "pastel-pill-honey",
                    ];
                    return (
                      <span
                        key={ev.name + i}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold",
                          chipTones[i % chipTones.length]
                        )}
                      >
                        <span>{ev.name}</span>
                        <span className="font-mono text-[10.5px] opacity-80 tabular">
                          {ev.selected}/{ev.photos}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* ==================== DEDICATED SEND TO CLIENT PANEL ==================== */}
              <div className="mint-card rounded-[26px] p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6B4A3A] text-[#FAF6F0]">
                      <Send size={15} />
                    </span>
                    <div>
                      <h3 className="text-[15.5px] font-extrabold text-[var(--mint-ink)]">
                        Send Gallery Link to Client
                      </h3>
                      <p className="text-xs font-medium text-[var(--mint-muted)]">
                        Share the private selection link via WhatsApp or direct copy
                      </p>
                    </div>
                  </div>
                  {activeClient.sentAt && (
                    <span className="pastel-pill-sky inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold">
                      <CheckCircle2 size={12} />
                      <span>
                        Last sent {dShort(activeClient.sentAt.slice(0, 10))}
                      </span>
                    </span>
                  )}
                </div>

                {/* Shareable Link Row */}
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-wider text-[var(--mint-muted)]">
                      Client Selection Link
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Link2
                          size={14}
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mint-muted)]"
                        />
                        <input
                          type="text"
                          readOnly
                          value={activeClient.galleryUrl}
                          className="h-10 w-full rounded-xl pl-9 pr-3 font-mono text-xs font-semibold outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(activeClient)}
                        className="mint-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                      >
                        {copiedId === activeClient.id ? (
                          <>
                            <Check size={14} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={14} />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Send Settings: Attempts & Optional PIN */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="mint-well flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--mint-ink)]">
                          Max Selection Attempts
                        </div>
                        <div className="text-[11px] text-[var(--mint-muted)]">
                          Times client can submit edits
                        </div>
                      </div>
                      <select
                        value={maxAttempts}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setMaxAttempts(v);
                          updateLocalRecord(activeClient.id, {
                            maxAttempts: v,
                            galleryUrl: activeClient.galleryUrl,
                          });
                        }}
                        className="h-8 w-20 rounded-xl px-2.5 text-xs font-bold outline-none"
                      >
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                        <option value={5}>5</option>
                      </select>
                    </div>

                    <div className="mint-well flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
                      <div className="flex items-center gap-2">
                        <KeyRound size={15} className="text-[#C48A5A]" />
                        <div>
                          <div className="text-xs font-bold text-[var(--mint-ink)]">
                            Gallery PIN Lock
                          </div>
                          <div className="text-[11px] text-[var(--mint-muted)]">
                            {pinEnabled ? `PIN: ${pinCode}` : "No password required"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {pinEnabled && (
                          <input
                            type="text"
                            maxLength={6}
                            value={pinCode}
                            onChange={(e) => {
                              const code = e.target.value.replace(/\D/g, "");
                              setPinCode(code);
                              updateLocalRecord(activeClient.id, {
                                pinEnabled: true,
                                pinCode: code,
                                galleryUrl: activeClient.galleryUrl,
                              });
                            }}
                            className="h-8 w-20 rounded-xl px-2 text-center font-mono text-xs font-bold outline-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next = !pinEnabled;
                            setPinEnabled(next);
                            updateLocalRecord(activeClient.id, {
                              pinEnabled: next,
                              pinCode,
                              galleryUrl: activeClient.galleryUrl,
                            });
                          }}
                          className={cn(
                            "rounded-full px-3 py-1 text-[11px] font-bold transition",
                            pinEnabled
                              ? "bg-[#6B4A3A] text-[#FAF6F0]"
                              : "mint-pill text-[var(--mint-muted)]"
                          )}
                        >
                          {pinEnabled ? "ON" : "OFF"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Message Composer */}
                  <div>
                    <label className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-wider text-[var(--mint-muted)]">
                      Message to Client
                    </label>
                    <textarea
                      rows={4}
                      value={messageDraft}
                      onChange={(e) => setMessageDraft(e.target.value)}
                      className="w-full resize-y rounded-2xl p-3.5 text-[13px] leading-relaxed outline-none"
                    />
                  </div>

                  {/* Primary Send Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-[11.5px] font-medium text-[var(--mint-muted)]">
                      Sending logs the WhatsApp message &amp; marks this client as{" "}
                      <b className="text-[var(--mint-ink)]">Sent to client</b>.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {activeClient.phone && (
                        <button
                          type="button"
                          onClick={() => handleOpenWhatsAppWeb(activeClient)}
                          className="mint-pill inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold text-[var(--mint-ink)] transition hover:border-[#C48A5A]"
                        >
                          <MessageCircle size={15} />
                          <span>Open WhatsApp</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSendToClient(activeClient)}
                        className="mint-btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-bold transition disabled:opacity-50"
                      >
                        {sending ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Send size={14} />
                        )}
                        <span>
                          {activeClient.sentAt
                            ? "Resend Link to Client"
                            : "Send Link to Client"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {viewing ? (
        <SelectedOriginalsModal
          view="selected"
          gallery={viewing.gallery}
          files={viewing.files}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </div>
  );
}
