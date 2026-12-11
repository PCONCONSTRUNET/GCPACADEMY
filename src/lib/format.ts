import type { BillingInterval, VideoProvider } from "@/types/database";

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format((cents || 0) / 100);
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatDateTimeSecondsBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(iso));
}

export function formatIntervalLabel(interval: BillingInterval): string {
  const labels: Record<BillingInterval, string> = {
    one_time: "Única Avulsa",
    month: "Mensal",
    quarter: "Trimestral",
    semester: "Semestral",
    year: "Anual",
  };
  return labels[interval] || "Mensal";
}

export function formatIntervalUnit(interval: BillingInterval): string {
  const units: Record<BillingInterval, string> = {
    one_time: "único",
    month: "mês",
    quarter: "trimestre",
    semester: "semestre",
    year: "ano",
  };
  return units[interval] || "mês";
}

export function getIntervalDurationDays(interval: BillingInterval): number | null {
  switch (interval) {
    case "one_time":
      return null; // acesso avulso vitalício
    case "month":
      return 30;
    case "quarter":
      return 90;
    case "semester":
      return 180;
    case "year":
      return 365;
  }
}

export function getDaysRemaining(endIso: string | null | undefined): number | null {
  if (!endIso) return null;
  const end = new Date(endIso);
  const now = new Date();
  const startToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startEnd = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.round((startEnd - startToday) / 86400000);
}

export function getElapsedDaysSince(startIso: string | null | undefined): number {
  if (!startIso) return 0;
  const diff = Date.now() - new Date(startIso).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function formatPhoneInput(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatCpfInput(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function getEmbedVideoUrl(provider: VideoProvider, rawUrl: string): string {
  const url = rawUrl.trim();
  if (!url) return "";

  if (provider === "youtube") {
    const watchMatch = url.match(/[?&]v=([^&]+)/);
    const shortMatch = url.match(/youtu\.be\/([^?&/]+)/);
    const embedMatch = url.match(/youtube\.com\/embed\/([^?&/]+)/);
    const videoId = watchMatch?.[1] || shortMatch?.[1] || embedMatch?.[1];
    if (videoId) {
      return `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1&enablejsapi=1&playsinline=1`;
    }
  }

  if (provider === "vimeo") {
    const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeoMatch?.[1]) {
      return `https://player.vimeo.com/video/${vimeoMatch[1]}?api=1`;
    }
  }

  return url;
}
