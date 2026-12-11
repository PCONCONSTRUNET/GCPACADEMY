"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Globe,
  Mail,
  Share2,
  Smartphone,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import type { SiteSettings, SocialLink } from "@/types/database";

interface RedesClientProps {
  settings: SiteSettings;
  links: SocialLink[];
}

function InstagramOriginalIcon({ className = "w-8 h-8" }: { className?: string }) {
  const rawId = useId();
  const gradId = `ig-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient
          id={gradId}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(14 44) rotate(-65) scale(48)"
        >
          <stop offset="0" stopColor="#FFD600" />
          <stop offset="0.32" stopColor="#FF7A00" />
          <stop offset="0.62" stopColor="#FF0069" />
          <stop offset="0.88" stopColor="#D300C5" />
          <stop offset="1" stopColor="#7638FA" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="12" fill={`url(#${gradId})`} />
      <rect
        x="11"
        y="11"
        width="26"
        height="26"
        rx="7.5"
        stroke="white"
        strokeWidth="3"
      />
      <circle cx="24" cy="24" r="6" stroke="white" strokeWidth="3" />
      <circle cx="31.8" cy="16.2" r="1.8" fill="white" />
    </svg>
  );
}

function TelegramOriginalIcon({ className = "w-8 h-8" }: { className?: string }) {
  const rawId = useId();
  const gradId = `tg-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="24" y1="2" x2="24" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2AABEE" />
          <stop offset="1" stopColor="#229ED9" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill={`url(#${gradId})`} />
      <path
        d="M34.6 15.2L30.8 33.4C30.5 34.7 29.8 35 28.7 34.4L22.9 30.1L20.1 32.8C19.8 33.1 19.5 33.4 18.9 33.4L19.3 27.5L30.1 17.7C30.6 17.3 30 17.1 29.4 17.5L16.1 25.9L10.4 24.1C9.2 23.7 9.1 22.9 10.6 22.3L33.1 13.6C34.2 13.2 35 13.9 34.6 15.2Z"
        fill="white"
      />
    </svg>
  );
}

function FacebookOriginalIcon({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="24" cy="24" r="22" fill="#1877F2" />
      <path
        d="M26.5 38V25.5H30.7L31.3 20.6H26.5V17.5C26.5 16.1 26.9 15.1 28.9 15.1H31.5V10.7C31 10.6 29.5 10.5 27.7 10.5C23.9 10.5 21.3 12.8 21.3 17V20.6H17V25.5H21.3V38H26.5Z"
        fill="white"
      />
    </svg>
  );
}

