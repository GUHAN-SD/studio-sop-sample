"use client";
import * as React from "react";
import { Phone, MessageCircle, Mail, MapPin, Calendar, Sparkles, FileCheck2, ExternalLink, User, Building2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { phonePretty, waLink } from "@/lib/format";
import type { Project, FinalDue } from "@/lib/types";
import { Field, Input, Select, toast } from "@/components/ui";

const OCCASIONS = [
  "Wedding",
  "Engagement",
  "Reception",
  "Pre-wedding",
  "1st Birthday",
  "Birthday",
  "Baby Shower / Maternity",
  "Puberty Ceremony",
  "Corporate Event",
  "Product Photography",
  "Other",
];

export function EventDetailsTab({ p }: { p: Project }) {
  const s = useStore();
  const linkedLead = s.leads.find((l) => l.id === p.leadId);

  const [clientName, setClientName] = React.useState(p.clientName || "");
  const [clientPhone, setClientPhone] = React.useState(p.clientPhone || "");
  const [clientEmail, setClientEmail] = React.useState(p.clientEmail || "");
  const [title, setTitle] = React.useState(p.title || `${p.clientName} — ${p.occasion || "Event"}`);
  const [occasion, setOccasion] = React.useState(p.occasion || linkedLead?.occasion || "Wedding");
  const [address, setAddress] = React.useState(p.address || linkedLead?.address || linkedLead?.city || "");
  const [expectedDelivery, setExpectedDelivery] = React.useState(p.expectedDelivery || "");
  const [finalDue, setFinalDue] = React.useState<FinalDue>(p.finalDue || "after_editing");
  const [contractStatus, setContractStatus] = React.useState<"not_started" | "sent" | "signed">(p.contract?.status || "not_started");
  const [contractLink, setContractLink] = React.useState(p.contract?.link || "");
  const [driveLink, setDriveLink] = React.useState(p.driveLink || "");

  React.useEffect(() => {
    setClientName(p.clientName || "");
    setClientPhone(p.clientPhone || "");
    setClientEmail(p.clientEmail || "");
    setTitle(p.title || `${p.clientName} — ${p.occasion || "Event"}`);
    setOccasion(p.occasion || linkedLead?.occasion || "Wedding");
    setAddress(p.address || linkedLead?.address || linkedLead?.city || "");
    setExpectedDelivery(p.expectedDelivery || "");
    setFinalDue(p.finalDue || "after_editing");
    setContractStatus(p.contract?.status || "not_started");
    setContractLink(p.contract?.link || "");
    setDriveLink(p.driveLink || "");
  }, [p.id]);

  const saveDetails = (patch: Partial<Project>) => {
    s.patch("projects", p.id, patch);
  };

  return (
    <div className="space-y-6">
      {/* Client & Event Core Information */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left Card: Client Profile */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-[#6B4A3A]">
                <User size={18} />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-slate-900">Client Details</h3>
                <p className="text-[12px] text-slate-400">Primary contact information for quotation, invoices &amp; WhatsApp updates</p>
              </div>
            </div>
            {clientPhone && (
              <div className="flex items-center gap-1.5">
                <a
                  href={`tel:${clientPhone}`}
                  title="Call Client"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
                >
                  <Phone size={14} />
                </a>
                <a
                  href={waLink(clientPhone, `Hi ${clientName}, here is an update regarding your booking ${p.number} with ${s.brand.name}.`)}
                  target="_blank"
                  rel="noreferrer"
                  title="WhatsApp Client"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A] hover:bg-[#E7D6C1]"
                >
                  <MessageCircle size={14} />
                </a>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Client Full Name" required className="sm:col-span-2">
                <Input
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    saveDetails({ clientName: e.target.value });
                  }}
                  placeholder="e.g. Karthik & Revathi"
                />
              </Field>

              <Field label="Phone / WhatsApp Number" required>
                <Input
                  value={clientPhone}
                  onChange={(e) => {
                    setClientPhone(e.target.value);
                    saveDetails({ clientPhone: e.target.value });
                  }}
                  placeholder="+91 98430 22001"
                />
              </Field>

              <Field label="Email Address">
                <Input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => {
                    setClientEmail(e.target.value);
                    saveDetails({ clientEmail: e.target.value });
                  }}
                  placeholder="client@gmail.com"
                />
              </Field>

              <Field label="City / Primary Venue Address" className="sm:col-span-2">
                <Input
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    saveDetails({ address: e.target.value });
                  }}
                  placeholder="e.g. Mayor Ramanathan Hall, Chennai"
                />
              </Field>
            </div>
          </div>

          {linkedLead && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#E7D6C1]/80 bg-[#FAF6F0]/40 px-4 py-2.5 text-xs text-slate-600">
              <span className="font-bold text-slate-800">Lead Source:</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#6B4A3A] shadow-2xs border border-[#E7D6C1]/80">
                {linkedLead.source || "Direct"}
              </span>
              {linkedLead.campaign && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="font-bold text-slate-800">Campaign:</span>
                  <span className="rounded-full bg-[#E7D6C1]/80 px-2.5 py-0.5 font-semibold text-[#6B4A3A] border border-[#E7D6C1]">
                    {linkedLead.campaign}
                  </span>
                </>
              )}
              {linkedLead.platform && (
                <>
                  <span className="text-slate-400">·</span>
                  <span>Platform: <b>{linkedLead.platform}</b></span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Card: Event & Booking Configuration */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-[#6B4A3A]">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="text-[15px] font-bold text-slate-900">Booking &amp; Event Configuration</h3>
              <p className="text-[12px] text-slate-400">Event title, occasion category, delivery timeline &amp; contract</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Event / Booking Title" className="sm:col-span-2">
                <Input
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    saveDetails({ title: e.target.value });
                  }}
                  placeholder="e.g. Karthik & Revathi Grand Wedding"
                />
              </Field>

              <Field label="Service / Occasion Type">
                <Select
                  value={OCCASIONS.includes(occasion) ? occasion : "Other"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOccasion(val);
                    saveDetails({ occasion: val });
                  }}
                >
                  {OCCASIONS.map((occ) => (
                    <option key={occ} value={occ}>
                      {occ === "Other" ? "+ Other / Custom Occasion (Type)" : occ}
                    </option>
                  ))}
                </Select>
                {(!OCCASIONS.includes(occasion) || occasion === "Other") && (
                  <Input
                    className="mt-1.5"
                    value={occasion === "Other" ? "" : occasion}
                    onChange={(e) => {
                      const v = e.target.value || "Other";
                      setOccasion(v);
                      saveDetails({ occasion: v });
                    }}
                    placeholder="Type custom occasion (e.g. Housewarming, Ear Piercing)..."
                  />
                )}
              </Field>

              <Field label="Expected Final Delivery Date">
                <Input
                  type="date"
                  value={expectedDelivery}
                  onChange={(e) => {
                    setExpectedDelivery(e.target.value);
                    saveDetails({ expectedDelivery: e.target.value });
                  }}
                />
              </Field>

              <Field label="Final Balance Due Rule">
                <Select
                  value={finalDue}
                  onChange={(e) => {
                    const val = e.target.value as FinalDue;
                    setFinalDue(val);
                    saveDetails({ finalDue: val });
                  }}
                >
                  <option value="shoot_day">On Shoot Day</option>
                  <option value="after_shoot">Immediately After Shoot</option>
                  <option value="after_editing">After Editing / Before Delivery</option>
                </Select>
              </Field>

              <Field label="Contract Status">
                <Select
                  value={contractStatus}
                  onChange={(e) => {
                    const status = e.target.value as "not_started" | "sent" | "signed";
                    setContractStatus(status);
                    saveDetails({ contract: { status, link: contractLink } });
                    toast(`Contract marked as ${status.replace("_", " ")}`);
                  }}
                >
                  <option value="not_started">Not Started</option>
                  <option value="sent">Sent to Client</option>
                  <option value="signed">Signed &amp; Confirmed</option>
                </Select>
              </Field>

              <Field label="Contract / Agreement Link (Google Drive / PDF)" className="sm:col-span-2">
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={contractLink}
                      onChange={(e) => {
                        setContractLink(e.target.value);
                        saveDetails({ contract: { status: contractStatus, link: e.target.value } });
                      }}
                      placeholder="https://drive.google.com/file/d/..."
                    />
                  </div>
                  {contractLink && (
                    <a
                      href={contractLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                    >
                      Open <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </Field>

              <Field label="Final Delivery Google Drive Folder" className="sm:col-span-2">
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={driveLink}
                      onChange={(e) => {
                        setDriveLink(e.target.value);
                        saveDetails({ driveLink: e.target.value });
                      }}
                      placeholder="https://drive.google.com/drive/folders/..."
                    />
                  </div>
                  {driveLink && (
                    <a
                      href={driveLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-white px-3.5 text-xs font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                    >
                      Drive <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </Field>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

