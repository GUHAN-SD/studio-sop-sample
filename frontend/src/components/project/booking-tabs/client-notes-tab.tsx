"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { uid, nowIso, dShort } from "@/lib/format";
import type { ClientNote, Project } from "@/lib/types";
import {
  MessageSquare,
  FileText,
  Flag,
  Check,
  Pencil,
  Trash2,
  Plus,
  Sparkles,
} from "lucide-react";

const REQUEST_CATEGORIES = [
  "Other",
  "Venue & Access",
  "Must-Have Shots",
  "Family & VIP Priority",
  "Photo & Video Style",
  "Music & Reel Reference",
  "Album & Frame Preference",
  "Ritual & Muhurtham Timing",
];

const NOTE_CATEGORIES = [
  "Other",
  "Venue & Access",
  "Logistics & Parking",
  "Equipment & Lighting",
  "Crew Briefing",
  "Editor Briefing",
  "Billing & Client Warning",
];

const STUDIO_REQUEST_PRESETS = [
  "Shoot grandmother & VIP family blessings first",
  "No direct flash during temple / pheras rituals",
  "Bride & Groom couple portraits 45 mins before reception",
  "Deliver 1 Instagram Reel within 48 hours of wedding",
  "Candid family reactions during Muhurtham & Varmala",
];

const STUDIO_NOTE_PRESETS = [
  "Venue gate closes at 11 PM — wrap equipment by 10:30 PM",
  "Bride's side prefers natural warm tones & discreet candids",
  "Confirm dual SD card backup with Crew Head before leaving venue",
  "Check stage lighting color temperature with decorator at call time",
];

function timeAgoLabel(iso: string) {
  if (!iso) return "just now";
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return dShort(iso.slice(0, 10));
}

