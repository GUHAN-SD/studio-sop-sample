"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Check, CheckCircle2, Mic, Play, Pause, MessageSquarePlus, Lock, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { customerStage } from "@/lib/customer";
import { cn, ago } from "@/lib/format";
import { Badge, Button, Card, Confirm, InfoBar, Textarea, toast } from "@/components/ui";
import { ProofImage, VoiceRecorder, useBlurOnHide } from "@/components/proof";
import { Dictate } from "@/components/dictate";
import { roundsUsed } from "@/lib/post";
import type { Project, Task } from "@/lib/types";

const DURATION = 272; // demo video length (4:32)
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Ch 12 client review: every sheet one by one (album) or time-stamped (video), typed / voice / speak-to-type comments, per-sheet and full approval. Used by the portal and by the WhatsApp review link. */
export function ProofViewer({ task, p, backHref, backLabel, compact }: { task: Task; p: Project; backHref?: string; backLabel?: string; compact?: boolean }) {
  const s = useStore();
  const t = s.tasks.find((x) => x.id === task.id) ?? task;
  const [unit, setUnit] = React.useState(1);
  const [pin, setPin] = React.useState<{ x: number; y: number } | null>(null);
  const [text, setText] = React.useState("");
  const [voice, setVoice] = React.useState<number | null>(null);
  const [audio, setAudio] = React.useState<string | null>(null);
  const [all, setAll] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [realDuration, setRealDuration] = React.useState<number | null>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hidden = useBlurOnHide();
  const duration = realDuration ?? DURATION;
  React.useEffect(() => {
    if (!playing || t.videoKey) return; // real <video> drives its own time via onTimeUpdate
    const id = setInterval(() => setTime((x) => Math.min(duration, x + 1)), 1000);
    return () => clearInterval(id);
  }, [playing, t.videoKey, duration]);
  React.useEffect(() => { if (!t.videoKey && time >= duration) setPlaying(false); }, [time, t.videoKey, duration]);
  React.useEffect(() => { setPin(null); setText(""); setVoice(null); setAudio(null); }, [unit]);

  const isVideo = t.kind === "video" || t.kind === "highlight";
  const comments = s.proofComments.filter((c) => c.taskId === t.id);
  const unitComments = comments.filter((c) => c.unit === unit);
  const openHere = unitComments.filter((c) => !c.resolved);
  const approvedHere = t.approvedUnits.includes(unit);
  const locked = t.status === "done";
  const changesMode = t.status === "changes";
  const watermark = `${p.clientName} · ${s.brand.name}`;

  const save = () => {
    if (!text.trim() && !voice) return;
    s.addComment({ taskId: t.id, unit, x: isVideo ? undefined : pin?.x, y: isVideo ? undefined : pin?.y, timestamp: isVideo ? Math.round(time) : undefined, text: text.trim() || "Voice note", voiceSeconds: voice ?? undefined, audio: audio ?? undefined, transcript: text.trim() || undefined });
    setPin(null); setText(""); setVoice(null); setAudio(null);
    toast("Comment sent to the studio");
  };

  return (
    <div onContextMenu={(e) => e.preventDefault()}>
      {backHref && <Link href={backHref} className="mb-2 inline-block text-[13px] text-muted">← {backLabel ?? "Back"}</Link>}
      <div className="mb-3 flex items-start justify-between gap-2">
        <div><h1 className="text-xl font-semibold leading-tight">{t.title}</h1><p className="text-sm text-muted">Version {t.version} (latest) · {t.approvedUnits.length}/{t.unitsTotal} {t.unitLabel.toLowerCase()}s approved{roundsUsed(t) > 0 ? ` · correction round ${roundsUsed(t)}` : ""}</p></div>
        <Badge tone={customerStage[t.status].tone}>{customerStage[t.status].label}</Badge>
      </div>
      {changesMode && <div className="mb-3"><InfoBar tone="warn">The studio is working on your changes. You can still view and add comments.</InfoBar></div>}

      {isVideo ? (
        <Card className="overflow-hidden">
          <div className={cn("relative transition", hidden && "blur-xl")}>
            {t.videoKey ? (
              <video ref={videoRef} src={t.videoKey} className="w-full" style={{ aspectRatio: "16/9" }} controls={false}
                onTimeUpdate={(e) => setTime(Math.floor((e.target as HTMLVideoElement).currentTime))}
                onLoadedMetadata={(e) => setRealDuration(Math.floor((e.target as HTMLVideoElement).duration) || DURATION)}
                onContextMenu={(e) => e.preventDefault()} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
            ) : (
              <ProofImage seed={t.id.length * 11 + Math.floor(time / 20)} label={`${t.unitLabel} ${unit} · ${mmss(time)}`} watermark={watermark} aspect="16/9" />
            )}
            <button onClick={() => (t.videoKey ? (playing ? videoRef.current?.pause() : videoRef.current?.play()) : setPlaying((x) => !x))} className="absolute inset-0 flex items-center justify-center" aria-label={playing ? "Pause" : "Play"}>
              {!playing && <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50 text-white"><Play size={28} fill="currentColor" /></span>}
            </button>
            {comments.filter((c) => c.unit === unit && c.timestamp !== undefined).map((c) => <span key={c.id} className="absolute bottom-1 h-3 w-1 rounded bg-bad" style={{ left: `${(c.timestamp! / duration) * 100}%` }} title={c.text} />)}
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <button onClick={() => (t.videoKey ? (playing ? videoRef.current?.pause() : videoRef.current?.play()) : setPlaying((x) => !x))} aria-label="Play/pause" className="text-ink">{playing ? <Pause size={18} /> : <Play size={18} />}</button>
            <input type="range" min={0} max={duration} value={time} onChange={(e) => { const v = Number(e.target.value); setTime(v); if (t.videoKey && videoRef.current) videoRef.current.currentTime = v; }} className="flex-1 accent-[rgb(var(--brand))]" aria-label="Seek" />
            <span className="font-mono text-xs text-muted">{mmss(time)} / {mmss(duration)}</span>
          </div>
          {t.unitsTotal > 1 && <div className="flex gap-1.5 border-t border-line px-4 py-2">{Array.from({ length: t.unitsTotal }, (_, i) => i + 1).map((u) => <button key={u} onClick={() => { setUnit(u); setTime(0); }} className={cn("rounded-lg px-3 py-1 text-xs font-medium", unit === u ? "bg-ink text-white" : "bg-field")}>{t.unitLabel} {u}</button>)}</div>}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className={cn("relative cursor-crosshair transition", hidden && "blur-xl")}
            onClick={(e) => { if (locked) return; const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); setPin({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}>
            <ProofImage seed={t.id.length * 7 + unit} label={`${t.unitLabel} ${unit} of ${t.unitsTotal}`} watermark={watermark} aspect={t.kind === "album" ? "2/1" : "3/2"} src={t.unitKeys?.[unit - 1]} />
            {unitComments.map((c, i) => c.x !== undefined && (
              <span key={c.id} title={c.text} className={cn("absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-pop", c.resolved ? "bg-ok" : "bg-bad")} style={{ left: `${c.x}%`, top: `${c.y}%` }}>{i + 1}</span>
            ))}
            {pin && <span className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 animate-pulse items-center justify-center rounded-full border-2 border-white bg-brand text-white shadow-pop" style={{ left: `${pin.x}%`, top: `${pin.y}%` }}><MessageSquarePlus size={13} /></span>}
            {approvedHere && <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-ok px-2.5 py-1 text-xs font-semibold text-white"><Check size={12} strokeWidth={3} />Approved</span>}
          </div>
          <div className="flex items-center justify-between px-3 py-2.5">
            <Button size="sm" variant="ghost" icon={<ChevronLeft size={16} />} disabled={unit === 1} onClick={() => setUnit(unit - 1)}>Prev</Button>
            <span className="text-sm font-semibold">{t.unitLabel} {unit} / {t.unitsTotal}</span>
            <Button size="sm" variant="ghost" disabled={unit === t.unitsTotal} onClick={() => setUnit(unit + 1)}>Next<ChevronRight size={16} /></Button>
          </div>
          <div className="scrollbar-thin flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2.5">
            {Array.from({ length: t.unitsTotal }, (_, i) => i + 1).map((u) => {
              const ok = t.approvedUnits.includes(u), c = comments.some((x) => x.unit === u && !x.resolved);
              return <button key={u} onClick={() => setUnit(u)} className={cn("relative flex h-9 min-w-9 items-center justify-center rounded-lg text-xs font-semibold", u === unit ? "bg-ink text-white" : ok ? "bg-ok-soft text-ok" : "bg-field text-muted")}>{u}{c && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-bad" />}</button>;
            })}
          </div>
        </Card>
      )}

      {!locked && t.status === "ready" && !!t.sentToClientAt && (t.roundLimitReached ?? (roundsUsed(t) + 1 > (s.business.freeRounds ?? 2) && !t.extraRoundAllowed)) && (
        <InfoBar tone="warn">The free correction rounds are used. To ask for more changes, please contact the studio.</InfoBar>
      )}
      {!locked && !(t.status === "ready" && !!t.sentToClientAt && (t.roundLimitReached ?? (roundsUsed(t) + 1 > (s.business.freeRounds ?? 2) && !t.extraRoundAllowed))) && (
        <Card className="mt-3 p-4">
          <div className="mb-2 text-sm font-semibold">{isVideo ? `Comment at ${mmss(time)}` : pin ? "Comment on the pinned spot" : "Tap the photo to pin a spot, or comment on the whole " + t.unitLabel.toLowerCase()}</div>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={isVideo ? "e.g. Remove this clip" : "e.g. Please change this photo"} className="min-h-[64px]" />
          {voice && !text.trim() && <p className="mt-1 text-[11px] text-muted">Tip: use “Speak to type” too, so the editor also gets your words as text.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <VoiceRecorder key={unit + ":" + unitComments.length} onDone={setVoice} onAudio={setAudio} /><Dictate onText={(x) => setText((v) => (v ? v + " " : "") + x)} />
            {pin && <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setPin(null)}>Clear pin</Button>}
            <Button size="sm" className="ml-auto" disabled={!text.trim() && !voice} onClick={save}>Send comment</Button>
          </div>
        </Card>
      )}

      {unitComments.length > 0 && (
        <div className="mt-3 space-y-2">
          {unitComments.map((c, i) => (
            <Card key={c.id} className="flex items-start gap-3 p-3 text-sm">
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white", c.resolved ? "bg-ok" : "bg-bad")}>{i + 1}</span>
              <div className="flex-1">{c.voiceSeconds && <div className="mb-0.5 flex items-center gap-1 text-xs text-brand"><Mic size={12} />Voice note 0:{String(c.voiceSeconds).padStart(2, "0")}</div>}{c.audio && <audio controls src={c.audio} className="mb-1 h-8 w-full" />}<p>{c.text}</p><p className="mt-0.5 text-xs text-muted">{c.timestamp !== undefined ? `at ${mmss(c.timestamp)} · ` : ""}{ago(c.createdAt)}</p></div>
              {c.resolved ? <Badge tone="ok">Fixed</Badge> : <Badge tone="warn">With studio</Badge>}
            </Card>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {!locked && !approvedHere && t.status === "ready" && !!t.sentToClientAt && <Button size="lg" variant="soft" icon={<Check size={17} />} disabled={openHere.length > 0} onClick={() => { s.approveUnit(t.id, unit); toast(`${t.unitLabel} ${unit} approved`); if (unit < t.unitsTotal) setUnit(unit + 1); }}>{openHere.length ? "Comments pending on this " + t.unitLabel.toLowerCase() : `Approve ${t.unitLabel.toLowerCase()} ${unit}`}</Button>}
        {!compact && !locked && t.status === "ready" && !!t.sentToClientAt && <Button size="lg" icon={<CheckCircle2 size={17} />} onClick={() => setAll(true)}>Approve all {t.unitsTotal} {t.unitLabel.toLowerCase()}s</Button>}
        {locked && <InfoBar tone="ok">You approved this. Thank you! Final files are released after full payment.</InfoBar>}
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted"><Lock size={12} />Watermarked preview · downloads disabled until final delivery</p>
      <Confirm open={all} onClose={() => setAll(false)} title={`Approve the full ${t.title.toLowerCase()}?`} confirmLabel="Approve all"
        text={comments.some((c) => !c.resolved) ? "You still have open comments. Approving tells the studio everything is final." : "This confirms the final version. The studio will prepare delivery."}
        onConfirm={() => { s.approveTask(t.id); toast("Approved — thank you!"); }} />
    </div>
  );
}
