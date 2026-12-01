"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useStore, dedupeHandoversClient } from "@/lib/store";
import { dShort, uid } from "@/lib/format";
import type { Handover, HandoverStatus, Member, Project } from "@/lib/types";
import { HardDrive, Plus, FolderOpen, Trash2, ExternalLink, DownloadCloud, Loader2, Eye, Layers, Sparkles } from "lucide-react";
import { getHandoverFileUrls } from "@/lib/uploads";
import { HandoverFileManager } from "@/components/handover/media-viewer";

const TAG_LABELS: Record<NonNullable<Handover["tag"]>, string> = {
  trad_photo: "Traditional Photo",
  candid_photo: "Candid Photo",
  trad_video: "Traditional Video",
  candid_video: "Candid Video",
  drone: "Drone Footage",
  other: "+ Other / Custom Raw Data (Type)",
};

const MODE_LABELS: Record<Handover["mode"], string> = {
  hard_disk: "Hard Disk / SSD",
  drive: "Google Drive",
  direct: "Uploaded in app (Google Drive)",
  card: "SD / CF Memory Card",
  pen_drive: "Pen Drive / Other",
};

export function DataHandoverTab({ project: p }: { project: Project }) {
  const s = useStore();
  const handovers = useMemo(
    () => dedupeHandoversClient(s.handovers.filter((h) => h.projectId === p.id)),
    [s.handovers, p.id],
  );
  const [backingUpId, setBackingUpId] = useState<string | null>(null);
  const [openHandoverId, setOpenHandoverId] = useState<string | null>(() => {
    const firstWithFiles = handovers.find((h) => (h.files?.length || 0) + (h.photos || 0) + (h.videos || 0) > 0);
    return firstWithFiles?.id || handovers[0]?.id || null;
  });

  const handleBackupDownload = async (h: Handover) => {
    if (!h.files?.length) return;
    setBackingUpId(h.id);
    try {
      const res = await getHandoverFileUrls(h.id);
      for (const f of res.files) {
        if (!f.url) continue;
        const a = document.createElement("a");
        a.href = f.url;
        a.download = f.fileName;
        a.target = "_blank";
        a.rel = "noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
        // small gap so the browser doesn't block a burst of downloads
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : "Backup download failed");
    } finally {
      setBackingUpId(null);
    }
  };

  const [eventId, setEventId] = useState(p.events[0]?.id || "ev_1");
  const [memberId, setMemberId] = useState("");
  const [customMemberName, setCustomMemberName] = useState("");
  const [mode, setMode] = useState<Handover["mode"]>("hard_disk");
  const [tag, setTag] = useState<NonNullable<Handover["tag"]>>("trad_photo");
  const [customTagText, setCustomTagText] = useState("");
  const [photos, setPhotos] = useState<string>("");
  const [videos, setVideos] = useState<string>("");
  const [sizeGb, setSizeGb] = useState<string>("");
  const [storedAt, setStoredAt] = useState("");
  const [driveLink, setDriveLink] = useState("");

  const totalPhotos = handovers.reduce((sum, h) => sum + (h.photos || 0), 0);
  const totalVideos = handovers.reduce((sum, h) => sum + (h.videos || 0), 0);
  const totalGb = handovers.reduce((sum, h) => sum + (h.sizeGb || h.declaredGb || 0), 0);
  const approvedCount = handovers.filter((h) => h.status === "approved" || h.status === "verified").length;

  const handleAddHandover = () => {
    if (!memberId && !storedAt.trim() && !driveLink.trim()) return;
    let resolvedMemberId = memberId;
    if (memberId === "__custom__") {
      if (!customMemberName.trim()) return;
      const newId = uid("m");
      const newMem: Member = {
        id: newId,
        name: customMemberName.trim(),
        phone: "",
        type: "production",
        roleLabel: "Crew Member",
        accessRole: "freelancer",
        status: "active",
        external: true,
        isCrew: true,
        isEditor: false,
        capacity: 1,
        crewRoleIds: [],
      };
      s.upsert("members", newMem);
      resolvedMemberId = newId;
    }

    const storageNote =
      tag === "other" && customTagText.trim()
        ? `${customTagText.trim()}${storedAt.trim() ? ` · ${storedAt.trim()}` : ""}`
        : storedAt.trim() || undefined;

    s.submitHandover({
      projectId: p.id,
      eventId: eventId || p.events[0]?.id || "ev_1",
      memberId: resolvedMemberId || s.members[0]?.id || "m_owner",
      mode,
      tag,
      photos: Number(photos) || 0,
      videos: Number(videos) || 0,
      sizeGb: Number(sizeGb) || 0,
      declaredGb: Number(sizeGb) || 0,
      declaredFiles: (Number(photos) || 0) + (Number(videos) || 0),
      storedAt: storageNote,
      link: driveLink.trim() || undefined,
    });
    setCustomMemberName("");
    setCustomTagText("");
    setPhotos("");
    setVideos("");
    setSizeGb("");
    setStoredAt("");
    setDriveLink("");
  };

  return (
    <div className="space-y-6">
      <Link
        href={`/projects/${p.id}/handover`}
        className="flex items-center justify-between rounded-2xl border border-brand/30 bg-brand-soft/40 px-4 py-3 text-sm font-semibold text-brand hover:bg-brand-soft"
      >
        <span>Open the Crew RAW Handover &amp; File Management (SOP) page: stages, photos, videos</span>
        <span aria-hidden>→</span>
      </Link>
      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">
            {approvedCount} / {handovers.length}
          </div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">
            Verified Handovers
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">
            {totalPhotos.toLocaleString("en-IN")}
          </div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Total Raw Photos</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">
            {totalVideos.toLocaleString("en-IN")}
          </div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Total Video Clips</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-[#6B4A3A]">
            {totalGb.toFixed(1)} GB
          </div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Total Storage Used</div>
        </div>
      </div>

      {/* Record Raw Data Handover & Storage Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-[#6B4A3A]">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">
              Data Handover &amp; Backup Storage
            </h3>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Record raw photos &amp; videos received from crew members, hard disk backup labels, and Google Drive links.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              className="h-9 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              {p.events.length === 0 ? (
                <option value="ev_1">Day 1</option>
              ) : (
                p.events.map((ev, i) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name || `Day ${i + 1}`}
                  </option>
                ))
              )}
            </select>

            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="h-9 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              <option value="">Select team member</option>
              {s.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.roleLabel})
                </option>
              ))}
              <option value="__custom__">+ Other / Custom (Type Member Name)</option>
            </select>

            <select
              value={tag}
              onChange={(e) => setTag(e.target.value as NonNullable<Handover["tag"]>)}
              className="h-9 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              {Object.entries(TAG_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as Handover["mode"])}
              className="h-9 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              {Object.entries(MODE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {(memberId === "__custom__" || tag === "other") && (
            <div className="flex flex-wrap items-center gap-2.5">
              {memberId === "__custom__" && (
                <input
                  value={customMemberName}
                  onChange={(e) => setCustomMemberName(e.target.value)}
                  placeholder="Type custom team member name..."
                  className="h-9 min-w-[220px] flex-1 rounded-full border border-teal-300 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
                />
              )}
              {tag === "other" && (
                <input
                  value={customTagText}
                  onChange={(e) => setCustomTagText(e.target.value)}
                  placeholder="Type custom data type (e.g. 360 Booth, Live Stream Recording)..."
                  className="h-9 min-w-[220px] flex-1 rounded-full border border-teal-300 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <div className="md:col-span-2">
              <input
                type="number"
                value={photos}
                onChange={(e) => setPhotos(e.target.value)}
                placeholder="Photos count"
                className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="number"
                value={videos}
                onChange={(e) => setVideos(e.target.value)}
                placeholder="Videos count"
                className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="number"
                step="0.1"
                value={sizeGb}
                onChange={(e) => setSizeGb(e.target.value)}
                placeholder="Size (GB)"
                className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
              />
            </div>
            <div className="md:col-span-4">
              <input
                value={mode === "drive" ? driveLink : storedAt}
                onChange={(e) =>
                  mode === "drive" ? setDriveLink(e.target.value) : setStoredAt(e.target.value)
                }
                placeholder={
                  mode === "drive"
                    ? "https://drive.google.com/drive/folders/..."
                    : "Disk / Backup Folder (e.g. WD-Backup-04 / NAS)"
                }
                className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={handleAddHandover}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-sm hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" /> Add Entry
              </button>
            </div>
          </div>
        </div>

        {/* List of Handovers */}
        <div className="mt-5 space-y-3">
          {handovers.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-10 text-center">
              <FolderOpen className="h-7 w-7 text-slate-300" />
              <div className="mt-2 text-[13px] font-bold text-slate-600">
                No raw footage handovers recorded yet
              </div>
              <div className="text-[12px] text-slate-400">
                Add crew SD card / Hard Disk handovers above once the shoot finishes.
              </div>
            </div>
          ) : (
            handovers.map((h) => {
              const mem = s.members.find((m) => m.id === h.memberId);
              const ev = p.events.find((e) => e.id === h.eventId);
              const fileCount = Math.max(h.files?.length || 0, (h.photos || 0) + (h.videos || 0));
              const sessionCount = Math.max(
                1,
                h.uploadSessions?.length ||
                  h.files?.reduce((max, f) => Math.max(max, f.batchNumber || 1), 1) ||
                  1
              );
              const isOpen = openHandoverId === h.id;
              return (
                <div
                  key={h.id}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/40 px-5 py-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-bold text-slate-900">
                          {mem?.name || "Crew Member"}
                        </span>
                        <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B4A3A]">
                          {h.tag ? TAG_LABELS[h.tag] : "Raw Data"}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {ev?.name || "Day 1"} · {MODE_LABELS[h.mode] || h.mode}
                        </span>
                        {sessionCount > 1 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold text-[#1C0D06]">
                            <Layers className="h-3 w-3" /> {sessionCount} Upload Sessions
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[12px] text-slate-500">
                        <span>Photos: <strong className="text-slate-700">{h.photos ?? 0}</strong></span>
                        <span>Videos: <strong className="text-slate-700">{h.videos ?? 0}</strong></span>
                        <span>Size: <strong className="text-slate-700">{h.sizeGb ?? h.declaredGb ?? 0} GB</strong></span>
                        {h.storedAt && (
                          <span>Disk/Location: <strong className="text-[#6B4A3A]">{h.storedAt}</strong></span>
                        )}
                        {h.link && (
                          <a
                            href={h.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#6B4A3A] hover:underline"
                          >
                            Drive Link <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {h.submittedAt && <span>· {dShort(h.submittedAt.slice(0, 10))}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOpenHandoverId(isOpen ? null : h.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-bold transition ${
                          isOpen
                            ? "bg-slate-900 text-white shadow-sm"
                            : "border border-slate-200 bg-white text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isOpen ? "Hide Upload Manager" : `Manage & View Files (${fileCount})`}
                      </button>

                      <Link
                        href={`/handover/${h.id}/gallery`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#E7D6C1] px-3 py-1.5 text-[12px] font-bold text-[#1C0D06] hover:bg-[#E7D6C1]"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Full Gallery
                      </Link>

                      <select
                        value={h.status}
                        onChange={(e) =>
                          s.setHandoverStatus(h.id, e.target.value as HandoverStatus)
                        }
                        className={`rounded-full border px-3.5 py-1.5 text-[12px] font-bold outline-none ${
                          h.status === "approved" || h.status === "verified"
                            ? "border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A]"
                            : h.status === "received"
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}
                      >
                        <option value="pending">Pending</option>
                        <option value="received">Received</option>
                        <option value="verified">Verified</option>
                        <option value="approved">✓ Approved</option>
                      </select>

                      {h.mode === "direct" && !!h.files?.length && (
                        <button
                          type="button"
                          onClick={() => handleBackupDownload(h)}
                          disabled={backingUpId === h.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-1.5 text-[12px] font-bold text-[#6B4A3A] hover:bg-[#E7D6C1] disabled:opacity-60"
                          title="Download all uploaded files as a backup"
                        >
                          {backingUpId === h.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <DownloadCloud className="h-3.5 w-3.5" />
                          )}
                          Backup ({h.files.length})
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => s.remove("handovers", h.id)}
                        className="rounded-full border border-slate-200 bg-white p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        title="Delete handover record"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-200/80 pt-3">
                      <HandoverFileManager
                        handover={h}
                        isAdmin
                        onUpdated={(updated) => s.upsert("handovers", updated)}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

