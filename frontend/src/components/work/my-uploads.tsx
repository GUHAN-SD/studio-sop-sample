"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Check,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderUp,
  ImagePlus,
  Send,
  Upload,
  User,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useCrewMember, useEditor } from "@/lib/session";
import { TaskClientSelectionModal } from "@/components/work/task-client-selection-modal";
import { Badge, Progress, toast } from "@/components/ui";
import { cn, daysBetween, dShort } from "@/lib/format";
import {
  uploadTaskPdf,
  uploadTaskUnitPhoto,
  uploadTaskVideo,
} from "@/lib/uploads";
import { UploadHistory } from "@/components/handover/editing-review";
import type { Task } from "@/lib/types";
import {
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

const KIND: Record<string, string> = {
  album: "Album",
  video: "Video",
  highlight: "Highlight video",
  photo: "Edited photos",
  retouch: "Retouched photos",
};
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
};

/** My Uploads: one detailed card per assigned deliverable — client, event, shoot date, deadline, what the deliverable is — with the upload right there. */
export function MyEditedUploads() {
  const s = useStore();
  const editorMe = useEditor();
  const crewMe = useCrewMember();
  const pathname = usePathname();
  const isCrewPortal = pathname?.startsWith("/crew");
  const me = isCrewPortal ? crewMe : editorMe;
  const taskBase = isCrewPortal ? "/crew/tasks" : "/work/tasks";
  const [openSelectionTaskId, setOpenSelectionTaskId] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [pct, setPct] = React.useState<Record<string, number>>({});
  const [note, setNote] = React.useState<Record<string, string>>({});
  const today = todayIso();
  const mine = s.tasks.filter(
    (t) => t.editorId === me.id && (t.status !== "upcoming" || !!t.mediaAccess)
  );
  const hasFile = (t: Task) =>
    !!(
      t.pdfKey ||
      t.videoKey ||
      (t.unitKeys ?? []).some(Boolean) ||
      t.outputLink
    );
  const todo = mine
    .filter(
      (t) => t.status !== "done" && !(t.status === "ready" && !!t.sentToClientAt)
    )
    .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const finished = mine.filter((t) => !todo.includes(t));

  const start = (t: Task) => {
    if (t.status === "upcoming" || t.status === "to_edit")
      s.setTaskStatus(t.id, "editing");
  };
  const upload = async (t: Task, file: File | undefined) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf")
      return toast("Choose a PDF file", "bad");
    start(t);
    setPct((p) => ({ ...p, [t.id]: 0 }));
    try {
      await uploadTaskPdf(t.id, file, (v) =>
        setPct((p) => ({ ...p, [t.id]: v }))
      );
      await s.syncFromBackend();
      toast("Album PDF uploaded");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "bad");
    } finally {
      setPct((p) => {
        const n = { ...p };
        delete n[t.id];
        return n;
      });
    }
  };
  const uploadVideos = async (t: Task, list: FileList | null) => {
    const files = Array.from(list ?? [])
      .filter(
        (f) =>
          f.type.startsWith("video/") ||
          /\.(mp4|mov|mkv|avi|webm|m4v|mxf)$/i.test(f.name)
      )
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return toast("No video files found", "bad");
    start(t);
    let part = (t.videoKey ? 1 : 0) + (t.videoKeys?.length ?? 0);
    let ok = 0;
    try {
      for (const [i, f] of files.entries()) {
        setNote((n) => ({
          ...n,
          [t.id]: `Uploading video ${i + 1} / ${files.length} · ${f.name}`,
        }));
        setPct((p) => ({ ...p, [t.id]: (i / files.length) * 100 }));
        await uploadTaskVideo(
          t.id,
          f,
          (v) =>
            setPct((p) => ({
              ...p,
              [t.id]: ((i + v / 100) / files.length) * 100,
            })),
          ++part
        );
        ok++;
      }
      toast(`${ok} video${ok === 1 ? "" : "s"} uploaded`);
    } catch (e) {
      toast(
        `${ok} uploaded, then failed: ${
          e instanceof Error ? e.message : "Upload failed"
        }`,
        "bad"
      );
    } finally {
      await s.syncFromBackend();
      setPct((p) => {
        const n = { ...p };
        delete n[t.id];
        return n;
      });
      setNote((n) => {
        const m = { ...n };
        delete m[t.id];
        return m;
      });
    }
  };
  const IMG = /\.(jpe?g|png|webp|heic|tiff?|gif)$/i;
  const uploadPhotos = async (t: Task, list: FileList | null) => {
    const files = Array.from(list ?? [])
      .filter((f) => f.type.startsWith("image/") || IMG.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return toast("No image files found", "bad");
    start(t);
    let next = (t.unitKeys ?? []).filter(Boolean).length;
    let ok = 0;
    try {
      for (const [i, f] of files.entries()) {
        setNote((n) => ({
          ...n,
          [t.id]: `Uploading ${i + 1} / ${files.length} · ${f.name}`,
        }));
        setPct((p) => ({ ...p, [t.id]: (i / files.length) * 100 }));
        await uploadTaskUnitPhoto(t.id, ++next, f, (v) =>
          setPct((p) => ({
            ...p,
            [t.id]: ((i + v / 100) / files.length) * 100,
          }))
        );
        ok++;
      }
      toast(`${ok} photo${ok === 1 ? "" : "s"} uploaded`);
    } catch (e) {
      toast(
        `${ok} uploaded, then failed: ${
          e instanceof Error ? e.message : "Upload failed"
        }`,
        "bad"
      );
    } finally {
      await s.syncFromBackend();
      setPct((p) => {
        const n = { ...p };
        delete n[t.id];
        return n;
      });
      setNote((n) => {
        const m = { ...n };
        delete m[t.id];
        return m;
      });
    }
  };
  const ready = (t: Task) => {
    if (!hasFile(t)) return toast("Upload the edited file first", "bad");
    start(t);
    const e = s.setTaskStatus(t.id, "ready");
    if (e) toast(e, "bad");
    else
      toast(
        "Submitted — it is now in the studio's Editing Videos & Client Corrections"
      );
  };

  const card = (t: Task, open: boolean) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    const ev =
      p?.events.find((e) => e.id === t.eventId) ??
      p?.events.find((e) => !e.cancelled);
    const d = p?.deliverables.find((x) => x.id === t.deliverableId);
    const tpl = t.albumTemplateId
      ? s.albumTemplates.find((a) => a.id === t.albumTemplateId)
      : undefined;
    const album = t.kind === "album",
      vid = t.kind === "video" || t.kind === "highlight";
    const left = t.due ? daysBetween(today, t.due) : undefined;
    const busy = pct[t.id] !== undefined;
    const locked = !open;
    const nPhotos = (t.unitKeys ?? []).filter(Boolean).length;
    const fileName = album
      ? t.pdfKey
        ? "Album PDF uploaded"
        : undefined
      : vid
      ? t.videoKey
        ? `${1 + (t.videoKeys?.length ?? 0)} edited video${
            t.videoKeys?.length ? "s" : ""
          } uploaded`
        : undefined
      : nPhotos
      ? `${nPhotos} photo${nPhotos === 1 ? "" : "s"} uploaded`
      : undefined;

    const Row = ({
      icon,
      label,
      value,
    }: {
      icon: React.ReactNode;
      label: string;
      value: React.ReactNode;
    }) => (
      <div className="flex items-start gap-2 text-xs">
        <span className="mt-0.5 text-[#6E5340]">{icon}</span>
        <span className="w-22 shrink-0 text-[#6E5340]">{label}</span>
        <span className="min-w-0 flex-1 font-semibold text-[#1C0D06]">
          {value}
        </span>
      </div>
    );

    const dropBtnCls =
      "flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#E7D6C1] bg-[#FAF6F0] px-3 py-3 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1]";

    return (
      <div
        key={t.id}
        className="space-y-3.5 rounded-[24px] border border-[#E7D6C1] bg-white p-5 text-[#1C0D06] shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#E7D6C1] text-[#C48A5A]">
            {album ? <FileText size={20} /> : <Film size={20} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15.5px] font-bold text-[#1C0D06]">
              {t.title}
            </div>
            <div className="text-xs font-medium text-[#6E5340]">
              {KIND[t.kind] ?? t.kind}
              {d
                ? ` · ${d.units} ${d.unitLabel.toLowerCase()}${
                    d.units === 1 ? "" : "s"
                  }`
                : t.unitsTotal
                ? ` · ${t.unitsTotal} ${t.unitLabel.toLowerCase()}${
                    t.unitsTotal === 1 ? "" : "s"
                  }`
                : ""}
            </div>
          </div>
          {open && left !== undefined && (
            <Badge tone={left < 0 ? "bad" : left <= 1 ? "warn" : "violet"}>
              {left < 0
                ? `${-left}d overdue`
                : left === 0
                ? "Due today"
                : `${left}d left`}
            </Badge>
          )}
          {!open && (
            <Badge tone="ok">
              {t.status === "done" ? "Approved" : "With client"}
            </Badge>
          )}
        </div>

        <div className="space-y-1.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3.5">
          <Row
            icon={<User size={13} />}
            label="Client"
            value={p?.clientName ?? "—"}
          />
          <Row
            icon={<CalendarDays size={13} />}
            label="Event"
            value={ev?.name ?? "—"}
          />
          <Row
            icon={<CalendarDays size={13} />}
            label="Event date"
            value={ev ? dShort(ev.date) : "—"}
          />
          <Row
            icon={<Send size={13} />}
            label="Deliver by"
            value={t.due ? dShort(t.due) : "No date set"}
          />
          <Row
            icon={<FileText size={13} />}
            label="Deliverable"
            value={`${d?.name ?? t.title}${
              tpl ? ` · Template: ${tpl.name}` : ""
            }`}
          />
        </div>

        {open && (
          <div className="space-y-2.5">
            {fileName && (
              <div className="flex items-center gap-2 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-2 text-xs font-bold text-[#6B4A3A]">
                <Check size={14} strokeWidth={3} />
                {fileName}
              </div>
            )}

            {busy ? (
              <div className="space-y-1">
                <Progress value={(pct[t.id] ?? 0) / 100} />
                <p className="text-xs text-[#6E5340]">
                  {note[t.id] ?? "Uploading…"} · {Math.round(pct[t.id] ?? 0)}% —
                  keep this page open
                </p>
              </div>
            ) : album ? (
              <label
                className={cn(dropBtnCls, locked && "pointer-events-none opacity-60")}
              >
                <Upload size={15} />
                {t.pdfKey ? "Replace album PDF" : "Upload album PDF"}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    void upload(t, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            ) : vid ? (
              <div
                className={cn(
                  "grid grid-cols-2 gap-2",
                  locked && "pointer-events-none opacity-60"
                )}
              >
                <label className={dropBtnCls}>
                  <Film size={15} />
                  {t.videoKey ? "Add more videos" : "Upload video(s)"}
                  <input
                    type="file"
                    accept="video/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void uploadVideos(t, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className={dropBtnCls}>
                  <FolderUp size={15} />
                  Upload folder
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    {...({
                      webkitdirectory: "",
                      directory: "",
                    } as Record<string, string>)}
                    onChange={(e) => {
                      void uploadVideos(t, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            ) : (
              <div
                className={cn(
                  "grid grid-cols-2 gap-2",
                  locked && "pointer-events-none opacity-60"
                )}
              >
                <label className={dropBtnCls}>
                  <ImagePlus size={15} />
                  Upload photos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void uploadPhotos(t, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className={dropBtnCls}>
                  <FolderUp size={15} />
                  Upload folder
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    {...({
                      webkitdirectory: "",
                      directory: "",
                    } as Record<string, string>)}
                    onChange={(e) => {
                      void uploadPhotos(t, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}

            {!hasFile(t) && !busy && (
              <p className="text-center text-xs text-[#6E5340]">
                Upload the edited file — the Submit button appears right after.
              </p>
            )}

            <UploadHistory task={t} />

            <div className="flex flex-wrap gap-2">
              {(album || t.kind === "photo" || t.kind === "retouch") && (
                <button
                  type="button"
                  onClick={() => setOpenSelectionTaskId(t.id)}
                  className={CLOUDBOARD_BTN_SECONDARY}
                >
                  <Eye size={14} />
                  <span>Open Client Selection</span>
                </button>
              )}
              {hasFile(t) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => ready(t)}
                  className={cn(
                    CLOUDBOARD_BTN_PRIMARY,
                    "flex-1 justify-center"
                  )}
                >
                  <Send size={14} />
                  <span>Submit to studio</span>
                </button>
              )}
              <Link href={`${taskBase}/${t.id}`} className={CLOUDBOARD_BTN_SECONDARY}>
                <ExternalLink size={14} />
                <span>Open Task</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-xs font-medium text-[#6E5340] sm:text-sm">
        Upload your edited videos, album PDFs and photos (files or a whole
        folder) here. Saved in Drive as “Client - Event - Deliverable”.
      </p>

      <div className="space-y-3">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
          To upload ({todo.length})
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          {todo.length ? (
            todo.map((t) => card(t, true))
          ) : (
            <div className="rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] p-8 text-center text-sm text-[#6E5340] md:col-span-2">
              Nothing waiting. New tasks appear here when the studio assigns you
              a deliverable.
            </div>
          )}
        </div>
      </div>

      {finished.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
            Sent / approved ({finished.length})
          </h2>
          <div className="grid gap-5 md:grid-cols-2">
            {finished.map((t) => card(t, false))}
          </div>
        </div>
      )}

      {openSelectionTaskId && (
        <TaskClientSelectionModal
          taskId={openSelectionTaskId}
          memberId={me.id}
          onClose={() => setOpenSelectionTaskId(null)}
        />
      )}
    </div>
  );
}
