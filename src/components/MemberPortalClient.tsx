"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileEdit,
  FileText,
  Home,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Play,
  Receipt,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CoursePlayerClient } from "@/components/CoursePlayerClient";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { PushOptInPopup } from "@/components/PushOptInPopup";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatDateTimeSecondsBR,
  formatIntervalLabel,
  formatPhoneInput,
  getDaysRemaining,
  getElapsedDaysSince,
  getIntervalDurationDays,
} from "@/lib/format";
import {
  downloadPaymentReceiptPdf,
  formatGatewayMethodText,
  getReceiptStatusMeta,
  type PaymentReceiptDetails,
} from "@/lib/receipt-pdf";
import {
  computePaymentExpiresAt,
  getPaymentCancellationDisplay,
  translateMercadoPagoStatusDetail,
} from "@/lib/payment-reasons";
import { createClient } from "@/lib/supabase/client";
import {
  clearServerSessionCookie,
  clearSessionBackup,
} from "@/lib/supabase/session-persistence";
import type {
  CourseWithCurriculum,
  LessonProgress,
  MemberBroadcast,
  Payment,
  Plan,
  Profile,
  ProfileChangeField,
  ProfileChangeRequest,
  RefundRequest,
  SiteSettings,
  Subscription,
} from "@/types/database";

interface MemberPortalClientProps {
  isPreviewMode: boolean;
  settings: SiteSettings;
  profile: Profile;
  courses: CourseWithCurriculum[];
  plans: Plan[];
  subscriptions: Subscription[];
  payments: Payment[];
  progress: LessonProgress[];
  broadcasts: MemberBroadcast[];
  refundRequests: RefundRequest[];
  profileChangeRequests: ProfileChangeRequest[];
  unlockedCourseIds: string[];
  initialTab?: string;
}

const COVER_THEMES = [
  {
    bg: "from-[#09110d] via-[#102218] to-[#080a0c]",
    glow: "bg-emerald-500/20",
    accent: "rgba(11,232,11,0.08)",
  },
  {
    bg: "from-[#081116] via-[#0d222b] to-[#080a0c]",
    glow: "bg-cyan-400/20",
    accent: "rgba(34,211,238,0.07)",
  },
  {
    bg: "from-[#12100b] via-[#1f1a10] to-[#080a0c]",
    glow: "bg-amber-400/15",
    accent: "rgba(251,191,36,0.06)",
  },
];

