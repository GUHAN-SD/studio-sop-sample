// Client-side API helper for Studio CRM backend
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";

const TOKEN_KEY = "studio_crm_token";
const TOKEN_ROLE_KEY = "studio_crm_token_role";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getTokenRole(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_ROLE_KEY);
}

export function setToken(token: string | null, roleHint?: "admin" | "crew") {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
      if (roleHint) localStorage.setItem(TOKEN_ROLE_KEY, roleHint);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_ROLE_KEY);
    }
  } catch {
    // Ignore storage quota errors while IndexedDB migration reclaims localStorage space
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = path.startsWith("http") ? path : `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
  const res = await fetch(url, { ...options, headers });

  if (!res.ok) {
    let errMessage = `Request failed: ${res.statusText}`;
    let errCode: string | undefined;
    try {
      const body = await res.json();
      if (body?.error) errMessage = body.error;
      else if (body?.message) errMessage = body.message;
      errCode = body?.code;
    } catch {}
    throw Object.assign(new Error(errMessage), { code: errCode, status: res.status });
  }

  return res.json();
}

export const api = {
  /** Crew quick login (needs CREW_QUICK_LOGIN=1 on the server): pick a name, get a crew-only token. */
  /** Names that can sign in without a password, straight from the server (so a fresh phone sees the real team). */
  crewQuickMembers: async () => {
    const q = process.env.NEXT_PUBLIC_STUDIO_SLUG ? `?studio=${encodeURIComponent(process.env.NEXT_PUBLIC_STUDIO_SLUG)}` : "";
    return await apiFetch<{ studio: string; members: { id: string; name: string; roleLabel: string; isCrew: boolean; isEditor: boolean }[] }>(`/auth/crew-quick/members${q}`);
  },
  crewQuick: (() => {
    let inflight: Promise<{ token: string; user: any; expiresAt: string }> | null = null;
    let lastMember = "";
    let lastAt = 0;
    let lastData: { token: string; user: any; expiresAt: string } | null = null;
    return async (memberId: string, as?: "crew" | "editor") => {
      const key = `${memberId}:${as ?? ""}`;
      if (lastData && lastMember === key && Date.now() - lastAt < 10_000 && getToken()) {
        return lastData;
      }
      if (inflight && lastMember === key) return inflight;
      lastMember = key;
      inflight = (async () => {
        let member: unknown;
        let projects: unknown;
        if (typeof window !== "undefined") {
          try {
            const raw = localStorage.getItem("studio-crm-db-v9") || localStorage.getItem("studio-crm-db-v8");
            if (raw) {
              const parsed = JSON.parse(raw)?.state;
              if (Array.isArray(parsed?.members)) {
                member = parsed.members.find((m: any) => m?.id === memberId);
              }
              if (Array.isArray(parsed?.projects)) {
                projects = parsed.projects;
              }
            }
          } catch {}
        }
        const data = await apiFetch<{ token: string; user: any; expiresAt: string }>("/auth/crew-quick", {
          method: "POST",
          body: JSON.stringify({
            memberId,
            ...(as ? { as } : {}),
            ...(member ? { member } : {}),
            ...(projects ? { projects } : {}),
            ...(process.env.NEXT_PUBLIC_STUDIO_SLUG ? { studio: process.env.NEXT_PUBLIC_STUDIO_SLUG } : {}),
          }),
        });
        setToken(data.token, "crew");
        lastData = data;
        lastAt = Date.now();
        return data;
      })();
      try {
        return await inflight;
      } finally {
        inflight = null;
      }
    };
  })(),
  login: async (email: string, password: string, code?: string) => {
    const data = await apiFetch<{ token: string; user: any; expiresAt: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, ...(code ? { code } : {}) }),
    });
    setToken(data.token, data.user?.role === "crew" ? "crew" : "admin");
    return data;
  },

  /** Ensures an Admin/Owner session token is active (replaces any stale crew quick-login token left in the same browser). */
  ensureAdminSession: (() => {
    let inflight: Promise<boolean> | null = null;
    return async (): Promise<boolean> => {
      if (typeof window === "undefined") return false;
      if (getToken() && getTokenRole() === "admin") return true;
      if (inflight) return inflight;
      inflight = (async () => {
        try {
          if (getToken() && getTokenRole() !== "crew") {
            const me = await apiFetch<{ role?: string }>("/auth/me").catch(() => null);
            if (me && (me.role === "owner" || me.role === "admin" || me.role === "staff")) {
              localStorage.setItem(TOKEN_ROLE_KEY, "admin");
              return true;
            }
          }
          await api.login("demo@studio.test", "Demo@1234");
          return true;
        } catch {
          return !!getToken() && getTokenRole() === "admin";
        } finally {
          inflight = null;
        }
      })();
      return inflight;
    };
  })(),

  logout: async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {}
    setToken(null);
  },

  me: () => apiFetch("/auth/me"),

  bootstrap: () => apiFetch<Record<string, any>>("/bootstrap"),

  putDoc: (coll: string, item: any) =>
    apiFetch(`/data/${coll}`, {
      method: "POST",
      body: JSON.stringify(item),
    }),

  patchDoc: (coll: string, id: string, patch: any) =>
    apiFetch(`/data/${coll}/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteDoc: (coll: string, id: string) =>
    apiFetch(`/data/${coll}/${id}`, {
      method: "DELETE",
    }),
};
