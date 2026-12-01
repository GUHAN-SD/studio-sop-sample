"use client";
import * as React from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { toast } from "@/components/ui";

/** One correction's content: a typed message OR a recorded voice message (max 90 s). */
export function CorrectionForm({
  onSave,
  onCancel,
  stamp,
}: {
  onSave: (c: {
    text?: string;
    audio?: string;
    voiceSeconds?: number;
  }) => void;
  onCancel: () => void;
  stamp?: React.ReactNode;
}) {
  const [text, setText] = React.useState("");
  const [audio, setAudio] = React.useState<string>();
  const [secs, setSecs] = React.useState(0);
  const [rec, setRec] = React.useState(false);
  const mr = React.useRef<MediaRecorder | null>(null);
  const timer = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    if (mr.current?.state === "recording") mr.current.stop();
    setRec(false);
  };
  React.useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      if (mr.current?.state === "recording") mr.current.stop();
    },
    []
  );
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      let n = 0;
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const fr = new FileReader();
        fr.onload = () => {
          const d = String(fr.result);
          if (d.length > 2_400_000)
            return toast(
              "Voice message is too long — keep it under a minute",
              "bad"
            );
          setAudio(d);
          setSecs(n);
        };
        fr.readAsDataURL(
          new Blob(chunks, { type: r.mimeType || "audio/webm" })
        );
      };
      r.start();
      mr.current = r;
      setRec(true);
      setAudio(undefined);
      timer.current = setInterval(() => {
        n += 1;
        setSecs(n);
        if (n >= 90) stop();
      }, 1000);
    } catch {
      toast("Allow the microphone to record a voice message", "bad");
    }
  };
  const ok = !!(text.trim() || audio);
  return (
    <div className="space-y-3 rounded-2xl border border-[#E7D6C1] bg-white p-4 text-[#1C0D06] shadow-xs">
      {stamp && (
        <div className="inline-flex items-center rounded-full bg-[#1C0D06] px-3 py-1 font-mono text-xs font-extrabold text-[#FAF6F0]">
          {stamp}
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type what should change here…"
        className="min-h-[84px] w-full rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A] focus:bg-white"
      />
      <div className="flex flex-wrap items-center gap-2">
        {!rec ? (
          <button
            type="button"
            onClick={() => void start()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-xs font-extrabold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
          >
            <Mic size={14} className="text-[#C48A5A]" />{" "}
            {audio ? "Record Again" : "Record Voice Note"}
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C0D06] px-3.5 text-xs font-extrabold text-[#FAF6F0]"
          >
            <Square size={13} className="text-[#C48A5A]" /> Stop · {secs}s
          </button>
        )}
        {audio && !rec && (
          <>
            <audio src={audio} controls className="h-9 max-w-[220px]" />
            <button
              type="button"
              onClick={() => {
                setAudio(undefined);
                setSecs(0);
              }}
              className="grid h-8 w-8 place-items-center rounded-full text-[#6E5340] hover:bg-[#1C0D06] hover:text-[#FAF6F0]"
              aria-label="Remove voice"
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-9 rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-4 text-xs font-bold text-[#1C0D06]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!ok || rec}
          onClick={() =>
            onSave({
              text: text.trim() || undefined,
              audio,
              voiceSeconds: audio ? secs : undefined,
            })
          }
          className="h-9 rounded-full bg-[#6B4A3A] px-4.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#5B3E30] disabled:opacity-45"
        >
          Save Correction
        </button>
      </div>
    </div>
  );
}
