"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CardIcon, PixIcon } from "@/components/PaymentMethodIcon";
import {
  detectCardBrandLocal,
  formatCardExpiryInput,
  formatCardNumberInput,
  formatCountdown,
  type MPInstallmentCost,
  type MPInstance,
} from "@/lib/card-utils";
import {
  formatBRL,
  formatCpfInput,
  onlyDigits,
} from "@/lib/format";
import {
  buildGatewayInstallmentOptions,
  DEFAULT_PUBLIC_GATEWAY_CONFIG,
  getEffectiveMaxInstallments,
  isGatewayAvailableForCharges,
  resolveEffectiveAllowedMethods,
} from "@/lib/gateway-utils";
import {
  getRemainingPendingSeconds,
  PAYMENT_PENDING_WINDOW_MINUTES,
} from "@/lib/payment-reasons";
import type {
  GatewayPublicConfig,
  PaymentLink,
  SiteSettings,
} from "@/types/database";

interface PaymentLinkClientProps {
  settings: SiteSettings;
  link: PaymentLink;
  productTitle: string;
  mpPublicKey?: string;
  gatewayConfig?: GatewayPublicConfig;
}

interface LinkPixResponse {
  sandboxPreview?: boolean;
  orderId: string;
  method: "pix" | "credit_card";
  status?: string;
  expiresAt?: string;
  amountCents: number;
  itemTitle: string;
  pixQrCode?: string | null;
  pixQrCodeBase64?: string | null;
  initPoint?: string | null;
}

