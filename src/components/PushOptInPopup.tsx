"use client";

import { useEffect, useState } from "react";
import { Bell, Loader2, ShieldCheck, X } from "lucide-react";

interface PushOptInPopupProps {
  userId: string;
  role: "admin" | "member";
  userName?: string | null;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function PushOptInPopup({ userId, role, userName }: PushOptInPopupProps) {
  const [open, setOpen] = useState(false);
  const [activating, setActivating] = useState(false);

  const dismissKey = `gcp_push_popup_dismissed_${role}_${userId}`;

  useEffect(() => {
    if (!userId) return;

    // Captura e vincula o ID do usuário logado no OneSignal silenciosamente
    if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async (OneSignal) => {
        try {
          await OneSignal.login?.(userId);
          OneSignal.User?.addTag?.("role", role);
        } catch {
          // ignore
        }
      });
    }

    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "default") return;
    if (localStorage.getItem(dismissKey) === "1") return;

    const timer = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, [userId, role, dismissKey]);

  function handleDismiss() {
    if (typeof window !== "undefined") {
      localStorage.setItem(dismissKey, "1");
    }
    setOpen(false);
  }

  async function handleActivate() {
    setActivating(true);
    try {
      if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
        await new Promise<void>((resolve) => {
          window.OneSignalDeferred = window.OneSignalDeferred || [];
          window.OneSignalDeferred.push(async (OneSignal) => {
            try {
              await OneSignal.login?.(userId);
              OneSignal.User?.addTag?.("role", role);
              await OneSignal.Notifications?.requestPermission?.();
              await OneSignal.User?.PushSubscription?.optIn?.();
            } catch {
              // ignore
            } finally {
              resolve();
            }
          });
          window.setTimeout(resolve, 4000);
        });
      } else if ("Notification" in window) {
        await Notification.requestPermission();
      }

      // Também registra Web Push VAPID local se disponível
      if (
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
        Notification.permission === "granted"
      ) {
        try {
          const reg = await navigator.serviceWorker.register("/sw.js");
          const existing = await reg.pushManager.getSubscription();
          const sub =
            existing ||
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(
                process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
              ),
            }));
          await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(sub.toJSON()),
          });
        } catch {
          // ignore
        }
      }

      if (typeof window !== "undefined") {
        localStorage.setItem(dismissKey, "1");
      }
      setOpen(false);
    } finally {
      setActivating(false);
    }
  }

  if (!open) return null;

  const isAdmin = role === "admin";
  const firstName = userName?.trim().split(" ")[0] || (isAdmin ? "Admin" : "Aluno");

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ativar notificações push"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="bg-zinc-950 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0be80b]/15 border border-[#0be80b]/40 text-[#0be80b] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#0be80b]">
                {isAdmin ? "Alertas do Painel Admin" : "Alertas da Área do Aluno"}
              </div>
              <div className="font-display text-sm font-bold text-white">
                Ativar Notificações Push
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-zinc-700 leading-relaxed">
            Olá, <strong>{firstName}</strong>!{" "}
            {isAdmin
              ? "Ative as notificações para receber alertas em tempo real de novas vendas, Pix gerados e pedidos de reembolso."
              : "Ative as notificações para ser avisado sempre que novas aulas, materiais ou comunicados da mentoria forem publicados."}
          </p>

          <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 flex items-center gap-2 text-xs text-zinc-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Vinculado com segurança à sua conta autenticada. Você pode desativar quando quiser.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleActivate}
              disabled={activating}
              className="flex-1 h-11 px-4 rounded-xl bg-zinc-950 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {activating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                  Ativando...
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4 text-[#0be80b]" />
                  Ativar Notificações
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              disabled={activating}
              className="h-11 px-4 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-semibold text-sm"
            >
              Agora não
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
