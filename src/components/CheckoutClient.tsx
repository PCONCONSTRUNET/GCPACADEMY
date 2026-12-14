"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { TurnstileWidget } from "@/components/TurnstileWidget";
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
  formatPhoneInput,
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
  CourseWithCurriculum,
  GatewayPublicConfig,
  PaymentMethod,
  Plan,
} from "@/types/database";

interface CheckoutInitialUser {
  email: string;
  fullName: string;
  phone: string | null;
  cpf: string | null;
}

interface CheckoutClientProps {
  plans: Plan[];
  courses: CourseWithCurriculum[];
  initialType: "plan" | "course";
  initialSlug: string;
  initialUser?: CheckoutInitialUser | null;
  mpPublicKey?: string;
  gatewayConfig?: GatewayPublicConfig;
}

interface PixResponse {
  sandboxPreview: boolean;
  orderId: string;
  method: PaymentMethod;
  status?: string;
  expiresAt?: string;
  amountCents: number;
  itemTitle: string;
  pixQrCode?: string | null;
  pixQrCodeBase64?: string | null;
  initPoint?: string | null;
}

declare global {
  interface Window {
    MercadoPago?: new (
      publicKey: string,
      options?: { locale?: string }
    ) => MPInstance;
  }
}

export function CheckoutClient({
  plans,
  courses,
  initialType,
  initialSlug,
  initialUser = null,
  mpPublicKey = "",
  gatewayConfig = DEFAULT_PUBLIC_GATEWAY_CONFIG,
}: CheckoutClientProps) {
  const router = useRouter();
  const [itemType, setItemType] = useState<"plan" | "course">(initialType);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSlug);
  const [method, setMethod] = useState<PaymentMethod>("pix");

  const [customerName, setCustomerName] = useState(initialUser?.fullName || "");
  const [customerEmail, setCustomerEmail] = useState(initialUser?.email || "");
  const [customerPhone, setCustomerPhone] = useState(
    initialUser?.phone ? formatPhoneInput(initialUser.phone) : ""
  );
  const [customerCpf, setCustomerCpf] = useState(
    initialUser?.cpf ? formatCpfInput(initialUser.cpf) : ""
  );
  const [customerPassword, setCustomerPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountCents: number;
    message: string;
  } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // Estado do Modal de Pix (janela pendente de 30 minutos)
  const [pixResult, setPixResult] = useState<PixResponse | null>(null);
  const [pixSecondsLeft, setPixSecondsLeft] = useState<number>(
    PAYMENT_PENDING_WINDOW_MINUTES * 60
  );
  const [pixCancelledReason, setPixCancelledReason] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  // Estado do Modal de Cartão de Crédito (também pendente por 30 minutos até concluir)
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
  const [cardHolderCpf, setCardHolderCpf] = useState(
    initialUser?.cpf ? formatCpfInput(initialUser.cpf) : ""
  );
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

  const selectedPlan = useMemo(
    () => plans.find((p) => p.slug === selectedSlug) || plans[0],
    [plans, selectedSlug]
  );

  const selectedCourse = useMemo(
    () => courses.find((c) => c.slug === selectedSlug) || courses[0],
    [courses, selectedSlug]
  );

  const activeItem = itemType === "plan" ? selectedPlan : selectedCourse;
  const activeItemTitle =
    itemType === "plan" ? selectedPlan?.name || "" : selectedCourse?.title || "";
  const basePriceCents = activeItem?.price_cents || 0;
  const discountCents = appliedCoupon?.discountCents || 0;
  const finalPriceCents = Math.max(100, basePriceCents - discountCents);

  const gatewayAvailable = isGatewayAvailableForCharges(gatewayConfig);
  const maxGatewayInstallments = getEffectiveMaxInstallments(gatewayConfig);

  const allowedMethods = useMemo(() => {
    const itemMethods =
      itemType === "plan"
        ? selectedPlan?.accepted_methods
        : (["pix", "credit_card"] as PaymentMethod[]);
    return resolveEffectiveAllowedMethods(itemMethods, gatewayConfig);
  }, [itemType, selectedPlan, gatewayConfig]);

  const effectiveSelectedMethod: "pix" | "credit_card" = allowedMethods.includes(
    method as "pix" | "credit_card"
  )
    ? (method as "pix" | "credit_card")
    : allowedMethods[0] || "pix";

  const cardDigits = onlyDigits(cardNumber);

  const fallbackInstallments = useMemo(
    () => buildGatewayInstallmentOptions(finalPriceCents, gatewayConfig),
    [finalPriceCents, gatewayConfig]
  );

  const displayedInstallments = useMemo(() => {
    const capped = mpInstallmentOptions.filter(
      (opt) => opt.installments <= maxGatewayInstallments
    );
    return capped.length > 0 ? capped : fallbackInstallments;
  }, [mpInstallmentOptions, fallbackInstallments, maxGatewayInstallments]);

  // Carrega SDK MercadoPago v2 quando chave pública estiver configurada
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

  // Detecta bandeira e parcelas automaticamente ao digitar BIN do cartão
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
            amount: (finalPriceCents / 100).toFixed(2),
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
          if (firstMethod.issuer?.id) {
            setCardIssuerId(firstMethod.issuer.id);
          }
        }
        const firstInst = instRes?.[0];
        if (firstInst?.issuer?.id) {
          setCardIssuerId(firstInst.issuer.id);
        }
        if (firstInst?.payer_costs?.length) {
          setMpInstallmentOptions(
            firstInst.payer_costs.filter(
              (opt) => opt.installments <= maxGatewayInstallments
            )
          );
        }
      } catch {
        if (!cancelled) {
          setCardPaymentMethodId(localBrand.methodId);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cardDigits, finalPriceCents, mpPublicKey, maxGatewayInstallments]);

  // Polling de pagamento Pix real + cronômetro de expiração de 30 minutos no modal
  useEffect(() => {
    if (!pixResult) return;

    let cancelledSyncTriggered = false;
    const expiresIso = pixResult.expiresAt;

    const timer = window.setInterval(async () => {
      const nextSeconds = expiresIso
        ? getRemainingPendingSeconds(new Date().toISOString(), expiresIso)
        : Math.max(0, pixSecondsLeft - 1);

      setPixSecondsLeft(expiresIso ? nextSeconds : (prev) => (prev > 0 ? prev - 1 : 0));

      if (nextSeconds <= 0 && !cancelledSyncTriggered) {
        cancelledSyncTriggered = true;
        try {
          const res = await fetch(
            `/api/checkout/status?order=${pixResult.orderId}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.status === "approved") {
              router.push(`/checkout/sucesso?order=${pixResult.orderId}`);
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
              router.push(`/checkout/sucesso?order=${pixResult.orderId}`);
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
          // Ignora falha pontual de rede durante polling
        }
      }, 4000);
    }

    return () => {
      window.clearInterval(timer);
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [pixResult, pixSecondsLeft, router]);

  // Cronômetro da janela pendente de 30 minutos para Cartão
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
          `Prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos expirado. Feche e clique novamente para gerar uma nova tentativa.`
        );
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cardExpiresAt, cardModalOpen, pendingCardOrderId]);

  // Tecla Esc fecha modais abertos
  useEffect(() => {
    if (!pixResult && !cardModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (cardModalOpen && !cardSubmitting) setCardModalOpen(false);
        if (pixResult) setPixResult(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cardModalOpen, cardSubmitting, pixResult]);

  async function handleApplyCoupon() {
    if (!couponInput.trim()) return;
    setValidatingCoupon(true);
    setCouponMsg(null);
    try {
      const res = await fetch("/api/checkout/coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: couponInput.trim(),
          amountCents: basePriceCents,
          itemType,
          planId: itemType === "plan" ? selectedPlan?.id || null : null,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon({
          code: data.code,
          discountCents: data.discountCents,
          message: data.message,
        });
        setCouponMsg(data.message);
      } else {
        setAppliedCoupon(null);
        setCouponMsg(data.message || "Cupom inválido.");
      }
    } catch {
      setCouponMsg("Erro ao verificar cupom.");
    } finally {
      setValidatingCoupon(false);
    }
  }

  function validateCustomerForm(): string | null {
    if (!customerName.trim() || !customerEmail.trim()) {
      return "Informe seu nome completo e e-mail de acesso para continuar.";
    }
    if (onlyDigits(customerCpf).length !== 11) {
      return "Informe um CPF válido com 11 dígitos para emissão do pagamento.";
    }
    if (!initialUser) {
      if (customerPassword.length < 6) {
        return "Crie uma senha com pelo menos 6 caracteres para o seu acesso.";
      }
      if (customerPassword !== confirmPassword) {
        return "As senhas digitadas não coincidem. Confira para continuar.";
      }
    }
    return null;
  }

  async function submitCheckoutOrder(cardPayload?: {
    mode?: "init_pending" | "charge";
    existingOrderId?: string;
    cardToken?: string;
    paymentMethodId?: string;
    issuerId?: string | number | null;
    installments?: number;
  }) {
    if (!activeItem) return null;

    const res = await fetch("/api/checkout/mercadopago", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemType,
        itemSlug: activeItem.slug,
        method: effectiveSelectedMethod,
        customerName,
        customerEmail,
        customerPhone,
        customerCpf,
        customerPassword: initialUser ? undefined : customerPassword,
        couponCode: appliedCoupon?.code || "",
        turnstileToken,
        ...cardPayload,
      }),
    });

    const data = await res.json();
    if (!res.ok && cardPayload?.mode !== "charge") {
      setTurnstileResetKey((k) => k + 1);
    }
    return { ok: res.ok, status: res.status, data };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) return;

    const formValidationError = validateCustomerForm();
    if (formValidationError) {
      setErrorMsg(formValidationError);
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      // Para Cartão: registra pedido pendente (30 min) antes de abrir o Modal do Cartão
      if (effectiveSelectedMethod === "credit_card") {
        const initRes = await submitCheckoutOrder({
          mode: "init_pending",
          existingOrderId:
            pendingCardOrderId && cardSecondsLeft > 0
              ? pendingCardOrderId
              : undefined,
        });
        if (!initRes) return;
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
        setCardHolderCpf((prev) => prev || customerCpf);
        setCardHolderName((prev) => prev || customerName.toUpperCase());
        setCardError(null);
        setCardModalOpen(true);
        return;
      }

      const result = await submitCheckoutOrder();
      if (!result) return;

      if (!result.ok) {
        setErrorMsg(result.data?.error || "Falha ao processar pagamento.");
        return;
      }

      if (effectiveSelectedMethod === "pix") {
        const expIso = result.data?.expiresAt as string | undefined;
        setPixSecondsLeft(
          expIso
            ? getRemainingPendingSeconds(new Date().toISOString(), expIso)
            : PAYMENT_PENDING_WINDOW_MINUTES * 60
        );
        setPixCancelledReason(null);
        setCopiedPix(false);
        setPixResult(result.data as PixResponse);
        return;
      }

      if (result.data?.initPoint) {
        window.location.href = result.data.initPoint;
      } else {
        router.push(`/checkout/sucesso?order=${result.data.orderId}`);
      }
    } catch {
      setErrorMsg("Erro de conexão ao gerar checkout.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCardModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem || cardSubmitting) return;

    const numberDigits = onlyDigits(cardNumber);
    const expiryDigits = onlyDigits(cardExpiry);
    const cvvDigits = onlyDigits(cardCvv);
    const cpfDigits = onlyDigits(cardHolderCpf || customerCpf);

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
    const expYearFull = `20${expiryDigits.slice(2, 4)}`;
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
    if (cpfDigits.length !== 11) {
      setCardError("Informe o CPF completo do titular (11 dígitos).");
      return;
    }

    setCardSubmitting(true);
    setCardError(null);

    try {
      let cardToken: string | undefined;

      // Se a Public Key do Mercado Pago estiver ativa, tokeniza no client (PCI-DSS safe)
      if (mpPublicKey) {
        const mp =
          mpInstanceRef.current ||
          (window.MercadoPago
            ? new window.MercadoPago(mpPublicKey, { locale: "pt-BR" })
            : null);

        if (!mp) {
          setCardError(
            "SDK seguro do Mercado Pago ainda está carregando. Tente novamente em 2 segundos."
          );
          setCardSubmitting(false);
          return;
        }

        const tokenResult = await mp.createCardToken({
          cardNumber: numberDigits,
          cardholderName: cardHolderName.trim().toUpperCase(),
          cardExpirationMonth: expiryDigits.slice(0, 2),
          cardExpirationYear: expYearFull,
          securityCode: cvvDigits,
          identificationType: "CPF",
          identificationNumber: cpfDigits,
        });

        if (!tokenResult?.id) {
          setCardError(
            "Não foi possível validar o cartão no Mercado Pago. Confira os dados."
          );
          setCardSubmitting(false);
          return;
        }
        cardToken = tokenResult.id;
      }

      const result = await submitCheckoutOrder({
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

      if (!result) return;

      if (result.data?.orderId) {
        setPendingCardOrderId(result.data.orderId);
      }

      if (!result.ok) {
        setCardError(
          result.data?.error || "Não foi possível processar o cartão."
        );
        return;
      }

      setCardModalOpen(false);
      if (result.data?.initPoint) {
        window.location.href = result.data.initPoint;
      } else {
        router.push(`/checkout/sucesso?order=${result.data.orderId}`);
      }
    } catch {
      setCardError(
        "Não foi possível validar os dados do cartão. Confira e tente novamente."
      );
    } finally {
      setCardSubmitting(false);
    }
  }

  async function handleCopyPix() {
    if (!pixResult?.pixQrCode) return;
    let ok = false;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(pixResult.pixQrCode);
        ok = true;
      } catch {
        // Fallback em ambientes sem HTTPS
      }
    }
    if (!ok && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = pixResult.pixQrCode;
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
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    }
  }

  const maskedPreviewNumber = useMemo(() => {
    const padded = (cardDigits + "••••••••••••••••").slice(0, 16);
    return `${padded.slice(0, 4)} ${padded.slice(4, 8)} ${padded.slice(
      8,
      12
    )} ${padded.slice(12, 16)}`;
  }, [cardDigits]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-100 via-zinc-50 to-zinc-100 text-zinc-900 pb-14">
      {/* Top Bar Clean no Tema GCP */}
      <header className="bg-white/95 backdrop-blur border-b border-zinc-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </Link>
          <BrandLogo size="sm" href="/" />
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0be80b] bg-zinc-950 px-3 py-1.5 rounded-full shadow-2xs">
            <Lock className="w-3.5 h-3.5" />
            <span className="text-white">Seguro</span>
          </span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 sm:pt-10">
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Resumo do Pedido (Topo no Mobile, Direita no Desktop) */}
          <aside className="lg:col-span-5 lg:order-2">
            <div className="bg-white rounded-3xl border-2 border-zinc-300 overflow-hidden shadow-[0_12px_36px_rgba(9,9,11,0.06)]">
              {/* Cabeçalho escuro limpo */}
              <div className="px-5 py-3.5 bg-zinc-950 text-white border-b border-zinc-800 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0be80b]">
                  Resumo da Compra
                </span>
                <div className="inline-flex rounded-xl bg-zinc-900 border border-zinc-800 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setItemType("plan");
                      setSelectedSlug(plans[0]?.slug || "");
                      setAppliedCoupon(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      itemType === "plan"
                        ? "bg-white text-zinc-950 shadow-xs"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Assinatura
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setItemType("course");
                      setSelectedSlug(courses[0]?.slug || "");
                      setAppliedCoupon(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      itemType === "course"
                        ? "bg-white text-zinc-950 shadow-xs"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Curso Avulso
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                {itemType === "plan" && selectedPlan?.image_url && (
                  <div className="rounded-2xl overflow-hidden border border-zinc-200 aspect-[16/7] bg-zinc-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedPlan.image_url}
                      alt={selectedPlan.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Item selecionado
                  </label>
                  <select
                    value={activeItem?.slug || ""}
                    onChange={(e) => {
                      setSelectedSlug(e.target.value);
                      setAppliedCoupon(null);
                    }}
                    className="w-full h-11 rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-sm font-bold text-zinc-950 focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {itemType === "plan"
                      ? plans.map((p) => (
                          <option key={p.id} value={p.slug}>
                            {p.name} — {formatBRL(p.price_cents)}
                          </option>
                        ))
                      : courses.map((c) => (
                          <option key={c.id} value={c.slug}>
                            {c.title} — {formatBRL(c.price_cents)}
                          </option>
                        ))}
                  </select>
                </div>

                {/* Cupom de Desconto */}
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Cupom (ex: GCP10)"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-semibold uppercase focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={validatingCoupon}
                      onClick={handleApplyCoupon}
                      className="h-11 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-zinc-800 transition shrink-0"
                    >
                      {validatingCoupon ? "..." : "Aplicar"}
                    </button>
                  </div>
                  {couponMsg && (
                    <p
                      className={`text-xs font-semibold ${
                        appliedCoupon ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {couponMsg}
                    </p>
                  )}
                </div>
              </div>

              {/* Rodapé de Total contornado */}
              <div className="px-5 sm:px-6 py-4 bg-zinc-50 border-t border-zinc-200 space-y-2 text-sm">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span className="font-semibold text-zinc-900">
                    {formatBRL(basePriceCents)}
                  </span>
                </div>
                {discountCents > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Desconto ({appliedCoupon?.code})</span>
                    <span>- {formatBRL(discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-zinc-200/80">
                  <span className="font-bold text-zinc-900">Total hoje</span>
                  <span className="font-display text-2xl font-extrabold text-zinc-950">
                    {formatBRL(finalPriceCents)}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          {/* Formulário Principal */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 lg:order-1 bg-white rounded-3xl border-2 border-zinc-300 p-5 sm:p-8 shadow-[0_12px_36px_rgba(9,9,11,0.06)] space-y-6"
          >
            <div className="border-b border-zinc-200/80 pb-4">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 mb-1">
                Inscrição GCP ACADEMY
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Finalizar Inscrição
              </h1>
              <p className="text-sm text-zinc-600 mt-1">
                {initialUser
                  ? "Confirme seus dados abaixo para vincular o acesso à sua conta."
                  : "Preencha seus dados e defina a senha do seu acesso privado à Área de Membros."}
              </p>
            </div>

            {initialUser && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Conectado como <strong>{initialUser.email}</strong>
                </span>
                <span className="font-bold text-emerald-700">
                  Vínculo automático na conta
                </span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                  Nome completo *
                </label>
                <input
                  required
                  type="text"
                  placeholder="Ex: João Pedro da Silva"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full h-12 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                    E-mail de acesso *
                  </label>
                  <input
                    required
                    type="email"
                    readOnly={Boolean(initialUser)}
                    placeholder="seu@email.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className={`w-full h-12 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20 ${
                      initialUser
                        ? "bg-zinc-100 text-zinc-600"
                        : "bg-zinc-50/50 focus:bg-white"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                    WhatsApp *
                  </label>
                  <input
                    required
                    type="tel"
                    placeholder="(48) 99999-9999"
                    value={customerPhone}
                    onChange={(e) =>
                      setCustomerPhone(formatPhoneInput(e.target.value))
                    }
                    className="w-full h-12 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                  CPF (necessário para Pix / Cartão) *
                </label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={customerCpf}
                  onChange={(e) => setCustomerCpf(formatCpfInput(e.target.value))}
                  className="w-full h-12 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              {!initialUser && (
                <div className="rounded-2xl bg-zinc-50 border border-zinc-300/90 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                      <Lock className="w-3.5 h-3.5 text-emerald-700" />
                      Crie seu acesso à Área de Membros
                    </span>
                    <Link
                      href="/membros/login?next=/checkout"
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      Já sou aluno? Entrar antes
                    </Link>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                        Criar senha (mín. 6 dígitos) *
                      </label>
                      <div className="relative">
                        <input
                          required
                          minLength={6}
                          type={showPassword ? "text" : "password"}
                          placeholder="Crie sua senha"
                          value={customerPassword}
                          onChange={(e) => setCustomerPassword(e.target.value)}
                          className="w-full h-12 pl-3.5 pr-11 rounded-xl border border-zinc-300 bg-white text-sm focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={
                            showPassword ? "Ocultar senha" : "Mostrar senha"
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 p-1"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1.5">
                        Confirmar senha *
                      </label>
                      <input
                        required
                        minLength={6}
                        type={showPassword ? "text" : "password"}
                        placeholder="Repita a senha"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full h-12 px-3.5 rounded-xl border border-zinc-300 bg-white text-sm focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-600 leading-relaxed">
                    Acesso privado: após o pagamento, use esse e-mail e senha para
                    entrar em <strong>/membros/login</strong>.
                  </p>
                </div>
              )}
            </div>

            {/* Seleção do Método de Pagamento (Somente Pix e Cartão via Mercado Pago) */}
            <div className="space-y-3 pt-2">
              <span className="block text-xs font-bold uppercase tracking-wide text-zinc-700">
                Forma de Pagamento
              </span>

              <div
                className={`grid gap-2.5 ${
                  allowedMethods.length > 1 ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                {allowedMethods.includes("pix") && (
                  <button
                    type="button"
                    onClick={() => setMethod("pix")}
                    className={`p-3.5 rounded-2xl border-2 text-left transition flex flex-col gap-1.5 ${
                      effectiveSelectedMethod === "pix"
                        ? "border-zinc-950 bg-zinc-950 text-white shadow-sm"
                        : "border-zinc-300 bg-white hover:border-zinc-400 text-zinc-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <PixIcon className="w-6 h-6" />
                      <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#0be80b] text-zinc-950">
                        Imediato
                      </span>
                    </div>
                    <div className="font-bold text-sm">Pix</div>
                    <div
                      className={`text-[11px] ${
                        effectiveSelectedMethod === "pix"
                          ? "text-zinc-300"
                          : "text-zinc-500"
                      }`}
                    >
                      QR Code na hora
                    </div>
                  </button>
                )}

                {allowedMethods.includes("credit_card") && (
                  <button
                    type="button"
                    onClick={() => setMethod("credit_card")}
                    className={`p-3.5 rounded-2xl border-2 text-left transition flex flex-col gap-1.5 ${
                      effectiveSelectedMethod === "credit_card"
                        ? "border-zinc-950 bg-zinc-950 text-white shadow-sm"
                        : "border-zinc-300 bg-white hover:border-zinc-400 text-zinc-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <CardIcon className="w-6 h-6" />
                      <span
                        className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          effectiveSelectedMethod === "credit_card"
                            ? "bg-zinc-800 text-[#0be80b]"
                            : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {maxGatewayInstallments > 1
                          ? `Até ${maxGatewayInstallments}x`
                          : "À vista"}
                      </span>
                    </div>
                    <div className="font-bold text-sm">Cartão</div>
                    <div
                      className={`text-[11px] ${
                        effectiveSelectedMethod === "credit_card"
                          ? "text-zinc-300"
                          : "text-zinc-500"
                      }`}
                    >
                      {maxGatewayInstallments > 1
                        ? `Crédito em até ${maxGatewayInstallments}x`
                        : "Crédito à vista (1x)"}
                    </div>
                  </button>
                )}
              </div>
            </div>

            {!gatewayAvailable && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Pagamentos via Mercado Pago estão temporariamente pausados no painel administrativo.
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}

            <TurnstileWidget
              theme="light"
              onToken={setTurnstileToken}
              resetKey={turnstileResetKey}
            />

            <button
              type="submit"
              disabled={submitting || !gatewayAvailable}
              className="w-full h-14 rounded-2xl bg-zinc-950 text-white font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                  Preparando pagamento...
                </>
              ) : effectiveSelectedMethod === "pix" ? (
                <>
                  <QrCode className="w-4 h-4 text-[#0be80b]" />
                  {`Gerar QR Code Pix · ${formatBRL(finalPriceCents)}`}
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 text-[#0be80b]" />
                  {`Preencher Cartão · ${formatBRL(finalPriceCents)}`}
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-2 text-xs text-zinc-500 pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Ambiente criptografado · Liberação automática pós-pagamento</span>
            </div>
          </form>
        </div>
      </main>

      {/* ================= MODAL DE PIX (QR CODE + COPIA E COLA CLEAN) ================= */}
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
            {/* Faixa superior fina da identidade GCP */}
            <div className="h-1.5 w-full bg-gradient-to-r from-zinc-950 via-[#0be80b] to-zinc-950 shrink-0" />

            {/* Header limpo com logo transparente */}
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
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 active:scale-90 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* Cartão compacto com valor e expiração */}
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

              {/* QR Code ou quadro Sandbox clean */}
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
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                      <QrCode className="w-7 h-7 text-emerald-700" />
                    </div>
                    <span className="text-xs font-extrabold text-zinc-900">
                      QR Code Pix Sandbox
                    </span>
                    <span className="text-[11px] text-zinc-500 leading-snug">
                      A imagem real aparece automaticamente ao ativar o token do Mercado Pago.
                    </span>
                  </div>
                )}
                <p className="text-xs text-zinc-600">
                  Escaneie no app do banco ou copie o código Pix abaixo.
                </p>
              </div>

              {/* Pix Copia e Cola */}
              {pixResult.pixQrCode && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Pix Copia e Cola
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-300 text-xs font-mono text-zinc-800 break-all max-h-20 overflow-y-auto select-all">
                    {pixResult.pixQrCode}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className={`w-full h-12 rounded-2xl font-extrabold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.99] ${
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

              {/* Status / Ação final */}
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
                    className="w-full h-11 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-emerald-700 transition"
                  >
                    Gerar Novo Pix
                  </button>
                </div>
              ) : pixResult.sandboxPreview ? (
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/checkout/sucesso?order=${pixResult.orderId}&sandbox=1`
                    )
                  }
                  className="w-full h-12 rounded-2xl border-2 border-emerald-600 bg-emerald-50 text-emerald-900 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-100 transition"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Simular Pagamento Pix Aprovado (Sandbox)
                </button>
              ) : (
                <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-zinc-700">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                  Pendente · aguarda pagamento por até {PAYMENT_PENDING_WINDOW_MINUTES} min
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL DE CARTÃO DE CRÉDITO CLEAN NO TEMA GCP ================= */}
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
            {/* Faixa superior fina da identidade GCP */}
            <div className="h-1.5 w-full bg-gradient-to-r from-zinc-950 via-[#0be80b] to-zinc-950 shrink-0" />

            {/* Header limpo com logo transparente */}
            <div className="px-5 py-3.5 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" href="" />
                <div className="min-w-0 border-l border-zinc-200 pl-3 flex items-center gap-2">
                  <CardIcon className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <span className="block font-display text-sm font-bold text-zinc-950 truncate">
                      Cartão de Crédito
                    </span>
                    {activeItemTitle && (
                      <span className="block text-[10px] font-semibold text-zinc-500 truncate">
                        {activeItemTitle}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={cardSubmitting}
                onClick={() => setCardModalOpen(false)}
                aria-label="Fechar modal de cartão"
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 active:scale-90 transition shrink-0 disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCardModalSubmit}
              className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4"
            >
              {/* Prévia compacta e elegante do cartão */}
              <div className="rounded-2xl bg-gradient-to-br from-zinc-950 via-[#121820] to-zinc-900 border border-zinc-800 p-4 text-white space-y-3 shadow-sm">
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
                    {formatBRL(finalPriceCents)}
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
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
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
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm uppercase focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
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
                      placeholder="MM/AA"
                      value={cardExpiry}
                      onChange={(e) =>
                        setCardExpiry(formatCardExpiryInput(e.target.value))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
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
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                      CPF do titular *
                    </label>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      value={cardHolderCpf}
                      onChange={(e) =>
                        setCardHolderCpf(formatCpfInput(e.target.value))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm font-mono focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-1">
                      Parcelamento *
                    </label>
                    <select
                      value={cardInstallments}
                      onChange={(e) =>
                        setCardInstallments(Number(e.target.value))
                      }
                      className="w-full h-11 px-3 rounded-xl border border-zinc-300 bg-zinc-50/50 text-xs sm:text-sm font-bold text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20"
                    >
                      {displayedInstallments.map((opt) => (
                        <option key={opt.installments} value={opt.installments}>
                          {opt.recommended_message}
                        </option>
                      ))}
                    </select>
                  </div>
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
                className="w-full h-12 rounded-2xl bg-zinc-950 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
              >
                {cardSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                    Validando e processando...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-[#0be80b]" />
                    Confirmar Pagamento · {formatBRL(finalPriceCents)}
                  </>
                )}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  {mpPublicKey
                    ? "Tokenização segura direta via Mercado Pago (PCI-DSS)"
                    : "Checkout preparado para tokenização Mercado Pago · Atualmente em Sandbox"}
                </span>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