export function PaymentLinkClient({
  settings,
  link,
  productTitle,
  mpPublicKey = "",
  gatewayConfig = DEFAULT_PUBLIC_GATEWAY_CONFIG,
}: PaymentLinkClientProps) {
  const router = useRouter();
  const gatewayAvailable = isGatewayAvailableForCharges(gatewayConfig);
  const maxGatewayInstallments = getEffectiveMaxInstallments(gatewayConfig);

  const allowedMethods = useMemo<("pix" | "credit_card")[]>(
    () => resolveEffectiveAllowedMethods(link.accepted_methods, gatewayConfig),
    [link.accepted_methods, gatewayConfig]
  );

  const [method, setMethod] = useState<"pix" | "credit_card">(
    allowedMethods[0] || "pix"
  );
  const [customerName, setCustomerName] = useState("");
  const [customerCpf, setCustomerCpf] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal Pix (30 minutos pendente)
  const [pixResult, setPixResult] = useState<LinkPixResponse | null>(null);
  const [pixSecondsLeft, setPixSecondsLeft] = useState<number>(
    PAYMENT_PENDING_WINDOW_MINUTES * 60
  );
  const [pixCancelledReason, setPixCancelledReason] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  // Modal Cartão de Crédito (30 minutos pendente)
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [pendingCardOrderId, setPendingCardOrderId] = useState<string | null>(null);
  const [cardExpiresAt, setCardExpiresAt] = useState<string | null>(null);
  const [cardSecondsLeft, setCardSecondsLeft] = useState<number>(
    PAYMENT_PENDING_WINDOW_MINUTES * 60
  );
  const [cardNumber, setCardNumber] = useState("");
  const [cardHolderName, setCardHolderName] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [cardInstallments, setCardInstallments] = useState(1);
  const [cardPaymentMethodId, setCardPaymentMethodId] = useState("");
  const [cardIssuerId, setCardIssuerId] = useState<string | number | null>(null);
  const [cardBrandLabel, setCardBrandLabel] = useState("CARTÃO");
  const [mpInstallmentOptions, setMpInstallmentOptions] = useState<
    MPInstallmentCost[]
  >([]);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardSubmitting, setCardSubmitting] = useState(false);
  const mpInstanceRef = useRef<MPInstance | null>(null);

  const effectiveMethod = allowedMethods.includes(method)
    ? method
    : allowedMethods[0] || "pix";
  const cardDigits = onlyDigits(cardNumber);

  const fallbackInstallments = useMemo(
    () => buildGatewayInstallmentOptions(link.amount_cents, gatewayConfig),
    [link.amount_cents, gatewayConfig]
  );

  const displayedInstallments = useMemo(() => {
    const capped = mpInstallmentOptions.filter(
      (opt) => opt.installments <= maxGatewayInstallments
    );
    return capped.length > 0 ? capped : fallbackInstallments;
  }, [mpInstallmentOptions, fallbackInstallments, maxGatewayInstallments]);

  // SDK Mercado Pago v2 para cartão
  useEffect(() => {
    if (!cardModalOpen || !mpPublicKey || mpInstanceRef.current) return;

    const initInstance = () => {
      if (window.MercadoPago && !mpInstanceRef.current) {
        mpInstanceRef.current = new window.MercadoPago(mpPublicKey, {
          locale: "pt-BR",
        });
      }
    };

    if (window.MercadoPago) {
      initInstance();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.mercadopago.com/js/v2"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", initInstance);
      return () => existingScript.removeEventListener("load", initInstance);
    }

    const script = document.createElement("script");
    script.src = "https://sdk.mercadopago.com/js/v2";
    script.async = true;
    script.onload = initInstance;
    document.head.appendChild(script);
  }, [cardModalOpen, mpPublicKey]);

  // Bandeira & parcelas
  useEffect(() => {
    const localBrand = detectCardBrandLocal(cardDigits);
    setCardBrandLabel(localBrand.label);

    if (cardDigits.length < 6) {
      setCardPaymentMethodId(localBrand.methodId);
      setCardIssuerId(null);
      setMpInstallmentOptions([]);
      return;
    }

    const mp = mpInstanceRef.current;
    if (!mp || !mpPublicKey) {
      setCardPaymentMethodId(localBrand.methodId);
      return;
    }

    const bin = cardDigits.slice(0, 6);
    let cancelled = false;

    void (async () => {
      try {
        const [pmRes, instRes] = await Promise.all([
          mp.getPaymentMethods({ bin }),
          mp.getInstallments({
            amount: (link.amount_cents / 100).toFixed(2),
            bin,
          }),
        ]);
        if (cancelled) return;

        const firstMethod = pmRes.results?.[0];
        if (firstMethod) {
          setCardPaymentMethodId(firstMethod.id || localBrand.methodId);
          setCardBrandLabel(
            (firstMethod.name || localBrand.label).toUpperCase()
          );
          if (firstMethod.issuer?.id) setCardIssuerId(firstMethod.issuer.id);
        }
        const firstInst = instRes?.[0];
        if (firstInst?.issuer?.id) setCardIssuerId(firstInst.issuer.id);
        if (firstInst?.payer_costs?.length) {
          setMpInstallmentOptions(
            firstInst.payer_costs.filter(
              (opt) => opt.installments <= maxGatewayInstallments
            )
          );
        }
      } catch {
        if (!cancelled) setCardPaymentMethodId(localBrand.methodId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cardDigits, link.amount_cents, mpPublicKey, maxGatewayInstallments]);

  // Polling & contagem regressiva de 30 minutos no Pix
  useEffect(() => {
    if (!pixResult) return;

    let cancelledSyncTriggered = false;
    const expiresIso = pixResult.expiresAt;

    const timer = window.setInterval(async () => {
      const next = expiresIso
        ? getRemainingPendingSeconds(new Date().toISOString(), expiresIso)
        : Math.max(0, pixSecondsLeft - 1);

      setPixSecondsLeft(expiresIso ? next : (prev) => (prev > 0 ? prev - 1 : 0));

      if (next <= 0 && !cancelledSyncTriggered) {
        cancelledSyncTriggered = true;
        try {
          const res = await fetch(
            `/api/checkout/status?order=${pixResult.orderId}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.status === "approved") {
              router.push(`/checkout/sucesso?order=${pixResult.orderId}&link=1`);
              return;
            }
            setPixCancelledReason(
              data.cancellation_reason ||
                `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (Pix expirado)`
            );
            return;
          }
        } catch {
          // Fallback abaixo
        }
        setPixCancelledReason(
          `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (Pix expirado)`
        );
      }
    }, 1000);

    let pollTimer: number | undefined;
    if (pixResult.orderId) {
      pollTimer = window.setInterval(async () => {
        try {
          const res = await fetch(
            `/api/checkout/status?order=${pixResult.orderId}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.status === "approved") {
              window.clearInterval(pollTimer);
              router.push(`/checkout/sucesso?order=${pixResult.orderId}&link=1`);
            } else if (data.status === "cancelled" || data.status === "rejected") {
              window.clearInterval(pollTimer);
              setPixSecondsLeft(0);
              setPixCancelledReason(
                data.cancellation_reason ||
                  `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (Pix expirado)`
              );
            }
          }
        } catch {
          // Ignora erro pontual de rede
        }
      }, 4000);
    }

    return () => {
      window.clearInterval(timer);
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [pixResult, pixSecondsLeft, router]);

  // Cronômetro 30 min para modal de Cartão
  useEffect(() => {
    if (!cardModalOpen || !cardExpiresAt) return;

    let handledTimeout = false;
    const timer = window.setInterval(async () => {
      const next = getRemainingPendingSeconds(new Date().toISOString(), cardExpiresAt);
      setCardSecondsLeft(next);
      if (next <= 0 && !handledTimeout) {
        handledTimeout = true;
        if (pendingCardOrderId) {
          await fetch(`/api/checkout/status?order=${pendingCardOrderId}`).catch(
            () => null
          );
        }
        setCardError(
          `Prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos expirado. Feche e gere novamente.`
        );
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cardExpiresAt, cardModalOpen, pendingCardOrderId]);

  async function callLinkCheckout(extra?: {
    mode?: "init_pending" | "charge";
    existingOrderId?: string;
    cardToken?: string;
    paymentMethodId?: string;
    issuerId?: string | number | null;
    installments?: number;
  }) {
    const res = await fetch("/api/payment-links/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        linkSlug: link.slug,
        method: effectiveMethod,
        customerName: customerName.trim(),
        customerCpf,
        ...extra,
      }),
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (customerName.trim().length < 3) {
      setErrorMsg("Informe seu nome completo.");
      return;
    }
    if (onlyDigits(customerCpf).length !== 11) {
      setErrorMsg("Informe um CPF válido com 11 dígitos.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (effectiveMethod === "credit_card") {
        const initRes = await callLinkCheckout({
          mode: "init_pending",
          existingOrderId:
            pendingCardOrderId && cardSecondsLeft > 0
              ? pendingCardOrderId
              : undefined,
        });
        if (!initRes.ok) {
          setErrorMsg(
            initRes.data?.error || "Não foi possível iniciar o pagamento."
          );
          return;
        }
        setPendingCardOrderId(initRes.data?.orderId || null);
        const expIso = initRes.data?.expiresAt || null;
        setCardExpiresAt(expIso);
        setCardSecondsLeft(
          expIso
            ? getRemainingPendingSeconds(new Date().toISOString(), expIso)
            : PAYMENT_PENDING_WINDOW_MINUTES * 60
        );
        setCardHolderName((prev) => prev || customerName.trim().toUpperCase());
        setCardError(null);
        setCardModalOpen(true);
        return;
      }

      const res = await callLinkCheckout();
      if (!res.ok) {
        setErrorMsg(res.data?.error || "Falha ao gerar o Pix.");
        return;
      }

      const expIso = res.data?.expiresAt as string | undefined;
      setPixSecondsLeft(
        expIso
          ? getRemainingPendingSeconds(new Date().toISOString(), expIso)
          : PAYMENT_PENDING_WINDOW_MINUTES * 60
      );
      setPixCancelledReason(null);
      setCopiedPix(false);
      setPixResult(res.data as LinkPixResponse);
    } catch {
      setErrorMsg("Erro de conexão ao gerar pagamento.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCardSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cardSubmitting) return;

    const numberDigits = onlyDigits(cardNumber);
    const expiryDigits = onlyDigits(cardExpiry);
    const cvvDigits = onlyDigits(cardCvv);
    const cpfDigits = onlyDigits(customerCpf);

    if (numberDigits.length < 13 || numberDigits.length > 16) {
      setCardError("Digite os 13 a 16 dígitos do número do cartão.");
      return;
    }
    if (!cardHolderName.trim() || cardHolderName.trim().length < 3) {
      setCardError("Informe o nome exatamente como impresso no cartão.");
      return;
    }
    if (expiryDigits.length !== 4) {
      setCardError("Informe a validade no formato MM/AA.");
      return;
    }
    const expMonthNum = Number(expiryDigits.slice(0, 2));
    const expYearShort = Number(expiryDigits.slice(2, 4));
    const now = new Date();
    const curYear = now.getFullYear() % 100;
    const curMonth = now.getMonth() + 1;
    if (
      expMonthNum < 1 ||
      expMonthNum > 12 ||
      expYearShort < curYear ||
      (expYearShort === curYear && expMonthNum < curMonth)
    ) {
      setCardError("Cartão com data de validade expirada ou inválida.");
      return;
    }
    if (cvvDigits.length < 3 || cvvDigits.length > 4) {
      setCardError("Informe o código de segurança (CVV) com 3 ou 4 dígitos.");
      return;
    }

    setCardSubmitting(true);
    setCardError(null);
    try {
      let cardToken: string | undefined;

      if (mpPublicKey) {
        const mp =
          mpInstanceRef.current ||
          (window.MercadoPago
            ? new window.MercadoPago(mpPublicKey, { locale: "pt-BR" })
            : null);
        if (!mp) {
          setCardError("SDK de pagamento carregando. Tente novamente em 2 segundos.");
          setCardSubmitting(false);
          return;
        }
        const tokenRes = await mp.createCardToken({
          cardNumber: numberDigits,
          cardholderName: cardHolderName.trim().toUpperCase(),
          cardExpirationMonth: expiryDigits.slice(0, 2),
          cardExpirationYear: `20${expiryDigits.slice(2, 4)}`,
          securityCode: cvvDigits,
          identificationType: "CPF",
          identificationNumber: cpfDigits,
        });
        if (!tokenRes?.id) {
          setCardError("Confira os dados do cartão e tente novamente.");
          setCardSubmitting(false);
          return;
        }
        cardToken = tokenRes.id;
      }

      const res = await callLinkCheckout({
        mode: "charge",
        existingOrderId:
          pendingCardOrderId && cardSecondsLeft > 0
            ? pendingCardOrderId
            : undefined,
        cardToken,
        paymentMethodId: cardPaymentMethodId || undefined,
        issuerId: cardIssuerId,
        installments: cardInstallments,
      });

      if (res.data?.orderId) {
        setPendingCardOrderId(res.data.orderId);
      }

      if (!res.ok) {
        setCardError(res.data?.error || "Pagamento não aprovado pela Gateway.");
        return;
      }

      setCardModalOpen(false);
      if (res.data?.initPoint) {
        window.location.href = res.data.initPoint;
      } else {
        router.push(`/checkout/sucesso?order=${res.data.orderId}&link=1`);
      }
    } catch {
      setCardError("Erro ao processar pagamento no cartão.");
    } finally {
      setCardSubmitting(false);
    }
  }

  async function handleCopyPix() {
    if (!pixResult?.pixQrCode) return;
    try {
      await navigator.clipboard.writeText(pixResult.pixQrCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2600);
    } catch {
      // Ignore
    }
  }

  const maskedPreviewNumber = useMemo(() => {
    const d = cardDigits;
    if (!d) return "•••• •••• •••• ••••";
    return d.padEnd(16, "•").replace(/(.{4})/g, "$1 ").trim();
  }, [cardDigits]);

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900">
      <header className="bg-white border-b border-zinc-200">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <BrandLogo size="sm" href="/" />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
            <Lock className="w-3.5 h-3.5" />
            Pagamento Seguro · {settings.brand_name}
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-5">
        {/* Card resumo do link gerado */}
        <div className="bg-zinc-950 text-white rounded-3xl p-5 sm:p-6 border border-zinc-800 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[#0be80b] text-[10px] font-extrabold uppercase tracking-wider">
              {link.item_type === "plan"
                ? "Plano / Mentoria"
                : link.item_type === "custom"
                ? "Produto Avulso"
                : "Curso"}{" "}
              · {productTitle}
            </span>
            <span className="text-[11px] text-zinc-400 font-semibold">
              Link Direto
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                {link.title}
              </h1>
              {link.description && (
                <p className="text-xs sm:text-sm text-zinc-300">
                  {link.description}
                </p>
              )}
            </div>
            <div className="font-display text-3xl font-extrabold text-[#0be80b] shrink-0">
              {formatBRL(link.amount_cents)}
            </div>
          </div>
        </div>

        {/* Formulário direto: APENAS Nome completo + CPF + Pix/Cartão */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl border border-zinc-300 p-5 sm:p-7 shadow-sm space-y-5"
        >
          <div>
            <h2 className="font-display text-lg font-extrabold text-zinc-950">
              Dados para Pagamento
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Preencha apenas seu nome completo e CPF para gerar o pagamento.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                Nome completo *
              </label>
              <input
                required
                type="text"
                autoComplete="name"
                placeholder="Seu nome completo"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full h-12 px-4 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm focus:bg-white focus:outline-none focus:border-zinc-950 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                CPF *
              </label>
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={14}
                placeholder="000.000.000-00"
                value={customerCpf}
                onChange={(e) => setCustomerCpf(formatCpfInput(e.target.value))}
                className="w-full h-12 px-4 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-950 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {/* Forma de pagamento (Pix ou Cartão) */}
          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-bold uppercase tracking-wide text-zinc-700">
              Escolha como pagar
            </div>
            <div
              className={`grid gap-2.5 ${
                allowedMethods.length > 1 ? "grid-cols-2" : "grid-cols-1"
              }`}
            >
              {allowedMethods.includes("pix") && (
                <button
                  type="button"
                  onClick={() => setMethod("pix")}
                  className={`h-14 px-4 rounded-2xl border-2 flex items-center justify-center gap-2.5 text-sm font-bold transition ${
                    effectiveMethod === "pix"
                      ? "bg-zinc-950 text-white border-[#0be80b] ring-2 ring-[#0be80b]/25 shadow-sm"
                      : "bg-white text-zinc-800 border-zinc-300 hover:border-zinc-400"
                  }`}
                >
                  <PixIcon className="w-6 h-6" />
                  <span>Pix</span>
                </button>
              )}
              {allowedMethods.includes("credit_card") && (
                <button
                  type="button"
                  onClick={() => setMethod("credit_card")}
                  className={`h-14 px-4 rounded-2xl border-2 flex items-center justify-center gap-2.5 text-sm font-bold transition ${
                    effectiveMethod === "credit_card"
                      ? "bg-zinc-950 text-white border-[#0be80b] ring-2 ring-[#0be80b]/25 shadow-sm"
                      : "bg-white text-zinc-800 border-zinc-300 hover:border-zinc-400"
                  }`}
                >
                  <CardIcon className="w-6 h-6" />
                  <span>Cartão</span>
                </button>
              )}
            </div>
          </div>

          {!gatewayAvailable && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs font-semibold text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Pagamentos via Mercado Pago estão temporariamente pausados no painel administrativo.
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !gatewayAvailable}
            className="w-full h-14 rounded-2xl bg-zinc-950 text-white font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                Gerando pagamento...
              </>
            ) : effectiveMethod === "pix" ? (
              <>
                <QrCode className="w-4 h-4 text-[#0be80b]" />
                Gerar Pix · {formatBRL(link.amount_cents)}
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4 text-[#0be80b]" />
                Pagar com Cartão · {formatBRL(link.amount_cents)}
              </>
            )}
          </button>

          <div className="flex items-center justify-center gap-2 text-xs text-zinc-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Processado via Mercado Pago · Pendente por até 30 minutos</span>
          </div>
        </form>
      </main>

      {/* ================= MODAL PIX (30 MINUTOS) ================= */}
      {pixResult && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            onClick={() => setPixResult(null)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pagamento via Pix"
            className="relative z-10 w-full sm:max-w-md max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl border-2 border-zinc-300 shadow-2xl flex flex-col overflow-hidden animate-slow-enter"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-zinc-950 via-[#0be80b] to-zinc-950 shrink-0" />
            <div className="px-5 py-3.5 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" href="" />
                <div className="min-w-0 border-l border-zinc-200 pl-3 flex items-center gap-2">
                  <PixIcon className="w-5 h-5 shrink-0" />
                  <span className="font-display text-sm font-bold text-zinc-950 truncate">
                    Pagamento Pix
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPixResult(null)}
                aria-label="Fechar modal Pix"
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              <div className="rounded-2xl bg-zinc-950 text-white px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-zinc-400 truncate">
                    {pixResult.itemTitle}
                  </div>
                  <div className="font-display text-2xl font-extrabold text-[#0be80b]">
                    {formatBRL(pixResult.amountCents)}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-bold text-zinc-200 shrink-0">
                  <Clock className="w-3.5 h-3.5 text-[#0be80b]" />
                  {formatCountdown(pixSecondsLeft)}
                </span>
              </div>

              <div className="flex flex-col items-center text-center space-y-2.5">
                {pixResult.pixQrCodeBase64 ? (
                  <div className="p-3 rounded-2xl border-2 border-zinc-300 bg-white shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:image/png;base64,${pixResult.pixQrCodeBase64}`}
                      alt="QR Code Pix"
                      className="w-48 h-48 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-48 h-48 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 flex flex-col items-center justify-center gap-2 p-4">
                    <QrCode className="w-10 h-10 text-emerald-700" />
                    <span className="text-xs font-extrabold text-zinc-900">
                      QR Code Pix Sandbox
                    </span>
                  </div>
                )}
                <p className="text-xs text-zinc-600">
                  Escaneie no app do banco ou copie o código Pix abaixo.
                </p>
              </div>

              {pixResult.pixQrCode && (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-300 text-xs font-mono text-zinc-800 break-all max-h-20 overflow-y-auto select-all">
                    {pixResult.pixQrCode}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className={`w-full h-12 rounded-2xl font-extrabold text-sm inline-flex items-center justify-center gap-2 transition ${
                      copiedPix
                        ? "bg-[#0be80b] text-zinc-950"
                        : "bg-zinc-950 text-white hover:bg-emerald-700"
                    }`}
                  >
                    {copiedPix ? (
                      <>
                        <Check className="w-4 h-4" />
                        Código Pix Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#0be80b]" />
                        Copiar Código Pix
                      </>
                    )}
                  </button>
                </div>
              )}

              {pixCancelledReason ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-red-900">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold uppercase tracking-wider text-[10px] text-red-700">
                        Pagamento Cancelado
                      </div>
                      <p className="font-semibold mt-0.5">{pixCancelledReason}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPixResult(null);
                      setPixCancelledReason(null);
                    }}
                    className="w-full h-11 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    Gerar Novo Pix
                  </button>
                </div>
              ) : pixResult.sandboxPreview ? (
                <Link
                  href={`/checkout/sucesso?order=${pixResult.orderId}&sandbox=1&link=1`}
                  className="w-full h-12 rounded-2xl border-2 border-emerald-600 bg-emerald-50 text-emerald-900 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-100"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Continuar (Simulação Sandbox)
                </Link>
              ) : (
                <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-zinc-700">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                  Aguardando confirmação · janela de {PAYMENT_PENDING_WINDOW_MINUTES} min
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL DE CARTÃO DE CRÉDITO ================= */}
      {cardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            onClick={() => !cardSubmitting && setCardModalOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pagamento com Cartão de Crédito"
            className="relative z-10 w-full sm:max-w-lg max-h-[93vh] bg-white rounded-t-3xl sm:rounded-3xl border-2 border-zinc-300 shadow-2xl flex flex-col overflow-hidden animate-slow-enter"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-zinc-950 via-[#0be80b] to-zinc-950 shrink-0" />
            <div className="px-5 py-3.5 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" href="" />
                <div className="min-w-0 border-l border-zinc-200 pl-3 flex items-center gap-2">
                  <CardIcon className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <span className="block font-display text-sm font-bold text-zinc-950 truncate">
                      Cartão de Crédito
                    </span>
                    <span className="block text-[10px] font-semibold text-zinc-500 truncate">
                      {link.title}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={cardSubmitting}
                onClick={() => setCardModalOpen(false)}
                aria-label="Fechar modal de cartão"
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCardSubmit}
              className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4"
            >
              <div className="rounded-2xl bg-gradient-to-br from-zinc-950 via-[#121820] to-zinc-900 border border-zinc-800 p-4 text-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-[10px] font-extrabold tracking-wider text-[#0be80b]">
                      {cardBrandLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-bold text-zinc-300">
                      <Clock className="w-3 h-3 text-[#0be80b]" />
                      {formatCountdown(cardSecondsLeft)}
                    </span>
                  </div>
                  <span className="font-display text-lg font-extrabold text-[#0be80b]">
                    {formatBRL(link.amount_cents)}
                  </span>
                </div>

                <div className="font-mono text-base sm:text-lg tracking-widest text-zinc-100">
                  {maskedPreviewNumber}
                </div>

                <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-400">
                  <span className="truncate uppercase font-semibold text-zinc-200">
                    {cardHolderName.trim() || customerName || "NOME NO CARTÃO"}
                  </span>
                  <span className="font-mono shrink-0">
                    {cardExpiry || "MM/AA"}
                  </span>
                </div>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                    Número do cartão *
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    placeholder="0000 0000 0000 0000"
                    value={cardNumber}
                    onChange={(e) =>
                      setCardNumber(formatCardNumberInput(e.target.value))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                    Nome impresso no cartão *
                  </label>
                  <input
                    required
                    type="text"
                    autoComplete="cc-name"
                    placeholder="COMO ESTÁ NO CARTÃO"
                    value={cardHolderName}
                    onChange={(e) =>
                      setCardHolderName(e.target.value.toUpperCase())
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm uppercase focus:bg-white focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                      Validade (MM/AA) *
                    </label>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      maxLength={5}
                      placeholder="12/30"
                      value={cardExpiry}
                      onChange={(e) =>
                        setCardExpiry(formatCardExpiryInput(e.target.value))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                      CVV *
                    </label>
                    <input
                      required
                      type="password"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={4}
                      placeholder="123"
                      value={cardCvv}
                      onChange={(e) =>
                        setCardCvv(onlyDigits(e.target.value).slice(0, 4))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                    Parcelamento *
                  </label>
                  <select
                    value={cardInstallments}
                    onChange={(e) => setCardInstallments(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl border border-zinc-300 bg-zinc-50/50 text-xs sm:text-sm font-bold text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
                  >
                    {displayedInstallments.map((opt) => (
                      <option key={opt.installments} value={opt.installments}>
                        {opt.recommended_message}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {cardError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {cardError}
                </div>
              )}

              <button
                type="submit"
                disabled={cardSubmitting}
                className="w-full h-12 rounded-2xl bg-zinc-950 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-700 transition disabled:opacity-60"
              >
                {cardSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                    Validando e processando...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-[#0be80b]" />
                    Confirmar Pagamento · {formatBRL(link.amount_cents)}
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
