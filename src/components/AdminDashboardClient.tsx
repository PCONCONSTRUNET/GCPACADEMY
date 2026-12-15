"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Plug,
  Printer,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { PushOptInPopup } from "@/components/PushOptInPopup";
import { PresentationVideoPlayer } from "@/components/PresentationVideoPlayer";
import { isSupabaseConfigured } from "@/lib/env";
import { uploadAdminMedia } from "@/lib/media-upload";
import { createAdminBrowserClient } from "@/lib/supabase/client";
import {
  clearServerSessionCookie,
  clearSessionBackup,
} from "@/lib/supabase/session-persistence";
import { AdminAuditPanel } from "@/components/admin/AdminAuditPanel";
import { AdminFinancePanel } from "@/components/admin/AdminFinancePanel";
import { AdminPushPanel } from "@/components/admin/AdminPushPanel";
import { AdminGatewayPanel } from "@/components/admin/AdminGatewayPanel";
import { AdminMembersAreaPanel } from "@/components/admin/AdminMembersAreaPanel";
import { AdminMembersPanel } from "@/components/admin/AdminMembersPanel";
import {
  AdminPaymentDetailModal,
  downloadQuickPaymentReceipt,
} from "@/components/admin/AdminPaymentDetailModal";
import type { AuditLogEntry } from "@/lib/cloudflare/audit";
import { AdminRefundsPanel } from "@/components/admin/AdminRefundsPanel";
import { AdminSocialLinksPanel } from "@/components/admin/AdminSocialLinksPanel";
import { AdminTransactionCard } from "@/components/admin/AdminTransactionCard";
import {
  downloadDrePdf,
  DRE_PERIOD_LABELS,
  filterPaymentsByDrePeriod,
  type DrePeriodKey,
} from "@/lib/dre-pdf";
import { formatBRL, formatIntervalLabel } from "@/lib/format";
import type {
  Coupon,
  CourseWithCurriculum,
  Enrollment,
  GatewaySecretStatus,
  LessonProgress,
  MemberBroadcast,
  Payment,
  PaymentLink,
  PaymentReminder,
  Plan,
  Profile,
  ProfileChangeRequest,
  RefundRequest,
  SiteSettings,
  SocialLink,
  Subscription,
} from "@/types/database";

const DEFAULT_SECRET_STATUS: GatewaySecretStatus = {
  hasAccessToken: false,
  accessTokenLast4: null,
  hasRefreshToken: false,
  hasClientSecret: false,
  hasWebhookSecret: false,
  envAccessTokenActive: false,
  envClientIdActive: false,
  envClientSecretActive: false,
  envWebhookSecretActive: false,
  envPublicKeyActive: false,
  serviceRoleActive: false,
};

interface AdminDashboardClientProps {
  isPreviewMode: boolean;
  currentAdmin: Profile;
  settings: SiteSettings;
  plans: Plan[];
  courses: CourseWithCurriculum[];
  members: Profile[];
  subscriptions: Subscription[];
  enrollments: Enrollment[];
  payments: Payment[];
  coupons: Coupon[];
  broadcasts: MemberBroadcast[];
  lessonProgress: LessonProgress[];
  refundRequests: RefundRequest[];
  profileChangeRequests: ProfileChangeRequest[];
  paymentReminders: PaymentReminder[];
  socialLinks: SocialLink[];
  paymentLinks?: PaymentLink[];
  auditLogs?: AuditLogEntry[];
  gatewaySecretStatus?: GatewaySecretStatus;
  initialTab?: AdminTab;
  initialOAuthFeedback?: { type: "success" | "error"; message: string } | null;
}

type AdminTab =
  | "overview"
  | "members_area"
  | "clients"
  | "finance"
  | "gateway"
  | "refunds"
  | "push"
  | "audit"
  | "settings";

