"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCircle2, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";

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

    const timer = window.setTimeout(() => setOpen(true), 800);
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
      let oneSignalSubId: string | null = null;

      if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
        await new Promise<void>((resolve) => {
          window.OneSignalDeferred = window.OneSignalDeferred || [];
          window.OneSignalDeferred.push(async (OneSignal) => {
            try {
              await OneSignal.login?.(userId);
              OneSignal.User?.addTag?.("role", role);
              await OneSignal.Notifications?.requestPermission?.();
              await OneSignal.User?.PushSubscription?.optIn?.();
              oneSignalSubId = OneSignal.User?.PushSubscription?.id || null;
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

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        void fetch("/api/push/welcome", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, subscriptionId: oneSignalSubId }),
        }).catch(() => null);
      }

      if (typeof window !== "undefined") {
        localStorage.setItem(dismissKey, "1");
        window.dispatchEvent(new CustomEvent("gcp-push-status-changed"));
      }
      setOpen(false);
    } finally {
      setActivating(false);
    }
  }

  if (!open) return null;

  const isAdmin = role === "admin";
  const firstName = userName?.trim().split(" ")[0] || (isAdmin ? "Admin" : "Aluno");
  const highlights = isAdmin
    ? [
        "Aviso instantâneo a cada nova venda aprovada",
        "Alerta de Pix gerado e solicitações de reembolso",
        "Notificações enviadas direto para o seu aparelho",
      ]
    : [
        "Aviso imediato quando novas aulas forem publicadas",
        "Comunicados oficiais e materiais em PDF da mentoria",
        "Lembretes para você nunca perder o acesso",
      ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ativar notificações push"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-zinc-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="relative bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 text-white px-6 py-5">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar"
            className="absolute top-4 right-4 w-8 h-8 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 inline-flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#0be80b]/15 border border-[#0be80b]/40 text-[#0be80b] flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(11,232,11,0.2)]">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-widest text-[#0be80b]">
                <Sparkles className="w-3 h-3" />
                {isAdmin ? "Alertas do Painel Admin" : "Alertas da Área do Aluno"}
              </span>
              <h3 className="font-display text-lg font-extrabold text-white leading-tight mt-0.5">
                Ative suas notificações, {firstName}
              </h3>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ul className="space-y-2.5 text-sm text-zinc-700">
            {highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5 flex items-center gap-2 text-xs text-zinc-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Ao ativar, você receberá uma notificação de confirmação agora mesmo.
            </span>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleActivate}
              disabled={activating}
              className="w-full h-12 px-5 rounded-2xl bg-zinc-950 hover:bg-emerald-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 transition shadow-sm disabled:opacity-60"
            >
              {activating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                  Ativando notificações...
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4 text-[#0be80b]" />
                  Ativar Notificações Agora
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              disabled={activating}
              className="w-full h-10 px-4 rounded-xl text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 font-semibold text-xs transition"
            >
              Agora não
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
