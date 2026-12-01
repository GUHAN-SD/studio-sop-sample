"use client";
import * as React from "react";
import {
  CheckCircle2,
  MessageSquareWarning,
  Pause,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { getTaskVersion, taskEditedApi } from "@/lib/uploads";
import {
  STATUS_LABEL,
  clearReviewApi,
  deleteCorrectionApi,
  editCorrectionApi,
  fmtTs,
  setCorrectionStatusApi,
} from "@/lib/review";
import { TimestampPlayer } from "@/components/review/timestamp-player";
import { toast } from "@/components/ui";
import { cn } from "@/lib/format";
import type { ProofComment, Task } from "@/lib/types";

const dt = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const TONE = {
  pending: "pastel-pill-peach",
  in_progress: "pastel-pill-sky",
  completed: "pastel-pill-honey",
} as const;

const WAVE_BARS = [
  32, 58, 42, 78, 92, 60, 48, 84, 68, 36, 74, 96, 64, 52, 86, 44, 70, 90, 56,
  38, 76, 88, 62, 46, 80, 54, 40, 64,
];

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Compact full-width scrubbable waveform voice player (never squishes!) */
function CompactVoicePlayer({
  src,
  fallbackSec,
}: {
  src: string;
  fallbackSec?: number;
}) {
  const ref = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [cur, setCur] = React.useState(0);
  const [dur, setDur] = React.useState(fallbackSec ?? 0);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = ref.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const seek = (ratio: number) => {
    const el = ref.current;
    if (!el || !dur) return;
    el.currentTime = Math.max(0, Math.min(dur, ratio * dur));
    setCur(el.currentTime);
  };

  const pct = dur > 0 ? cur / dur : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex w-full items-center gap-2.5 rounded-xl bg-[var(--mint-well)] px-2.5 py-1.5 ring-1 ring-[var(--mint-line)]"
    >
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
            setDur(e.currentTarget.duration);
          }
        }}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime || 0)}
        onEnded={() => {
          setPlaying(false);
          setCur(0);
        }}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6B4A3A] text-[#FAF6F0] transition hover:bg-[#5B3E30]"
      >
        {playing ? (
          <Pause size={12} fill="currentColor" />
        ) : (
          <Play size={12} fill="currentColor" className="translate-x-[1px]" />
        )}
      </button>

      <div
        role="slider"
        aria-label="Audio progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(cur)}
        tabIndex={0}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          seek((e.clientX - rect.left) / Math.max(1, rect.width));
        }}
        className="flex h-6 flex-1 cursor-pointer items-center gap-[2.5px] px-0.5"
      >
        {WAVE_BARS.map((h, i) => {
          const filled = i / WAVE_BARS.length <= pct;
          return (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={cn(
                "flex-1 rounded-full transition-colors duration-150",
                filled ? "bg-[#6B4A3A]" : "bg-[#E7D6C1]"
              )}
            />
          );
        })}
      </div>

      <span className="shrink-0 font-mono text-[10.5px] font-bold text-[var(--mint-muted)] tabular">
        {fmtSec(cur)} / {fmtSec(dur)}
      </span>
    </div>
  );
}

