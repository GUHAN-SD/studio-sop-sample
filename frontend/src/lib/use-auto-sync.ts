"use client";
import * as React from "react";
import { useStore } from "@/lib/store";
import { getToken } from "@/lib/api";
import { toast } from "@/components/ui";

export function useAutoSync(ms = 15000) {
  React.useEffect(() => {
    if (!getToken()) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      void useStore.getState().syncFromBackend().catch(() => false);
    };
    const t = setInterval(tick, ms);
    window.addEventListener("focus", tick);
    return () => { clearInterval(t); window.removeEventListener("focus", tick); };
  }, [ms]);
}

export function usePermissionRequestAlert() {
  const pending = useStore((s) => s.handovers.reduce((n, h) => n + (h.permissionRequests ?? []).filter((r) => r.status === "pending").length, 0));
  const prev = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (prev.current !== null && pending > prev.current) toast(`New crew permission request — ${pending} waiting for you (Photo / Video attempt & unlock)`, "ok");
    prev.current = pending;
  }, [pending]);
}
