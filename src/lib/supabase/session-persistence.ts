import {
  ADMIN_SESSION_STORAGE_KEY,
  MEMBER_SESSION_STORAGE_KEY,
} from "@/lib/supabase/constants";
import { createAdminBrowserClient, createClient } from "@/lib/supabase/client";

export type AuthScope = "member" | "admin";

export interface StoredSessionBackup {
  access_token: string;
  refresh_token: string;
  user_id?: string;
  saved_at: number;
}

function getStorageKey(scope: AuthScope): string {
  return scope === "admin"
    ? ADMIN_SESSION_STORAGE_KEY
    : MEMBER_SESSION_STORAGE_KEY;
}

export function saveSessionBackup(
  scope: AuthScope,
  session:
    | { access_token?: string | null; refresh_token?: string | null; user?: { id?: string } | null }
    | null
    | undefined
) {
  if (typeof window === "undefined") return;
  const access = session?.access_token?.trim();
  const refresh = session?.refresh_token?.trim();
  if (!access || !refresh) return;

  try {
    const payload: StoredSessionBackup = {
      access_token: access,
      refresh_token: refresh,
      user_id: session?.user?.id,
      saved_at: Date.now(),
    };
    window.localStorage.setItem(getStorageKey(scope), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function readSessionBackup(scope: AuthScope): StoredSessionBackup | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionBackup>;
    if (!parsed?.refresh_token || !parsed?.access_token) return null;
    return {
      access_token: String(parsed.access_token),
      refresh_token: String(parsed.refresh_token),
      user_id: parsed.user_id,
      saved_at: typeof parsed.saved_at === "number" ? parsed.saved_at : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearSessionBackup(scope: AuthScope) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(getStorageKey(scope));
  } catch {
    // Ignore
  }
}

export async function syncServerSessionCookie(
  scope: AuthScope,
  session: { access_token: string; refresh_token: string }
): Promise<{ access_token: string; refresh_token: string; user_id: string } | null> {
  try {
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope,
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      }),
      keepalive: true,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.session?.access_token && data?.session?.refresh_token) {
      saveSessionBackup(scope, {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user: { id: data.session.user_id },
      });
      return data.session;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearServerSessionCookie(scope: AuthScope): Promise<void> {
  try {
    await fetch(`/api/auth/session?scope=${scope}`, {
      method: "DELETE",
      keepalive: true,
    });
  } catch {
    // Ignore
  }
}

function isPermanentTokenError(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("invalid refresh token") ||
    lower.includes("refresh token not found") ||
    lower.includes("invalid_grant") ||
    lower.includes("already used") ||
    lower.includes("revoked") ||
    lower.includes("expired")
  );
}

export async function restorePersistedSession(
  scope: AuthScope
): Promise<"active" | "restored" | "none" | "offline"> {
  const client =
    scope === "admin" ? createAdminBrowserClient() : createClient();
  if (!client) return "none";

  try {
    const {
      data: { session: currentSession },
    } = await client.auth.getSession();

    if (currentSession?.access_token && currentSession?.refresh_token) {
      if (scope === "admin" && currentSession.user?.id) {
        const { data: profile } = await client
          .from("profiles")
          .select("role, status")
          .eq("id", currentSession.user.id)
          .single();
        if (!profile || profile.role !== "admin" || profile.status !== "active") {
          await client.auth.signOut({ scope: "local" });
          clearSessionBackup("admin");
          return "none";
        }
      }

      saveSessionBackup(scope, currentSession);
      return "active";
    }

    const backup = readSessionBackup(scope);
    if (!backup) return "none";

    // Restaura cookie no navegador + servidor caso PWA/browser tenha limpado cookies ao fechar
    const { data: restored, error } = await client.auth.setSession({
      access_token: backup.access_token,
      refresh_token: backup.refresh_token,
    });

    if (restored?.session?.access_token && restored?.session?.refresh_token) {
      if (scope === "admin" && restored.user?.id) {
        const { data: profile } = await client
          .from("profiles")
          .select("role, status")
          .eq("id", restored.user.id)
          .single();
        if (!profile || profile.role !== "admin" || profile.status !== "active") {
          await client.auth.signOut({ scope: "local" });
          clearSessionBackup("admin");
          return "none";
        }
      }

      saveSessionBackup(scope, restored.session);
      await syncServerSessionCookie(scope, {
        access_token: restored.session.access_token,
        refresh_token: restored.session.refresh_token,
      });
      return "restored";
    }

    if (error) {
      const { data: refreshed, error: refreshErr } =
        await client.auth.refreshSession({
          refresh_token: backup.refresh_token,
        });

      if (refreshed?.session?.access_token && refreshed?.session?.refresh_token) {
        if (scope === "admin" && refreshed.user?.id) {
          const { data: profile } = await client
            .from("profiles")
            .select("role, status")
            .eq("id", refreshed.user.id)
            .single();
          if (!profile || profile.role !== "admin" || profile.status !== "active") {
            await client.auth.signOut({ scope: "local" });
            clearSessionBackup("admin");
            return "none";
          }
        }

        saveSessionBackup(scope, refreshed.session);
        await syncServerSessionCookie(scope, {
          access_token: refreshed.session.access_token,
          refresh_token: refreshed.session.refresh_token,
        });
        return "restored";
      }

      if (
        isPermanentTokenError(refreshErr?.message) ||
        isPermanentTokenError(error.message)
      ) {
        clearSessionBackup(scope);
        return "none";
      }

      return "offline";
    }

    return "none";
  } catch {
    return "offline";
  }
}
