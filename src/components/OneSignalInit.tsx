"use client";

import { useEffect } from "react";
import Script from "next/script";

export interface OneSignalInstance {
  init: (config: Record<string, unknown>) => Promise<void>;
  login?: (externalId: string) => Promise<void>;
  Notifications?: {
    requestPermission?: () => Promise<void>;
    permission?: boolean;
  };
  User?: {
    addTag?: (key: string, value: string) => void;
    PushSubscription?: {
      id?: string | null;
      optedIn?: boolean;
      optIn?: () => Promise<void>;
      optOut?: () => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<(OneSignal: OneSignalInstance) => void | Promise<void>>;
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
            enable: false,
          },
          autoPrompt: false,
        });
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
