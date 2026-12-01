"use client";
// Deliverables Manage: Track photo edits, highlight videos, reels, albums and deliveries across all projects
import * as React from "react";
import {
  Package,
  Search,
  Plus,
  Film,
  Camera,
  Layers,
  Sparkles,
  ExternalLink,
  Pencil,
  Trash2,
  CalendarDays,
  HardDrive,
  Check,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { DeliverableCatalog } from "@/components/deliverable-catalog";
import {
  CloudboardProjectHeader,
  CloudboardFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/project-management-nav";
import { SettingsNav } from "@/components/layout/settings-nav";
import { TODAY, cn, dShort, uid } from "@/lib/format";
import {
  Badge,
  Button,
  Confirm,
  EmptyState,
  Field,
  Input,
  Menu,
  MenuItem,
  Modal,
  Select,
  toast,
} from "@/components/ui";

interface CustomDeliverable {
  id: string;
  projectId: string;
  clientName: string;
  projectNumber: string;
  title: string;
  kind: "photos" | "video" | "teaser" | "reels" | "album" | "raw";
  editorId?: string;
  editorName?: string;
  dueDate: string;
  status:
    | "pending"
    | "in_progress"
    | "in_review"
    | "changes"
    | "approved"
    | "delivered";
  mode?: string;
  outputUrl?: string;
  notes?: string;
}

const DEFAULT_DELIVERABLES: CustomDeliverable[] = [
  {
    id: "del_1",
    projectId: "p1",
    clientName: "Arun & Keerthana",
    projectNumber: "CCM-2026-0018",
    title: "Wedding Teaser / Highlights",
    kind: "teaser",
    editorName: "Priya Video Editor",
    dueDate: "2026-11-28",
    status: "in_progress",
    outputUrl: "https://drive.google.com/drive/folders/sample-teaser",
    notes: "Cinematic 3-min highlight with slow motion",
  },
  {
    id: "del_2",
    projectId: "p1",
    clientName: "Arun & Keerthana",
    projectNumber: "CCM-2026-0018",
    title: "Candid Color Graded Photos (450 shots)",
    kind: "photos",
    editorName: "Senthil Photo Editor",
    dueDate: "2026-11-25",
    status: "in_review",
    outputUrl: "https://photos.app.goo.gl/sample-wedding-album",
    notes: "High resolution for album printing",
  },
  {
    id: "del_3",
    projectId: "p1",
    clientName: "Arun & Keerthana",
    projectNumber: "CCM-2026-0018",
    title: "Wedding Storybook Album (40 sheets)",
    kind: "album",
    editorName: "Album Lab Erode",
    dueDate: "2026-12-10",
    status: "pending",
    notes: "Matte finish velvet cover with embossing",
  },
  {
    id: "del_4",
    projectId: "p2",
    clientName: "Suresh & Divya",
    projectNumber: "CCM-2026-0019",
    title: "Instagram Reel Cuts (3x 9:16)",
    kind: "reels",
    editorName: "Spot Reel Editor",
    dueDate: "2026-10-28",
    status: "delivered",
    outputUrl: "https://instagram.com/reel/sample",
    notes: "Trending audio sync",
  },
  {
    id: "del_5",
    projectId: "p3",
    clientName: "Ramya Senthil",
    projectNumber: "CCM-2026-0020",
    title: "Full Traditional HD Video (1.5 hrs)",
    kind: "video",
    editorName: "Priya Video Editor",
    dueDate: "2026-11-15",
    status: "in_progress",
    notes: "Chapter markers for cake cutting and games",
  },
];

const KIND_CONFIG: Record<
  string,
  { label: string; icon: React.ComponentType<{ size?: number }>; color: string }
> = {
  photos: {
    label: "Photos",
    icon: Camera,
    color: "text-[#C48A5A] bg-[#E7D6C1] border-[#E7D6C1]",
  },
  video: {
    label: "Full Video",
    icon: Film,
    color: "text-[#1C0D06] bg-[#E7D6C1] border-[#E7D6C1]",
  },
  teaser: {
    label: "Teaser",
    icon: Sparkles,
    color: "text-amber-700 bg-amber-50 border-amber-200",
  },
  reels: {
    label: "Reels",
    icon: Film,
    color: "text-pink-600 bg-pink-50 border-pink-200",
  },
  album: {
    label: "Album",
    icon: Layers,
    color: "text-[#6B4A3A] bg-[#FAF6F0] border-[#E7D6C1]",
  },
  raw: {
    label: "Raw Data",
    icon: HardDrive,
    color: "text-[#4A3326] bg-[#FAF6F0] border-[#E7D6C1]",
  },
};

const STATUS_CONFIG: Record<
  string,
  { label: string; tone: "warn" | "accent" | "brand" | "ok" | "bad" | "neutral" }
> = {
  pending: { label: "Not started", tone: "neutral" },
  in_progress: { label: "In progress", tone: "accent" },
  in_review: { label: "In review", tone: "brand" },
  changes: { label: "Changes", tone: "warn" },
  approved: { label: "Approved", tone: "ok" },
  delivered: { label: "Delivered", tone: "ok" },
};
const KIND_OF: Record<string, string> = {
  photo: "photos",
  retouch: "photos",
  album: "album",
  video: "video",
  highlight: "teaser",
  frame: "raw",
};

export default function DeliverablesPage() {
  const s = useStore();
  const [tab, setTab] = React.useState<"tracking" | "types">("tracking");
  const [items, setItems] = React.useState<CustomDeliverable[]>(() => {
    try {
      const saved = localStorage.getItem("ccm_deliverables_items");
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_DELIVERABLES;
  });

  const [kindFilter, setKindFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [q, setQ] = React.useState("");
  const [modal, setModal] = React.useState(false);
  const [editItem, setEditItem] = React.useState<CustomDeliverable | null>(
    null
  );
  const [delItem, setDelItem] = React.useState<CustomDeliverable | null>(null);

  // Form state
  const [fProjectId, setFProjectId] = React.useState("");
  const [fTitle, setFTitle] = React.useState("");
  const [fKind, setFKind] =
    React.useState<CustomDeliverable["kind"]>("photos");
  const [fEditor, setFEditor] = React.useState("");
  const [fDueDate, setFDueDate] = React.useState(TODAY);
  const [fStatus, setFStatus] =
    React.useState<CustomDeliverable["status"]>("pending");
  const [fLink, setFLink] = React.useState("");
  const [fNotes, setFNotes] = React.useState("");

  const saveDeliverables = (newItems: CustomDeliverable[]) => {
    setItems(newItems);
    try {
      localStorage.setItem("ccm_deliverables_items", JSON.stringify(newItems));
    } catch {}
  };

  const openNew = () => {
    const firstProj = s.projects[0];
    setEditItem(null);
    setFProjectId(firstProj?.id ?? "");
    setFTitle("");
    setFKind("photos");
    setFEditor(s.members[0]?.name ?? "Priya Video Editor");
    setFDueDate(TODAY);
    setFStatus("pending");
    setFLink("");
    setFNotes("");
    setModal(true);
  };

  const openEdit = (d: CustomDeliverable) => {
    setEditItem(d);
    setFProjectId(d.projectId);
    setFTitle(d.title);
    setFKind(d.kind);
    setFEditor(d.editorName ?? "");
    setFDueDate(d.dueDate);
    setFStatus(d.status);
    setFLink(d.outputUrl ?? "");
    setFNotes(d.notes ?? "");
    setModal(true);
  };

  const submitForm = () => {
    if (!fTitle.trim()) {
      toast("Please enter a deliverable title", "bad");
      return;
    }
    const proj = s.projects.find((p) => p.id === fProjectId) || s.projects[0];
    if (editItem) {
      const updated = items.map((x) =>
        x.id === editItem.id
          ? {
              ...x,
              projectId: proj?.id ?? x.projectId,
              clientName: proj?.clientName ?? x.clientName,
              projectNumber: proj?.number ?? x.projectNumber,
              title: fTitle.trim(),
              kind: fKind,
              editorName: fEditor.trim(),
              dueDate: fDueDate,
              status: fStatus,
              outputUrl: fLink.trim() || undefined,
              notes: fNotes.trim() || undefined,
            }
          : x
      );
      saveDeliverables(updated);
      toast("Deliverable updated");
    } else {
      const newItem: CustomDeliverable = {
        id: uid("del"),
        projectId: proj?.id ?? "p_custom",
        clientName: proj?.clientName ?? "Client Project",
        projectNumber: proj?.number ?? "CCM-PROJ",
        title: fTitle.trim(),
        kind: fKind,
        editorName: fEditor.trim() || undefined,
        dueDate: fDueDate,
        status: fStatus,
        outputUrl: fLink.trim() || undefined,
        notes: fNotes.trim() || undefined,
      };
      saveDeliverables([newItem, ...items]);
      toast("New deliverable created");
    }
    setModal(false);
  };

  const updateStatus = (id: string, st: CustomDeliverable["status"]) => {
    if (id.startsWith("pd:")) {
      const [, pid, did] = id.split(":");
      s.patchProject(pid, (p) => {
        const d = p.deliverables.find((x) => x.id === did);
        if (d) d.status = st;
      });
      return toast(`Status changed to ${STATUS_CONFIG[st].label}`);
    }
    const updated = items.map((x) => (x.id === id ? { ...x, status: st } : x));
    saveDeliverables(updated);
    toast(`Status changed to ${STATUS_CONFIG[st].label}`);
  };

  const projectRows: CustomDeliverable[] = s.projects
    .filter((p) => p.stage !== "cancelled" && p.state !== "archived")
    .flatMap((p) =>
      p.deliverables.map((d) => ({
        id: `pd:${p.id}:${d.id}`,
        projectId: p.id,
        clientName: p.clientName,
        projectNumber: p.number,
        title: d.name,
        kind: (KIND_OF[d.kind] ?? "photos") as CustomDeliverable["kind"],
        editorName:
          d.owner ??
          s.members.find(
            (m) =>
              m.id ===
              s.tasks.find(
                (t) => t.projectId === p.id && t.deliverableId === d.id
              )?.editorId
          )?.name,
        dueDate: d.due ?? "",
        status: d.status ?? "pending",
        mode: d.mode,
        outputUrl: d.link,
        notes: d.mode ? `Mode: ${d.mode}` : undefined,
      }))
    );
  const all = [...projectRows, ...items];
  const isOverdue = (d: CustomDeliverable) =>
    !!d.dueDate &&
    d.dueDate < TODAY &&
    !["approved", "delivered"].includes(d.status);
  const filtered = all
    .filter((d) => (kindFilter === "all" ? true : d.kind === kindFilter))
    .filter((d) => (statusFilter === "all" ? true : d.status === statusFilter))
    .filter((d) => {
      const t = q.toLowerCase().trim();
      if (!t) return true;
      return (
        d.title.toLowerCase().includes(t) ||
        d.clientName.toLowerCase().includes(t) ||
        d.projectNumber.toLowerCase().includes(t) ||
        (d.editorName && d.editorName.toLowerCase().includes(t))
      );
    });

  const kpis = {
    total: all.length,
    in_progress: all.filter((x) => x.status === "in_progress").length,
    in_review: all.filter((x) => x.status === "in_review").length,
    delivered: all.filter((x) => x.status === "delivered").length,
  };

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title={
          tab === "tracking" ? "Deliverables Manage" : "Deliverable types"
        }
        subtitle={
          tab === "tracking"
            ? "Track photo retouching, video cuts, teaser highlights, reels & album deliveries"
            : "Photos, videos, albums, frames and gifts you sell — with prices and crew"
        }
        breadcrumbLabel="Deliverables management"
        breadcrumbCount={tab === "tracking" ? all.length : s.deliverables.length}
        icon={<Package size={15} />}
        actions={
          tab === "tracking" ? (
            <button
              type="button"
              onClick={openNew}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Plus size={15} />
              <span>Add Deliverable</span>
            </button>
          ) : undefined
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <SettingsNav />

        <div>
          <CloudboardPillTabs<"tracking" | "types">
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "tracking",
                label: "Deliverables",
                icon: <Package size={15} />,
                count: all.length,
              },
              {
                value: "types",
                label: "Deliverable types",
                icon: <Layers size={15} />,
                count: s.deliverables.length,
              },
            ]}
          />
        </div>

        {tab === "tracking" ? (
          <>
            {/* Sculpted 3D Folder KPI Cards (Exact Dashboard Style) */}
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <CloudboardFolderCard
                featured={statusFilter === "all"}
                title="Total Deliverables"
                metric={kpis.total}
                sub="Across active client projects"
                avatars={all.map((d) => d.clientName)}
                onClick={() => setStatusFilter("all")}
              />
              <CloudboardFolderCard
                featured={statusFilter === "in_progress"}
                title="In Progress"
                metric={kpis.in_progress}
                sub="Active editing & retouching"
                avatars={all
                  .filter((x) => x.status === "in_progress")
                  .map((d) => d.editorName || d.clientName)}
                onClick={() =>
                  setStatusFilter(
                    statusFilter === "in_progress" ? "all" : "in_progress"
                  )
                }
              />
              <CloudboardFolderCard
                featured={statusFilter === "in_review"}
                title="In Review"
                metric={kpis.in_review}
                sub="Awaiting client selection / feedback"
                avatars={all
                  .filter((x) => x.status === "in_review")
                  .map((d) => d.clientName)}
                onClick={() =>
                  setStatusFilter(
                    statusFilter === "in_review" ? "all" : "in_review"
                  )
                }
              />
              <CloudboardFolderCard
                featured={statusFilter === "delivered"}
                title="Delivered"
                metric={kpis.delivered}
                sub="Completed & handed over"
                avatars={all
                  .filter((x) => x.status === "delivered")
                  .map((d) => d.clientName)}
                onClick={() =>
                  setStatusFilter(
                    statusFilter === "delivered" ? "all" : "delivered"
                  )
                }
              />
            </div>

            {/* Cloudboard Filters Card */}
            <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
              <div className="flex flex-wrap items-center gap-2 border-b border-[#E7D6C1] pb-3.5">
                <button
                  type="button"
                  onClick={() => setKindFilter("all")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                    kindFilter === "all"
                      ? "border-transparent bg-gradient-to-r from-[#1C0D06] to-[#1C0D06] text-white shadow-[0_6px_16px_-4px_rgba(28,13,6,0.45)]"
                      : "border-[#E7D6C1] bg-[#FAF6F0] text-[#4A3326] hover:border-[#C48A5A] hover:text-[#1C0D06]"
                  )}
                >
                  <span>All Types ({all.length})</span>
                </button>
                {Object.entries(KIND_CONFIG).map(([k, cfg]) => {
                  const count = all.filter((x) => x.kind === k).length;
                  const active = kindFilter === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKindFilter(k)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                        active
                          ? "border-transparent bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-white shadow-[0_6px_16px_-4px_rgba(196,138,90,0.45)]"
                          : "border-[#E7D6C1] bg-[#FAF6F0] text-[#4A3326] hover:border-[#C48A5A] hover:text-[#1C0D06]"
                      )}
                    >
                      <span>{cfg.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular",
                          active
                            ? "bg-white/20 text-white"
                            : "bg-white text-[#4A3326]"
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    Status:
                  </span>
                  {[
                    { id: "all", label: "All" },
                    { id: "pending", label: "Not started" },
                    { id: "in_progress", label: "In progress" },
                    { id: "in_review", label: "In review" },
                    { id: "changes", label: "Changes" },
                    { id: "approved", label: "Approved" },
                    { id: "delivered", label: "Delivered" },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatusFilter(st.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        statusFilter === st.id
                          ? "border-[#E7D6C1] bg-[#E7D6C1] text-[#1C0D06]"
                          : "border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340] hover:border-[#C48A5A] hover:text-[#1C0D06]"
                      )}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
                  />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search deliverable, client, project..."
                    className="h-10 w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] pl-9 pr-3.5 text-xs font-medium text-[#1C0D06] placeholder:text-[#6E5340] outline-none transition focus:border-[#C48A5A] focus:bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Crisp White Cloudboard Deliverables Table */}
            <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
              {filtered.length === 0 ? (
                <EmptyState
                  icon={<Package size={24} />}
                  title="No deliverables found"
                  text="Adjust your filters or add a new deliverable item."
                  action={
                    <button
                      type="button"
                      onClick={openNew}
                      className={CLOUDBOARD_BTN_PRIMARY}
                    >
                      <Plus size={14} />
                      <span>Create Deliverable</span>
                    </button>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                        <th className="px-5 py-3.5">Deliverable</th>
                        <th className="px-4 py-3.5">Project &amp; Client</th>
                        <th className="px-4 py-3.5">Assigned Editor</th>
                        <th className="px-4 py-3.5">Due Date</th>
                        <th className="px-4 py-3.5">Mode</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5">Output Link</th>
                        <th className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7D6C1]">
                      {filtered.map((d, idx) => {
                        const cfg = KIND_CONFIG[d.kind] || KIND_CONFIG.photos;
                        const Icon = cfg.icon;
                        const stCfg =
                          STATUS_CONFIG[d.status] || STATUS_CONFIG.pending;

                        return (
                          <tr
                            key={d.id}
                            className={cn(
                              "group transition-colors hover:bg-[#FAF6F0]",
                              isOverdue(d) && "bg-rose-50/40"
                            )}
                          >
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <span
                                  className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                                    cfg.color
                                  )}
                                >
                                  <Icon size={15} />
                                </span>
                                <div>
                                  <div className="font-bold text-[#1C0D06]">
                                    {d.title}
                                  </div>
                                  <div className="text-[11px] text-[#6E5340]">
                                    {d.notes || cfg.label}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="font-bold text-[#1C0D06]">
                                {d.clientName}
                              </div>
                              <div className="font-mono text-xs text-[#6E5340]">
                                {d.projectNumber}
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <CloudboardClientTile
                                  name={d.editorName || "E"}
                                  index={idx}
                                />
                                <span className="text-xs font-semibold text-[#1C0D06]">
                                  {d.editorName || "Unassigned"}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#4A3326] tabular">
                                <CalendarDays
                                  size={13}
                                  className="text-[#6E5340]"
                                />
                                <span>
                                  {d.dueDate ? dShort(d.dueDate) : "—"}
                                </span>
                              </div>
                              {isOverdue(d) && (
                                <div className="text-[11px] font-bold text-rose-600">
                                  Overdue
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-xs text-[#6E5340]">
                              {d.mode ?? "—"}
                            </td>

                            <td className="px-4 py-3.5">
                              <Menu
                                align="left"
                                width={190}
                                trigger={(openMenu) => (
                                  <button
                                    onClick={openMenu}
                                    title="Click to change status"
                                  >
                                    <Badge
                                      tone={stCfg.tone}
                                      dot
                                      className="cursor-pointer font-semibold hover:opacity-85"
                                    >
                                      {stCfg.label} ▾
                                    </Badge>
                                  </button>
                                )}
                              >
                                {(close) => (
                                  <>
                                    <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                                      Update Status
                                    </div>
                                    {Object.entries(STATUS_CONFIG).map(
                                      ([stKey, val]) => (
                                        <MenuItem
                                          key={stKey}
                                          checked={d.status === stKey}
                                          onClick={() => {
                                            close();
                                            updateStatus(
                                              d.id,
                                              stKey as CustomDeliverable["status"]
                                            );
                                          }}
                                        >
                                          {val.label}
                                        </MenuItem>
                                      )
                                    )}
                                  </>
                                )}
                              </Menu>
                            </td>

                            <td className="px-4 py-3.5">
                              {d.outputUrl ? (
                                <a
                                  href={d.outputUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1C0D06] hover:underline"
                                >
                                  <span>Open Drive / Link</span>
                                  <ExternalLink size={12} />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openEdit(d)}
                                  className="text-xs font-semibold text-[#6E5340] hover:text-[#1C0D06] hover:underline"
                                >
                                  + Attach link
                                </button>
                              )}
                            </td>

                            <td className="px-5 py-3.5 text-right">
                              <div
                                className={cn(
                                  "inline-flex items-center justify-end gap-1.5",
                                  d.id.startsWith("pd:") && "hidden"
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEdit(d)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#4A3326] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                                  title="Edit deliverable"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDelItem(d)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#6E5340] transition hover:bg-rose-50 hover:text-rose-600"
                                  title="Delete"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <DeliverableCatalog />
        )}
      </div>

      {/* Add / Edit Deliverable Modal */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editItem ? "Edit Deliverable" : "Add New Deliverable"}
        width={500}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button onClick={submitForm} icon={<Check size={15} />}>
              {editItem ? "Save Changes" : "Create Deliverable"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Deliverable Title" required>
            <Input
              autoFocus
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="e.g. Wedding Cinematic Teaser, 40 Sheet Album, Candid Photos"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Project / Client">
              <Select
                value={fProjectId}
                onChange={(e) => setFProjectId(e.target.value)}
              >
                {s.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.clientName} ({p.number})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Deliverable Type">
              <Select
                value={fKind}
                onChange={(e) =>
                  setFKind(e.target.value as CustomDeliverable["kind"])
                }
              >
                <option value="photos">Photos (Candid / Traditional)</option>
                <option value="video">Full Traditional Video</option>
                <option value="teaser">Teaser / Highlight Video</option>
                <option value="reels">Instagram Reels / Short Video</option>
                <option value="album">Storybook Album</option>
                <option value="raw">Raw Data / Hard Disk Handover</option>
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Assigned Editor">
              <Input
                value={fEditor}
                onChange={(e) => setFEditor(e.target.value)}
                placeholder="e.g. Priya Video Editor, External Lab"
              />
            </Field>

            <Field label="Due Date">
              <Input
                type="date"
                value={fDueDate}
                onChange={(e) => setFDueDate(e.target.value)}
              />
            </Field>
          </div>

          <Field label="Status">
            <Select
              value={fStatus}
              onChange={(e) =>
                setFStatus(e.target.value as CustomDeliverable["status"])
              }
            >
              <option value="pending">Not started</option>
              <option value="in_progress">In progress</option>
              <option value="in_review">
                In review / awaiting client feedback
              </option>
              <option value="changes">Changes</option>
              <option value="approved">Approved</option>
              <option value="delivered">Delivered</option>
            </Select>
          </Field>

          <Field label="Output Link (Drive / Dropbox / Vimeo / Cloud)">
            <Input
              value={fLink}
              onChange={(e) => setFLink(e.target.value)}
              placeholder="https://drive.google.com/..."
            />
          </Field>

          <Field label="Notes / Specifications">
            <Input
              value={fNotes}
              onChange={(e) => setFNotes(e.target.value)}
              placeholder="Song preference, duration, resolution, paper type..."
            />
          </Field>
        </div>
      </Modal>

      <Confirm
        open={Boolean(delItem)}
        onClose={() => setDelItem(null)}
        onConfirm={() => {
          if (delItem) {
            saveDeliverables(items.filter((x) => x.id !== delItem.id));
            toast(`Deliverable "${delItem.title}" deleted`);
            setDelItem(null);
          }
        }}
        title={`Delete "${delItem?.title}"?`}
        text="This deliverable task will be removed from your tracking list."
        danger
        confirmLabel="Delete"
      />
    </div>
  );
}
