"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

function resolveManifestHref(pathname: string): string {
  if (pathname.startsWith("/nadmin")) return "/nadmin/manifest.webmanifest";
  if (pathname.startsWith("/membros")) return "/membros/manifest.webmanifest";
  return "/manifest.webmanifest";
}

export function PwaManifestSync() {
  const pathname = usePathname() || "/";

  useEffect(() => {
    const targetHref = resolveManifestHref(pathname);
    const existing = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]')
    );

    if (existing.length === 1 && existing[0].getAttribute("href") === targetHref) {
      return;
    }

    for (const el of existing) {
      el.remove();
    }

    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = targetHref;
    document.head.appendChild(link);
  }, [pathname]);

  return null;
}