/** What the client submitted: outcome, round, and every correction (frame, clickable timestamp, text / voice, status). */
export function ReviewFeedback({
  task,
  canEdit,
  canManage,
  version,
}: {
  task: Task;
  canEdit?: boolean;
  canManage?: boolean;
  version?: number;
}) {
  const [editing, setEditing] = React.useState<{
    id: string;
    text: string;
  } | null>(null);
  const s = useStore();
  const [play, setPlay] = React.useState<{
    url: string;
    at: number;
    title: string;
  } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const reviews = [...(task.reviews ?? [])]
    .filter((r) => version === undefined || r.version === version)
    .reverse();
  if (!reviews.length) return null;
  const all = s.proofComments.filter((c) => c.taskId === task.id && c.reviewId);

  const jump = async (c: ProofComment) => {
    try {
      let url: string | undefined;
      try {
        const r = await getTaskVersion(task.id, c.version ?? task.version);
        url =
          r.videoUrls?.[Math.max(0, (c.videoNo ?? 1) - 1)] ?? r.videoUrl;
      } catch {
        /* version not on record — fall back to the current files */
      }
      if (!url) {
        const r = await taskEditedApi(task.id);
        url = r.files.filter((f) => f.type === "video")[
          Math.max(0, (c.videoNo ?? 1) - 1)
        ]?.viewUrl;
      }
      if (!url) return toast("That video is not available", "bad");
      setPlay({
        url,
        at: c.timestamp ?? 0,
        title: `Video ${c.videoNo ?? 1} · version ${c.version ?? task.version}`,
      });
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not open the video",
        "bad"
      );
    }
  };

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      await s.syncFromBackend();
      toast(ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update", "bad");
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (
    c: ProofComment,
    st: "pending" | "in_progress" | "completed"
  ) => {
    setBusy(c.id);
    try {
      await setCorrectionStatusApi(task.id, c.id, st);
      await s.syncFromBackend();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update", "bad");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2.5 text-[var(--mint-ink)]">
      {reviews.map((r) => {
        const items = all
          .filter((c) => c.reviewId === r.id)
          .sort(
            (a, b) =>
              (a.videoNo ?? 0) - (b.videoNo ?? 0) ||
              (a.timestamp ?? 0) - (b.timestamp ?? 0)
          );
        const nc = r.outcome === "no_correction";
        return (
          <div
            key={r.id}
            className="overflow-hidden rounded-2xl border border-[var(--mint-line)] bg-[var(--mint-card)]"
          >
            {/* Compact Header Row */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--mint-line)] px-3.5 py-2.5 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold",
                  nc ? "pastel-pill-sky" : "pastel-pill-rose"
                )}
              >
                {nc ? (
                  <CheckCircle2 size={12} />
                ) : (
                  <MessageSquareWarning size={12} />
                )}
                {nc ? "No Correction" : "Correction Required"}
              </span>
              <span className="font-bold text-[var(--mint-ink)]">
                Round {r.round} · v{r.version}
              </span>
              <span className="text-[11px] text-[var(--mint-muted)]">
                · {dt(r.at)}
              </span>
              {canManage && (
                <button
                  type="button"
                  disabled={busy === r.id}
                  onClick={() => {
                    if (
                      confirm(
                        `Delete Round ${r.round} (Version ${r.version}) and all its corrections? This cannot be undone.`
                      )
                    )
                      void run(
                        r.id,
                        () => clearReviewApi(task.id, r.id),
                        `Round ${r.round} deleted`
                      );
                  }}
                  className="ml-auto inline-flex h-7 items-center gap-1 rounded-full border border-[var(--mint-line)] px-2.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
                >
                  <Trash2 size={12} /> Delete round
                </button>
              )}
            </div>

            {!nc && items.length === 0 && (
              <p className="px-3.5 py-3 text-xs text-[var(--mint-muted)]">
                No correction details were saved.
              </p>
            )}

            {items.length > 0 && (
              <div className="divide-y divide-[var(--mint-line)]">
                {items.map((c, idx) => {
                  const st = c.status ?? (c.resolved ? "completed" : "pending");
                  const isAlbum = task.kind === "album";
                  const canJumpVideo = !isAlbum && !!c.videoNo;
                  const timePill = [
                    "pastel-pill-honey",
                    "pastel-pill-lavender",
                    "pastel-pill-sky",
                    "pastel-pill-peach",
                  ][idx % 4];

                  return (
                    <div
                      key={c.id}
                      onClick={(e) => {
                        if (
                          canJumpVideo &&
                          !(e.target as HTMLElement).closest(
                            "button,select,textarea,audio,a,input,[role='slider']"
                          )
                        ) {
                          void jump(c);
                        }
                      }}
                      title={
                        canJumpVideo
                          ? "Click to open video at this frame"
                          : undefined
                      }
                      className={cn(
                        "space-y-2 px-3.5 py-2.5 transition",
                        canJumpVideo &&
                          "cursor-pointer hover:bg-[var(--mint-well)]/50",
                        st === "completed" && "opacity-65"
                      )}
                    >
                      {/* Row 1: Timecode + Frame + Status Control */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {canJumpVideo ? (
                            <button
                              type="button"
                              onClick={() => void jump(c)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold transition hover:opacity-85",
                                timePill
                              )}
                              title="Jump to this moment"
                            >
                              <Play size={10} fill="currentColor" />
                              <span>
                                Video {c.videoNo} · {fmtTs(c.timestamp)}
                              </span>
                            </button>
                          ) : isAlbum && c.videoNo ? (
                            <span className="pastel-pill-honey rounded-full px-2.5 py-0.5 text-[11px] font-extrabold">
                              Sheet {c.videoNo}
                            </span>
                          ) : (
                            <span className="pastel-pill-lavender rounded-full px-2.5 py-0.5 text-[11px] font-extrabold">
                              {isAlbum ? "Album Note" : "General"}
                            </span>
                          )}

                          {!isAlbum && c.frame !== undefined && (
                            <span className="font-mono text-[11px] font-semibold text-[var(--mint-muted)]">
                              Frame {c.frame}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canEdit ? (
                            <select
                              value={st}
                              disabled={busy === c.id}
                              onChange={(e) =>
                                void setStatus(
                                  c,
                                  e.target.value as
                                    | "pending"
                                    | "in_progress"
                                    | "completed"
                                )
                              }
                              className="h-7 rounded-full px-2.5 text-[11px] font-bold outline-none"
                            >
                              {(
                                Object.keys(
                                  STATUS_LABEL
                                ) as (keyof typeof STATUS_LABEL)[]
                              ).map((k) => (
                                <option key={k} value={k}>
                                  {STATUS_LABEL[k]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={cn(
                                "rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold",
                                TONE[st]
                              )}
                            >
                              {STATUS_LABEL[st]}
                            </span>
                          )}

                          {canManage && editing?.id !== c.id && (
                            <>
                              <button
                                type="button"
                                title="Edit"
                                onClick={() =>
                                  setEditing({ id: c.id, text: c.text ?? "" })
                                }
                                className="mint-pill grid h-7 w-7 place-items-center rounded-full text-[var(--mint-muted)] hover:text-[var(--mint-ink)]"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                title="Delete"
                                disabled={busy === c.id}
                                onClick={() => {
                                  if (confirm("Delete this correction?"))
                                    void run(
                                      c.id,
                                      () => deleteCorrectionApi(task.id, c.id),
                                      "Correction deleted"
                                    );
                                }}
                                className="mint-pill grid h-7 w-7 place-items-center rounded-full text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Full-width Waveform Voice Player (Zero Squishing!) */}
                      {c.audio && (
                        <CompactVoicePlayer
                          src={c.audio}
                          fallbackSec={c.voiceSeconds}
                        />
                      )}

                      {/* Optional Text / Edit Box */}
                      {editing?.id === c.id ? (
                        <div className="space-y-1.5">
                          <textarea
                            value={editing.text}
                            onChange={(e) =>
                              setEditing({ id: c.id, text: e.target.value })
                            }
                            className="min-h-[60px] w-full rounded-xl p-2.5 text-xs outline-none"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void run(
                                  c.id,
                                  async () => {
                                    await editCorrectionApi(
                                      task.id,
                                      c.id,
                                      editing.text
                                    );
                                    setEditing(null);
                                  },
                                  "Correction updated"
                                )
                              }
                              className="rounded-full bg-[#6B4A3A] px-3 py-1 text-[11px] font-bold text-[#FAF6F0]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="mint-pill rounded-full px-3 py-1 text-[11px] font-bold text-[var(--mint-ink)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : c.text ? (
                        <p className="text-xs font-medium leading-snug text-[var(--mint-ink)]">
                          {c.text}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {play && (
        <TimestampPlayer
          url={play.url}
          at={play.at}
          title={play.title}
          onClose={() => setPlay(null)}
        />
      )}
    </div>
  );
}