export function RedesClient({ settings, links }: RedesClientProps) {
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const year = new Date().getFullYear();
  const cleanHandle = (settings.instagram_handle || "@gcpmecanica")
    .replace(/^@+/, "")
    .trim();
  const instagramUrl =
    links.find((item) => item.url.toLowerCase().includes("instagram.com"))?.url ||
    `https://www.instagram.com/${cleanHandle}/`;

  useEffect(() => {
    setShareUrl(window.location.href);
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, []);

  useEffect(() => {
    if (!shareOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setShareOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shareOpen]);

  function getResolvedUrl() {
    if (shareUrl) return shareUrl;
    if (typeof window !== "undefined") return window.location.href;
    return "";
  }

  async function handleCopyLink() {
    const url = getResolvedUrl();
    if (!url) return;
    let ok = false;

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        ok = true;
      } catch {
        // Segue para fallback em contextos sem HTTPS (ex: IP local)
      }
    }

    if (!ok && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    }
  }

  async function handleNativeShare() {
    const url = getResolvedUrl();
    if (typeof navigator === "undefined" || !navigator.share) return;
    try {
      await navigator.share({
        title: settings.brand_name,
        text: `${settings.brand_name} — ${settings.tagline}`,
        url,
      });
    } catch {
      // Usuário cancelou o menu nativo
    }
  }

  const resolvedShareUrl = getResolvedUrl();
  const shareText = `${settings.brand_name} — Confira os links e comunidades oficiais:`;
  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(
    `${shareText} ${resolvedShareUrl}`.trim()
  )}`;
  const telegramShareHref = `https://t.me/share/url?url=${encodeURIComponent(
    resolvedShareUrl
  )}&text=${encodeURIComponent(shareText)}`;
  const facebookShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    resolvedShareUrl
  )}`;
  const mailShareHref = `mailto:?subject=${encodeURIComponent(
    settings.brand_name
  )}&body=${encodeURIComponent(`${shareText}\n${resolvedShareUrl}`)}`;

  function isKnownBrandUrl(url: string) {
    const lower = url.toLowerCase();
    return (
      lower.includes("t.me") ||
      lower.includes("telegram") ||
      lower.includes("wa.me") ||
      lower.includes("whatsapp") ||
      lower.includes("instagram.com")
    );
  }

  function renderFallbackIcon(url: string, featured: boolean) {
    const lower = url.toLowerCase();
    const cls = `w-5 h-5 ${featured ? "text-emerald-200" : "text-[#0be80b]"}`;
    if (lower.includes("t.me") || lower.includes("telegram")) {
      return <TelegramOriginalIcon className="w-9 h-9" />;
    }
    if (lower.includes("wa.me") || lower.includes("whatsapp")) {
      return <WhatsAppIcon className="w-9 h-9" />;
    }
    if (lower.includes("instagram.com")) {
      return <InstagramOriginalIcon className="w-8 h-8" />;
    }
    return <Globe className={cls} />;
  }

  return (
    <div className="min-h-screen relative flex flex-col bg-[#090a0c] text-zinc-100 overflow-hidden">
      {/* Fundo escuro fosco limpo com iluminação suave no topo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_95%_55%_at_50%_-8%,rgba(22,163,74,0.16),rgba(17,21,19,0.6)_42%,transparent_76%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60"
      />

      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-4 pt-6 pb-8 flex flex-col justify-between">
        <div className="space-y-6">
          {/* Topo discreto com botão de compartilhar */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Compartilhar página"
              className="h-9 px-3.5 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5 hover:bg-zinc-800 hover:text-white active:scale-95 transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0be80b]" />
                  Copiado
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-zinc-400" />
                  Compartilhar
                </>
              )}
            </button>
          </div>

          {/* Cabeçalho com Logo transparente + ícone oficial do Instagram */}
          <div className="text-center space-y-4 pt-1">
            <h1 className="sr-only">{settings.brand_name}</h1>
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/gcp-academy-logo.png"
                alt={settings.brand_name}
                className="h-20 sm:h-24 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]"
              />
            </div>

            <div className="flex justify-center">
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Instagram ${settings.instagram_handle}`}
                title={`Instagram ${settings.instagram_handle}`}
                className="inline-flex items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 active:scale-95 drop-shadow-[0_6px_18px_rgba(214,41,118,0.28)]"
              >
                <InstagramOriginalIcon className="w-9 h-9" />
              </a>
            </div>

            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-xs mx-auto">
              {settings.tagline} Formação prática automotiva do zero ao diagnóstico avançado.
            </p>
          </div>

          {/* Botões e Links otimizados */}
          <div className="space-y-3 pt-1">
            {links.map((item) => {
              const isExternal = /^https?:\/\//i.test(item.url);
              const cardClasses = `group w-full rounded-2xl p-3.5 sm:p-4 flex items-center gap-3.5 transition-all duration-150 active:scale-[0.985] ${
                item.is_featured
                  ? "bg-gradient-to-r from-[#16a34a] to-[#15803d] text-white shadow-lg shadow-black/40 hover:brightness-105"
                  : "bg-zinc-900/90 text-zinc-100 border border-zinc-800 hover:bg-zinc-800/90 hover:border-zinc-700 shadow-sm"
              }`;

              const inner = (
                <>
                  <div
                    className={`w-11 h-11 rounded-xl shrink-0 overflow-hidden flex items-center justify-center ${
                      item.icon_url
                        ? item.is_featured
                          ? "bg-zinc-950/90 border border-white/10 p-1"
                          : "p-0.5"
                        : isKnownBrandUrl(item.url)
                        ? item.is_featured
                          ? "bg-zinc-950/85 border border-white/15 p-1"
                          : ""
                        : item.is_featured
                        ? "bg-white/15"
                        : "bg-zinc-800/90 border border-zinc-700/70"
                    }`}
                  >
                    {item.icon_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.icon_url}
                        alt={item.title}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      renderFallbackIcon(item.url, item.is_featured)
                    )}
                  </div>

                  <div className="flex-1 min-w-0 text-left">
                    <div className="font-bold text-sm leading-snug">
                      {item.title}
                    </div>
                    {item.subtitle && (
                      <div
                        className={`text-[11px] leading-snug mt-0.5 ${
                          item.is_featured ? "text-emerald-50/90" : "text-zinc-400"
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    )}
                  </div>

                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition ${
                      item.is_featured
                        ? "bg-white/15 text-white"
                        : "bg-zinc-800/90 text-zinc-400 group-hover:text-white"
                    }`}
                  >
                    {isExternal ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </span>
                </>
              );

              if (isExternal) {
                return (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cardClasses}
                  >
                    {inner}
                  </a>
                );
              }

              return (
                <Link key={item.id} href={item.url} className={cardClasses}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Rodapé limpo apenas com copyright */}
        <footer className="pt-10 text-center space-y-1.5 text-[11px] text-zinc-500">
          <div>
            © {year} {settings.brand_name} · Todos os direitos reservados
          </div>
          <div className="font-medium text-zinc-400">
            Desenvolvido por{" "}
            <a
              href="https://www.instagram.com/pconconstrunet/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-zinc-700 underline-offset-2 hover:text-white transition-colors"
            >
              P-CON CONSTRUNET LTDA
            </a>
          </div>
        </footer>
      </main>

      {/* Modal de compartilhamento (WhatsApp, redes sociais e copiar link) */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShareOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="redes-share-title"
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#121417] border border-zinc-800 p-5 sm:p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2
                  id="redes-share-title"
                  className="font-display text-lg font-bold text-white"
                >
                  Compartilhar página
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Envie o link da {settings.brand_name} para seus contatos e redes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                aria-label="Fechar janela de compartilhamento"
                className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800 inline-flex items-center justify-center shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Redes sociais */}
            <div className="grid grid-cols-4 gap-2.5">
              <a
                href={whatsappShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-emerald-500/40 hover:bg-zinc-800/80 p-3 flex flex-col items-center gap-2 transition active:scale-95"
              >
                <WhatsAppIcon className="w-9 h-9" />
                <span className="text-[11px] font-semibold text-zinc-200">
                  WhatsApp
                </span>
              </a>

              <a
                href={telegramShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-sky-500/40 hover:bg-zinc-800/80 p-3 flex flex-col items-center gap-2 transition active:scale-95"
              >
                <TelegramOriginalIcon className="w-9 h-9" />
                <span className="text-[11px] font-semibold text-zinc-200">
                  Telegram
                </span>
              </a>

              <a
                href={facebookShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-blue-500/40 hover:bg-zinc-800/80 p-3 flex flex-col items-center gap-2 transition active:scale-95"
              >
                <FacebookOriginalIcon className="w-9 h-9" />
                <span className="text-[11px] font-semibold text-zinc-200">
                  Facebook
                </span>
              </a>

              <a
                href={mailShareHref}
                className="rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/80 p-3 flex flex-col items-center gap-2 transition active:scale-95"
              >
                <span className="w-9 h-9 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-200">
                  <Mail className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-zinc-200">
                  E-mail
                </span>
              </a>
            </div>

            {/* Copiar link */}
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-2 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={resolvedShareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Link da página para copiar"
                className="flex-1 min-w-0 bg-transparent px-2 text-xs text-zinc-300 focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition active:scale-95 ${
                  copied
                    ? "bg-[#16a34a] text-white"
                    : "bg-zinc-800 text-white hover:bg-zinc-700"
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar link
                  </>
                )}
              </button>
            </div>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="w-full h-11 rounded-2xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Smartphone className="w-4 h-4 text-[#0be80b]" />
                Mais opções do celular (Instagram, AirDrop...)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
