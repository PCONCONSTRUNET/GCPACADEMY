"use client";

import { useEffect } from "react";
import Script from "next/script";

declare global {
  interface Window {
    OneSignalDeferred?: Array<(OneSignal: {
      init: (config: Record<string, unknown>) => Promise<void>;
      User?: {
        addTag?: (key: string, value: string) => void;
      };
    }) => void>;
  }
}

const APP_ID = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || "";
const SAFARI_WEB_ID = process.env.NEXT_PUBLIC_ONESIGNAL_SAFARI_WEB_ID || "";

export function OneSignalInit() {
  useEffect(() => {
    if (!APP_ID) return;
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: APP_ID,
          ...(SAFARI_WEB_ID ? { safari_web_id: SAFARI_WEB_ID } : {}),
          notifyButton: {
            enable: true,
          },
        });

        const isAdminPath =
          typeof window !== "undefined" &&
          window.location.pathname.startsWith("/nadmin");
        OneSignal.User?.addTag?.("role", isAdminPath ? "admin" : "member");
      } catch {
        // Evita erro caso o domínio ainda esteja em configuração
      }
    });
  }, []);

  if (!APP_ID) return null;

  return (
    <Script
      src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"
      strategy="afterInteractive"
    />
  );
}
