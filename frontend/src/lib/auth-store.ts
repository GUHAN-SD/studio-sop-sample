"use client";

export type AuthPortal = "admin" | "team";

export interface StoredAuthRecord {
  id: string;
  memberId: string;
  name: string;
  email?: string;
  phone?: string;
  role: "owner" | "admin" | "staff" | "crew" | "editor";
  roleLabel: string;
  portal: AuthPortal;
  rememberMe: boolean;
  lastLoginAt: string;
  source: "server" | "local";
}

export interface LoginAuditEntry {
  id: string;
  memberId: string;
  name: string;
  role: string;
  portal: AuthPortal;
  at: string;
  identifier: string;
}

interface AuthStorageShape {
  current: StoredAuthRecord | null;
  savedEmail: string;
  rememberMe: boolean;
  recentLogins: LoginAuditEntry[];
}

const AUTH_STORAGE_KEY = "studio_crm_auth_records_v1";

function readStorage(): AuthStorageShape {
  if (typeof window === "undefined") {
    return { current: null, savedEmail: "", rememberMe: true, recentLogins: [] };
  }
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { current: null, savedEmail: "", rememberMe: true, recentLogins: [] };
    const parsed = JSON.parse(raw) as Partial<AuthStorageShape>;
    return {
      current: parsed.current ?? null,
      savedEmail: typeof parsed.savedEmail === "string" ? parsed.savedEmail : "",
      rememberMe: parsed.rememberMe ?? true,
      recentLogins: Array.isArray(parsed.recentLogins) ? parsed.recentLogins : [],
    };
  } catch {
    return { current: null, savedEmail: "", rememberMe: true, recentLogins: [] };
  }
}

function writeStorage(data: AuthStorageShape) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function getSavedAuthState(): AuthStorageShape {
  return readStorage();
}

export function recordAuthLogin(
  record: Omit<StoredAuthRecord, "id" | "lastLoginAt">,
  identifier: string
): StoredAuthRecord {
  const now = new Date().toISOString();
  const full: StoredAuthRecord = {
    ...record,
    id: `auth_${Date.now()}`,
    lastLoginAt: now,
  };
  const prev = readStorage();
  const entry: LoginAuditEntry = {
    id: `log_${Date.now()}`,
    memberId: record.memberId,
    name: record.name,
    role: record.roleLabel || record.role,
    portal: record.portal,
    at: now,
    identifier,
  };
  const nextLogins = [entry, ...prev.recentLogins.filter((x) => x.memberId !== record.memberId || x.portal !== record.portal)].slice(0, 12);
  writeStorage({
    current: full,
    savedEmail: record.rememberMe && record.email ? record.email : prev.savedEmail,
    rememberMe: record.rememberMe,
    recentLogins: nextLogins,
  });
  return full;
}

export function clearStoredAuthSession() {
  const prev = readStorage();
  writeStorage({
    ...prev,
    current: null,
  });
}
