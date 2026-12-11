"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createAdminBrowserClient, createClient } from "@/lib/supabase/client";
import {
  clearSessionBackup,
  restorePersistedSession,
  saveSessionBackup,
  syncServerSessionCookie,
} from "@/lib/supabase/session-persistence";

export function AuthSessionKeeper() {
  const pathname = usePathname() || "/";
  const isAdminPath = pathname.startsWith("/nadmin");

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Registro passivo do Service Worker para suporte completo a PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore if blocked in private browsing
      });
    }
  }, []);

  useEffect(() => {
    const memberSb = createClient();
    const adminSb = isAdminPath || pathname === "/login"
      ? createAdminBrowserClient()
      : null;

    // 1. Mantém backup do aluno sincronizado e restaura sessão se PWA limpou cookies
    const memberSub = memberSb?.auth.onAuthStateChange((event, session) => {
      if (
        session?.access_token &&
        session?.refresh_token &&
        (event === "INITIAL_SESSION" ||
          event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED")
      ) {
        saveSessionBackup("member", session);
        if (event === "TOKEN_REFRESHED") {
          void syncServerSessionCookie("member", {
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          });
        }
      } else if (event === "SIGNED_OUT") {
        clearSessionBackup("member");
      }
    });

    // 2. Mantém backup do admin sincronizado apenas no escopo isolado
    const adminSub = adminSb?.auth.onAuthStateChange((event, session) => {
      if (
        session?.access_token &&
        session?.refresh_token &&
        (event === "INITIAL_SESSION" ||
          event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED")
      ) {
        saveSessionBackup("admin", session);
        if (event === "TOKEN_REFRESHED") {
          void syncServerSessionCookie("admin", {
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          });
        }
      } else if (event === "SIGNED_OUT") {
        clearSessionBackup("admin");
      }
    });

    // Ao abrir ou voltar do background no PWA, re-sincroniza sem bloquear render
    async function syncOnWake() {
      if (isAdminPath) {
        await restorePersistedSession("admin");
      } else {
        await restorePersistedSession("member");
      }
    }

    void syncOnWake();

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void syncOnWake();
      }
    }

    function handlePageShow() {
      void syncOnWake();
    }

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      memberSub?.data.subscription.unsubscribe();
      adminSub?.data.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [isAdminPath, pathname]);

  return null;
}
