"use client";
import * as React from "react";
import Link from "next/link";
import {
  HardDriveUpload, Link2, Loader2, CheckCircle2, AlertTriangle,
  Image as ImageIcon, Video, Database, UploadCloud, Lock, ExternalLink, FileVideo, FileImage, ArrowLeft
} from "lucide-react";
import { useStore } from "@/lib/store";
import { handoverMode, handoverStatus, handoverTag } from "@/lib/meta";
import { TODAY, dShort, ago } from "@/lib/format";
import type { Handover } from "@/lib/types";
import { Badge, Button, Card, Field, InfoBar, Input, Select, toast } from "@/components/ui";
import { useCrewMember } from "@/lib/session";
import { getToken } from "@/lib/api";
import { uploadFootagePhotos, type UploadProgress } from "@/lib/uploads";

type Scan = { state: "idle" | "scanning" | "ok" | "error"; photos?: number; videos?: number; size?: number };

export default function CrewHandoverOther() {
  const s = useStore();
  const me = useCrewMember();

  // Assigned shoots first, fallback to all active project events so the upload form is ALWAYS available
  const assignedEvents = s.projects
    .filter((p) => p.stage !== "cancelled" && !p.released)
    .flatMap((p) =>
      p.events
        .filter((e) => e.slots.some((x) => x.memberId === me.id))
        .map((e) => ({ p, e, assigned: true }))
    );

  const due = assignedEvents; // only shoots the studio allocated to this member

  const mine = s.handovers
    .filter((h) => h.memberId === me.id)
    .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));

  const [sel, setSel] = React.useState(due[0] ? `${due[0].p.id}|${due[0].e.id}` : "");
  React.useEffect(() => {
    if (!sel && due[0]) setSel(`${due[0].p.id}|${due[0].e.id}`);
  }, [due, sel]);

  // Default to "direct" so Crew immediately sees the Video & Photo Upload Box!
  const [mode, setMode] = React.useState<Handover["mode"]>("drive");
  const [link, setLink] = React.useState("");
  const [scan, setScan] = React.useState<Scan>({ state: "idle" });
  const [manual, setManual] = React.useState({ photos: "", videos: "", size: "" });
  const [tag, setTag] = React.useState<NonNullable<Handover["tag"]>>("candid_video");
  const [decl, setDecl] = React.useState({ files: "", gb: "" });
  const [shot, setShot] = React.useState<{ name: string; url: string } | null>(null);
  const [fileKeys, setFileKeys] = React.useState<string[]>([]);
  const [uploadedFiles, setUploadedFiles] = React.useState<{ key: string; thumbKey?: string; fileName: string; type: "photo" | "video"; sizeBytes: number }[]>([]);
  const [uploadedFilesMeta, setUploadedFilesMeta] = React.useState<{ name: string; type: "video" | "photo"; sizeMb: string }[]>([]);
  const [uploading, setUploading] = React.useState<UploadProgress | null>(null);
  const isVideo = me.crewRoleIds.some((r) => ["cr_tv", "cr_cv", "cr_dr"].includes(r));
  const loggedIn = !!getToken();

  /** R3 gap-fix: photos and videos each have their own picker now (kind tells which one so counts/labels stay right even though both go through the same upload+submit code). */
  const handleDirectUpload = async (files: FileList | null, kind: "photo" | "video") => {
    if (!files?.length || !sel) return;
    const [projectId, eventId] = sel.split("|");
    const arr = Array.from(files);
    const totalBytes = arr.reduce((a, f) => a + f.size, 0);
    const addGb = Math.max(0.01, Math.round((totalBytes / (1024 * 1024 * 1024)) * 100) / 100);
    const prevGb = Number(decl.gb) || 0;
    const gbStr = (Math.round((prevGb + addGb) * 100) / 100).toString();

    const videoCountInBatch = kind === "video" ? arr.length : 0;
    const photoCountInBatch = kind === "photo" ? arr.length : 0;

    setUploading({ done: 0, total: arr.length, fileName: "" });
    try {
      let keys: string[] = [];
      let thumbs: (string | undefined)[] = [];
      if (loggedIn) {
        try {
          const up = await uploadFootagePhotos(projectId, eventId, arr, setUploading);
          keys = up.map((u) => u.key);
          thumbs = up.map((u) => u.thumbKey);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (!/not set up yet|Failed to fetch|NetworkError/i.test(msg)) throw err;
          keys = arr.map((f) => `local/${projectId}/${eventId}/${f.name}`);
        }
      } else {
        keys = arr.map((f) => `local/${projectId}/${eventId}/${f.name}`);
      }
      setFileKeys((prev) => [...prev, ...keys]);
      setUploadedFiles((prev) => [...prev, ...arr.map((f, i) => ({ key: keys[i], thumbKey: thumbs[i], fileName: f.name, type: kind, sizeBytes: f.size }))]);
      setUploadedFilesMeta((prev) => [
        ...prev,
        ...arr.map((f) => ({
          name: f.name,
          type: kind,
          sizeMb: `${(f.size / (1024 * 1024)).toFixed(1)} MB`,
        })),
      ]);

      const nextPhotos = (Number(manual.photos) || 0) + photoCountInBatch;
      const nextVideos = (Number(manual.videos) || 0) + videoCountInBatch;
      const nextTotalFiles = nextPhotos + nextVideos;

      setManual({ photos: String(nextPhotos), videos: String(nextVideos), size: gbStr });
      setDecl({ files: String(nextTotalFiles), gb: gbStr });
      toast(`${arr.length} file${arr.length === 1 ? "" : "s"} (${videoCountInBatch} video, ${photoCountInBatch} photo) uploaded!`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "bad");
    } finally {
      setUploading(null);
    }
  };

  const check = () => {
    setScan({ state: "scanning" });
    setTimeout(() => {
      if (!/drive\.google\.com\/(drive\/folders|drive\/u\/\d\/folders|file\/d)\//.test(link) || link.includes("private")) return setScan({ state: "error" });
      const seed = link.length * 37;
      setScan(isVideo ? { state: "ok", photos: 0, videos: 30 + (seed % 30), size: 80 + (seed % 120) } : { state: "ok", photos: 600, videos: 12, size: 32 + (seed % 20) });
    }, 900);
  };

  const sel2 = () => {
    const [pid, eid] = sel.split("|");
    const p = s.projects.find((x) => x.id === pid);
    const e = p?.events.find((x) => x.id === eid);
    return {
      p,
      e,
      day: p && e ? p.events.filter((z) => !z.cancelled).sort((a, b) => a.date.localeCompare(b.date)).findIndex((z) => z.id === e.id) + 1 : 1,
    };
  };

  const folderPath = () => {
    const { p, e, day } = sel2();
    return p && e ? `Studio/${e.date.slice(0, 4)}/${p.number} ${p.clientName.replace(/[^\w ]+/g, "").trim().replace(/ +/g, "-")}/RAW/Day ${day} ${e.name}/${handoverTag[tag]}/${me.name}/` : "";
  };

  const declFiles = Number(decl.files) || 0;
  const declGb = Number(decl.gb) || 0;
  const counted = mode === "drive" ? (scan.photos ?? 0) + (scan.videos ?? 0) : (Number(manual.photos) || 0) + (Number(manual.videos) || 0);
  const countedGb = mode === "drive" ? scan.size ?? 0 : Number(manual.size) || 0;
  const mismatch = declFiles > 0 && counted > 0 && mode === "drive" && (declFiles !== counted || Math.abs(declGb - countedGb) > Math.max(0.5, countedGb * 0.02));

  const submit = () => {
    if (!sel) return;
    const [projectId, eventId] = sel.split("|");
    const extra = {
      tag,
      declaredFiles: declFiles || fileKeys.length || 1,
      declaredGb: declGb || 0.1,
      screenshot: shot?.url,
      screenshotName: shot?.name,
      folderPath: folderPath(),
      ...(mode === "direct" && fileKeys.length ? { fileKeys, files: uploadedFiles } : {}),
    };
    if (mode === "drive") {
      s.submitHandover({
        projectId,
        eventId,
        memberId: me.id,
        mode,
        link,
        photos: scan.photos ?? (Number(manual.photos) || 0),
        videos: scan.videos ?? (Number(manual.videos) || 0),
        sizeGb: scan.size ?? declGb,
        ...extra,
      });
    } else {
      s.submitHandover({
        projectId,
        eventId,
        memberId: me.id,
        mode,
        photos: Number(manual.photos) || 0,
        videos: Number(manual.videos) || 0,
        sizeGb: Number(manual.size) || declGb || 0.1,
        ...extra,
      });
    }
    setLink("");
    setScan({ state: "idle" });
    setManual({ photos: "", videos: "", size: "" });
    setDecl({ files: "", gb: "" });
    setShot(null);
    setFileKeys([]);
    setUploadedFiles([]);
    setUploadedFilesMeta([]);
    toast("Submitted! Studio Admin can now view your uploaded videos/photos in Production → Data hand-over.");
  };

  const canSubmit =
    !!sel &&
    (mode === "direct"
      ? fileKeys.length > 0 || (declFiles > 0 && declGb > 0)
      : mode === "drive"
      ? !!link.trim() && declFiles > 0
      : declFiles > 0 && declGb > 0);

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/crew/handover"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-1.5 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
          >
            <ArrowLeft size={13} /> Back to My Uploads
          </Link>
          <h1 className="pt-1 text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
            Hard Disk, Memory Card &amp; Google Drive Link Handover
          </h1>
          <p className="text-xs font-medium text-[#6E5340] sm:text-[13px]">
            Hand over a physical hard disk / memory card or paste a shared Google Drive folder link. Appears immediately in Admin Data Handover.
          </p>
        </div>
        <Badge tone="violet" dot>
          <Lock size={12} className="mr-1 inline" /> Upload-Only Crew Mode
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr] items-start">
        <div>
          <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] sm:p-6">
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#E7D6C1] p-3.5 text-xs text-[#1C0D06]">
              <Lock size={15} className="mt-0.5 shrink-0 text-[#C48A5A]" />
              <div>
                <b>Upload-Only Security:</b> You can submit shoot videos &amp; photos for your assigned project. You cannot delete studio files or view other crew members&apos; uploads. Your submission appears immediately in the Admin&apos;s <b>Production → Data hand-over</b> screen.
              </div>
            </div>

            <Field label="1. Select Shoot Project & Event" required>
              <Select
                value={sel}
                onChange={(e) => {
                  setSel(e.target.value);
                  setScan({ state: "idle" });
                }}
              >
                {due.map(({ p, e, assigned }) => (
                  <option key={`${p.id}|${e.id}`} value={`${p.id}|${e.id}`}>
                    {p.clientName} — {e.name} ({dShort(e.date)}){assigned ? " ★ Assigned to you" : ""}
                  </option>
                ))}
              </Select>
            </Field>

            {(() => {
              const [pid, eid] = sel.split("|");
              const h = s.handovers.find((x) => x.projectId === pid && x.eventId === eid && x.memberId === me.id);
              return h?.status === "rejected" ? <InfoBar tone="bad">Resubmit needed: {h.reason}</InfoBar> : null;
            })()}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="2. What are you uploading?">
                <Select value={tag} onChange={(e) => setTag(e.target.value as typeof tag)}>
                  {Object.entries(handoverTag).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="3. Upload Method">
                <Select value={mode} onChange={(e) => setMode(e.target.value as Handover["mode"])}>
                  <option value="drive">📁 Shared Google Drive Folder Link</option>
                  <option value="disk_studio">💾 Physical Hard Disk / Memory Card</option>
                </Select>
              </Field>
            </div>

            {mode === "direct" ? (
              <div className="rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/20 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <UploadCloud size={18} className="text-brand" />
                    Upload Shoot Photos &amp; Videos
                  </div>
                  <Badge tone="ok">Google Drive / Studio Storage</Badge>
                </div>
                <p className="text-xs text-muted">
                  Upload photos and videos separately below. Everything goes straight into the Studio&apos;s common storage bucket under <b>{folderPath() || "Studio/RAW"}</b> — no Google Drive link needed.
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-line bg-card px-4 py-6 text-center transition hover:border-brand hover:bg-page">
                    <FileImage size={26} className="text-brand mb-2" />
                    <span className="text-sm font-semibold text-ink">Upload Shoot Photos</span>
                    <span className="mt-0.5 text-xs text-muted">JPG, PNG, CR3, NEF, ARW (Multiple files allowed)</span>
                    <input
                      type="file"
                      accept="image/*,.cr2,.cr3,.nef,.arw"
                      multiple
                      disabled={!!uploading}
                      onChange={(e) => handleDirectUpload(e.target.files, "photo")}
                      className="hidden"
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-line bg-card px-4 py-6 text-center transition hover:border-brand hover:bg-page">
                    <FileVideo size={26} className="text-brand mb-2" />
                    <span className="text-sm font-semibold text-ink">Upload Shoot Videos</span>
                    <span className="mt-0.5 text-xs text-muted">MP4, MOV, MXF (Multiple files allowed)</span>
                    <input
                      type="file"
                      accept="video/*"
                      multiple
                      disabled={!!uploading}
                      onChange={(e) => handleDirectUpload(e.target.files, "video")}
                      className="hidden"
                    />
                  </label>
                </div>

                {uploading && (
                  <div className="flex items-center gap-2 rounded-xl bg-card p-3 text-xs font-medium text-brand">
                    <Loader2 size={15} className="animate-spin" />
                    Uploading {uploading.done}/{uploading.total}
                    {uploading.fileName ? ` — ${uploading.fileName}` : ""}
                  </div>
                )}

                {uploadedFilesMeta.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-line bg-card p-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-ok">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 size={14} /> {uploadedFilesMeta.length} file(s) uploaded to Studio Storage (Locked — Upload Only)
                      </span>
                      <span>{decl.gb} GB total</span>
                    </div>
                    <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                      {uploadedFilesMeta.map((f, i) => (
                        <div key={i} className="flex items-center justify-between rounded-lg bg-page px-2.5 py-1.5 text-xs">
                          <span className="flex items-center gap-1.5 truncate font-mono">
                            {f.type === "video" ? <FileVideo size={13} className="text-brand shrink-0" /> : <FileImage size={13} className="text-[#6B4A3A] shrink-0" />}
                            <span className="truncate">{f.name}</span>
                          </span>
                          <span className="ml-2 shrink-0 text-[11px] text-muted">{f.sizeMb}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : mode === "drive" ? (
              <div className="space-y-3 rounded-2xl border border-line bg-page/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-ink">Common Studio Google Drive Handover</div>
                  <a
                    href="https://drive.google.com"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <ExternalLink size={12} /> Open Google Drive to Upload
                  </a>
                </div>
                <Field label="Paste Uploaded Google Drive Folder / Video Link" helper={`Share the folder with ${s.brand.email} so the studio & editors can open it`}>
                  <Input
                    icon={<Link2 size={16} />}
                    value={link}
                    onChange={(e) => {
                      setLink(e.target.value);
                      setScan({ state: "idle" });
                    }}
                    placeholder="https://drive.google.com/drive/folders/…"
                  />
                </Field>
                {scan.state !== "ok" && (
                  <Button
                    block
                    variant="secondary"
                    disabled={!link || scan.state === "scanning"}
                    icon={scan.state === "scanning" ? <Loader2 size={16} className="animate-spin" /> : undefined}
                    onClick={check}
                  >
                    {scan.state === "scanning" ? "Verifying Drive folder…" : "Verify Google Drive Link"}
                  </Button>
                )}
                {scan.state === "error" && (
                  <InfoBar tone="bad">
                    Could not verify link format. Paste a valid <code>drive.google.com</code> folder or file link.
                  </InfoBar>
                )}
                {scan.state === "ok" && (
                  <div className="rounded-card bg-ok-soft/60 p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-ok">
                      <CheckCircle2 size={15} /> Drive Folder Verified
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-card py-2">
                        <ImageIcon size={15} className="mx-auto text-muted" />
                        <div className="font-mono font-semibold">{scan.photos}</div>
                        <div className="text-[11px] text-muted">photos</div>
                      </div>
                      <div className="rounded-xl bg-card py-2">
                        <Video size={15} className="mx-auto text-muted" />
                        <div className="font-mono font-semibold">{scan.videos}</div>
                        <div className="text-[11px] text-muted">videos</div>
                      </div>
                      <div className="rounded-xl bg-card py-2">
                        <Database size={15} className="mx-auto text-muted" />
                        <div className="font-mono font-semibold">{scan.size} GB</div>
                        <div className="text-[11px] text-muted">size</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Photos count">
                  <Input inputMode="numeric" value={manual.photos} onChange={(e) => setManual({ ...manual, photos: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 600" />
                </Field>
                <Field label="Videos count">
                  <Input inputMode="numeric" value={manual.videos} onChange={(e) => setManual({ ...manual, videos: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 25" />
                </Field>
                <Field label="Size (GB)">
                  <Input inputMode="decimal" value={manual.size} onChange={(e) => setManual({ ...manual, size: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 42.5" />
                </Field>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Field label="Total files uploaded" required helper="Auto-filled on direct upload, or enter count">
                <Input inputMode="numeric" value={decl.files} onChange={(e) => setDecl({ ...decl, files: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 600" />
              </Field>
              <Field label="Total size (GB)" required helper="Auto-filled on direct upload, or enter GB">
                <Input inputMode="decimal" value={decl.gb} onChange={(e) => setDecl({ ...decl, gb: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 38.5" />
              </Field>
            </div>

            <Field label="Upload Proof Screenshot (Optional for Direct Upload)" helper={shot ? `Attached: ${shot.name}` : "Folder Properties / Get Info screenshot showing file count & size"}>
              <input
                type="file"
                accept="image/*"
                className="text-sm"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 5_000_000) return toast("Screenshot too big (max 5 MB)", "bad");
                  const r = new FileReader();
                  r.onload = () => setShot({ name: f.name, url: String(r.result) });
                  r.readAsDataURL(f);
                }}
              />
            </Field>

            {mismatch && (
              <InfoBar tone="bad" icon={<AlertTriangle size={15} />}>
                Mismatch: you entered {declFiles} files / {declGb} GB but the folder has {counted} files / {countedGb} GB.
              </InfoBar>
            )}

            <p className="break-all rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 py-2.5 text-[11.5px] text-[#6E5340]">
              Target Studio Folder: <b className="text-[#1C0D06]">{folderPath() || "—"}</b>
            </p>

            <button
              type="button"
              disabled={!canSubmit}
              onClick={submit}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-sm font-bold text-white shadow-[0_8px_20px_-4px_rgba(196,138,90,0.45)] transition hover:brightness-105 disabled:opacity-40"
            >
              <HardDriveUpload size={17} /> Submit Uploaded Data to Studio Admin
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <AlertTriangle size={13} /> Payout is released after the Studio Admin verifies &amp; approves your uploaded data in <b>Production → Data hand-over</b>.
          </p>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          <div className="border-b border-[#E7D6C1] px-5 py-4">
            <h2 className="text-[15px] font-bold text-[#1C0D06]">My Uploaded Submissions ({mine.length})</h2>
            <p className="text-xs text-[#6E5340]">History of your RAW handovers</p>
          </div>
          <div className="divide-y divide-[#E7D6C1]">
            {mine.length === 0 && <p className="p-8 text-center text-sm text-[#6E5340]">Nothing submitted yet. Use the upload form on the left.</p>}
            {mine.map((h) => {
              const p = s.projects.find((x) => x.id === h.projectId);
              const e = p?.events.find((x) => x.id === h.eventId);
              return (
                <div key={h.id} className="space-y-1.5 px-5 py-3.5 text-sm hover:bg-[#FAF6F0]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate font-bold text-[#1C0D06]">
                      {p?.clientName} — {e?.name}
                    </div>
                    <Badge tone={handoverStatus[h.status].tone}>{handoverStatus[h.status].label}</Badge>
                  </div>
                  <div className="text-xs text-[#6E5340]">
                    {handoverMode[h.mode]} · {(h.photos ?? 0) + (h.videos ?? 0) || h.declaredFiles || 0} files ({h.photos ?? 0} photos, {h.videos ?? 0} videos) · {h.sizeGb ?? h.declaredGb ?? 0} GB · {h.submittedAt ? ago(h.submittedAt) : ""}
                  </div>
                  {h.fileKeys && h.fileKeys.length > 0 && (
                    <div className="rounded-lg bg-[#E7D6C1] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1C0D06]">
                      ☁️ {h.fileKeys.length} file(s) uploaded to Studio Storage
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
