import { apiFetch } from "@/lib/api";

/** 3725.5 → "01:02:05.500" (HH:MM:SS.mmm — the timestamp is the navigation key for every correction). */
export function fmtTs(sec?: number): string {
  const s = Math.max(0, sec ?? 0);
  const ms = Math.round((s % 1) * 1000);
  const t = Math.floor(s) + (ms === 1000 ? 1 : 0);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}.${p(ms === 1000 ? 0 : ms, 3)}`;
}

export interface CorrectionDraft { id: string; videoNo: number; timestamp?: number; frame?: number; text?: string; audio?: string; voiceSeconds?: number }
export const submitReviewApi = (token: string, outcome: "no_correction" | "correction_required", corrections: CorrectionDraft[]) =>
  apiFetch<{ ok: boolean; reviewId: string }>(`/public/review/${token}/submit`, { method: "POST", body: JSON.stringify({ outcome, corrections: corrections.map(({ id: _id, ...k }) => k) }) });
export const setCorrectionStatusApi = (taskId: string, cid: string, status: "pending" | "in_progress" | "completed") =>
  apiFetch(`/tasks/${taskId}/corrections/${cid}/status`, { method: "PUT", body: JSON.stringify({ status }) });
export const editCorrectionApi = (taskId: string, cid: string, text: string) => apiFetch(`/tasks/${taskId}/corrections/${cid}`, { method: "PUT", body: JSON.stringify({ text }) });
export const deleteCorrectionApi = (taskId: string, cid: string) => apiFetch(`/tasks/${taskId}/corrections/${cid}`, { method: "DELETE" });
export const clearReviewApi = (taskId: string, rid: string) => apiFetch(`/tasks/${taskId}/reviews/${rid}`, { method: "DELETE" });
export const STATUS_LABEL = { pending: "Pending", in_progress: "In Progress", completed: "Completed" } as const;
