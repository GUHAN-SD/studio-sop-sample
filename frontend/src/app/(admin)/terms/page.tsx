"use client";
// Terms & Conditions: Add new terms, edit existing terms, and delete terms with live persistence
import * as React from "react";
import {
  FileText,
  RotateCcw,
  Copy,
  Check,
  ShieldCheck,
  CreditCard,
  Clock,
  Sparkles,
  AlertCircle,
  Plus,
  Pencil,
  Trash2,
  Layers,
} from "lucide-react";
import { uid } from "@/lib/format";
import {
  CloudboardProjectHeader,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/project-management-nav";
import { SettingsNav } from "@/components/layout/settings-nav";
import {
  Button,
  Confirm,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  toast,
} from "@/components/ui";

export interface TermItem {
  id: string;
  title: string;
  subtitle?: string;
  category:
    | "booking"
    | "payment"
    | "deliverables"
    | "cancellation"
    | "copyright"
    | "custom";
  content: string;
}

const DEFAULT_TERMS: TermItem[] = [
  {
    id: "term_booking",
    title: "1. Booking & Advance Payment Policy",
    subtitle: "Terms for locking the shoot dates and deposit conditions",
    category: "booking",
    content: `1. 30% advance payment is required to confirm and lock the shoot date on our calendar.\n2. Date blocking is on a first-come, first-served basis upon advance receipt.\n3. The advance token is non-refundable as other enquiries for the same date will be declined.`,
  },
  {
    id: "term_payment",
    title: "2. Payment Milestones & Deadlines",
    subtitle:
      "Schedule for advance, event day payments, and final delivery clearance",
    category: "payment",
    content: `1. 30% advance on booking confirmation.\n2. 50% on or before the first event shoot day.\n3. 20% balance payment before final album printing and high-resolution video delivery.\n4. Deliverables will not be handed over if outstanding balance is pending.`,
  },
  {
    id: "term_deliverables",
    title: "3. Deliverables, Turnaround Time & Revisions",
    subtitle:
      "Delivery duration for photos, highlight video, traditional video, and album",
    category: "deliverables",
    content: `1. Teaser / Highlight Video will be delivered within 15–20 days from the shoot completion.\n2. Edited photos (high resolution color graded) will be shared via online gallery within 25 days.\n3. Traditional Full Video delivery within 45 days.\n4. Printed Storybook Albums delivered within 30 days after client's photo selection and layout approval.\n5. Maximum 2 rounds of minor revisions permitted for highlight video and album layouts.`,
  },
  {
    id: "term_cancellation",
    title: "4. Cancellation & Postponement Policy",
    subtitle:
      "Rules governing client cancellation, rescheduling windows, and adjustments",
    category: "cancellation",
    content: `1. Postponement of dates must be notified at least 30 days in advance, subject to studio crew availability.\n2. In case of client cancellation, advance amount cannot be refunded.\n3. If event is rescheduled within 6 months, paid advance can be adjusted towards the new date (subject to availability).`,
  },
  {
    id: "term_copyright",
    title: "5. Copyright, Social Media & RAW Data Rights",
    subtitle: "Studio portfolio usage rights and unedited RAW footage policy",
    category: "copyright",
    content: `1. The studio reserves the right to use selected photographs and video clips for portfolio, studio website, social media (Instagram, YouTube), and award entries unless agreed in writing otherwise.\n2. Raw unedited footage and RAW images are studio proprietary archives and are not shared unless specifically included in the package.`,
  },
];

const CATEGORY_MAP: Record<
  string,
  { label: string; icon: React.ComponentType<{ size?: number }>; color: string }
> = {
  booking: {
    label: "Booking",
    icon: CreditCard,
    color: "text-[#C48A5A] bg-[#E7D6C1] border-[#E7D6C1]",
  },
  payment: {
    label: "Payment",
    icon: Clock,
    color: "text-amber-700 bg-amber-50 border-amber-200",
  },
  deliverables: {
    label: "Deliverables",
    icon: ShieldCheck,
    color: "text-[#6B4A3A] bg-[#FAF6F0] border-[#E7D6C1]",
  },
  cancellation: {
    label: "Cancellation",
    icon: AlertCircle,
    color: "text-[#1C0D06] bg-[#E7D6C1] border-[#E7D6C1]",
  },
  copyright: {
    label: "Copyright",
    icon: FileText,
    color: "text-rose-600 bg-rose-50 border-rose-200",
  },
  custom: {
    label: "General",
    icon: Sparkles,
    color: "text-[#C48A5A] bg-[#E7D6C1] border-[#E7D6C1]",
  },
};

export default function TermsPage() {
  const [terms, setTerms] = React.useState<TermItem[]>(() => {
    try {
      const stored = localStorage.getItem("ccm_studio_terms_v2");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_TERMS;
  });

  const [copied, setCopied] = React.useState(false);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingTerm, setEditingTerm] = React.useState<TermItem | null>(null);
  const [fTitle, setFTitle] = React.useState("");
  const [fSubtitle, setFSubtitle] = React.useState("");
  const [fCategory, setFCategory] =
    React.useState<TermItem["category"]>("custom");
  const [fContent, setFContent] = React.useState("");

  // Delete modal state
  const [delTerm, setDelTerm] = React.useState<TermItem | null>(null);

  const saveTerms = (newTerms: TermItem[]) => {
    setTerms(newTerms);
    try {
      localStorage.setItem("ccm_studio_terms_v2", JSON.stringify(newTerms));
    } catch {}
  };

  const openNewTermModal = () => {
    setEditingTerm(null);
    setFTitle(`${terms.length + 1}. `);
    setFSubtitle("");
    setFCategory("custom");
    setFContent("");
    setModalOpen(true);
  };

  const openEditModal = (item: TermItem) => {
    setEditingTerm(item);
    setFTitle(item.title);
    setFSubtitle(item.subtitle ?? "");
    setFCategory(item.category);
    setFContent(item.content);
    setModalOpen(true);
  };

  const handleSaveModal = () => {
    if (!fTitle.trim()) {
      toast("Please enter a title for this term", "bad");
      return;
    }
    if (!fContent.trim()) {
      toast("Please enter the clause content", "bad");
      return;
    }

    if (editingTerm) {
      const updated = terms.map((t) =>
        t.id === editingTerm.id
          ? {
              ...t,
              title: fTitle.trim(),
              subtitle: fSubtitle.trim() || undefined,
              category: fCategory,
              content: fContent.trim(),
            }
          : t
      );
      saveTerms(updated);
      toast("Term updated successfully");
    } else {
      const newItem: TermItem = {
        id: uid("term"),
        title: fTitle.trim(),
        subtitle: fSubtitle.trim() || undefined,
        category: fCategory,
        content: fContent.trim(),
      };
      saveTerms([...terms, newItem]);
      toast("New term added successfully!");
    }

    setModalOpen(false);
  };

  const handleContentChange = (id: string, newContent: string) => {
    const updated = terms.map((t) =>
      t.id === id ? { ...t, content: newContent } : t
    );
    saveTerms(updated);
  };

  const handleDeleteTerm = (id: string) => {
    const updated = terms.filter((t) => t.id !== id);
    saveTerms(updated);
    toast("Term deleted");
    setDelTerm(null);
  };

  const handleReset = () => {
    if (
      confirm(
        "Reset terms to studio defaults? All custom terms will be replaced."
      )
    ) {
      saveTerms(DEFAULT_TERMS);
      toast("Reset to default terms");
    }
  };

  const handleCopyAll = () => {
    const compiled = terms
      .map(
        (t) =>
          `[${t.title.toUpperCase()}]\n${
            t.subtitle ? `(${t.subtitle})\n` : ""
          }${t.content}`
      )
      .join("\n\n");

    const fullText = `--- STUDIO TERMS & CONDITIONS ---\n\n${compiled}`;
    navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast("All terms copied to clipboard!");
  };

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title="Terms & Conditions"
        subtitle="Add, edit, or delete contract terms, payment milestones, cancellation terms, and deliverable agreements"
        breadcrumbLabel="Terms & conditions"
        breadcrumbCount={terms.length}
        icon={<FileText size={15} />}
        actions={
          <>
            <button
              type="button"
              onClick={handleCopyAll}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              {copied ? (
                <Check size={14} className="text-[#6B4A3A]" />
              ) : (
                <Copy size={14} className="text-[#C48A5A]" />
              )}
              <span>{copied ? "Copied" : "Copy All Terms"}</span>
            </button>
            <button
              type="button"
              onClick={openNewTermModal}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Plus size={15} />
              <span>Add Term</span>
            </button>
          </>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <SettingsNav />

        {/* Preset / Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-[#C48A5A]" />
            <span className="text-xs font-semibold text-[#1C0D06]">
              Total Active Terms:{" "}
              <b className="font-mono font-extrabold text-[#C48A5A]">
                {terms.length}
              </b>{" "}
              clauses
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openNewTermModal}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <Plus size={14} className="text-[#C48A5A]" />
              <span>+ Add New Policy</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#6E5340] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
            >
              <RotateCcw size={13} />
              <span>Reset Defaults</span>
            </button>
          </div>
        </div>

        {/* Terms List */}
        {terms.length === 0 ? (
          <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-8 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
            <EmptyState
              icon={<FileText size={28} />}
              title="No terms found"
              text="You have removed all terms. Add a new clause or reset to studio defaults."
              action={
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={openNewTermModal}
                    className={CLOUDBOARD_BTN_PRIMARY}
                  >
                    <Plus size={15} />
                    <span>Add New Term</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className={CLOUDBOARD_BTN_SECONDARY}
                  >
                    Reset Defaults
                  </button>
                </div>
              }
            />
          </div>
        ) : (
          <div className="space-y-4">
            {terms.map((t) => {
              const catCfg = CATEGORY_MAP[t.category] || CATEGORY_MAP.custom;
              const Icon = catCfg.icon;

              return (
                <div
                  key={t.id}
                  className="rounded-[24px] border border-[#E7D6C1] bg-white p-6 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)] transition hover:border-[#E7D6C1]"
                >
                  <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${catCfg.color}`}
                      >
                        <Icon size={17} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15.5px] font-bold text-[#1C0D06]">
                            {t.title}
                          </span>
                          <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[10.5px] font-bold text-[#1C0D06]">
                            {catCfg.label}
                          </span>
                        </div>
                        {t.subtitle && (
                          <div className="mt-0.5 text-xs text-[#6E5340]">
                            {t.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        className={CLOUDBOARD_BTN_SECONDARY}
                      >
                        <Pencil size={13} className="text-[#C48A5A]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDelTerm(t)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                        title="Delete this term"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={Math.max(3, t.content.split("\n").length + 1)}
                    value={t.content}
                    onChange={(e) => handleContentChange(t.id, e.target.value)}
                    className="w-full rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-3.5 font-sans text-xs leading-relaxed text-[#6B4A3A] outline-none transition hover:border-[#E7D6C1] focus:border-[#C48A5A] focus:bg-white"
                    placeholder="Enter policy terms and conditions..."
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Footer */}
        {terms.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7D6C1] pt-4">
            <span className="text-xs text-[#6E5340]">
              All edits and changes are automatically saved to your CRM.
            </span>
            <button
              type="button"
              onClick={openNewTermModal}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Plus size={15} />
              <span>Add Another Term</span>
            </button>
          </div>
        )}
      </div>

      {/* Add / Edit Term Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingTerm ? "Edit Term & Condition" : "Add New Term & Condition"
        }
        width={540}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveModal}>
              {editingTerm ? "Save Changes" : "Add Term"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Term Title" required>
            <Input
              autoFocus
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="e.g. Drone & Aerial Permissions, Crew Food & Hospitality"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category / Topic">
              <Select
                value={fCategory}
                onChange={(e) =>
                  setFCategory(e.target.value as TermItem["category"])
                }
              >
                <option value="booking">Booking &amp; Advance</option>
                <option value="payment">Payment Milestones</option>
                <option value="deliverables">
                  Deliverables &amp; Timelines
                </option>
                <option value="cancellation">
                  Cancellation &amp; Postponement
                </option>
                <option value="copyright">Copyright &amp; Portfolio</option>
                <option value="custom">General / Custom Policy</option>
              </Select>
            </Field>

            <Field label="Subtitle / Short Description">
              <Input
                value={fSubtitle}
                onChange={(e) => setFSubtitle(e.target.value)}
                placeholder="e.g. Venue clearance & client responsibilities"
              />
            </Field>
          </div>

          <Field label="Clause Content & Points" required>
            <Textarea
              rows={6}
              value={fContent}
              onChange={(e) => setFContent(e.target.value)}
              placeholder="1. Clause point one&#10;2. Clause point two&#10;3. Clause point three"
              className="text-xs leading-relaxed"
            />
          </Field>
        </div>
      </Modal>

      <Confirm
        open={Boolean(delTerm)}
        onClose={() => setDelTerm(null)}
        onConfirm={() => {
          if (delTerm) {
            handleDeleteTerm(delTerm.id);
          }
        }}
        title={`Delete "${delTerm?.title}"?`}
        text="Are you sure you want to remove this term? It will no longer appear on client proposals or studio agreements."
        danger
        confirmLabel="Delete Term"
      />
    </div>
  );
}