export function AdminDashboardClient({
  isPreviewMode,
  currentAdmin,
  settings: initialSettings,
  plans: initialPlans,
  courses: initialCourses,
  members: initialMembers,
  subscriptions: initialSubs,
  enrollments: initialEnrollments,
  payments: initialPayments,
  coupons: initialCoupons,
  broadcasts: initialBroadcasts,
  lessonProgress,
  refundRequests: initialRefunds,
  profileChangeRequests: initialProfileChanges,
  paymentReminders,
  socialLinks: initialSocialLinks,
  paymentLinks: initialPaymentLinks = [],
  auditLogs = [],
  gatewaySecretStatus: initialSecretStatus = DEFAULT_SECRET_STATUS,
  initialTab = "overview",
  initialOAuthFeedback = null,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [gatewaySecretStatus, setGatewaySecretStatus] =
    useState<GatewaySecretStatus>(initialSecretStatus);
  const [oauthFeedback, setOauthFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(initialOAuthFeedback);
  const [productsSection, setProductsSection] = useState<"plans" | "courses" | "broadcasts">(
    "plans"
  );
  const [focusedClient, setFocusedClient] = useState<{
    id: string;
    tab: "dados" | "cursos" | "assinatura" | "pagamentos";
  } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedOverviewPaymentId, setSelectedOverviewPaymentId] = useState<string | null>(
    null
  );
  const [toast, setToast] = useState<string | null>(null);
  const [generatingDre, setGeneratingDre] = useState(false);

  async function handlePrintDre(period: DrePeriodKey) {
    if (generatingDre) return;
    setGeneratingDre(true);
    try {
      const periodPaymentsForDre = filterPaymentsByDrePeriod(payments, period);
      await downloadDrePdf({
        settings,
        payments: periodPaymentsForDre,
        plans,
        courses,
        paymentLinks,
        periodLabel: DRE_PERIOD_LABELS[period] || "Período",
        periodSlug: period,
      });
      notify("DRE completo em PDF baixado!");
    } catch {
      notify("Não foi possível gerar o PDF do DRE.");
    } finally {
      setGeneratingDre(false);
    }
  }

  function selectTab(nextTab: AdminTab) {
    setTab(nextTab);
    if (nextTab === "members_area") {
      setProductsSection("plans");
    }
    if (nextTab !== "clients") {
      setFocusedClient(null);
    }
    setSidebarOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function openProductsSection(sec: "plans" | "courses" | "broadcasts") {
    setProductsSection(sec);
    setTab("members_area");
    setSidebarOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handleOpenClientFromFinance(
    userId: string,
    clientTab: "dados" | "cursos" | "assinatura" | "pagamentos" = "dados"
  ) {
    setFocusedClient({ id: userId, tab: clientTab });
    setTab("clients");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const [courses, setCourses] = useState<CourseWithCurriculum[]>(initialCourses);
  const [members, setMembers] = useState<Profile[]>(initialMembers);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>(initialSubs);
  const [enrollments, setEnrollments] = useState<Enrollment[]>(initialEnrollments);
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const [plans, setPlans] = useState<Plan[]>(initialPlans);
  const [coupons, setCoupons] = useState<Coupon[]>(initialCoupons);
  const [broadcasts, setBroadcasts] = useState<MemberBroadcast[]>(initialBroadcasts);
  const [refundRequests, setRefundRequests] = useState<RefundRequest[]>(initialRefunds);
  const [profileChangeRequests, setProfileChangeRequests] = useState<ProfileChangeRequest[]>(
    initialProfileChanges
  );
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(initialSocialLinks);
  const [paymentLinks, setPaymentLinks] = useState<PaymentLink[]>(initialPaymentLinks);
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [uploadingPresentationVideo, setUploadingPresentationVideo] = useState(false);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }

  async function callAdminApi(action: string, payload: Record<string, unknown>) {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || "Erro ao salvar alteração.");
      return null;
    }
    if (!isPreviewMode) router.refresh();
    return data;
  }

  async function handleAdminSignOut() {
    clearSessionBackup("admin");
    const supabase = createAdminBrowserClient();
    if (supabase) {
      await supabase.auth.signOut({ scope: "local" });
    }
    await clearServerSessionCookie("admin");
    window.location.assign("/nadmin/login");
  }

  const [dashboardPeriod, setDashboardPeriod] = useState<"7d" | "30d" | "month" | "all">(
    "month"
  );

  // Indicadores analíticos e operacionais reais do Dashboard
  const dashboardMetrics = useMemo(() => {
    const now = new Date();
    const toLocalDateKey = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const matchesPeriod = (iso: string) => {
      const d = new Date(iso);
      if (dashboardPeriod === "7d") {
        return d >= new Date(now.getTime() - 7 * 86400000);
      }
      if (dashboardPeriod === "30d") {
        return d >= new Date(now.getTime() - 30 * 86400000);
      }
      if (dashboardPeriod === "month") {
        return (
          d.getMonth() === now.getMonth() &&
          d.getFullYear() === now.getFullYear()
        );
      }
      return true;
    };

    const periodPayments = payments.filter((p) => matchesPeriod(p.created_at));
    const approvedPayments = periodPayments.filter((p) => p.status === "approved");
    const pendingPayments = periodPayments.filter((p) => p.status === "pending");
    const refundedPayments = periodPayments.filter(
      (p) => p.status === "refunded" || p.status === "cancelled"
    );

    const approvedRevenueCents = approvedPayments.reduce(
      (sum, p) => sum + p.amount_cents,
      0
    );
    const pendingCents = pendingPayments.reduce(
      (sum, p) => sum + p.amount_cents,
      0
    );
    const refundedCents = refundedPayments.reduce(
      (sum, p) => sum + p.amount_cents,
      0
    );
    const discountsCents = approvedPayments.reduce(
      (sum, p) => sum + (p.discount_cents || 0),
      0
    );
    const ticketMedioCents =
      approvedPayments.length > 0
        ? Math.round(approvedRevenueCents / approvedPayments.length)
        : 0;
    const approvalRatePct =
      periodPayments.length > 0
        ? Math.round((approvedPayments.length / periodPayments.length) * 100)
        : 0;

    // Breakdown por meio de pagamento
    const pixPayments = approvedPayments.filter((p) => p.method === "pix");
    const cardPayments = approvedPayments.filter((p) => p.method === "credit_card");
    const subPayments = approvedPayments.filter((p) => p.method === "subscription");
    const pixTotal = pixPayments.reduce((sum, p) => sum + p.amount_cents, 0);
    const cardTotal = cardPayments.reduce((sum, p) => sum + p.amount_cents, 0);
    const subTotal = subPayments.reduce((sum, p) => sum + p.amount_cents, 0);

    // Série diária real (7 dias ou 14 dias)
    const chartDays = dashboardPeriod === "7d" ? 7 : 14;
    const dayTotals = new Map<string, { cents: number; count: number }>();
    payments
      .filter((p) => p.status === "approved")
      .forEach((p) => {
        const key = toLocalDateKey(new Date(p.paid_at || p.created_at));
        const curr = dayTotals.get(key) || { cents: 0, count: 0 };
        curr.cents += p.amount_cents;
        curr.count += 1;
        dayTotals.set(key, curr);
      });

    const dailySeries: {
      key: string;
      shortLabel: string;
      fullLabel: string;
      cents: number;
      count: number;
    }[] = [];

    for (let i = chartDays - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(now.getDate() - i);
      const key = toLocalDateKey(d);
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const stats = dayTotals.get(key) || { cents: 0, count: 0 };
      dailySeries.push({
        key,
        shortLabel: chartDays <= 7 ? `${dd}/${mm}` : dd,
        fullLabel: `${dd}/${mm}`,
        cents: stats.cents,
        count: stats.count,
      });
    }

    const maxDayCents = Math.max(...dailySeries.map((d) => d.cents), 100);
    const windowRevenueCents = dailySeries.reduce((sum, d) => sum + d.cents, 0);
    const todayRevenueCents = dailySeries[dailySeries.length - 1]?.cents || 0;
    const bestDay = dailySeries.reduce(
      (best, d) => (d.cents > best.cents ? d : best),
      { fullLabel: "—", cents: 0 }
    );

    // Assinaturas ativas & MRR estimado
    const activeSubs = subscriptions.filter((s) => s.status === "active");
    const mrrCents = activeSubs.reduce((sum, s) => {
      const plan = plans.find((pl) => pl.id === s.plan_id) || s.plan;
      if (!plan) return sum;
      switch (plan.billing_interval) {
        case "month":
          return sum + plan.price_cents;
        case "quarter":
          return sum + Math.round(plan.price_cents / 3);
        case "semester":
          return sum + Math.round(plan.price_cents / 6);
        case "year":
          return sum + Math.round(plan.price_cents / 12);
        default:
          return sum;
      }
    }, 0);

    const sevenDaysAhead = new Date(now.getTime() + 7 * 86400000);
    const expiringSoonCount = activeSubs.filter((s) => {
      if (!s.current_period_end) return false;
      const end = new Date(s.current_period_end);
      return end >= now && end <= sevenDaysAhead;
    }).length;

    // Alunos ativos & progresso real nas aulas
    const activeSubUserIds = new Set<string>();
    activeSubs.forEach((s) => activeSubUserIds.add(s.user_id));

    const activeEnrollments = enrollments.filter((e) => e.status === "active");
    const activeMemberIds = new Set<string>(activeSubUserIds);
    activeEnrollments.forEach((e) => activeMemberIds.add(e.user_id));

    const totalLessonsCount = courses.reduce(
      (sum, c) =>
        sum + c.modules.reduce((mSum, m) => mSum + m.lessons.length, 0),
      0
    );

    const completedKeys = new Set<string>();
    lessonProgress.forEach((lp) => {
      if (lp.completed) completedKeys.add(`${lp.user_id}:${lp.lesson_id}`);
    });

    let totalAccessiblePairs = 0;
    let totalCompletedPairs = 0;

    const courseStats = courses.map((course) => {
      const lessonIds = course.modules.flatMap((m) => m.lessons.map((l) => l.id));
      const enrolledUsers = new Set<string>();
      activeEnrollments.forEach((e) => {
        if (e.course_id === course.id) enrolledUsers.add(e.user_id);
      });
      if (course.included_in_subscription) {
        activeSubUserIds.forEach((uid) => enrolledUsers.add(uid));
      }

      const possible = enrolledUsers.size * lessonIds.length;
      let done = 0;
      enrolledUsers.forEach((uid) => {
        lessonIds.forEach((lid) => {
          if (completedKeys.has(`${uid}:${lid}`)) done += 1;
        });
      });

      totalAccessiblePairs += possible;
      totalCompletedPairs += done;

      return {
        id: course.id,
        title: course.title,
        isPublished: course.is_published,
        lessonsCount: lessonIds.length,
        studentsCount: enrolledUsers.size,
        completionPct: possible > 0 ? Math.round((done / possible) * 100) : 0,
      };
    });

    const avgCompletionPct =
      totalAccessiblePairs > 0
        ? Math.round((totalCompletedPairs / totalAccessiblePairs) * 100)
        : 0;

    // Desempenho por Plano
    const planStats = plans
      .map((plan) => {
        const subsCount = activeSubs.filter((s) => s.plan_id === plan.id).length;
        const planApproved = approvedPayments.filter((p) => p.plan_id === plan.id);
        const revCents = planApproved.reduce((sum, p) => sum + p.amount_cents, 0);
        return {
          id: plan.id,
          name: plan.name,
          badge: plan.badge,
          isActive: plan.is_active,
          priceCents: plan.price_cents,
          intervalLabel: formatIntervalLabel(plan.billing_interval),
          subscribersCount: subsCount,
          salesCount: planApproved.length,
          revenueCents: revCents,
        };
      })
      .sort((a, b) => b.revenueCents - a.revenueCents || b.subscribersCount - a.subscribersCount);

    // Pendências operacionais gerais (independentes do período selecionado)
    const allPendingPayments = payments.filter((p) => p.status === "pending");
    const allPendingPaymentsCents = allPendingPayments.reduce(
      (sum, p) => sum + p.amount_cents,
      0
    );
    const pendingRefunds = refundRequests.filter((r) => r.status === "pending");
    const pendingRefundsCents = pendingRefunds.reduce(
      (sum, r) => sum + (r.amount_cents || 0),
      0
    );
    const pendingChangesCountLocal = profileChangeRequests.filter(
      (r) => r.status === "pending"
    ).length;

    const studentMembersCount = members.filter((m) => m.role !== "admin").length;

    return {
      approvedRevenueCents,
      approvedCount: approvedPayments.length,
      pendingCount: pendingPayments.length,
      pendingCents,
      refundedCount: refundedPayments.length,
      refundedCents,
      discountsCents,
      ticketMedioCents,
      approvalRatePct,
      totalTransactionsCount: periodPayments.length,
      pixPaymentsCount: pixPayments.length,
      cardPaymentsCount: cardPayments.length,
      subPaymentsCount: subPayments.length,
      pixTotal,
      cardTotal,
      subTotal,
      dailySeries,
      chartDays,
      maxDayCents,
      windowRevenueCents,
      todayRevenueCents,
      bestDay,
      activeSubsCount: activeSubs.length,
      mrrCents,
      expiringSoonCount,
      activeMembersCount: activeMemberIds.size,
      totalClientsCount: members.length,
      studentMembersCount,
      totalLessonsCount,
      avgCompletionPct,
      courseStats,
      planStats,
      allPendingPaymentsCount: allPendingPayments.length,
      allPendingPaymentsCents,
      pendingRefundsTotalCount: pendingRefunds.length,
      pendingRefundsCents,
      pendingChangesTotalCount: pendingChangesCountLocal,
      totalActionsPending:
        pendingRefunds.length +
        pendingChangesCountLocal +
        allPendingPayments.length +
        expiringSoonCount,
    };
  }, [
    payments,
    subscriptions,
    enrollments,
    members,
    plans,
    courses,
    lessonProgress,
    refundRequests,
    profileChangeRequests,
    dashboardPeriod,
  ]);

  async function handleUploadPresentationVideo(file: File) {
    if (!isSupabaseConfigured()) {
      const url = URL.createObjectURL(file);
      setSettings((s) => ({ ...s, presentation_video_url: url }));
      notify("Vídeo carregado no modo preview!");
      return;
    }

    setUploadingPresentationVideo(true);
    try {
      const url = await uploadAdminMedia(file, "videos");
      if (!url) {
        notify("Erro ao enviar vídeo. Cole um link do YouTube/Vimeo ou MP4 direto.");
        return;
      }
      setSettings((s) => ({ ...s, presentation_video_url: url }));
      notify("Vídeo enviado! Clique em Salvar Configurações para publicar.");
    } finally {
      setUploadingPresentationVideo(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await callAdminApi("update_settings", {
      brand_name: settings.brand_name,
      tagline: settings.tagline,
      support_email: settings.support_email || "cursogcp@proton.me",
      support_whatsapp: settings.support_whatsapp,
      instagram_handle: settings.instagram_handle,
      presentation_video_url: settings.presentation_video_url || null,
    });
    if (res) notify("Configurações salvas!");
  }

  const pendingRefundsCount = refundRequests.filter((r) => r.status === "pending").length;
  const pendingChangesCount = profileChangeRequests.filter(
    (r) => r.status === "pending"
  ).length;

  const navItems: {
    id: AdminTab;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: "overview", label: "Dashboard", shortLabel: "Início", icon: LayoutDashboard },
    { id: "members_area", label: "Mentorias & Planos", shortLabel: "Mentorias", icon: Layers },
    {
      id: "clients",
      label: "Clientes & Ativos",
      shortLabel: "Clientes",
      icon: Users,
      badge: pendingChangesCount,
    },
    { id: "finance", label: "Financeiro", shortLabel: "Financeiro", icon: CreditCard },
    { id: "gateway", label: "Mercado Pago", shortLabel: "Mercado Pago", icon: Plug },
    { id: "refunds", label: "Reembolsos", shortLabel: "Reembolso", icon: RotateCcw, badge: pendingRefundsCount },
    { id: "push", label: "Notificações Push", shortLabel: "Push", icon: Bell },
    { id: "audit", label: "Auditoria Geral", shortLabel: "Auditoria", icon: ShieldAlert },
    { id: "settings", label: "Configurações", shortLabel: "Config", icon: Settings },
  ];

  const shortcutItems: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: "overview", label: "Início", icon: LayoutDashboard },
    { id: "clients", label: "Clientes", icon: Users, badge: pendingChangesCount },
    { id: "finance", label: "Financeiro", icon: CreditCard },
    { id: "refunds", label: "Reembolso", icon: RotateCcw, badge: pendingRefundsCount },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-zinc-100 text-zinc-900 pb-28 lg:pb-10">
      {/* Toast flutuante */}
      {toast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-80 z-50 rounded-2xl bg-zinc-950 text-white px-4 py-3 text-xs font-bold shadow-xl border-l-4 border-[#0be80b] flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
      )}

      {/* Top Bar Mobile-First Limpa */}
      <header className="bg-white/95 backdrop-blur border-b border-zinc-300/80 shadow-xs sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir barra lateral"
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
              onClick={() => selectTab("overview")}
              aria-label="Início do Painel Admin"
              className="inline-flex items-center shrink-0 focus:outline-none"
            >
              <BrandLogo size="sm" href="" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAdminSignOut()}
              className="h-9 px-3 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 inline-flex items-center gap-1.5 hover:bg-red-100 transition"
              title="Sair do painel admin"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 pt-5 lg:grid lg:grid-cols-12 lg:gap-6">
        {/* Sidebar Desktop */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="bg-white rounded-3xl border border-zinc-300 p-3 space-y-1.5 sticky top-22 shadow-sm">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`w-full h-11 px-3.5 rounded-2xl text-sm font-bold flex items-center justify-between gap-2 transition ${
                    active
                      ? "bg-zinc-950 text-white border border-[#0be80b]/70 ring-2 ring-[#0be80b]/20 shadow-xs"
                      : "text-zinc-700 border border-transparent hover:bg-zinc-100 hover:border-zinc-200 hover:text-zinc-950"
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <item.icon className={`w-4 h-4 ${active ? "text-[#0be80b]" : ""}`} />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-zinc-200 space-y-1">
              <button
                type="button"
                onClick={() => void handlePrintDre("all")}
                disabled={generatingDre}
                className="w-full h-10 px-3.5 rounded-2xl text-xs font-bold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 flex items-center gap-3 transition disabled:opacity-60"
              >
                {generatingDre ? (
                  <Loader2 className="w-4 h-4 text-emerald-700 animate-spin" />
                ) : (
                  <Printer className="w-4 h-4 text-emerald-700" />
                )}
                {generatingDre ? "Gerando DRE..." : "Imprimir DRE"}
              </button>
              <Link
                href="/"
                className="w-full h-10 px-3.5 rounded-2xl text-xs font-bold text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 flex items-center gap-3 transition"
              >
                <ExternalLink className="w-4 h-4" />
                Ver Site Público
              </Link>
            </div>
          </div>
        </aside>

        {/* Conteúdo Principal */}
        <main className="lg:col-span-9 min-w-0 space-y-6">
          {/* ================= TAB 1: DASHBOARD EXECUTIVO ================= */}
          {tab === "overview" && (
            <div className="space-y-5">
              {/* Cabeçalho Limpo + Filtro de Período */}
              <div className="bg-white rounded-2xl border border-zinc-300 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-[#0be80b]" />
                    <span>Visão Geral da Operação</span>
                  </div>
                  <h1 className="font-display text-2xl font-extrabold text-zinc-950 mt-0.5">
                    Dashboard Executivo
                  </h1>
                  <p className="text-xs text-zinc-600">
                    Faturamento, recorrência, engajamento dos alunos e pendências da{" "}
                    {settings.brand_name}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-zinc-100 border border-zinc-300">
                    {(
                      [
                        { id: "7d", label: "7 dias" },
                        { id: "30d", label: "30 dias" },
                        { id: "month", label: "Este mês" },
                        { id: "all", label: "Tudo" },
                      ] as const
                    ).map((opt) => {
                      const active = dashboardPeriod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDashboardPeriod(opt.id)}
                          className={`h-8 px-3 rounded-lg text-xs font-bold transition ${
                            active
                              ? "bg-zinc-950 text-white border border-[#0be80b] shadow-xs"
                              : "text-zinc-600 border border-transparent hover:text-zinc-950"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handlePrintDre(dashboardPeriod)}
                    disabled={generatingDre}
                    className="h-10 px-3.5 rounded-xl bg-zinc-950 text-white border border-zinc-900 hover:border-[#0be80b] text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-60"
                  >
                    {generatingDre ? (
                      <Loader2 className="w-4 h-4 text-[#0be80b] animate-spin" />
                    ) : (
                      <Printer className="w-4 h-4 text-[#0be80b]" />
                    )}
                    {generatingDre ? "Gerando PDF..." : "Imprimir DRE"}
                  </button>
                </div>
              </div>

              {/* Faixa Principal de 4 KPIs Reais */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl bg-white border border-zinc-300 border-l-4 border-l-emerald-600 p-4 shadow-sm">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase text-zinc-500">
                    <span>Faturamento</span>
                    <DollarSign className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1.5">
                    {formatBRL(dashboardMetrics.approvedRevenueCents)}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-600">
                    <span className="font-semibold text-emerald-700">
                      {dashboardMetrics.approvedCount} aprovada(s)
                    </span>
                    <span>·</span>
                    <span>Ticket {formatBRL(dashboardMetrics.ticketMedioCents)}</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase text-zinc-500">
                    <span>Conversão</span>
                    <TrendingUp className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1.5">
                    {dashboardMetrics.approvalRatePct}%
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-600 truncate">
                    {dashboardMetrics.pendingCount > 0 ? (
                      <span className="text-amber-700 font-semibold">
                        {dashboardMetrics.pendingCount} pendente(s) (
                        {formatBRL(dashboardMetrics.pendingCents)})
                      </span>
                    ) : (
                      <span>
                        {dashboardMetrics.totalTransactionsCount} pedido(s) no período
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase text-zinc-500">
                    <span>Assinaturas</span>
                    <CreditCard className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1.5">
                    {dashboardMetrics.activeSubsCount}
                    <span className="text-xs font-bold text-zinc-500 ml-1">ativas</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-600 truncate">
                    MRR est.:{" "}
                    <strong className="text-zinc-950">
                      {formatBRL(dashboardMetrics.mrrCents)}
                    </strong>
                    /mês
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase text-zinc-500">
                    <span>Alunos & Aulas</span>
                    <UserCheck className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1.5">
                    {dashboardMetrics.activeMembersCount}
                    <span className="text-xs font-bold text-zinc-500 ml-1">
                      / {dashboardMetrics.totalClientsCount}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-600 truncate">
                    Conclusão média:{" "}
                    <strong className="text-emerald-700">
                      {dashboardMetrics.avgCompletionPct}%
                    </strong>
                  </div>
                </div>
              </div>

              {/* Gráficos Analíticos Principais */}
              <div className="grid lg:grid-cols-12 gap-4">
                {/* Gráfico Diário de Vendas */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-zinc-950 flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-emerald-700" />
                        <span>
                          Receita Diária (Últimos {dashboardMetrics.chartDays} dias)
                        </span>
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Total na janela:{" "}
                        <strong className="text-zinc-900">
                          {formatBRL(dashboardMetrics.windowRevenueCents)}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 font-bold text-zinc-700">
                        Hoje: {formatBRL(dashboardMetrics.todayRevenueCents)}
                      </span>
                      {dashboardMetrics.bestDay.cents > 0 && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                          Pico ({dashboardMetrics.bestDay.fullLabel}):{" "}
                          {formatBRL(dashboardMetrics.bestDay.cents)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="h-48 flex items-end justify-between gap-1 sm:gap-1.5 pt-6 border-b border-zinc-200 pb-2">
                    {dashboardMetrics.dailySeries.map((day) => {
                      const heightPct =
                        day.cents > 0
                          ? Math.max(
                              10,
                              Math.round((day.cents / dashboardMetrics.maxDayCents) * 100)
                            )
                          : 5;
                      return (
                        <div
                          key={day.key}
                          title={`${day.fullLabel}: ${formatBRL(day.cents)} (${day.count} venda(s))`}
                          className="flex-1 min-w-0 flex flex-col items-center justify-end gap-1.5 h-full group"
                        >
                          <span className="text-[9px] sm:text-[10px] font-bold text-zinc-700 truncate max-w-full">
                            {day.cents > 0 ? `R$${Math.round(day.cents / 100)}` : ""}
                          </span>
                          <div className="w-full max-w-[30px] flex-1 flex items-end">
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition-all ${
                                day.cents > 0
                                  ? "bg-emerald-600 group-hover:bg-emerald-700"
                                  : "bg-zinc-200"
                              }`}
                            />
                          </div>
                          <span className="text-[9px] sm:text-[10px] font-semibold text-zinc-500">
                            {day.shortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Distribuição por Método de Pagamento + Resumo */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-zinc-950">
                        Meios de Pagamento
                      </h2>
                      <p className="text-xs text-zinc-500">
                        Participação nas vendas aprovadas
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab("finance")}
                      className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                    >
                      Financeiro
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-3.5">
                    {[
                      {
                        method: "pix",
                        label: "Pix Instantâneo",
                        value: dashboardMetrics.pixTotal,
                        count: dashboardMetrics.pixPaymentsCount,
                        barClass: "bg-emerald-600",
                      },
                      {
                        method: "credit_card",
                        label: "Cartão de Crédito",
                        value: dashboardMetrics.cardTotal,
                        count: dashboardMetrics.cardPaymentsCount,
                        barClass: "bg-zinc-900",
                      },
                      {
                        method: "subscription",
                        label: "Assinatura Recorrente",
                        value: dashboardMetrics.subTotal,
                        count: dashboardMetrics.subPaymentsCount,
                        barClass: "bg-[#0be80b]",
                      },
                    ].map((row) => {
                      const pct =
                        dashboardMetrics.approvedRevenueCents > 0
                          ? Math.round(
                              (row.value / dashboardMetrics.approvedRevenueCents) * 100
                            )
                          : 0;
                      return (
                        <div key={row.label} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-zinc-800 inline-flex items-center gap-2 min-w-0">
                              <PaymentMethodIcon
                                method={row.method}
                                className="w-4 h-4 shrink-0"
                              />
                              <span className="truncate">{row.label}</span>
                              <span className="text-[10px] text-zinc-400 font-bold">
                                ({row.count})
                              </span>
                            </span>
                            <span className="font-bold text-zinc-950 shrink-0">
                              {formatBRL(row.value)} · {pct}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${row.barClass} transition-all`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-zinc-200 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-2 py-2">
                      <div className="text-[10px] font-bold uppercase text-zinc-500">
                        Descontos
                      </div>
                      <div className="text-xs font-extrabold text-zinc-950 mt-0.5">
                        {formatBRL(dashboardMetrics.discountsCents)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-2 py-2">
                      <div className="text-[10px] font-bold uppercase text-amber-800">
                        Pendentes
                      </div>
                      <div className="text-xs font-extrabold text-amber-900 mt-0.5">
                        {formatBRL(dashboardMetrics.pendingCents)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-red-50/70 border border-red-200 px-2 py-2">
                      <div className="text-[10px] font-bold uppercase text-red-700">
                        Estornos
                      </div>
                      <div className="text-xs font-extrabold text-red-700 mt-0.5">
                        {formatBRL(dashboardMetrics.refundedCents)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Fila de Pendências Operacionais + Desempenho de Planos e Cursos */}
              <div className="grid lg:grid-cols-12 gap-4">
                {/* Pendências & Ações Rápidas */}
                <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-zinc-950">
                          Central de Atenção
                        </h2>
                        <p className="text-xs text-zinc-500">
                          Itens que pedem análise ou acompanhamento
                        </p>
                      </div>
                      {dashboardMetrics.totalActionsPending > 0 ? (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold">
                          {dashboardMetrics.totalActionsPending} alerta(s)
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Em dia
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {[
                        {
                          label: "Pedidos de reembolso",
                          count: dashboardMetrics.pendingRefundsTotalCount,
                          detail:
                            dashboardMetrics.pendingRefundsCents > 0
                              ? formatBRL(dashboardMetrics.pendingRefundsCents)
                              : "Nenhum pedido aberto",
                          actionLabel: "Revisar",
                          onClick: () => selectTab("refunds"),
                          urgent: dashboardMetrics.pendingRefundsTotalCount > 0,
                        },
                        {
                          label: "Alterações de cadastro",
                          count: dashboardMetrics.pendingChangesTotalCount,
                          detail:
                            dashboardMetrics.pendingChangesTotalCount > 0
                              ? "Solicitações enviadas por alunos"
                              : "Nenhuma pendência",
                          actionLabel: "Analisar",
                          onClick: () => selectTab("clients"),
                          urgent: dashboardMetrics.pendingChangesTotalCount > 0,
                        },
                        {
                          label: "Pagamentos em aberto",
                          count: dashboardMetrics.allPendingPaymentsCount,
                          detail:
                            dashboardMetrics.allPendingPaymentsCents > 0
                              ? `${formatBRL(dashboardMetrics.allPendingPaymentsCents)} aguardando`
                              : "Todos compensados",
                          actionLabel: "Cobrar",
                          onClick: () => selectTab("finance"),
                          urgent: dashboardMetrics.allPendingPaymentsCount > 0,
                        },
                        {
                          label: "Renovações nos próximos 7 dias",
                          count: dashboardMetrics.expiringSoonCount,
                          detail:
                            dashboardMetrics.expiringSoonCount > 0
                              ? "Assinaturas próximas do vencimento"
                              : "Sem vencimentos próximos",
                          actionLabel: "Ver",
                          onClick: () => selectTab("finance"),
                          urgent: false,
                        },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.onClick}
                          className={`w-full text-left rounded-xl border px-3.5 py-2.5 transition flex items-center justify-between gap-3 ${
                            item.urgent
                              ? "border-amber-300 bg-amber-50/60 hover:bg-amber-50"
                              : "border-zinc-200 bg-zinc-50/70 hover:bg-zinc-100/80"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {item.urgent ? (
                              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            ) : (
                              <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-950 truncate">
                                {item.label}{" "}
                                <span
                                  className={`ml-1 font-extrabold ${
                                    item.count > 0 ? "text-zinc-950" : "text-zinc-400"
                                  }`}
                                >
                                  ({item.count})
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {item.detail}
                              </div>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-zinc-300 text-[11px] font-bold text-zinc-800 shrink-0">
                            {item.actionLabel}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Atalhos compactos de criação */}
                  <div className="pt-3 border-t border-zinc-200 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openProductsSection("plans")}
                      className="flex-1 min-w-[110px] h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:border-emerald-600 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <Layers className="w-3.5 h-3.5 text-emerald-700" />
                      Planos
                    </button>
                    <button
                      type="button"
                      onClick={() => openProductsSection("courses")}
                      className="flex-1 min-w-[110px] h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:border-emerald-600 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                      Cursos & Aulas
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTab("clients")}
                      className="flex-1 min-w-[110px] h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:border-emerald-600 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      Clientes ({dashboardMetrics.studentMembersCount})
                    </button>
                  </div>
                </div>

                {/* Desempenho de Planos & Engajamento dos Cursos */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm space-y-5">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-zinc-950">
                          Planos & Mentorias
                        </h2>
                        <p className="text-xs text-zinc-500">
                          Assinantes ativos e faturamento por plano no período
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openProductsSection("plans")}
                        className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                      >
                        Gerenciar Planos
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {dashboardMetrics.planStats.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        Nenhum plano cadastrado ainda.
                      </p>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {dashboardMetrics.planStats.slice(0, 4).map((pl) => (
                          <div
                            key={pl.id}
                            className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-xs text-zinc-950 truncate">
                                  {pl.name}
                                </span>
                                {!pl.isActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-600 text-[9px] font-bold uppercase">
                                    Inativo
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-zinc-500 mt-0.5">
                                {formatBRL(pl.priceCents)} · {pl.intervalLabel} ·{" "}
                                <strong className="text-zinc-800">
                                  {pl.subscribersCount} ativo(s)
                                </strong>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-display text-xs font-extrabold text-emerald-700">
                                {formatBRL(pl.revenueCents)}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {pl.salesCount} venda(s)
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-zinc-200">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-zinc-950">
                          Engajamento dos Cursos
                        </h2>
                        <p className="text-xs text-zinc-500">
                          {courses.length} curso(s) · {dashboardMetrics.totalLessonsCount}{" "}
                          aula(s) no catálogo
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openProductsSection("courses")}
                        className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                      >
                        Editar Conteúdo
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {dashboardMetrics.courseStats.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        Nenhum curso cadastrado ainda.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {dashboardMetrics.courseStats.slice(0, 4).map((c) => (
                          <div key={c.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-zinc-900 truncate">
                                {c.title}
                              </span>
                              <span className="text-[11px] text-zinc-600 shrink-0">
                                <strong className="text-zinc-950">
                                  {c.studentsCount} aluno(s)
                                </strong>{" "}
                                · {c.lessonsCount} aulas ·{" "}
                                <strong className="text-emerald-700">
                                  {c.completionPct}%
                                </strong>
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600 transition-all"
                                style={{ width: `${c.completionPct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Últimas Vendas (Notificações Separadas com Modal Individual) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-extrabold text-zinc-950">
                      Últimas Vendas
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Cada transação em um card individual — clique para ver comprovante e IDs
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("finance")}
                    className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white hover:border-emerald-600 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition"
                  >
                    Ver Financeiro
                    <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                  </button>
                </div>

                {payments.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-zinc-300 p-5 text-xs text-zinc-500 shadow-xs">
                    Nenhuma venda registrada ainda.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {payments.slice(0, 6).map((pay) => {
                      const itemTitle =
                        pay.custom_product_name ||
                        (pay.plan_id &&
                          plans.find((pl) => pl.id === pay.plan_id)?.name) ||
                        (pay.course_id &&
                          courses.find((c) => c.id === pay.course_id)?.title) ||
                        (pay.payment_link_id &&
                          paymentLinks.find((l) => l.id === pay.payment_link_id)
                            ?.title) ||
                        (pay.item_type === "plan"
                          ? "Assinatura / Plano"
                          : pay.item_type === "custom"
                          ? "Produto Avulso"
                          : "Curso Avulso");

                      return (
                        <AdminTransactionCard
                          key={pay.id}
                          payment={pay}
                          itemTitle={itemTitle}
                          onClick={() => setSelectedOverviewPaymentId(pay.id)}
                          onDownloadReceipt={async () => {
                            try {
                              await downloadQuickPaymentReceipt(pay, settings, plans, courses);
                              notify("Comprovante PDF gerado!");
                            } catch {
                              notify("Não foi possível gerar o PDF do comprovante agora.");
                            }
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              <AdminPaymentDetailModal
                payment={
                  selectedOverviewPaymentId
                    ? payments.find((p) => p.id === selectedOverviewPaymentId) || null
                    : null
                }
                settings={settings}
                plans={plans}
                courses={courses}
                members={members}
                setPayments={setPayments}
                callAdminApi={callAdminApi}
                notify={notify}
                onClose={() => setSelectedOverviewPaymentId(null)}
                onOpenClientProfile={handleOpenClientFromFinance}
              />
            </div>
          )}

          {/* ================= TAB 2: MENTORIAS, PLANOS & CONTEÚDO ================= */}
          {tab === "members_area" && (
            <AdminMembersAreaPanel
              key={`products-${productsSection}`}
              courses={courses}
              setCourses={setCourses}
              plans={plans}
              setPlans={setPlans}
              broadcasts={broadcasts}
              setBroadcasts={setBroadcasts}
              initialSection={productsSection}
              callAdminApi={callAdminApi}
              notify={notify}
            />
          )}

          {/* ================= TAB 3: CLIENTES & MEMBROS ATIVOS ================= */}
          {tab === "clients" && (
            <AdminMembersPanel
              key={focusedClient ? `${focusedClient.id}-${focusedClient.tab}` : "clients-list"}
              members={members}
              setMembers={setMembers}
              courses={courses}
              plans={plans}
              subscriptions={subscriptions}
              setSubscriptions={setSubscriptions}
              enrollments={enrollments}
              setEnrollments={setEnrollments}
              payments={payments}
              lessonProgress={lessonProgress}
              profileChangeRequests={profileChangeRequests}
              setProfileChangeRequests={setProfileChangeRequests}
              callAdminApi={callAdminApi}
              notify={notify}
              initialClientId={focusedClient?.id || null}
              initialClientTab={focusedClient?.tab || "dados"}
              onClearInitialClient={() => setFocusedClient(null)}
            />
          )}

          {/* ================= TAB 4: FINANCEIRO, PLANOS, CUPONS E DRE ================= */}
          {tab === "finance" && (
            <AdminFinancePanel
              settings={settings}
              plans={plans}
              setPlans={setPlans}
              courses={courses}
              payments={payments}
              setPayments={setPayments}
              subscriptions={subscriptions}
              setSubscriptions={setSubscriptions}
              coupons={coupons}
              setCoupons={setCoupons}
              paymentLinks={paymentLinks}
              setPaymentLinks={setPaymentLinks}
              members={members}
              paymentReminders={paymentReminders}
              callAdminApi={callAdminApi}
              notify={notify}
              onOpenClientProfile={handleOpenClientFromFinance}
            />
          )}

          {/* ================= TAB 4B: GATEWAY MERCADO PAGO ================= */}
          {tab === "gateway" && (
            <AdminGatewayPanel
              isPreviewMode={isPreviewMode}
              settings={settings}
              setSettings={setSettings}
              gatewaySecretStatus={gatewaySecretStatus}
              setGatewaySecretStatus={setGatewaySecretStatus}
              callAdminApi={callAdminApi}
              notify={notify}
              oauthFeedback={oauthFeedback}
              onDismissFeedback={() => setOauthFeedback(null)}
            />
          )}

          {/* ================= TAB 5: REEMBOLSOS ================= */}
          {tab === "refunds" && (
            <AdminRefundsPanel
              refundRequests={refundRequests}
              setRefundRequests={setRefundRequests}
              setPayments={setPayments}
              callAdminApi={callAdminApi}
              notify={notify}
            />
          )}

          {/* ================= ABA NOTIFICAÇÕES PUSH ================= */}
          {tab === "push" && <AdminPushPanel notify={notify} />}

          {/* ================= ABA AUDITORIA GERAL ================= */}
          {tab === "audit" && (
            <AdminAuditPanel initialLogs={auditLogs} notify={notify} />
          )}

          {/* ================= TAB 6: CONFIGURAÇÕES & /REDES ================= */}
          {tab === "settings" && (
            <div className="space-y-6 w-full">
              <div>
                <h1 className="font-display text-2xl font-extrabold text-zinc-950">
                  Configurações & Página /redes
                </h1>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Gerencie os botões da rota /redes, dados da marca e Webhook do Mercado Pago.
                </p>
              </div>

              <AdminSocialLinksPanel
                socialLinks={socialLinks}
                setSocialLinks={setSocialLinks}
                callAdminApi={callAdminApi}
                notify={notify}
              />

              <div className="bg-zinc-950 text-white rounded-3xl p-5 space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0be80b]">
                  Webhook Mercado Pago (Copie e cole no painel MP)
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <code className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 truncate">
                    /api/webhooks/mercadopago
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `${window.location.origin}/api/webhooks/mercadopago`
                      );
                      notify("URL do webhook copiada!");
                    }}
                    className="h-9 px-3 rounded-xl bg-[#0be80b] text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleSaveSettings}
                className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Nome da Plataforma
                  </label>
                  <input
                    value={settings.brand_name}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, brand_name: e.target.value }))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Frase Principal (Tagline)
                  </label>
                  <input
                    value={settings.tagline}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, tagline: e.target.value }))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                      WhatsApp Suporte
                    </label>
                    <input
                      value={settings.support_whatsapp}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, support_whatsapp: e.target.value }))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                      Instagram
                    </label>
                    <input
                      value={settings.instagram_handle}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, instagram_handle: e.target.value }))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    E-mail de Contato
                  </label>
                  <input
                    type="email"
                    value={settings.support_email || "cursogcp@proton.me"}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, support_email: e.target.value }))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
                  />
                </div>

                <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Video className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold uppercase text-zinc-800">
                        Vídeo de Apresentação (Landing Page · 16:9)
                      </span>
                    </div>
                    {settings.presentation_video_url && (
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, presentation_video_url: null }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-zinc-500">
                    Envie um vídeo gravado na horizontal (câmera deitada 16:9) ou cole um link do YouTube, Vimeo ou MP4.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      placeholder="https://... (YouTube, Vimeo ou link direto .mp4)"
                      value={settings.presentation_video_url || ""}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          presentation_video_url: e.target.value,
                        }))
                      }
                      className="flex-1 h-11 px-3.5 rounded-xl border border-zinc-300 bg-white text-sm"
                    />
                    <label className="h-11 px-4 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition">
                      {uploadingPresentationVideo ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                          Enviando...
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-emerald-700" />
                          Enviar Vídeo
                        </>
                      )}
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*"
                        className="hidden"
                        disabled={uploadingPresentationVideo}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadPresentationVideo(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  {settings.presentation_video_url && (
                    <div className="pt-1">
                      <PresentationVideoPlayer
                        url={settings.presentation_video_url}
                        title="Prévia do Vídeo de Apresentação"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full h-11 rounded-xl bg-zinc-950 text-white font-bold text-sm hover:bg-zinc-800 transition"
                >
                  Salvar Configurações
                </button>
              </form>
            </div>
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
                onClick={() => selectTab("overview")}
                aria-label="Ir para o início do Painel Admin"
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
              <div className="font-bold text-sm truncate flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0be80b] shrink-0" />
                {currentAdmin.full_name || "Administrador"}
              </div>
              <div className="text-[11px] text-zinc-400 truncate">
                {currentAdmin.email}
              </div>
            </div>

            <nav className="space-y-1">
              {navItems.map((item, idx) => {
                const active = tab === item.id;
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
                    {item.badge ? (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          active
                            ? "bg-zinc-800 text-[#0be80b]"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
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
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                void handlePrintDre("all");
              }}
              disabled={generatingDre}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 text-zinc-800 text-xs font-bold flex items-center gap-2.5 hover:bg-zinc-50 disabled:opacity-60"
            >
              {generatingDre ? (
                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 text-emerald-600" />
              )}
              {generatingDre ? "Gerando DRE..." : "Imprimir DRE"}
            </button>
            <Link
              href="/"
              onClick={() => setSidebarOpen(false)}
              className="w-full h-10 px-3.5 rounded-xl text-zinc-600 text-xs font-semibold flex items-center gap-2.5 hover:bg-zinc-50"
            >
              <ExternalLink className="w-4 h-4" />
              Ver Site Público
            </Link>
            <button
              type="button"
              onClick={() => void handleAdminSignOut()}
              className="w-full h-11 px-3.5 rounded-xl bg-red-50 text-red-700 text-xs font-bold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sair do Painel Admin
            </button>
          </div>
        </aside>
      </div>

      {/* ================= ATALHOS RÁPIDOS INFERIORES (MOBILE) ================= */}
      <nav
        aria-label="Atalhos rápidos do Admin"
        className="lg:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl bg-zinc-950/95 backdrop-blur-md border border-zinc-800 px-1.5 py-1.5 grid grid-cols-5 gap-1 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
      >
        {shortcutItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`relative h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
                active
                  ? "bg-zinc-800 text-[#0be80b]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label}</span>
              {item.badge ? (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-amber-500" />
              ) : null}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className={`h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all duration-300 active:scale-90 ${
            sidebarOpen || tab === "members_area" || tab === "push" || tab === "audit" || tab === "settings"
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

      <PushOptInPopup
        userId={currentAdmin.id}
        role="admin"
        userName={currentAdmin.full_name}
      />
    </div>
  );
}