export function ClientNotesTab({ project: p }: { project: Project }) {
  const s = useStore();
  const notes = p.clientNotes ?? [];

  // Client Request Form State
  const [reqText, setReqText] = useState("");
  const [reqCategory, setReqCategory] = useState("Other");
  const [reqScope, setReqScope] = useState("Whole event");
  const [reqImportant, setReqImportant] = useState(false);
  const [reqPdf, setReqPdf] = useState(true);

  // Internal Note Form State
  const [noteText, setNoteText] = useState("");
  const [noteCategory, setNoteCategory] = useState("Other");
  const [noteScope, setNoteScope] = useState("Whole event");
  const [noteImportant, setNoteImportant] = useState(false);
  const [notePdf, setNotePdf] = useState(true);

  // Inline Edit State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const scopeOptions = [
    "Whole event",
    ...p.events.map((ev, i) => ev.name || `Day ${i + 1}`),
    "Post Production / Editing",
  ];

  const requests = notes.filter((n) => n.kind === "request");
  const internalNotes = notes.filter((n) => n.kind === "note");

  const openRequestsCount = requests.filter((r) => !r.covered).length;
  const importantCount = notes.filter((n) => n.important).length;
  const coveredCount = requests.filter((r) => r.covered).length;
  const internalNotesCount = internalNotes.length;

  const addClientNote = (kind: "request" | "note") => {
    const text = (kind === "request" ? reqText : noteText).trim();
    if (!text) return;

    const item: ClientNote = {
      id: uid("cn"),
      kind,
      text,
      category: kind === "request" ? reqCategory : noteCategory,
      scope: kind === "request" ? reqScope : noteScope,
      important: kind === "request" ? reqImportant : noteImportant,
      includeInPdf: kind === "request" ? reqPdf : notePdf,
      covered: false,
      createdAt: nowIso(),
    };

    s.patchProject(p.id, (proj) => {
      if (!proj.clientNotes) proj.clientNotes = [];
      proj.clientNotes.unshift(item);
    });

    if (kind === "request") {
      setReqText("");
      setReqImportant(false);
    } else {
      setNoteText("");
      setNoteImportant(false);
    }
  };

  const toggleCovered = (id: string) => {
    s.patchProject(p.id, (proj) => {
      const target = proj.clientNotes?.find((x) => x.id === id);
      if (target) {
        target.covered = !target.covered;
        target.updatedAt = nowIso();
      }
    });
  };

  const deleteNote = (id: string) => {
    s.patchProject(p.id, (proj) => {
      proj.clientNotes = (proj.clientNotes ?? []).filter((x) => x.id !== id);
    });
  };

  const saveEdit = (id: string) => {
    if (!editDraft.trim()) return;
    s.patchProject(p.id, (proj) => {
      const target = proj.clientNotes?.find((x) => x.id === id);
      if (target) {
        target.text = editDraft.trim();
        target.updatedAt = nowIso();
      }
    });
    setEditingId(null);
    setEditDraft("");
  };

  return (
    <div className="space-y-6">
      {/* Top 4 KPI Cards matching Screenshot 1 */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">{openRequestsCount}</div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Open requests</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">{importantCount}</div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Important</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-[#6B4A3A]">{coveredCount}</div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Covered</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div className="text-[20px] font-extrabold text-slate-900">{internalNotesCount}</div>
          <div className="mt-0.5 text-[12px] font-medium text-slate-500">Internal notes</div>
        </div>
      </div>

      {/* Two Column Layout: Client requests (Left) & Internal notes (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* LEFT COLUMN: Client requests */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E7D6C1]/90 text-[#6B4A3A]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-slate-900">Client requests</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {requests.length}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] text-slate-400">
                Things the client asked for - each can be ticked off once it&apos;s covered.
              </p>
            </div>
          </div>

          {/* Request Input Box */}
          <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
            <textarea
              rows={3}
              value={reqText}
              onChange={(e) => setReqText(e.target.value)}
              placeholder="e.g. No flash during the pheras. Shoot the grandmother's blessing first."
              className="w-full resize-y rounded-2xl border border-slate-200/90 bg-white p-3.5 text-[13px] text-slate-800 outline-none transition focus:border-teal-500"
            />

            {/* Studio CRM Quick Templates */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B4A3A] mr-1">
                <Sparkles className="h-3 w-3" /> Quick add:
              </span>
              {STUDIO_REQUEST_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReqText((prev) => (prev ? `${prev}. ${preset}` : preset))}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={reqCategory}
                onChange={(e) => setReqCategory(e.target.value)}
                className="w-full rounded-full border border-slate-200/90 bg-white px-4 py-2 text-[13px] text-slate-700 outline-none focus:border-teal-500"
              >
                {REQUEST_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={reqScope}
                onChange={(e) => setReqScope(e.target.value)}
                className="w-full rounded-full border border-slate-200/90 bg-white px-4 py-2 text-[13px] text-slate-700 outline-none focus:border-teal-500"
              >
                {scopeOptions.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={reqImportant}
                    onChange={(e) => setReqImportant(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-600"
                  />
                  <Flag className="h-3.5 w-3.5 text-rose-500" />
                  <span>Important</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={reqPdf}
                    onChange={(e) => setReqPdf(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-600"
                  />
                  <span>Include in PDF</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => addClientNote("request")}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" /> Add request
              </button>
            </div>
          </div>

          {/* Requests List */}
          <div className="mt-4 space-y-3">
            {requests.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-10 text-center">
                <MessageSquare className="h-6 w-6 text-slate-300" />
                <div className="mt-2 text-[13px] font-semibold text-slate-500">
                  No client requests yet
                </div>
                <div className="text-[11.5px] text-slate-400">
                  Add must-have shots, ritual instructions, or song preferences above.
                </div>
              </div>
            ) : (
              requests.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs transition ${
                    item.covered
                      ? "border-l-4 border-slate-200/90 border-l-emerald-500"
                      : item.important
                      ? "border-l-4 border-slate-200/90 border-l-rose-500"
                      : "border-slate-200/90"
                  }`}
                >
                  <div className="flex items-start gap-3 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleCovered(item.id)}
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                        item.covered
                          ? "border-emerald-500 bg-[#C48A5A] text-white"
                          : "border-slate-300 bg-white text-transparent hover:border-emerald-400"
                      }`}
                      title={item.covered ? "Mark as open" : "Mark as covered"}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </button>

                    <div className="flex-1">
                      {editingId === item.id ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            className="w-full rounded-xl border border-teal-300 p-2 text-[13px] text-slate-800 outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => saveEdit(item.id)}
                              className="rounded-lg bg-[#6B4A3A] px-3 py-1 text-[11.5px] font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg border border-slate-200 px-3 py-1 text-[11.5px] text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`text-[13.5px] font-medium ${
                            item.covered ? "line-through text-slate-400" : "text-slate-800"
                          }`}
                        >
                          {item.text}
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                          {item.category}
                        </span>
                        {item.scope && item.scope !== "Whole event" && (
                          <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-semibold text-[#6B4A3A]">
                            {item.scope}
                          </span>
                        )}
                        {item.important && (
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-600">
                            🚩 Important
                          </span>
                        )}
                        {item.includeInPdf && (
                          <span className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-600">
                            In Brief PDF
                          </span>
                        )}
                        <span className="text-slate-400">{timeAgoLabel(item.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditDraft(item.text);
                      }}
                      className=" flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                      title="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNote(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Internal notes */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-slate-900">Internal notes</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {internalNotes.length}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] text-slate-400">
                For your team only - logistics, warnings, preferences. Never shown to the client.
              </p>
            </div>
          </div>

          {/* Internal Note Input Box */}
          <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="e.g. Venue gate closes at 11pm. Bride's side prefers discreet candids."
              className="w-full resize-y rounded-2xl border border-slate-200/90 bg-white p-3.5 text-[13px] text-slate-800 outline-none transition focus:border-teal-500"
            />

            {/* Studio CRM Quick Team Note Templates */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B4A3A] mr-1">
                <Sparkles className="h-3 w-3" /> Quick add:
              </span>
              {STUDIO_NOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNoteText((prev) => (prev ? `${prev}. ${preset}` : preset))}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value)}
                className="w-full rounded-full border border-slate-200/90 bg-white px-4 py-2 text-[13px] text-slate-700 outline-none focus:border-teal-500"
              >
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={noteScope}
                onChange={(e) => setNoteScope(e.target.value)}
                className="w-full rounded-full border border-slate-200/90 bg-white px-4 py-2 text-[13px] text-slate-700 outline-none focus:border-teal-500"
              >
                {scopeOptions.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={noteImportant}
                    onChange={(e) => setNoteImportant(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-600"
                  />
                  <Flag className="h-3.5 w-3.5 text-rose-500" />
                  <span>Important</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={notePdf}
                    onChange={(e) => setNotePdf(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-600"
                  />
                  <span>Include in PDF</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => addClientNote("note")}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" /> Add note
              </button>
            </div>
          </div>

          {/* Internal Notes List */}
          <div className="mt-4 space-y-3">
            {internalNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-slate-50/40 py-12 text-center">
                <FileText className="h-7 w-7 text-slate-300" />
                <div className="mt-2.5 text-[13px] font-bold text-slate-600">
                  No internal notes yet
                </div>
                <div className="text-[12px] text-slate-400">
                  Add the first one above.
                </div>
              </div>
            ) : (
              internalNotes.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs ${
                    item.important
                      ? "border-l-4 border-slate-200/90 border-l-amber-500"
                      : "border-slate-200/90"
                  }`}
                >
                  <div className="flex-1">
                    {editingId === item.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full rounded-xl border border-teal-300 p-2 text-[13px] text-slate-800 outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            className="rounded-lg bg-[#6B4A3A] px-3 py-1 text-[11.5px] font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-200 px-3 py-1 text-[11.5px] text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[13.5px] font-medium text-slate-800">{item.text}</div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                        {item.category}
                      </span>
                      {item.scope && item.scope !== "Whole event" && (
                        <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 font-semibold text-[#6B4A3A]">
                          {item.scope}
                        </span>
                      )}
                      {item.important && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-700">
                          🚩 Important
                        </span>
                      )}
                      {item.includeInPdf && (
                        <span className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-600">
                          In Crew Brief PDF
                        </span>
                      )}
                      <span className="text-slate-400">{timeAgoLabel(item.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditDraft(item.text);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                      title="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNote(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

