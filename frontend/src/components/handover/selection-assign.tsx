"use client";
import * as React from "react";
import { Check, ExternalLink, Loader2, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { confirmEditingApi, getFunctionDriveFolderLinksApi, getLowResGalleryDetailApi, type LowResFileDto, type LowResGalleryDto, type TaskFolderKey } from "@/lib/uploads";
import { SelectedOriginalsModal } from "./selected-originals";
import { toast } from "@/components/ui";
import type { Member } from "@/lib/types";

const isFree = (m?: Member) => !!m && (m.external === true || m.accessRole === "freelancer");
const FOLDERS: Record<TaskFolderKey, string> = { photosOriginal: "Original Photos Folder", clientSelected: "Client Selected Originals Folder", videosOriginal: "Original Video Footage Folder" };
/** Video tasks → video footage only; photo / album tasks → the two photo folders. */
const foldersFor = (kind?: string): TaskFolderKey[] => (kind === "video" || kind === "highlight" ? ["videosOriginal"] : ["photosOriginal", "clientSelected"]);
const STATUS: Record<string, string> = {
  upcoming: "Upcoming",
  to_edit: "To edit",
  editing: "Editing",
  ready: "Ready for review",
  changes: "Changes",
  done: "Done",
};

/**
 * Next task: for each deliverable the client's project has (Insta reel, Traditional video, Album …) show who already edits it
 * (In-house / Freelancer). "Confirm to assign" = OK as it is; or pick another editor (In-house / Freelancer list) and assign.
 */
export function SelectionAssign({
  g,
  dark,
  onDone,
}: {
  g: LowResGalleryDto;
  dark?: boolean;
  onDone?: () => void;
}) {
  const s = useStore();
  const project = s.projects.find((p) => p.id === g.projectId);
  const refs = g.editingTasks ?? [];
  const rows = (project?.deliverables ?? []).map((d) => ({
    d,
    task: s.tasks.find((t) => t.projectId === g.projectId && t.deliverableId === d.id),
  }));
  const [pick, setPick] = React.useState<Record<string, string>>({});
  const [incl, setIncl] = React.useState<{ in: boolean; free: boolean }>({ in: true, free: true });
  const [busy, setBusy] = React.useState(false);
  const [opening, setOpening] = React.useState<TaskFolderKey | null>(null);
  const [selView, setSelView] = React.useState<{ gallery: LowResGalleryDto; files: LowResFileDto[] } | null>(null);
  /** Admin check: open the folder — originals in Google Drive, client-selected originals in the Original gallery. */
  const openFolder = async (k: TaskFolderKey) => {
    setOpening(k);
    try {
      if (k === "clientSelected") { setSelView(await getLowResGalleryDetailApi(g.id)); return; }
      const w = window.open("", "_blank"); // opened before the await so the browser does not block it
      const tree = await getFunctionDriveFolderLinksApi(g.projectId, g.functionName || g.eventName || "", g.clientName);
      const url = k === "videosOriginal" ? tree.videosOriginalFolderUrl : tree.photosOriginalFolderUrl;
      if (url && w) w.location.href = url; else { w?.close(); toast("Indha Drive folder innum illa", "info"); }
    } catch (e) { toast(e instanceof Error ? e.message : "Folder open aagala", "bad"); }
    finally { setOpening(null); }
  };
  const [fold, setFold] = React.useState<Record<string, Partial<Record<TaskFolderKey, boolean>>>>({});
  /** Ticked? admin's unsaved choice → else what is saved on the task → else checked by default. */
  const folderOn = (r: { d: { id: string }; task?: { mediaAccess?: Partial<Record<TaskFolderKey, boolean>> } }, k: TaskFolderKey) =>
    fold[r.d.id]?.[k] ?? (r.task?.mediaAccess ? r.task.mediaAccess[k] === true : true);

  const editors = s.members.filter((m) => m.status !== "inactive" && m.type !== "owner" && m.type !== "admin" && m.type !== "staff"); // anyone in the team can be given a task
  const shown = (cur?: string) => {
    const list = editors.filter(
      (m) => m.id === cur || (isFree(m) ? incl.free : incl.in)
    );
    const curM = cur ? s.members.find((m) => m.id === cur) : undefined;
    return curM && !list.some((m) => m.id === curM.id) ? [curM, ...list] : list;
  };
  const editorOf = (r: (typeof rows)[number]) => pick[r.d.id] ?? r.task?.editorId ?? "";
  const confirmed = (r: (typeof rows)[number]) =>
    !!r.task && refs.some((x) => x.taskId === r.task!.id) && !pick[r.d.id] && !fold[r.d.id] && !!r.task.mediaAccess;
  const pending = rows.filter((r) => !confirmed(r));
  const changed = pending.some(
    (r) => (!!pick[r.d.id] && pick[r.d.id] !== r.task?.editorId) || !r.task
  );
  const ready = pending.filter((r) => !!editorOf(r)); // only the deliverables that already have a person are sent; the rest can be done later
  const allHave = ready.length > 0;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const sel =
    "h-9 min-w-0 flex-1 rounded-full border border-[#5C453A] bg-[#140905] px-3.5 text-xs font-semibold text-white outline-none transition hover:border-[#C48A5A] focus:border-[#C48A5A] [&>option]:bg-[#2C180E] [&>option]:text-white";

  const go = async () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        ready
          .map(
            (r) =>
              `${r.d.name} → ${s.members.find((m) => m.id === editorOf(r))?.name ?? "?"} · ${foldersFor(r.d.kind).filter((k) => folderOn(r, k)).map((k) => FOLDERS[k]).join(" + ") || "No folder access"}`
          )
          .join("\n") + "\n\nIndha assign OK-va?"
      )
    )
      return;
    setBusy(true);
    try {
      await confirmEditingApi(
        g.id,
        ready.map((r) => ({
          deliverableId: r.d.id,
          taskId: r.task?.id,
          editorId: editorOf(r) || undefined,
          folders: Object.fromEntries(foldersFor(r.d.kind).map((k) => [k, folderOn(r, k)])),
        }))
      );
      setPick({});
      setFold({});
      await useStore.getState().syncFromBackend?.();
      toast("Task assign confirm aachu ✓", "ok");
      onDone?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Assign aagala", "bad");
    } finally {
      setBusy(false);
    }
  };

  const sub = "text-[#E7D6C1]";
  if (!project) return null;
  if (rows.length === 0)
    return (
      <div className="rounded-2xl border border-dashed border-[#5C453A] bg-[#140905] p-4 text-xs font-medium text-[#E7D6C1]">
        Indha project-la deliverables illa — Project → Deliverables-la add pannunga.
      </div>
    );

  return (
    <div className="space-y-3 text-white" onClick={stop} onKeyDown={stop}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn("text-[11px] font-bold uppercase tracking-wider", sub)}>
          {rows.length} Deliverable{rows.length === 1 ? "" : "s"} · {rows.length - pending.length} Confirmed
        </span>
        <div className="flex items-center gap-1.5">
          {([["in", "In-house"], ["free", "Freelancer"]] as const).map(([k, label]) => (
            <label
              key={k}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition",
                incl[k]
                  ? "border-[#C48A5A] bg-[#6B4A3A] text-white"
                  : "border-[#5C453A] bg-[#140905] text-[#E7D6C1]"
              )}
            >
              <input
                type="checkbox"
                checked={incl[k]}
                onChange={(e) => setIncl((p) => ({ ...p, [k]: e.target.checked }))}
                className="h-3.5 w-3.5 accent-[#C48A5A]"
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {rows.map((r) => {
          const m = s.members.find((x) => x.id === editorOf(r));
          const done = confirmed(r);
          return (
            <div
              key={r.d.id}
              className="rounded-[20px] border border-[#5C453A] bg-[#2C180E] p-3.5 transition hover:border-[#C48A5A]/50"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="truncate text-xs font-bold text-white">
                  {r.d.name}
                </div>
                {done ? (
                  <span className="shrink-0 rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1C0D06]">
                    ✓ Confirmed
                  </span>
                ) : r.task ? (
                  <span className="shrink-0 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-bold text-[#FAF6F0]">
                    {STATUS[r.task.status] ?? r.task.status}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10px] font-bold text-[#E7D6C1]">
                    Task illa
                  </span>
                )}
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <select
                  value={editorOf(r)}
                  onChange={(e) => setPick((p) => ({ ...p, [r.d.id]: e.target.value }))}
                  className={sel}
                >
                  <option value="">
                    {r.task?.editorId ? "Editor maathu…" : "Editor select pannunga"}
                  </option>
                  {shown(editorOf(r)).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} · {isFree(x) ? "Freelancer" : "In-house"}
                    </option>
                  ))}
                </select>
                {m && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold",
                      isFree(m)
                        ? "bg-[#FAF6F0] text-[#1C0D06]"
                        : "bg-[#6B4A3A] text-[#FAF6F0]"
                    )}
                  >
                    {isFree(m) ? "Freelancer" : "In-house"}
                  </span>
                )}
              </div>

              <div className="mt-2.5 space-y-1.5">
                <div className={cn("text-[10px] font-bold uppercase tracking-wider", sub)}>
                  Editor-ku folder access
                </div>
                {foldersFor(r.d.kind).map((k) => (
                  <div key={k} className="flex items-center justify-between gap-2">
                    <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#FAF6F0]">
                      <input
                        type="checkbox"
                        checked={folderOn(r, k)}
                        onChange={(e) =>
                          setFold((p) => ({
                            ...p,
                            [r.d.id]: { ...p[r.d.id], [k]: e.target.checked },
                          }))
                        }
                        className="h-3.5 w-3.5 accent-[#C48A5A]"
                      />
                      {FOLDERS[k]}
                    </label>
                    <button
                      type="button"
                      disabled={opening === k}
                      onClick={() => void openFolder(k)}
                      title={k === "clientSelected" ? "Original gallery-la paaru" : "Google Drive-la open pannu"}
                      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-[#6B4A3A] bg-[#6B4A3A] px-2.5 text-[10px] font-bold text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06] disabled:opacity-50"
                    >
                      {opening === k ? <Loader2 size={10} className="animate-spin" /> : <ExternalLink size={10} />} Open
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {pending.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            disabled={busy || !allHave}
            onClick={() => void go()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] px-6 text-xs font-bold text-white shadow-[0_10px_24px_-6px_rgba(196,138,90,0.5)] transition hover:brightness-110 disabled:opacity-45 sm:w-auto"
          >
            {busy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : changed ? (
              <Send size={13} />
            ) : (
              <Check size={13} />
            )}
            <span>{changed ? "Assign to editing" : "Confirm to assign"}</span>
          </button>
        </div>
      )}
      {selView ? <SelectedOriginalsModal gallery={selView.gallery} files={selView.files} onClose={() => setSelView(null)} /> : null}
    </div>
  );
}