function HotmartCourseCover({
  course,
  index,
  isUnlocked,
  percent,
  brandName,
}: {
  course: CourseWithCurriculum;
  index: number;
  isUnlocked: boolean;
  percent: number;
  brandName: string;
}) {
  const theme = COVER_THEMES[index % COVER_THEMES.length];
  const totalLessons = course.modules.reduce((s, m) => s + m.lessons.length, 0);

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-[#080a0c] flex flex-col justify-between select-none">
      {course.thumbnail_url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={course.thumbnail_url}
            alt={course.title}
            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
              !isUnlocked ? "opacity-55 grayscale-[30%]" : ""
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/35" />
        </>
      ) : (
        <div className={`absolute inset-0 bg-gradient-to-br ${theme.bg}`}>
          {/* Faixa diagonal sutil de estúdio automotivo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `linear-gradient(125deg, transparent 36%, ${theme.accent} 50%, transparent 64%)`,
            }}
          />
          {/* Luz suave central atrás da logo */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-28 rounded-full blur-3xl ${theme.glow}`}
          />
        </div>
      )}

      {/* Topo da capa: Categoria + Status */}
      <div className="relative z-10 flex items-center justify-between gap-2 p-3.5">
        <span className="px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-md border border-white/10 text-[10px] font-extrabold uppercase tracking-wider text-[#0be80b] truncate max-w-[62%]">
          {course.category}
        </span>

        {isUnlocked ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/75 backdrop-blur-md border border-[#0be80b]/45 text-[#0be80b] text-[10px] font-extrabold uppercase shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            Liberado
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-zinc-300 text-[10px] font-bold uppercase shrink-0">
            <Lock className="w-3 h-3" />
            Bloqueado
          </span>
        )}
      </div>

      {/* Centro da capa com a logo oficial da GCP ACADEMY */}
      {!course.thumbnail_url && (
        <div className="relative z-10 flex-1 flex items-center justify-center px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/gcp-academy-logo.png"
            alt={brandName}
            className={`h-16 sm:h-20 w-auto object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.85)] transition-transform duration-300 group-hover:scale-105 ${
              !isUnlocked ? "opacity-65 grayscale-[25%]" : ""
            }`}
          />
        </div>
      )}

      {/* Rodapé da capa: selo da trilha + botão Play discreto */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 pb-3.5">
        <span className="px-2.5 py-1 rounded-lg bg-black/45 backdrop-blur-md border border-white/10 text-[10px] font-semibold text-zinc-200 truncate">
          {course.modules.length}{" "}
          {course.modules.length === 1 ? "módulo" : "módulos"} · {totalLessons}{" "}
          {totalLessons === 1 ? "aula" : "aulas"}
        </span>

        <span
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 group-hover:scale-110 ${
            isUnlocked
              ? "bg-zinc-950/85 border border-[#0be80b]/60 text-[#0be80b] shadow-[0_6px_18px_rgba(0,0,0,0.55)] group-hover:bg-[#0be80b] group-hover:text-zinc-950"
              : "bg-white/15 backdrop-blur-md border border-white/20 text-white"
          }`}
        >
          {isUnlocked ? (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          ) : (
            <Lock className="w-4 h-4" />
          )}
        </span>
      </div>

      {/* Barra de progresso colada na base da capa estilo Hotmart */}
      {isUnlocked && (
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10 z-20">
          <div
            className="h-full bg-[#0be80b] transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type MemberTab =
  | "inicio"
  | "cursos"
  | "materiais"
  | "progresso"
  | "assinatura"
  | "perfil";

const VALID_MEMBER_TABS: MemberTab[] = [
  "inicio",
  "cursos",
  "materiais",
  "progresso",
  "assinatura",
  "perfil",
];

export function MemberPortalClient({
  settings,
  profile,
  courses,
  plans,
  subscriptions,
  payments: initialPayments,
  progress: initialProgress,
  broadcasts,
  refundRequests: initialRefunds,
  profileChangeRequests: initialProfileChanges,
  unlockedCourseIds,
  initialTab,
}: MemberPortalClientProps) {
  const router = useRouter();
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const resolvedInitialTab: MemberTab =
    initialTab && VALID_MEMBER_TABS.includes(initialTab as MemberTab)
      ? (initialTab as MemberTab)
      : "inicio";
  const [activeTab, setActiveTab] = useState<MemberTab>(resolvedInitialTab);
  const [progress, setProgress] = useState<LessonProgress[]>(initialProgress);
  const [activeCourseView, setActiveCourseView] = useState<{
    slug: string;
    fromTab: MemberTab;
    lessonId?: string;
  } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    function onPopState(e: PopStateEvent) {
      const state = e.state as {
        __gcpCourseView?: {
          slug: string;
          fromTab: MemberTab;
          lessonId?: string;
        };
      } | null;
      setActiveCourseView(state?.__gcpCourseView || null);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [courseFilter, setCourseFilter] = useState<"all" | "unlocked" | "locked">("all");

  const [phone, setPhone] = useState(profile.phone || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [changeRequests, setChangeRequests] = useState<ProfileChangeRequest[]>(
    initialProfileChanges
  );
  const [changeField, setChangeField] = useState<ProfileChangeField>("email");
  const [changeValue, setChangeValue] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [submittingChange, setSubmittingChange] = useState(false);
  const [changeFeedback, setChangeFeedback] = useState<string | null>(null);

  const [pushLoading, setPushLoading] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const [refundRequests, setRefundRequests] = useState<RefundRequest[]>(initialRefunds);
  const [refundReasons, setRefundReasons] = useState<Record<string, string>>({});
  const [submittingRefundId, setSubmittingRefundId] = useState<string | null>(null);
  const [refundFeedback, setRefundFeedback] = useState<string | null>(null);

  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [receiptData, setReceiptData] = useState<PaymentReceiptDetails | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const unlockedSet = useMemo(() => new Set(unlockedCourseIds), [unlockedCourseIds]);
  const completedLessonIds = useMemo(
    () => new Set(progress.filter((p) => p.completed).map((p) => p.lesson_id)),
    [progress]
  );

  const activeSub =
    subscriptions.find((s) => s.status === "active" || s.status === "past_due") ||
    subscriptions[0] ||
    null;

  const subInterval = activeSub?.plan?.billing_interval || "month";
  const subDaysLeft = activeSub?.current_period_end
    ? getDaysRemaining(activeSub.current_period_end)
    : null;
  const isSubExpired = Boolean(
    activeSub &&
      ((subDaysLeft !== null && subDaysLeft < 0) ||
        activeSub.status === "past_due" ||
        activeSub.status === "cancelled")
  );
  const isSubExpiringSoon = Boolean(
    activeSub && !isSubExpired && subDaysLeft !== null && subDaysLeft <= 5
  );
  const renewPlanSlug = activeSub?.plan?.slug || plans[0]?.slug || "";
  const subDurationDays = getIntervalDurationDays(subInterval);
  const subCyclePercent =
    subDaysLeft !== null && subDurationDays
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(((subDurationDays - Math.max(0, subDaysLeft)) / subDurationDays) * 100)
          )
        )
      : 0;

  // Estatísticas globais do aluno
  const stats = useMemo(() => {
    const unlockedCourses = courses.filter((c) => unlockedSet.has(c.id));
    const totalLessonsUnlocked = unlockedCourses.reduce(
      (sum, c) => sum + c.modules.reduce((ms, m) => ms + m.lessons.length, 0),
      0
    );
    const totalMinutesUnlocked = unlockedCourses.reduce(
      (sum, c) =>
        sum +
        c.modules.reduce(
          (ms, m) => ms + m.lessons.reduce((ls, l) => ls + l.duration_minutes, 0),
          0
        ),
      0
    );
    const completedUnlocked = unlockedCourses.reduce(
      (sum, c) =>
        sum +
        c.modules.reduce(
          (ms, m) =>
            ms + m.lessons.filter((l) => completedLessonIds.has(l.id)).length,
          0
        ),
      0
    );
    const overallPercent =
      totalLessonsUnlocked > 0
        ? Math.round((completedUnlocked / totalLessonsUnlocked) * 100)
        : 0;

    // Curso sugerido para "Continuar de onde parou"
    const continueCourse =
      unlockedCourses.find((c) => {
        const lessons = c.modules.flatMap((m) => m.lessons);
        const done = lessons.filter((l) => completedLessonIds.has(l.id)).length;
        return done > 0 && done < lessons.length;
      }) || unlockedCourses[0] || null;

    // Todos os materiais PDF das aulas dos cursos liberados
    const allMaterials = unlockedCourses.flatMap((c) =>
      c.modules.flatMap((m) =>
        m.lessons.flatMap((l) =>
          (l.materials || []).map((mat) => ({
            ...mat,
            courseTitle: c.title,
            courseSlug: c.slug,
            lessonTitle: l.title,
          }))
        )
      )
    );

    return {
      unlockedCourses,
      totalLessonsUnlocked,
      totalMinutesUnlocked,
      completedUnlocked,
      overallPercent,
      continueCourse,
      allMaterials,
    };
  }, [courses, unlockedSet, completedLessonIds]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const unlocked = unlockedSet.has(c.id);
      if (courseFilter === "unlocked") return unlocked;
      if (courseFilter === "locked") return !unlocked;
      return true;
    });
  }, [courses, unlockedSet, courseFilter]);

  const whatsappDigits = (settings.support_whatsapp || "5548999578589").replace(
    /\D/g,
    ""
  );
  const whatsappUrl = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
    `Olá! Sou aluno da ${settings.brand_name} (${profile.email}) e preciso de suporte.`
  )}`;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await fetch("/api/member/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (res.ok) {
        setProfileMsg("WhatsApp atualizado no seu perfil e sincronizado com o suporte!");
        router.refresh();
      } else {
        setProfileMsg("Não foi possível atualizar o WhatsApp agora.");
      }
    } catch {
      setProfileMsg("Erro ao atualizar WhatsApp.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSubmitProfileChange(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingChange(true);
    setChangeFeedback(null);
    try {
      const res = await fetch("/api/member/profile-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fieldName: changeField,
          requestedValue: changeValue,
          reason: changeReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChangeFeedback(data.error || "Não foi possível enviar a solicitação.");
        return;
      }
      if (data.request) {
        setChangeRequests((prev) => [data.request as ProfileChangeRequest, ...prev]);
      }
      setChangeValue("");
      setChangeReason("");
      setChangeFeedback(
        "Solicitação enviada! A equipe administrativa irá analisar e retornar por aqui."
      );
    } catch {
      setChangeFeedback("Erro de conexão ao enviar solicitação.");
    } finally {
      setSubmittingChange(false);
    }
  }

  async function handleEnablePush() {
    setPushMsg(null);
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPushMsg("Seu navegador não suporta notificações push.");
      return;
    }

    const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublic) {
      setPushMsg("Chave VAPID pública não configurada.");
      return;
    }

    setPushLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushMsg("Permissão de notificação negada no navegador.");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublic),
      });

      const subJson = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subJson),
      });

      if (res.ok) {
        setPushEnabled(true);
        setPushMsg("Notificações Push ativadas neste aparelho!");
      } else {
        setPushMsg("Não foi possível registrar seu dispositivo.");
      }
    } catch {
      setPushMsg("Erro ao ativar notificações push.");
    } finally {
      setPushLoading(false);
    }
  }

  async function handleSubmitRefund(payment: Payment) {
    const reason = (refundReasons[payment.id] || "").trim();
    if (reason.length < 5) {
      setRefundFeedback("Por favor, descreva o motivo/observação da solicitação.");
      return;
    }

    setSubmittingRefundId(payment.id);
    setRefundFeedback(null);

    try {
      const res = await fetch("/api/member/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: payment.id, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRefundFeedback(data.error || "Não foi possível enviar a solicitação.");
        return;
      }

      const created: RefundRequest = data.request || {
        id: `ref-${Date.now()}`,
        user_id: profile.id,
        payment_id: payment.id,
        customer_name: payment.customer_name,
        customer_email: payment.customer_email,
        amount_cents: payment.amount_cents,
        purchase_date: payment.paid_at || payment.created_at,
        days_since_purchase: getElapsedDaysSince(payment.paid_at || payment.created_at),
        reason,
        status: "pending",
        admin_notes: null,
        reviewed_at: null,
        created_at: new Date().toISOString(),
      };

      setRefundRequests((prev) => [created, ...prev]);
      setRefundFeedback("Solicitação de reembolso enviada ao administrador para análise.");
    } catch {
      setRefundFeedback("Erro ao enviar solicitação de reembolso.");
    } finally {
      setSubmittingRefundId(null);
    }
  }

  function buildFallbackReceipt(pay: Payment): PaymentReceiptDetails {
    const planTitle = pay.plan_id
      ? plans.find((p) => p.id === pay.plan_id)?.name
      : null;
    const courseTitle = pay.course_id
      ? courses.find((c) => c.id === pay.course_id)?.title
      : null;
    const cancelInfo = getPaymentCancellationDisplay(pay);
    const expiresAtIso = computePaymentExpiresAt(pay.created_at, pay.expires_at);

    return {
      paymentId: pay.id,
      gatewayProvider: "Mercado Pago",
      gatewayLive: false,
      gatewayTransactionId:
        pay.mp_payment_id ||
        pay.mp_preapproval_id ||
        pay.mp_preference_id ||
        null,
      externalReference: pay.id,
      authorizationCode: null,
      e2eTransactionId: null,
      payerBankName: null,
      ticketUrl: null,
      status: pay.status,
      statusDetail:
        cancelInfo.reason ||
        translateMercadoPagoStatusDetail(pay.gateway_status_detail) ||
        (pay.status === "approved"
          ? "Pagamento confirmado e creditado"
          : pay.status === "pending"
          ? "Aguardando confirmação"
          : null),
      amountCents: pay.amount_cents,
      originalAmountCents: pay.amount_cents + (pay.discount_cents || 0),
      discountCents: pay.discount_cents || 0,
      couponCode: pay.coupon_code || null,
      currency: "BRL",
      method: pay.method,
      gatewayMethodId: pay.method === "pix" ? "pix" : "credit_card",
      gatewayMethodType:
        pay.method === "pix" ? "bank_transfer" : "credit_card",
      installments: 1,
      cardLastFour: null,
      statementDescriptor: settings.brand_name,
      createdAt: pay.created_at,
      paidAt: pay.paid_at,
      expiresAt: expiresAtIso,
      cancelledAt: pay.cancelled_at || null,
      cancellationReason: cancelInfo.reason,
      gatewayStatus: pay.gateway_status || pay.status,
      gatewayStatusDetail: pay.gateway_status_detail || null,
      itemType: pay.item_type,
      itemTitle:
        pay.custom_product_name ||
        planTitle ||
        courseTitle ||
        (pay.item_type === "plan"
          ? `Assinatura ${settings.brand_name}`
          : pay.item_type === "custom"
          ? "Produto Avulso"
          : "Curso Avulso"),
      customerName: pay.customer_name || profile.full_name || "Aluno",
      customerEmail: pay.customer_email || profile.email,
      customerDocumentMasked: null,
      issuerBrand: settings.brand_name,
      issuerEmail:
        !settings.support_email ||
        settings.support_email === "contato@mentoriagcp.com.br"
          ? "cursogcp@proton.me"
          : settings.support_email,
      issuerAddress: settings.workshop_address || "",
    };
  }

  async function fetchLiveGatewayReceipt(pay: Payment) {
    setReceiptLoading(true);
    setReceiptError(null);
    try {
      const res = await fetch(`/api/member/payments/${pay.id}/receipt`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.receipt) {
        const r = data.receipt as PaymentReceiptDetails;
        setReceiptData(r);
        if (data.reconciledStatus && data.reconciledStatus !== pay.status) {
          setPayments((prev) =>
            prev.map((item) =>
              item.id === pay.id
                ? {
                    ...item,
                    status: data.reconciledStatus,
                    paid_at: r.paidAt || item.paid_at,
                    cancelled_at: r.cancelledAt || item.cancelled_at,
                    cancellation_reason:
                      r.cancellationReason || item.cancellation_reason,
                    gateway_status: r.gatewayStatus || item.gateway_status,
                    gateway_status_detail:
                      r.gatewayStatusDetail || item.gateway_status_detail,
                  }
                : item
            )
          );
        }
      } else if (!res.ok) {
        setReceiptError(
          data.error || "Não foi possível consultar o gateway no momento."
        );
      }
    } catch {
      setReceiptError("Erro de conexão ao consultar o gateway.");
    } finally {
      setReceiptLoading(false);
    }
  }

  function openPaymentReceipt(pay: Payment) {
    setSelectedPayment(pay);
    setReceiptData(buildFallbackReceipt(pay));
    void fetchLiveGatewayReceipt(pay);
  }

  function closePaymentReceipt() {
    setSelectedPayment(null);
    setReceiptData(null);
    setReceiptError(null);
    setCopiedField(null);
  }

  async function handleCopyReceiptField(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback silencioso em navegadores restritos
    }
  }

  async function handleDownloadReceiptPdf() {
    if (!receiptData || generatingPdf) return;
    setGeneratingPdf(true);
    try {
      await downloadPaymentReceiptPdf(receiptData);
    } catch {
      setReceiptError("Não foi possível gerar o PDF do comprovante agora.");
    } finally {
      setGeneratingPdf(false);
    }
  }

  async function handleSignOut() {
    clearSessionBackup("member");
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut({ scope: "local" });
    }
    await clearServerSessionCookie("member");
    window.location.assign("/membros/login");
  }

  function handleCourseProgressChange(
    lessonId: string,
    courseId: string,
    completed: boolean
  ) {
    const completedAt = completed ? new Date().toISOString() : null;
    setProgress((prev) => {
      const exists = prev.some((p) => p.lesson_id === lessonId);
      if (exists) {
        return prev.map((p) =>
          p.lesson_id === lessonId
            ? { ...p, completed, completed_at: completedAt }
            : p
        );
      }
      return [
        ...prev,
        {
          id: `prog-local-${lessonId}`,
          user_id: profile.id,
          lesson_id: lessonId,
          course_id: courseId,
          completed,
          completed_at: completedAt,
        },
      ];
    });
  }

  function openCourseInstant(
    slug: string,
    fromTab: MemberTab,
    lessonId?: string
  ) {
    const nextView = { slug, fromTab, lessonId };
    setActiveCourseView(nextView);
    setSidebarOpen(false);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams({ from: fromTab });
      if (lessonId) params.set("lesson", lessonId);
      const targetUrl = `/membros/curso/${slug}?${params.toString()}`;
      window.history.pushState(
        { ...(window.history.state || {}), __gcpCourseView: nextView },
        "",
        targetUrl
      );
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function closeCourseInstant() {
    const returnTab = activeCourseView?.fromTab || activeTab;
    setActiveCourseView(null);
    setActiveTab(returnTab);
    if (typeof window !== "undefined") {
      const returnUrl =
        returnTab === "inicio" ? "/membros" : `/membros?tab=${returnTab}`;
      window.history.replaceState(
        { ...(window.history.state || {}), __gcpCourseView: undefined },
        "",
        returnUrl
      );
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function selectTab(next: MemberTab) {
    setActiveCourseView(null);
    setActiveTab(next);
    setSidebarOpen(false);
    if (typeof window !== "undefined") {
      const targetUrl = next === "inicio" ? "/membros" : `/membros?tab=${next}`;
      window.history.replaceState(
        { ...(window.history.state || {}), __gcpCourseView: undefined },
        "",
        targetUrl
      );
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  const navItems: { id: MemberTab; label: string; icon: typeof Home; badge?: string }[] = [
    { id: "inicio", label: "Início", icon: Home },
    { id: "cursos", label: "Meus Cursos", icon: BookOpen, badge: String(stats.unlockedCourses.length) },
    { id: "materiais", label: "Mural & PDFs", icon: Megaphone, badge: broadcasts.length > 0 ? String(broadcasts.length) : undefined },
    { id: "progresso", label: "Progresso", icon: BarChart3 },
    { id: "assinatura", label: "Assinatura", icon: CreditCard },
    { id: "perfil", label: "Meu Perfil", icon: User },
  ];

  // Itens fixos do menu flutuante inferior no mobile (4 atalhos diretos + Botão Menu lateral)
  const floatingDockItems: { id: MemberTab; label: string; icon: typeof Home }[] = [
    { id: "inicio", label: "Início", icon: Home },
    { id: "cursos", label: "Cursos", icon: BookOpen },
    { id: "materiais", label: "PDFs", icon: FileText },
    { id: "assinatura", label: "Plano", icon: CreditCard },
  ];

  const activeCourseObj = activeCourseView
    ? courses.find((c) => c.slug === activeCourseView.slug) || null
    : null;

  if (activeCourseObj && activeCourseView) {
    return (
      <CoursePlayerClient
        key={`${activeCourseObj.id}-${activeCourseView.lessonId || "first"}`}
        course={activeCourseObj}
        hasAccess={unlockedSet.has(activeCourseObj.id)}
        initialCompletedIds={Array.from(completedLessonIds)}
        initialLessonId={activeCourseView.lessonId}
        backHref={
          activeCourseView.fromTab === "inicio"
            ? "/membros"
            : `/membros?tab=${activeCourseView.fromTab}`
        }
        onBack={closeCourseInstant}
        onProgressChange={handleCourseProgressChange}
      />
    );
  }

  if (selectedPayment && receiptData) {
    const statusMeta = getReceiptStatusMeta(receiptData.status);
    return (
      <div className="min-h-[100dvh] bg-zinc-100 text-zinc-900 flex flex-col">
        <header className="bg-white/95 backdrop-blur border-b border-zinc-200 sticky top-0 z-30">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={closePaymentReceipt}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar para Assinatura
            </button>

            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:block">
                <BrandLogo size="sm" href="" />
              </div>
              <div className="min-w-0 sm:border-l sm:border-zinc-200 sm:pl-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Comprovante Oficial
                </div>
                <h1 className="font-display text-sm sm:text-base font-bold text-zinc-950 truncate">
                  Detalhes da Transação
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void fetchLiveGatewayReceipt(selectedPayment)}
              disabled={receiptLoading}
              title="Atualizar dados do gateway"
              className="h-9 px-3 rounded-xl border border-zinc-300 bg-white inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 disabled:opacity-40 transition shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${receiptLoading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
          {/* Status + fonte em tempo real */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              style={{
                backgroundColor: statusMeta.bg,
                borderColor: statusMeta.border,
                color: statusMeta.text,
              }}
              className="px-3.5 py-1.5 rounded-full border text-xs font-extrabold uppercase tracking-wide"
            >
              {statusMeta.label}
            </span>

            {receiptLoading ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-zinc-200 text-xs font-semibold text-zinc-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Consultando {receiptData.gatewayProvider}...
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${
                  receiptData.gatewayLive
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-white border-zinc-200 text-zinc-700"
                }`}
              >
                {receiptData.gatewayLive
                  ? `✓ Ao vivo · ${receiptData.gatewayProvider}`
                  : `Registro · ${receiptData.gatewayProvider}`}
              </span>
            )}
          </div>

          {receiptError && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {receiptError}
            </div>
          )}

          {receiptData.cancellationReason && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-xs text-red-900 space-y-1">
              <div className="font-extrabold uppercase tracking-wider text-[10px] text-red-700">
                {receiptData.status === "pending"
                  ? "Falha identificada na tentativa com a Gateway"
                  : "Motivo do Cancelamento"}
              </div>
              <div className="font-semibold">{receiptData.cancellationReason}</div>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Coluna esquerda: Valor, método e ações */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl bg-zinc-950 text-white p-6 space-y-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Valor pago
                    </div>
                    <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#0be80b] mt-1">
                      {formatBRL(receiptData.amountCents)}
                    </div>
                    {receiptData.discountCents > 0 && (
                      <div className="text-xs text-zinc-300 mt-1">
                        Original {formatBRL(receiptData.originalAmountCents)} · Cupom{" "}
                        <strong>{receiptData.couponCode || "Aplicado"}</strong> (-
                        {formatBRL(receiptData.discountCents)})
                      </div>
                    )}
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                    <PaymentMethodIcon
                      method={selectedPayment.method}
                      className="w-7 h-7"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
                  <span className="font-semibold text-white">
                    {formatGatewayMethodText(receiptData)}
                  </span>
                  {receiptData.statusDetail && (
                    <span className="text-[11px] text-emerald-400 font-medium">
                      {receiptData.statusDetail}
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-zinc-200 p-4 space-y-2.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => void handleDownloadReceiptPdf()}
                  disabled={generatingPdf}
                  className="w-full h-12 px-4 rounded-2xl bg-zinc-950 text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60"
                >
                  {generatingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                      Gerando PDF...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-[#0be80b]" />
                      Gerar PDF do Comprovante
                    </>
                  )}
                </button>

                {receiptData.ticketUrl && (
                  <a
                    href={receiptData.ticketUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 px-4 rounded-2xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 transition"
                  >
                    Abrir no Mercado Pago
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
                  </a>
                )}
              </div>
            </div>

            {/* Coluna direita: Dados completos do Gateway */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-zinc-200 divide-y divide-zinc-200/80 text-xs sm:text-sm shadow-sm overflow-hidden">
              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">Produto / Plano</span>
                <span className="font-bold text-zinc-950 text-right">
                  {receiptData.itemTitle}
                </span>
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  Data e horário do pedido
                </span>
                <span className="font-semibold text-zinc-900 text-right">
                  {formatDateTimeSecondsBR(receiptData.createdAt)}
                </span>
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  Confirmação / Status
                </span>
                <span className="font-semibold text-zinc-900 text-right">
                  {receiptData.paidAt
                    ? formatDateTimeSecondsBR(receiptData.paidAt)
                    : receiptData.cancelledAt
                    ? `Cancelado em ${formatDateTimeSecondsBR(receiptData.cancelledAt)}`
                    : receiptData.status === "cancelled"
                    ? "Cancelado (prazo 30 min / gateway)"
                    : "Aguardando confirmação (até 30 min)"}
                </span>
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  ID no Gateway ({receiptData.gatewayProvider})
                </span>
                {receiptData.gatewayTransactionId ? (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyReceiptField(
                        "gw",
                        receiptData.gatewayTransactionId!
                      )
                    }
                    className="inline-flex items-center gap-1.5 font-mono font-bold text-zinc-950 hover:text-emerald-700 text-right break-all"
                  >
                    <span>{receiptData.gatewayTransactionId}</span>
                    {copiedField === "gw" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                  </button>
                ) : (
                  <span className="text-zinc-500 font-medium">
                    Pedido local / Sandbox
                  </span>
                )}
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">ID do Pedido</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyReceiptField("order", receiptData.paymentId)
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
                >
                  <span>{receiptData.paymentId}</span>
                  {copiedField === "order" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  )}
                </button>
              </div>

              {receiptData.e2eTransactionId && (
                <div className="p-4 flex items-center justify-between gap-3">
                  <span className="text-zinc-500 font-medium shrink-0">
                    ID EndToEnd / Transação
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyReceiptField("e2e", receiptData.e2eTransactionId!)
                    }
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
                  >
                    <span>{receiptData.e2eTransactionId}</span>
                    {copiedField === "e2e" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                  </button>
                </div>
              )}

              {receiptData.authorizationCode && (
                <div className="p-4 flex items-center justify-between gap-3">
                  <span className="text-zinc-500 font-medium shrink-0">
                    Código de Autorização
                  </span>
                  <span className="font-mono font-bold text-zinc-950">
                    {receiptData.authorizationCode}
                  </span>
                </div>
              )}

              {receiptData.payerBankName && (
                <div className="p-4 flex items-center justify-between gap-3">
                  <span className="text-zinc-500 font-medium shrink-0">
                    Instituição Pagadora
                  </span>
                  <span className="font-semibold text-zinc-900 text-right">
                    {receiptData.payerBankName}
                  </span>
                </div>
              )}

              <div className="p-4 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">Pagador</span>
                <div className="text-right">
                  <div className="font-bold text-zinc-950">
                    {receiptData.customerName}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {receiptData.customerEmail}
                    {receiptData.customerDocumentMasked
                      ? ` · CPF ${receiptData.customerDocumentMasked}`
                      : ""}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 pb-28 lg:pb-12">
      <PushOptInPopup
        userId={profile.id}
        role="member"
        userName={profile.full_name}
      />
      {/* Top Header Limpo Mobile-First */}
      <header className="bg-white/95 backdrop-blur border-b border-zinc-300/80 shadow-xs sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden h-10 w-10 rounded-xl border border-zinc-300 bg-zinc-100/80 flex items-center justify-center text-zinc-800 hover:bg-zinc-200/70 active:scale-90 transition-all duration-300"
            >
              <Menu
                className={`w-5 h-5 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  sidebarOpen ? "rotate-90 scale-90" : "rotate-0 scale-100"
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => selectTab("inicio")}
              aria-label="Ir para o início da Área do Aluno"
              className="inline-flex items-center shrink-0 focus:outline-none"
            >
              <BrandLogo size="sm" href="" />
            </button>
            <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-md bg-zinc-950 text-[#0be80b] text-[10px] font-bold uppercase tracking-wider">
              Área do Aluno
            </span>
          </div>

          <div className="flex items-center gap-2">
            {profile.role === "admin" && (
              <Link
                href="/nadmin"
                className="h-9 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-100 transition"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin Geral</span>
                <span className="sm:hidden">Admin</span>
              </Link>
            )}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex h-9 px-3 rounded-xl border border-zinc-200 bg-white text-zinc-700 text-xs font-semibold items-center gap-1.5 hover:bg-zinc-50 transition"
            >
              <WhatsAppIcon className="w-4 h-4" />
              Suporte
            </a>
            <button
              type="button"
              onClick={() => selectTab("perfil")}
              className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-100/80 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-200/70 transition"
            >
              <span className="w-5 h-5 rounded-full bg-zinc-950 text-[#0be80b] text-[10px] font-extrabold inline-flex items-center justify-center">
                {(profile.full_name?.[0] || profile.email[0] || "M").toUpperCase()}
              </span>
              <span className="hidden sm:inline max-w-[110px] truncate">
                {profile.full_name?.split(" ")[0] || "Aluno"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Layout principal com Barra Lateral Desktop + Conteúdo */}
      <div className="max-w-7xl mx-auto px-4 pt-5 lg:grid lg:grid-cols-12 lg:gap-6">
        {/* Barra Lateral Fixa (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="bg-white rounded-2xl border border-zinc-300/90 p-3 space-y-4 sticky top-22 shadow-sm">
            {/* Mini perfil na sidebar */}
            <div className="p-3 rounded-xl bg-zinc-100/80 border border-zinc-200 space-y-1">
              <div className="font-bold text-sm text-zinc-950 truncate">
                {profile.full_name || `Aluno ${settings.brand_name}`}
              </div>
              <div className="text-[11px] text-zinc-500 truncate">{profile.email}</div>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800 uppercase">
                  {activeSub ? activeSub.plan?.name || "Assinante Ativo" : "Acesso por Curso"}
                </span>
              </div>
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full h-11 px-3.5 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition ${
                      active
                        ? "bg-zinc-950 text-white"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <item.icon className={`w-4 h-4 ${active ? "text-[#0be80b]" : ""}`} />
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-zinc-800 text-[#0be80b]"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-zinc-100 space-y-1.5 text-xs">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-10 px-3 rounded-xl text-zinc-700 hover:bg-zinc-50 font-semibold flex items-center gap-2.5"
              >
                <WhatsAppIcon className="w-4 h-4" />
                Suporte no WhatsApp
              </a>
              <Link
                href="/termos-e-politicas"
                className="w-full h-10 px-3 rounded-xl text-zinc-600 hover:bg-zinc-50 font-semibold flex items-center gap-2.5"
              >
                <ShieldCheck className="w-4 h-4 text-zinc-400" />
                Termos e Reembolso
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-10 px-3 rounded-xl text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2.5"
              >
                <LogOut className="w-4 h-4" />
                Sair da conta
              </button>
            </div>
          </div>
        </aside>

        {/* Conteúdo Principal */}
        <main className="lg:col-span-9 space-y-6">
          {/* ================= ABA 1: INÍCIO ================= */}
          {activeTab === "inicio" && (
            <div className="space-y-5">
              {/* Hero do Aluno estilo Campus */}
              <section className="relative overflow-hidden rounded-2xl bg-zinc-950 text-white p-5 sm:p-7 border border-zinc-800 shadow-sm">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 right-0 w-72 h-72 rounded-full bg-emerald-600/15 blur-3xl"
                />
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-1.5">
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0be80b]">
                      <Award className="w-3.5 h-3.5" />
                      {activeSub
                        ? `${activeSub.plan?.name || "Assinatura"} (${formatIntervalLabel(subInterval)})${
                            subDaysLeft !== null
                              ? subDaysLeft >= 0
                                ? ` · Faltam ${subDaysLeft} dia(s)`
                                : ` · Vencida há ${Math.abs(subDaysLeft)}d`
                              : " · Vitalício"
                          }`
                        : `Área do Aluno · ${settings.brand_name}`}
                    </span>
                    <h1 className="font-sans text-2xl sm:text-3xl font-extrabold tracking-tight">
                      Olá, {profile.full_name?.split(" ")[0] || "Mecânico"}!
                    </h1>
                    <p className="text-xs sm:text-sm text-zinc-300 max-w-lg">
                      Continue suas aulas direto do celular na bancada ou acesse documentos e materiais complementares.
                    </p>
                  </div>

                  {/* Card de progresso geral compacto */}
                  <div className="bg-zinc-900/95 border border-zinc-800 rounded-2xl p-4 sm:min-w-[215px] space-y-2 shrink-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400 font-semibold">Progresso Geral</span>
                      <span className="font-sans font-extrabold text-[#0be80b]">
                        {stats.overallPercent}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#16a34a] to-[#0be80b] rounded-full transition-all"
                        style={{ width: `${stats.overallPercent}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {stats.completedUnlocked} de {stats.totalLessonsUnlocked} aulas concluídas
                    </div>
                  </div>
                </div>
              </section>

              {isSubExpired && renewPlanSlug && (
                <section className="rounded-2xl border-2 border-red-400 bg-red-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                  <div className="space-y-0.5">
                    <div className="font-sans font-extrabold text-sm sm:text-base text-red-900">
                      Sua assinatura expirou
                    </div>
                    <p className="text-xs text-red-800">
                      Renove agora para restaurar imediatamente o acesso completo às trilhas e materiais.
                    </p>
                  </div>
                  <Link
                    href={`/checkout?type=plan&slug=${renewPlanSlug}`}
                    className="h-11 px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 transition"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Renovar Assinatura
                  </Link>
                </section>
              )}

              {/* Card Continuar Assistindo estilo Hotmart */}
              {stats.continueCourse ? (() => {
                const c = stats.continueCourse;
                const lessons = c.modules.flatMap((m) => m.lessons);
                const done = lessons.filter((l) => completedLessonIds.has(l.id)).length;
                const pct = lessons.length > 0 ? Math.round((done / lessons.length) * 100) : 0;

                return (
                  <Link
                    href={`/membros/curso/${c.slug}?from=inicio`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        openCourseInstant(c.slug, "inicio");
                      }
                    }}
                    className="group block rounded-2xl border border-zinc-300 hover:border-zinc-400 bg-white overflow-hidden shadow-[0_6px_24px_rgba(0,0,0,0.06)] hover:shadow-[0_10px_30px_rgba(0,0,0,0.1)] transition-all"
                  >
                    <div className="grid sm:grid-cols-12 items-stretch">
                      <div className="sm:col-span-5">
                        <HotmartCourseCover
                          course={c}
                          index={courses.findIndex((item) => item.id === c.id)}
                          isUnlocked={true}
                          percent={pct}
                          brandName={settings.brand_name}
                        />
                      </div>
                      <div className="sm:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Continuar Estudando
                          </div>
                          <h2 className="font-sans text-lg sm:text-xl font-bold text-zinc-950 tracking-tight leading-snug">
                            {c.title}
                          </h2>
                          <p className="text-xs sm:text-sm text-zinc-600 line-clamp-2">
                            {c.subtitle}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-50 border border-zinc-300 text-xs font-semibold text-zinc-700">
                            <strong className="text-emerald-700">{pct}%</strong> concluído · {done}/{lessons.length} aulas
                          </span>
                          <span className="h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 group-hover:bg-emerald-700 transition-colors shrink-0">
                            Assistir agora
                            <ChevronRight className="w-4 h-4 text-[#0be80b]" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })() : (
                <section className="rounded-2xl border border-zinc-300/90 bg-white p-5 sm:p-6 text-center space-y-3 shadow-sm">
                  <h2 className="font-display text-lg font-bold text-zinc-950">
                    Você ainda não tem cursos liberados
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-600 max-w-md mx-auto">
                    Escolha um plano de assinatura ou curso individual para liberar o acesso completo às aulas.
                  </p>
                  <button
                    type="button"
                    onClick={() => selectTab("cursos")}
                    className="h-11 px-5 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    Explorar Cursos
                    <ChevronRight className="w-4 h-4 text-[#0be80b]" />
                  </button>
                </section>
              )}

              {/* Atalhos Rápidos Mobile-First */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => selectTab("cursos")}
                  className="rounded-2xl bg-white border border-zinc-300/90 p-4 text-left hover:border-emerald-500 transition shadow-sm space-y-1"
                >
                  <BookOpen className="w-5 h-5 text-emerald-700" />
                  <div className="font-display text-sm font-bold text-zinc-950 pt-1">
                    Meus Cursos
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {stats.unlockedCourses.length} liberado(s)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab("materiais")}
                  className="rounded-2xl bg-white border border-zinc-300/90 p-4 text-left hover:border-emerald-500 transition shadow-sm space-y-1"
                >
                  <FileText className="w-5 h-5 text-emerald-700" />
                  <div className="font-display text-sm font-bold text-zinc-950 pt-1">
                    PDFs & Mural
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {stats.allMaterials.length} arquivo(s)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => selectTab("progresso")}
                  className="rounded-2xl bg-white border border-zinc-300/90 p-4 text-left hover:border-emerald-500 transition shadow-sm space-y-1"
                >
                  <BarChart3 className="w-5 h-5 text-emerald-700" />
                  <div className="font-display text-sm font-bold text-zinc-950 pt-1">
                    Progresso
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {stats.overallPercent}% concluído
                  </div>
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-2xl bg-white border border-zinc-300/90 p-4 text-left hover:border-emerald-500 transition shadow-sm space-y-1"
                >
                  <WhatsAppIcon className="w-6 h-6" />
                  <div className="font-display text-sm font-bold text-zinc-950 pt-1">
                    Suporte
                  </div>
                  <div className="text-[11px] text-zinc-500">Falar no WhatsApp</div>
                </a>
              </div>

              {/* Últimos avisos do Mural */}
              {broadcasts.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-emerald-700" />
                      Avisos Recentes
                    </h2>
                    <button
                      type="button"
                      onClick={() => selectTab("materiais")}
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      Ver todos
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {broadcasts.slice(0, 2).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-white border border-zinc-300/90 p-4 space-y-1.5 shadow-sm"
                      >
                        <div className="font-bold text-sm text-zinc-950">
                          {item.title}
                        </div>
                        <p className="text-xs text-zinc-600 leading-relaxed">
                          {item.content}
                        </p>
                        {item.resource_url && (
                          <a
                            href={item.resource_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline pt-1"
                          >
                            Abrir anexo
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ================= ABA 2: MEUS CURSOS (ESTILO HOTMART) ================= */}
          {activeTab === "cursos" && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-sans text-2xl font-extrabold text-zinc-950 tracking-tight">
                    Meus Cursos
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-600">
                    Escolha um módulo ou trilha para assistir às aulas e baixar os materiais.
                  </p>
                </div>

                <div className="inline-flex rounded-xl bg-white border border-zinc-200 p-1 text-xs font-bold self-start shadow-xs">
                  {(
                    [
                      { id: "all", label: "Todos" },
                      { id: "unlocked", label: "Liberados" },
                      { id: "locked", label: "Bloqueados" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCourseFilter(f.id)}
                      className={`px-3.5 py-1.5 rounded-lg transition ${
                        courseFilter === f.id
                          ? "bg-zinc-950 text-white"
                          : "text-zinc-600 hover:text-zinc-950"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredCourses.map((course, idx) => {
                  const isUnlocked = unlockedSet.has(course.id);
                  const allLessons = course.modules.flatMap((m) => m.lessons);
                  const completedCount = allLessons.filter((l) =>
                    completedLessonIds.has(l.id)
                  ).length;
                  const percent =
                    allLessons.length > 0
                      ? Math.round((completedCount / allLessons.length) * 100)
                      : 0;
                  const totalMin = allLessons.reduce(
                    (s, l) => s + l.duration_minutes,
                    0
                  );
                  const targetHref = isUnlocked
                    ? `/membros/curso/${course.slug}?from=cursos`
                    : `/checkout?type=course&slug=${course.slug}`;

                  return (
                    <Link
                      key={course.id}
                      href={targetHref}
                      onClick={(e) => {
                        if (isUnlocked && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          openCourseInstant(course.slug, "cursos");
                        }
                      }}
                      className="group rounded-2xl bg-white border border-zinc-300 hover:border-zinc-400 overflow-hidden flex flex-col justify-between shadow-[0_4px_20px_rgba(0,0,0,0.05)] hover:shadow-[0_12px_28px_rgba(0,0,0,0.09)] hover:-translate-y-0.5 transition-all"
                    >
                      <HotmartCourseCover
                        course={course}
                        index={idx}
                        isUnlocked={isUnlocked}
                        percent={percent}
                        brandName={settings.brand_name}
                      />

                      <div className="flex-1 p-4 sm:p-5 space-y-1.5">
                        <h3 className="font-sans text-base sm:text-lg font-bold text-zinc-950 leading-snug tracking-tight group-hover:text-emerald-800 transition-colors">
                          {course.title}
                        </h3>
                        <p className="text-xs text-zinc-600 leading-relaxed line-clamp-2">
                          {course.subtitle}
                        </p>
                      </div>

                      <div className="px-4 sm:px-5 py-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-zinc-800">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-zinc-300 shadow-2xs">
                            {course.modules.length}{" "}
                            {course.modules.length === 1 ? "módulo" : "módulos"}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-zinc-300 shadow-2xs">
                            {allLessons.length}{" "}
                            {allLessons.length === 1 ? "aula" : "aulas"}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-zinc-300 shadow-2xs">
                            <Clock className="w-3 h-3 text-emerald-700" />
                            {totalMin}m
                          </span>
                        </div>

                        {isUnlocked ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-950 text-white group-hover:bg-emerald-700 text-[11px] font-bold shrink-0 transition-colors">
                            {completedCount > 0 ? `${percent}% · Continuar` : "Acessar"}
                            <ChevronRight className="w-3.5 h-3.5 text-[#0be80b]" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold shrink-0">
                            {formatBRL(course.price_cents)}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* ================= ABA 3: MURAL & DOCUMENTOS ================= */}
          {activeTab === "materiais" && (
            <div className="space-y-6">
              <div>
                <h1 className="font-sans text-2xl font-extrabold text-zinc-950 tracking-tight">
                  Mural da Turma & Materiais
                </h1>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Comunicados importantes, PDFs, imagens e links extras das suas aulas em um só lugar.
                </p>
              </div>

              {/* Mural */}
              <div className="space-y-3">
                <h2 className="font-sans text-base font-bold text-zinc-950 flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-emerald-700" />
                  Comunicados e Conteúdos Extras
                </h2>
                {broadcasts.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-zinc-300/90 p-5 text-xs text-zinc-500 shadow-sm">
                    Nenhum comunicado publicado no momento.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {broadcasts.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-2xl bg-white border border-zinc-300/90 p-4 sm:p-5 space-y-1.5 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-sans font-bold text-base text-zinc-950">
                            {b.title}
                          </span>
                          <span className="text-[11px] text-zinc-400 shrink-0">
                            {formatDateBR(b.created_at)}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                          {b.content}
                        </p>
                        {b.resource_url && (
                          <a
                            href={b.resource_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 h-9 px-3 mt-1 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800"
                          >
                            Abrir Link / Material
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Biblioteca de Documentos, Imagens e Links */}
              <div className="space-y-3">
                <h2 className="font-sans text-base font-bold text-zinc-950 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-700" />
                  Documentos, Imagens e Links das Aulas
                </h2>
                {stats.allMaterials.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-zinc-300/90 p-5 text-xs text-zinc-500 shadow-sm">
                    Os PDFs, imagens e links anexados às aulas liberadas aparecerão aqui automaticamente.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {stats.allMaterials.map((mat) => (
                      <div
                        key={mat.id}
                        className="rounded-2xl bg-white border border-zinc-300/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-emerald-500 shadow-sm transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-zinc-950 text-[#0be80b] text-[10px] font-bold uppercase shrink-0">
                              {mat.file_type}
                            </span>
                            <span className="font-bold text-sm text-zinc-950 truncate">
                              {mat.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate mt-1">
                            {mat.courseTitle} · {mat.lessonTitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Link
                            href={`/membros/curso/${mat.courseSlug}?from=materiais&lesson=${mat.lesson_id}`}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                openCourseInstant(mat.courseSlug, "materiais", mat.lesson_id);
                              }
                            }}
                            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1 hover:bg-zinc-100"
                          >
                            Ver na Aula
                          </Link>
                          <a
                            href={mat.file_url}
                            target="_blank"
                            rel="noreferrer"
                            download={mat.file_type !== "LINK" ? mat.title : undefined}
                            className="h-9 px-3 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-zinc-800"
                          >
                            {mat.file_type === "LINK" ? (
                              <>
                                Abrir
                                <ExternalLink className="w-3.5 h-3.5 text-[#0be80b]" />
                              </>
                            ) : (
                              <>
                                Baixar
                                <Download className="w-3.5 h-3.5 text-[#0be80b]" />
                              </>
                            )}
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= ABA 4: PROGRESSO ================= */}
          {activeTab === "progresso" && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-extrabold text-zinc-950">
                  Meu Progresso nos Estudos
                </h1>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Acompanhe seu avanço por trilha até a conclusão.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-white border border-zinc-300/90 p-4 shadow-sm">
                  <div className="text-[11px] font-bold uppercase text-zinc-500">
                    Concluído
                  </div>
                  <div className="font-display text-2xl font-extrabold text-emerald-700 mt-1">
                    {stats.overallPercent}%
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-zinc-300/90 p-4 shadow-sm">
                  <div className="text-[11px] font-bold uppercase text-zinc-500">
                    Aulas Feitas
                  </div>
                  <div className="font-display text-2xl font-extrabold text-zinc-950 mt-1">
                    {stats.completedUnlocked}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-zinc-300/90 p-4 shadow-sm">
                  <div className="text-[11px] font-bold uppercase text-zinc-500">
                    Carga Horária
                  </div>
                  <div className="font-display text-2xl font-extrabold text-zinc-950 mt-1">
                    {Math.round(stats.totalMinutesUnlocked / 60) || 1}h
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {stats.unlockedCourses.map((course) => {
                  const lessons = course.modules.flatMap((m) => m.lessons);
                  const done = lessons.filter((l) =>
                    completedLessonIds.has(l.id)
                  ).length;
                  const pct =
                    lessons.length > 0 ? Math.round((done / lessons.length) * 100) : 0;

                  return (
                    <div
                      key={course.id}
                      className="rounded-2xl bg-white border border-zinc-300/90 p-4 sm:p-5 space-y-2.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display font-bold text-base text-zinc-950">
                          {course.title}
                        </div>
                        <span className="text-xs font-extrabold text-emerald-700 shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#16a34a] to-[#0be80b] rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-zinc-500">
                        <span>
                          {done} de {lessons.length} aulas concluídas
                        </span>
                        <Link
                          href={`/membros/curso/${course.slug}?from=progresso`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              openCourseInstant(course.slug, "progresso");
                            }
                          }}
                          className="font-bold text-zinc-950 hover:text-emerald-700"
                        >
                          Abrir curso →
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= ABA 5: ASSINATURA & PAGAMENTOS ================= */}
          {activeTab === "assinatura" && (
            <section className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-extrabold text-zinc-950">
                  Assinatura & Pagamentos
                </h1>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Gerencie seu plano de acesso e confira seus comprovantes.
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
                <div className="px-4 sm:px-5 py-3 bg-zinc-950 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CreditCard className="w-4 h-4 text-[#0be80b] shrink-0" />
                    <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-white truncate">
                      Plano e Status de Acesso
                    </span>
                    {activeSub && (
                      <span className="px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[#0be80b] text-[10px] font-extrabold uppercase shrink-0">
                        {formatIntervalLabel(subInterval)}
                      </span>
                    )}
                  </div>

                  {activeSub ? (
                    <span
                      className={`px-2.5 sm:px-3 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase border shrink-0 ${
                        isSubExpired
                          ? "bg-red-600 border-red-400 text-white"
                          : subDaysLeft !== null && subDaysLeft <= 1
                          ? "bg-amber-400 border-amber-300 text-zinc-950"
                          : "bg-[#0be80b] border-[#0be80b] text-zinc-950"
                      }`}
                    >
                      {activeSub.status === "cancelled"
                        ? "Cancelada"
                        : subDaysLeft === null
                        ? "Vitalício"
                        : subDaysLeft > 1
                        ? `Faltam ${subDaysLeft} dias`
                        : subDaysLeft === 1
                        ? "Vence amanhã (D-1)"
                        : subDaysLeft === 0
                        ? "Vence hoje!"
                        : `Expirada há ${Math.abs(subDaysLeft)}d`}
                    </span>
                  ) : (
                    <span className="px-3 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300 text-[10px] sm:text-[11px] font-bold uppercase shrink-0">
                      Sem assinatura
                    </span>
                  )}
                </div>

                <div className="p-5 bg-gradient-to-b from-white to-zinc-50/90 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950">
                        {activeSub
                          ? activeSub.plan?.name || `Assinatura ${settings.brand_name}`
                          : "Status do Acesso"}
                      </h2>
                      <p className="text-xs text-zinc-600 mt-1">
                        {activeSub
                          ? activeSub.current_period_end
                            ? isSubExpired
                              ? `Venceu em ${formatDateBR(activeSub.current_period_end)}`
                              : `Vencimento em ${formatDateBR(activeSub.current_period_end)}`
                            : "Acesso Avulso Vitalício (sem vencimento)"
                          : "Você não possui assinatura recorrente ativa no momento."}
                      </p>
                    </div>

                    {activeSub && activeSub.plan?.price_cents !== undefined && (
                      <span className="self-start px-3 py-1 rounded-xl bg-zinc-100 border border-zinc-300 font-display text-sm font-extrabold text-zinc-950">
                        {formatBRL(activeSub.plan.price_cents)}
                      </span>
                    )}
                  </div>

                  {activeSub && subDaysLeft !== null && subDurationDays && (
                    <div className="rounded-xl bg-zinc-100/90 border border-zinc-300/80 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="w-4 h-4 text-emerald-700" />
                          Ciclo {formatIntervalLabel(subInterval)} ({subDurationDays} dias)
                        </span>
                        <span className="font-bold text-zinc-950">
                          {subDaysLeft >= 0
                            ? `${subDaysLeft} dia(s) restante(s)`
                            : "Renovação necessária"}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-zinc-200 border border-zinc-300/70 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isSubExpired
                              ? "bg-red-500"
                              : subDaysLeft <= 3
                              ? "bg-amber-500"
                              : "bg-gradient-to-r from-[#16a34a] to-[#0be80b]"
                          }`}
                          style={{ width: `${subCyclePercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {activeSub && isSubExpired && renewPlanSlug && (
                    <div className="rounded-xl bg-red-50 border border-red-300 p-4 space-y-3">
                      <div className="text-xs font-bold text-red-900">
                        Sua assinatura está expirada. Renove agora com Pix ou Cartão para liberar novamente seu acesso.
                      </div>
                      <Link
                        href={`/checkout?type=plan&slug=${renewPlanSlug}`}
                        className="w-full h-12 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 hover:bg-zinc-800 transition"
                      >
                        <RefreshCw className="w-4 h-4 text-[#0be80b]" />
                        Renovar Assinatura Agora
                      </Link>
                    </div>
                  )}

                  {activeSub && isSubExpiringSoon && renewPlanSlug && (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs font-semibold text-amber-900">
                        Sua renovação está próxima. Garanta mais um ciclo sem interrupção.
                      </div>
                      <Link
                        href={`/checkout?type=plan&slug=${renewPlanSlug}`}
                        className="h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 hover:bg-zinc-800 transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-[#0be80b]" />
                        Renovar Agora
                      </Link>
                    </div>
                  )}

                  {!activeSub && plans.length > 0 && (
                    <div className="rounded-2xl bg-zinc-950 text-white p-4 sm:p-5 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="font-display font-bold text-base">
                          Assine a {settings.brand_name}
                        </div>
                        <p className="text-xs text-zinc-300 mt-0.5">
                          Libere todas as trilhas e atualizações semanais a partir de{" "}
                          {formatBRL(plans[0].price_cents)}/mês.
                        </p>
                      </div>
                      <Link
                        href={`/checkout?type=plan&slug=${plans[0].slug}`}
                        className="h-11 px-4 rounded-xl bg-[#0be80b] text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center shrink-0"
                      >
                        Ver Planos
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2">
                  <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950">
                    Histórico de Pagamentos
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-zinc-200/80 border border-zinc-300 text-[11px] font-bold text-zinc-700">
                    {payments.length} {payments.length === 1 ? "registro" : "registros"}
                  </span>
                </div>

                <div className="p-4 sm:p-5">
                  {payments.length === 0 ? (
                    <p className="text-xs sm:text-sm text-zinc-500">
                      Nenhum pagamento registrado até o momento.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {payments.map((pay) => {
                        const cancelInfo = getPaymentCancellationDisplay(pay);
                        const isCancelled =
                          pay.status === "cancelled" || pay.status === "rejected";
                        return (
                        <button
                          key={pay.id}
                          type="button"
                          onClick={() => openPaymentReceipt(pay)}
                          className="w-full text-left rounded-xl bg-zinc-50/90 border border-zinc-300/85 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-white hover:border-zinc-400 hover:shadow-xs active:scale-[0.99] transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-white border border-zinc-300/90 flex items-center justify-center shrink-0 shadow-xs">
                              <PaymentMethodIcon method={pay.method} className="w-6 h-6" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-zinc-950 truncate group-hover:text-emerald-800 transition-colors">
                                {pay.custom_product_name ||
                                  (pay.item_type === "plan"
                                    ? `Assinatura ${settings.brand_name}`
                                    : pay.item_type === "custom"
                                    ? "Produto Avulso"
                                    : "Curso Avulso")}
                              </div>
                              <div className="text-xs text-zinc-600 mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span>
                                  {formatDateTimeBR(
                                    pay.paid_at || pay.cancelled_at || pay.created_at
                                  )}
                                </span>
                                <span>·</span>
                                <span className="uppercase font-bold text-zinc-800">
                                  {pay.method === "pix"
                                    ? "Pix"
                                    : pay.method === "credit_card"
                                    ? "Cartão"
                                    : "Assinatura"}
                                </span>
                                <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-0.5 sm:ml-1">
                                  <Receipt className="w-3 h-3" />
                                  Ver detalhes
                                </span>
                              </div>
                              {isCancelled && cancelInfo.reason && (
                                <div className="text-[11px] font-semibold text-red-700 mt-1 line-clamp-1">
                                  {cancelInfo.reason}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-200/80 shrink-0">
                            <span className="font-display font-extrabold text-base text-zinc-950">
                              {formatBRL(pay.amount_cents)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase border ${
                                  pay.status === "approved"
                                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                                    : pay.status === "pending"
                                    ? "bg-amber-50 border-amber-300 text-amber-800"
                                    : "bg-red-50 border-red-300 text-red-800"
                                }`}
                              >
                                {pay.status === "approved"
                                  ? "Aprovado"
                                  : pay.status === "pending"
                                  ? "Pendente"
                                  : isCancelled
                                  ? "Cancelado"
                                  : pay.status === "refunded"
                                  ? "Estornado"
                                  : pay.status}
                              </span>
                              <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-900 transition-colors shrink-0" />
                            </div>
                          </div>
                        </button>
                      );})}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* ================= ABA 6: MEU PERFIL ================= */}
          {activeTab === "perfil" && (
            <section className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-extrabold text-zinc-950">
                  Meu Perfil
                </h1>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Mantenha seus dados de contato atualizados.
                </p>
              </div>

              <div className="grid lg:grid-cols-2 gap-5 items-start">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 inline-flex items-center gap-2">
                    <User className="w-4 h-4 text-emerald-700" />
                    Dados Cadastrais do Aluno
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-200/80 text-[10px] font-bold text-zinc-700">
                    <Lock className="w-3 h-3" />
                    Protegido
                  </span>
                </div>
                <div className="p-5 sm:p-6 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                      E-mail de acesso (bloqueado)
                    </label>
                    <input
                      disabled
                      readOnly
                      value={profile.email}
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-100 text-sm text-zinc-600 cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                      Nome Completo (bloqueado)
                    </label>
                    <input
                      disabled
                      readOnly
                      value={profile.full_name || "Não informado"}
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-100 text-sm text-zinc-600 cursor-not-allowed"
                    />
                  </div>

                  {profile.cpf && (
                    <div>
                      <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                        CPF (bloqueado)
                      </label>
                      <input
                        disabled
                        readOnly
                        value={profile.cpf}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-100 text-sm text-zinc-600 cursor-not-allowed"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold uppercase text-emerald-800 mb-1.5">
                      WhatsApp (único dado editável)
                    </label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                      placeholder="(48) 99999-9999"
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {profileMsg && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3 text-xs font-semibold text-emerald-800">
                      {profileMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full h-12 rounded-xl bg-zinc-950 text-white font-bold text-sm hover:bg-zinc-800 transition"
                  >
                    {savingProfile ? "Atualizando..." : "Atualizar WhatsApp"}
                  </button>
                </div>
              </form>

              {/* Solicitação de troca de e-mail, nome ou CPF para análise do Admin */}
              <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
                <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-200 flex items-center gap-2">
                  <FileEdit className="w-4 h-4 text-emerald-700" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                    Solicitar Troca de E-mail ou Dados
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Para segurança da sua conta, e-mail, nome e CPF não podem ser alterados diretamente. Se precisar trocar, envie uma solicitação para análise do administrador.
                  </p>

                  <form onSubmit={handleSubmitProfileChange} className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                        Dado que deseja alterar
                      </label>
                      <select
                        value={changeField}
                        onChange={(e) =>
                          setChangeField(e.target.value as ProfileChangeField)
                        }
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-900"
                      >
                        <option value="email">Trocar E-mail de acesso</option>
                        <option value="full_name">Corrigir Nome Completo</option>
                        <option value="cpf">Corrigir CPF</option>
                        <option value="other">Outra solicitação cadastral</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                        Novo dado desejado *
                      </label>
                      <input
                        required
                        type={changeField === "email" ? "email" : "text"}
                        placeholder={
                          changeField === "email"
                            ? "novo@email.com"
                            : "Informe o novo valor"
                        }
                        value={changeValue}
                        onChange={(e) => setChangeValue(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                        Motivo / Observação *
                      </label>
                      <textarea
                        required
                        rows={2}
                        placeholder="Explique o motivo da alteração para o administrador..."
                        value={changeReason}
                        onChange={(e) => setChangeReason(e.target.value)}
                        className="w-full p-3 rounded-xl border border-zinc-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    {changeFeedback && (
                      <div className="rounded-xl bg-zinc-100 border border-zinc-300 p-3 text-xs font-semibold text-zinc-800">
                        {changeFeedback}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingChange}
                      className="w-full h-11 rounded-xl bg-zinc-900 text-white text-xs font-bold hover:bg-zinc-800 transition"
                    >
                      {submittingChange
                        ? "Enviando solicitação..."
                        : "Enviar Solicitação ao Admin"}
                    </button>
                  </form>

                  {changeRequests.length > 0 && (
                    <div className="pt-3 border-t border-zinc-200 space-y-2">
                      <div className="text-[11px] font-extrabold uppercase text-zinc-500">
                        Minhas solicitações enviadas
                      </div>
                      {changeRequests.map((req) => (
                        <div
                          key={req.id}
                          className="rounded-xl bg-zinc-50 border border-zinc-300/80 p-3 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-zinc-950">
                              {req.field_name === "email"
                                ? "Troca de E-mail"
                                : req.field_name === "full_name"
                                ? "Correção de Nome"
                                : req.field_name === "cpf"
                                ? "Correção de CPF"
                                : "Outro dado"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                req.status === "approved"
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                                  : req.status === "rejected"
                                  ? "bg-red-50 border-red-300 text-red-700"
                                  : "bg-amber-50 border-amber-300 text-amber-800"
                              }`}
                            >
                              {req.status === "approved"
                                ? "Aprovado"
                                : req.status === "rejected"
                                ? "Recusado"
                                : "Em análise"}
                            </span>
                          </div>
                          <div className="text-zinc-700">
                            Solicitado: <strong>{req.requested_value}</strong>
                          </div>
                          {req.admin_notes && (
                            <div className="text-zinc-600">
                              <strong>Retorno admin:</strong> {req.admin_notes}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              </div>

              <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
                <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 inline-flex items-center gap-1.5">
                    {pushEnabled ? (
                      <Bell className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <BellOff className="w-4 h-4 text-zinc-500" />
                    )}
                    Central de Notificações (Push + E-mail)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                      pushEnabled
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-zinc-100 border-zinc-300 text-zinc-600"
                    }`}
                  >
                    {pushEnabled ? "Ativo" : "Desativado"}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs text-zinc-600 leading-relaxed">
                      Ative uma vez para receber todas as notificações oficiais da plataforma no celular e no seu e-mail cadastrado:
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 text-[11px] font-semibold text-zinc-700">
                        Cobranças e vencimento (D-1, D+1, D+3)
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 text-[11px] font-semibold text-zinc-700">
                        Novas mentorias e aulas
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 text-[11px] font-semibold text-zinc-700">
                        Avisos gerais da turma
                      </span>
                    </div>
                    {pushMsg && (
                      <p className="text-xs font-semibold text-emerald-700 pt-1">
                        {pushMsg}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={pushLoading}
                    onClick={handleEnablePush}
                    className={`w-full h-11 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                      pushEnabled
                        ? "bg-emerald-50 border border-emerald-300 text-emerald-800"
                        : "bg-zinc-950 text-white hover:bg-zinc-800"
                    }`}
                  >
                    {pushEnabled ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Notificações Ativas neste Aparelho
                      </>
                    ) : pushLoading ? (
                      "Ativando notificações..."
                    ) : (
                      <>
                        <Bell className="w-4 h-4 text-[#0be80b]" />
                        Ativar Todas as Notificações (Push + E-mail)
                      </>
                    )}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-11 rounded-xl border border-red-300 bg-white text-red-600 text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-red-50 shadow-sm transition"
              >
                <LogOut className="w-4 h-4" />
                Sair da Área de Membros
              </button>

              {/* Opção discreta / colapsável de Reembolso de 7 Dias */}
              <details className="rounded-2xl border border-zinc-300 bg-white p-4 text-xs shadow-sm">
                <summary className="cursor-pointer select-none font-semibold text-zinc-700 hover:text-zinc-950 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    Gerenciamento de compra e garantia (7 dias)
                  </span>
                  <span className="text-[10px] font-bold text-zinc-500">Ver opções</span>
                </summary>

                <div className="pt-4 mt-3 border-t border-zinc-200 space-y-3">
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Conforme o Art. 49 do CDC, compras aprovadas têm direito a reembolso integral dentro de <strong>7 dias corridos</strong> após a confirmação.
                  </p>

                  {refundFeedback && (
                    <div className="rounded-xl bg-zinc-50 border border-zinc-300 p-3 text-xs font-semibold text-zinc-800">
                      {refundFeedback}
                    </div>
                  )}

                  {payments.filter((p) => p.status === "approved").length === 0 ? (
                    <p className="text-xs text-zinc-400">
                      Nenhuma compra aprovada encontrada nesta conta.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {payments
                        .filter((p) => p.status === "approved")
                        .map((pay) => {
                          const purchaseIso = pay.paid_at || pay.created_at;
                          const elapsedDays = getElapsedDaysSince(purchaseIso);
                          const withinSevenDays = elapsedDays <= 7;
                          const existingReq = refundRequests.find(
                            (r) => r.payment_id === pay.id
                          );

                          return (
                            <div
                              key={pay.id}
                              className="rounded-xl bg-zinc-50 border border-zinc-300 p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <PaymentMethodIcon method={pay.method} className="w-5 h-5" />
                                  <div>
                                    <div className="font-bold text-zinc-950">
                                      {pay.item_type === "plan"
                                        ? `Assinatura ${settings.brand_name}`
                                        : "Curso Avulso"}{" "}
                                      — {formatBRL(pay.amount_cents)}
                                    </div>
                                    <div className="text-[11px] text-zinc-500">
                                      Compra em {formatDateBR(purchaseIso)} ({elapsedDays}{" "}
                                      {elapsedDays === 1 ? "dia" : "dias"} atrás)
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {existingReq ? (
                                <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5 space-y-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-zinc-800">
                                      Solicitação enviada
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                        existingReq.status === "approved"
                                          ? "bg-emerald-50 text-emerald-700"
                                          : existingReq.status === "rejected"
                                          ? "bg-red-50 text-red-700"
                                          : "bg-amber-50 text-amber-700"
                                      }`}
                                    >
                                      {existingReq.status === "approved"
                                        ? "Aprovado"
                                        : existingReq.status === "rejected"
                                        ? "Recusado"
                                        : "Em análise"}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-zinc-600">
                                    Observação: {existingReq.reason}
                                  </p>
                                  {existingReq.admin_notes && (
                                    <p className="text-[11px] text-zinc-700 font-semibold">
                                      Retorno: {existingReq.admin_notes}
                                    </p>
                                  )}
                                </div>
                              ) : withinSevenDays ? (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-semibold text-emerald-700">
                                    Dentro do prazo de 7 dias (restam {Math.max(0, 7 - elapsedDays)} dia(s)).
                                  </div>
                                  <textarea
                                    rows={2}
                                    placeholder="Descreva o motivo/observação da solicitação de reembolso..."
                                    value={refundReasons[pay.id] || ""}
                                    onChange={(e) =>
                                      setRefundReasons((prev) => ({
                                        ...prev,
                                        [pay.id]: e.target.value,
                                      }))
                                    }
                                    className="w-full p-2.5 rounded-xl border border-zinc-300 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={submittingRefundId === pay.id}
                                    onClick={() => handleSubmitRefund(pay)}
                                    className="h-9 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-zinc-800"
                                  >
                                    {submittingRefundId === pay.id
                                      ? "Enviando..."
                                      : "Solicitar Reembolso"}
                                  </button>
                                </div>
                              ) : (
                                <div className="rounded-lg bg-zinc-100 border border-zinc-200 p-2.5 text-[11px] font-semibold text-zinc-600">
                                  Já se passaram mais de 7 dias da data da compra ({elapsedDays} dias). O prazo legal de garantia expirou e este pedido não tem mais direito a reembolso.
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </details>
            </section>
          )}
        </main>
      </div>

      {/* ================= MENU LATERAL DESLIZANTE (MOBILE DRAWER - CÂMERA LENTA) ================= */}
      <div
        aria-hidden={!sidebarOpen}
        className={`lg:hidden fixed inset-0 z-50 flex transition-[visibility] duration-700 ${
          sidebarOpen
            ? "visible pointer-events-auto"
            : "invisible pointer-events-none"
        }`}
      >
        <div
          onClick={() => setSidebarOpen(false)}
          className={`fixed inset-0 bg-black/55 backdrop-blur-sm transition-opacity duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            sidebarOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <aside
          className={`relative z-10 w-[82%] max-w-xs bg-white h-full shadow-2xl flex flex-col justify-between p-5 overflow-y-auto origin-left will-change-[translate,scale,opacity] transition-[translate,scale,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            sidebarOpen
              ? "translate-x-0 opacity-100 scale-100"
              : "-translate-x-full opacity-0 scale-[0.96]"
          }`}
        >
          <div className="space-y-5">
            <div
              className={`flex items-center justify-between transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                sidebarOpen
                  ? "translate-x-0 opacity-100 delay-75"
                  : "-translate-x-3 opacity-0 delay-0"
              }`}
            >
              <button
                type="button"
                onClick={() => selectTab("inicio")}
                aria-label="Ir para o início da Área do Aluno"
                className="inline-flex items-center shrink-0 focus:outline-none"
              >
                <BrandLogo size="sm" href="" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Fechar menu"
                className="w-9 h-9 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-600 hover:bg-zinc-100 active:scale-90 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className={`p-3.5 rounded-2xl bg-zinc-950 text-white space-y-1 transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                sidebarOpen
                  ? "translate-x-0 opacity-100 delay-100"
                  : "-translate-x-4 opacity-0 delay-0"
              }`}
            >
              <div className="font-bold text-sm truncate">
                {profile.full_name || `Aluno ${settings.brand_name}`}
              </div>
              <div className="text-[11px] text-zinc-400 truncate">{profile.email}</div>
              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#0be80b]/15 text-[#0be80b] text-[10px] font-bold uppercase">
                {activeSub ? activeSub.plan?.name || "Assinante Ativo" : "Aluno"}
              </span>
            </div>

            <nav className="space-y-1">
              {navItems.map((item, idx) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    style={{
                      transitionDelay: sidebarOpen ? `${120 + idx * 45}ms` : "0ms",
                      transitionProperty: "translate, opacity",
                    }}
                    className={`w-full h-11 px-3.5 rounded-xl text-sm font-semibold flex items-center justify-between duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      sidebarOpen
                        ? "translate-x-0 opacity-100"
                        : "-translate-x-5 opacity-0"
                    } ${
                      active
                        ? "bg-zinc-950 text-white"
                        : "text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <item.icon className={`w-4 h-4 ${active ? "text-[#0be80b]" : ""}`} />
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-zinc-800 text-[#0be80b]"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div
            style={{
              transitionDelay: sidebarOpen ? "260ms" : "0ms",
              transitionProperty: "translate, opacity",
            }}
            className={`pt-4 border-t border-zinc-200 space-y-2 duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              sidebarOpen
                ? "translate-y-0 opacity-100"
                : "translate-y-3 opacity-0"
            }`}
          >
            {profile.role === "admin" && (
              <Link
                href="/nadmin"
                onClick={() => setSidebarOpen(false)}
                className="w-full h-11 px-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2.5"
              >
                <Shield className="w-4 h-4" />
                Painel Admin Geral
              </Link>
            )}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 text-zinc-700 text-xs font-bold flex items-center gap-2.5"
            >
              <WhatsAppIcon className="w-4 h-4" />
              Suporte WhatsApp
            </a>
            <Link
              href="/termos-e-politicas"
              onClick={() => setSidebarOpen(false)}
              className="w-full h-10 px-3.5 rounded-xl text-zinc-600 text-xs font-semibold flex items-center gap-2.5"
            >
              <ShieldCheck className="w-4 h-4" />
              Termos e Reembolso 7 Dias
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-11 px-3.5 rounded-xl bg-red-50 text-red-700 text-xs font-bold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sair da conta
            </button>
          </div>
        </aside>
      </div>

      {/* ================= MENU DE ATALHOS FLUTUANTE INFERIOR (MOBILE) ================= */}
      <nav
        aria-label="Atalhos rápidos"
        className="lg:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl bg-zinc-950/95 backdrop-blur-md border border-zinc-800 px-1.5 py-1.5 grid grid-cols-5 gap-1 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
      >
        {floatingDockItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
                active
                  ? "bg-zinc-800 text-[#0be80b]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className={`h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all duration-300 active:scale-90 ${
            sidebarOpen || activeTab === "progresso" || activeTab === "perfil"
              ? "bg-zinc-800 text-[#0be80b]"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          <Menu
            className={`w-4 h-4 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              sidebarOpen ? "rotate-90 scale-90" : "rotate-0 scale-100"
            }`}
          />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
}
