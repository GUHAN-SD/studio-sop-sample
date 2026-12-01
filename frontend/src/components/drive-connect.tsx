"use client";
import * as React from "react";
import { useSearchParams } from "next/navigation";
import { HardDrive, CheckCircle2, AlertTriangle, Unplug } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Button, Confirm, toast } from "./ui";

/** Simple card (this version of Settings uses plain bordered cards). */
function Panel({ icon, title, text, footer, children }: { icon: React.ReactNode; title: string; text: string; footer?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-card border border-line p-5">
      <div className="flex items-center gap-2 font-semibold">{icon}{title}</div>
      <p className="mt-1 text-sm text-muted">{text}</p>
      <div className="mt-3">{children}</div>
      {footer ? <div className="mt-4">{footer}</div> : null}
    </div>
  );
}

type DriveStatus = { connected: boolean; email?: string; connectedAt?: string; usesSharedDrive: boolean; required: boolean };

/** Settings › Storage › the studio connects ITS OWN Google Drive; every photo / video / PDF then goes into that Drive. */
export function DriveConnect() {
  const s = useStore();
  const qs = useSearchParams();
  const isOwner = s.session.role === "owner";
  const [st, setSt] = React.useState<DriveStatus | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [off, setOff] = React.useState(false);
  const [offline, setOffline] = React.useState(false);

  React.useEffect(() => {
    apiFetch<DriveStatus>("/drive/status").then(setSt).catch(() => setOffline(true));
    const r = qs.get("drive");
    if (r === "connected") toast("Google Drive connected");
    if (r === "error") toast(qs.get("msg") || "Could not connect Google Drive");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await apiFetch<{ url: string }>("/drive/connect", { method: "POST", body: "{}" });
      window.location.href = url;
    } catch (e) {
      setBusy(false);
      toast(e instanceof Error ? e.message : "Could not start Google sign-in");
    }
  };
  const disconnect = async () => {
    try { setSt(await apiFetch<DriveStatus>("/drive/disconnect", { method: "POST", body: "{}" })); toast("Google Drive disconnected"); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not disconnect"); }
  };

  const body = offline ? (
    <span className="text-[13px] text-muted">The server is not reachable right now.</span>
  ) : !st ? (
    <span className="text-[13px] text-muted">Checking…</span>
  ) : st.connected ? (
    <div className="flex items-center gap-2 text-[13.5px] text-ink">
      <CheckCircle2 size={16} className="text-ok" /> Connected{st.email ? <> · <b>{st.email}</b></> : null}
    </div>
  ) : (
    <div className="flex items-start gap-2 text-[13px] text-muted">
      <AlertTriangle size={16} className={st.required ? "text-bad" : "text-warn"} />
      <span>
        {st.required
          ? "Not connected. Photos and videos cannot be uploaded until you connect your Google Drive."
          : "Not connected — using the shared Drive for now. Connect your own Drive so your files and storage stay with you."}
      </span>
    </div>
  );

  return (
    <>
      <Panel
        icon={<HardDrive size={18} />}
        title="Your Google Drive"
        text="Your photos, videos and album PDFs are saved in your own Google Drive (in an “All Projects” folder). Your Drive’s free 15 GB — or whatever Google plan you have — is the storage you use."
        footer={
          !st || offline ? undefined : st.connected ? (
            isOwner ? <Button variant="secondary" icon={<Unplug size={15} />} onClick={() => setOff(true)}>Disconnect</Button> : undefined
          ) : isOwner ? (
            <Button onClick={connect} disabled={busy}>{busy ? "Opening Google…" : "Connect Google Drive"}</Button>
          ) : (
            <span className="text-[12.5px] text-muted">Only the studio owner can connect the Drive.</span>
          )
        }
      >
        {body}
      </Panel>
      <Confirm
        open={off}
        onClose={() => setOff(false)}
        danger
        title="Disconnect Google Drive?"
        text="New uploads will stop until you connect a Drive again. Files already in your Drive stay there, but photos uploaded earlier may not open here if you connect a different Google account."
        confirmLabel="Disconnect"
        onConfirm={disconnect}
      />
    </>
  );
}
