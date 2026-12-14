"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Globe,
  Layers,
  Link2,
  Loader2,
  Pencil,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  AdminPaymentDetailModal,
  downloadQuickPaymentReceipt,
} from "@/components/admin/AdminPaymentDetailModal";
import { AdminPaymentLinksManager } from "@/components/admin/AdminPaymentLinksManager";
import { AdminPlansManager } from "@/components/admin/AdminPlansManager";
import { AdminTransactionCard } from "@/components/admin/AdminTransactionCard";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import {
  downloadDrePdf,
  DRE_PERIOD_LABELS,
  filterPaymentsByDrePeriod,
  type DrePeriodKey,
} from "@/lib/dre-pdf";
import {
  formatBRL,
  formatDateBR,
  formatIntervalLabel,
  getDaysRemaining,
} from "@/lib/format";
import { PREVIEW_SETTINGS } from "@/lib/mock-data";
import type {
  Coupon,
  CourseWithCurriculum,
  Payment,
  PaymentLink,
  PaymentMethod,
  PaymentReminder,
  Plan,
  Profile,
  SiteSettings,
  Subscription,
} from "@/types/database";

interface AdminFinancePanelProps {
  settings?: SiteSettings;
  plans: Plan[];
  setPlans: React.Dispatch<React.SetStateAction<Plan[]>>;
  courses?: CourseWithCurriculum[];
  payments: Payment[];
  setPayments: React.Dispatch<React.SetStateAction<Payment[]>>;
  subscriptions: Subscription[];
  setSubscriptions: React.Dispatch<React.SetStateAction<Subscription[]>>;
  coupons: Coupon[];
  setCoupons: React.Dispatch<React.SetStateAction<Coupon[]>>;
  paymentLinks?: PaymentLink[];
  setPaymentLinks?: React.Dispatch<React.SetStateAction<PaymentLink[]>>;
  members: Profile[];
  paymentReminders: PaymentReminder[];
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
  onOpenClientProfile?: (
    userId: string,
    tab?: "dados" | "cursos" | "assinatura" | "pagamentos"
  ) => void;
}

type FinanceSubTab =
  | "analytics"
  | "payments"
  | "links"
  | "plans"
  | "coupons"
  | "subscriptions";

export function AdminFinancePanel({
  settings,
  plans,
  setPlans,
  courses = [],
  payments,
  setPayments,
  subscriptions,
  setSubscriptions,
  coupons,
  setCoupons,
  paymentLinks: propPaymentLinks,
  setPaymentLinks: propSetPaymentLinks,
  members,
  paymentReminders,
  callAdminApi,
  notify,
  onOpenClientProfile,
}: AdminFinancePanelProps) {
  const [localPaymentLinks, setLocalPaymentLinks] = useState<PaymentLink[]>([]);
  const paymentLinks = propPaymentLinks ?? localPaymentLinks;
  const setPaymentLinks = propSetPaymentLinks ?? setLocalPaymentLinks;
  const [subTab, setSubTab] = useState<FinanceSubTab>("analytics");
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [runningReminders, setRunningReminders] = useState(false);
  const [generatingDre, setGeneratingDre] = useState(false);

  // Filtros do financeiro
  const [periodFilter, setPeriodFilter] = useState<DrePeriodKey>("30d");
  const [methodFilter, setMethodFilter] = useState<"all" | PaymentMethod>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "approved" | "pending" | "cancelled" | "refunded"
  >("all");

  // Modal Cupom completo (Geral no site ou Específico por Plano)
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [couponForm, setCouponForm] = useState({
    code: "",
    discountType: "percent" as "percent" | "fixed",
    discountValue: "10",
    maxUses: "",
    expiresAt: "",
    scope: "all" as "all" | "plans",
    planIds: [] as string[],
    isActive: true,
  });

  const periodFilteredPayments = useMemo(() => {
    return filterPaymentsByDrePeriod(payments, periodFilter).filter((p) => {
      if (methodFilter !== "all" && p.method !== methodFilter) return false;
      if (statusFilter === "cancelled") {
        if (p.status !== "cancelled" && p.status !== "rejected") return false;
      } else if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [payments, periodFilter, methodFilter, statusFilter]);

  async function handlePrintDre() {
    if (generatingDre) return;
    setGeneratingDre(true);
    try {
      const periodPaymentsForDre = filterPaymentsByDrePeriod(payments, periodFilter);
      await downloadDrePdf({
        settings: settings || PREVIEW_SETTINGS,
        payments: periodPaymentsForDre,
        plans,
        courses,
        paymentLinks,
        periodLabel: DRE_PERIOD_LABELS[periodFilter] || "Período Selecionado",
        periodSlug: periodFilter,
      });
      notify("DRE completo em PDF baixado!");
    } catch {
      notify("Não foi possível gerar o PDF do DRE.");
    } finally {
      setGeneratingDre(false);
    }
  }

  const metrics = useMemo(() => {
    const approved = periodFilteredPayments.filter((p) => p.status === "approved");
    const pending = periodFilteredPayments.filter((p) => p.status === "pending");
    const refunded = periodFilteredPayments.filter((p) => p.status === "refunded");

    const netRevenueCents = approved.reduce((s, p) => s + p.amount_cents, 0);
    const discountsCents = approved.reduce((s, p) => s + (p.discount_cents || 0), 0);
    const pendingCents = pending.reduce((s, p) => s + p.amount_cents, 0);
    const refundedCents = refunded.reduce((s, p) => s + p.amount_cents, 0);
    const avgTicketCents =
      approved.length > 0 ? Math.round(netRevenueCents / approved.length) : 0;

    const pixTotal = approved
      .filter((p) => p.method === "pix")
      .reduce((s, p) => s + p.amount_cents, 0);
    const cardTotal = approved
      .filter((p) => p.method === "credit_card")
      .reduce((s, p) => s + p.amount_cents, 0);
    const subTotal = approved
      .filter((p) => p.method === "subscription")
      .reduce((s, p) => s + p.amount_cents, 0);

    // Série diária dos últimos 7 pontos com movimento ou últimos 7 dias
    const dayMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000);
      const key = `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
      dayMap.set(key, 0);
    }
    approved.forEach((p) => {
      const dt = new Date(p.created_at);
      const key = `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (dayMap.has(key)) {
        dayMap.set(key, (dayMap.get(key) || 0) + p.amount_cents);
      }
    });

    const dailySeries = Array.from(dayMap.entries()).map(([label, cents]) => ({
      label,
      cents,
    }));
    const maxDayCents = Math.max(100, ...dailySeries.map((d) => d.cents));

    return {
      approvedCount: approved.length,
      netRevenueCents,
      discountsCents,
      pendingCents,
      refundedCents,
      avgTicketCents,
      pixTotal,
      cardTotal,
      subTotal,
      dailySeries,
      maxDayCents,
    };
  }, [periodFilteredPayments]);

  function openNewCouponModal() {
    setEditingCoupon(null);
    setCouponForm({
      code: "",
      discountType: "percent",
      discountValue: "10",
      maxUses: "",
      expiresAt: "",
      scope: "all",
      planIds: plans[0]?.id ? [plans[0].id] : [],
      isActive: true,
    });
    setShowCouponModal(true);
  }

  function openEditCouponModal(c: Coupon) {
    setEditingCoupon(c);
    const scopedIds = Array.isArray(c.applicable_plan_ids)
      ? c.applicable_plan_ids.filter(Boolean)
      : [];
    setCouponForm({
      code: c.code,
      discountType: c.discount_percent ? "percent" : "fixed",
      discountValue: c.discount_percent
        ? String(c.discount_percent)
        : String(((c.discount_cents || 0) / 100).toFixed(2)).replace(".00", ""),
      maxUses: c.max_uses ? String(c.max_uses) : "",
      expiresAt: c.expires_at ? c.expires_at.slice(0, 10) : "",
      scope: scopedIds.length > 0 ? "plans" : "all",
      planIds: scopedIds,
      isActive: c.is_active,
    });
    setShowCouponModal(true);
  }

  function toggleCouponPlan(planId: string) {
    setCouponForm((f) => {
      const exists = f.planIds.includes(planId);
      const next = exists
        ? f.planIds.filter((id) => id !== planId)
        : [...f.planIds, planId];
      return { ...f, planIds: next };
    });
  }

  function generateRandomCouponCode() {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    setCouponForm((f) => ({ ...f, code: `GCP${suffix}` }));
  }

  async function handleSaveCoupon(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = couponForm.code.trim().toUpperCase();
    if (!cleanCode) return;

    const val = Number(couponForm.discountValue.replace(",", ".")) || 0;
    if (val <= 0) {
      notify("Informe um valor de desconto válido.");
      return;
    }

    if (couponForm.scope === "plans" && couponForm.planIds.length === 0) {
      notify("Selecione ao menos 1 plano ou mude o cupom para Geral no site.");
      return;
    }

    const discountPercent =
      couponForm.discountType === "percent" ? Math.min(99, Math.round(val)) : null;
    const discountCents =
      couponForm.discountType === "fixed" ? Math.round(val * 100) : null;
    const maxUses = couponForm.maxUses.trim() ? Number(couponForm.maxUses) : null;
    const expiresAt = couponForm.expiresAt
      ? new Date(`${couponForm.expiresAt}T23:59:59`).toISOString()
      : null;
    const applicablePlanIds =
      couponForm.scope === "plans" && couponForm.planIds.length > 0
        ? couponForm.planIds
        : null;

    const res = await callAdminApi("upsert_coupon", {
      ...(editingCoupon ? { id: editingCoupon.id } : {}),
      code: cleanCode,
      discount_percent: discountPercent,
      discount_cents: discountCents,
      max_uses: maxUses,
      expires_at: expiresAt,
      applicable_plan_ids: applicablePlanIds,
      is_active: couponForm.isActive,
    });
    if (!res) return;

    const saved = (res.data as Coupon | undefined) || {
      id: editingCoupon?.id || `cup-${Date.now()}`,
      code: cleanCode,
      discount_percent: discountPercent,
      discount_cents: discountCents,
      max_uses: maxUses,
      used_count: editingCoupon?.used_count || 0,
      expires_at: expiresAt,
      applicable_plan_ids: applicablePlanIds,
      is_active: couponForm.isActive,
    };

    setCoupons((prev) =>
      editingCoupon
        ? prev.map((c) => (c.id === editingCoupon.id ? saved : c))
        : [saved, ...prev.filter((c) => c.code !== saved.code)]
    );
    setShowCouponModal(false);
    setEditingCoupon(null);
    notify(editingCoupon ? `Cupom ${cleanCode} atualizado!` : `Cupom ${cleanCode} criado!`);
  }

  function resolvePaymentItemTitle(pay: Payment): string {
    return (
      pay.custom_product_name ||
      (pay.plan_id && plans.find((pl) => pl.id === pay.plan_id)?.name) ||
      (pay.course_id && courses.find((c) => c.id === pay.course_id)?.title) ||
      (pay.payment_link_id &&
        paymentLinks.find((l) => l.id === pay.payment_link_id)?.title) ||
      (pay.item_type === "plan"
        ? "Assinatura / Plano"
        : pay.item_type === "custom"
        ? "Produto Avulso"
        : "Curso Avulso")
    );
  }

  const selectedPayment = selectedPaymentId
    ? payments.find((p) => p.id === selectedPaymentId) || null
    : null;

  return (
    <div className="space-y-5">
      {/* Cabeçalho direto e contornado do Financeiro */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
            Financeiro
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            Vendas, gráficos, assinaturas, planos e cupons.
          </p>
        </div>

        <div className="bg-white border border-zinc-300 rounded-2xl px-4 py-2.5 shadow-sm flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">
            Receita Líquida
          </span>
          <span className="font-display text-xl sm:text-2xl font-extrabold text-emerald-700">
            {formatBRL(metrics.netRevenueCents)}
          </span>
        </div>
      </div>

      {/* Sub-abas Financeiras + Botão direto Imprimir DRE */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: "analytics", label: "Gráficos", icon: BarChart3 },
            { id: "payments", label: "Pagamentos", icon: DollarSign },
            { id: "links", label: "Links", icon: Link2 },
            { id: "plans", label: "Planos", icon: CreditCard },
            { id: "coupons", label: "Cupons", icon: Tag },
            { id: "subscriptions", label: "Assinaturas", icon: RefreshCw },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={`h-10 px-4 rounded-2xl border-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition ${
              subTab === item.id
                ? "bg-zinc-950 border-[#0be80b] text-white ring-2 ring-[#0be80b]/20 shadow-sm"
                : "bg-white border-zinc-300 text-zinc-800 shadow-xs hover:border-zinc-400 hover:bg-zinc-50"
            }`}
          >
            <item.icon
              className={`w-3.5 h-3.5 ${subTab === item.id ? "text-[#0be80b]" : "text-zinc-600"}`}
            />
            {item.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => void handlePrintDre()}
          disabled={generatingDre}
          className="ml-auto h-10 px-4 rounded-2xl border-2 border-[#0be80b] bg-zinc-950 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 hover:bg-zinc-900 disabled:opacity-60 transition shadow-sm"
        >
          {generatingDre ? (
            <Loader2 className="w-3.5 h-3.5 text-[#0be80b] animate-spin" />
          ) : (
            <Printer className="w-3.5 h-3.5 text-[#0be80b]" />
          )}
          {generatingDre ? "Gerando PDF..." : "Imprimir DRE"}
        </button>
      </div>

      {/* Barra de Filtros Globais (em Gráficos & Pagamentos) */}
      {(subTab === "analytics" || subTab === "payments") && (
        <div className="bg-white rounded-2xl border border-zinc-300 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700">
            <Calendar className="w-3.5 h-3.5 text-emerald-700" />
            <span>Filtros:</span>
          </div>
          <select
            value={periodFilter}
            onChange={(e) =>
              setPeriodFilter(e.target.value as typeof periodFilter)
            }
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800"
          >
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="90d">Últimos 90 dias</option>
            <option value="month">Este mês</option>
            <option value="all">Todo o período</option>
          </select>

          <select
            value={methodFilter}
            onChange={(e) =>
              setMethodFilter(e.target.value as typeof methodFilter)
            }
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800"
          >
            <option value="all">Todos os meios</option>
            <option value="pix">Pix</option>
            <option value="credit_card">Cartão</option>
            <option value="subscription">Assinatura</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as typeof statusFilter)
            }
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800"
          >
            <option value="all">Todos os status</option>
            <option value="approved">Aprovados</option>
            <option value="pending">Pendentes</option>
            <option value="cancelled">Cancelados</option>
            <option value="refunded">Reembolsados</option>
          </select>
        </div>
      )}

      {/* ================= SUB-ABA: GRÁFICOS ================= */}
      {subTab === "analytics" && (
        <div className="space-y-5">
          {/* 4 Cards Financeiros */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-zinc-500">
                Vendas Aprovadas
              </div>
              <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1">
                {metrics.approvedCount}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                Ticket médio: {formatBRL(metrics.avgTicketCents)}
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-zinc-500">
                Pendentes
              </div>
              <div className="font-display text-xl sm:text-2xl font-extrabold text-amber-600 mt-1">
                {formatBRL(metrics.pendingCents)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">Aguardando Pix/Cartão</div>
            </div>

            <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-zinc-500">
                Cupons Concedidos
              </div>
              <div className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 mt-1">
                {formatBRL(metrics.discountsCents)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">Em descontos</div>
            </div>

            <div className="rounded-2xl bg-white border border-zinc-300 p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-zinc-500">
                Reembolsos
              </div>
              <div className="font-display text-xl sm:text-2xl font-extrabold text-red-600 mt-1">
                {formatBRL(metrics.refundedCents)}
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">No período filtrado</div>
            </div>
          </div>

          {/* Gráficos Visuais Responsivos */}
          <div className="grid lg:grid-cols-12 gap-4">
            {/* Gráfico de Barras Diário */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-bold text-zinc-950">
                    Faturamento dos Últimos 7 Dias
                  </h2>
                  <p className="text-xs text-zinc-500">Vendas aprovadas por dia</p>
                </div>
                <BarChart3 className="w-4 h-4 text-emerald-700" />
              </div>

              <div className="h-44 flex items-end justify-between gap-2 pt-4 border-b border-zinc-200 pb-2">
                {metrics.dailySeries.map((day) => {
                  const pct = Math.max(
                    6,
                    Math.round((day.cents / metrics.maxDayCents) * 100)
                  );
                  return (
                    <div
                      key={day.label}
                      className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full group"
                    >
                      <span className="text-[10px] font-bold text-zinc-600 opacity-80">
                        {day.cents > 0 ? `R$${Math.round(day.cents / 100)}` : ""}
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-lg transition-all ${
                            day.cents > 0
                              ? "bg-emerald-600 group-hover:bg-emerald-700"
                              : "bg-zinc-200/70"
                          }`}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-zinc-500">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Distribuição por Meio de Pagamento */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-zinc-950">
                Receita por Forma de Pagamento
              </h2>
              <div className="space-y-3.5">
                {[
                  {
                    method: "pix",
                    label: "Pix Instantâneo",
                    value: metrics.pixTotal,
                    color: "bg-emerald-600",
                  },
                  {
                    method: "credit_card",
                    label: "Cartão de Crédito",
                    value: metrics.cardTotal,
                    color: "bg-zinc-900",
                  },
                  {
                    method: "subscription",
                    label: "Assinatura Recorrente",
                    value: metrics.subTotal,
                    color: "bg-emerald-500",
                  },
                ].map((row) => {
                  const pct =
                    metrics.netRevenueCents > 0
                      ? Math.round((row.value / metrics.netRevenueCents) * 100)
                      : 0;
                  return (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-700 inline-flex items-center gap-1.5">
                          <PaymentMethodIcon method={row.method} className="w-4 h-4" />
                          {row.label}
                        </span>
                        <span className="font-bold text-zinc-950">
                          {formatBRL(row.value)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB-ABA: PAGAMENTOS ================= */}
      {subTab === "payments" && (
        <div className="space-y-3">
          {periodFilteredPayments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-zinc-300 p-6 text-center text-sm text-zinc-500 shadow-sm">
              Nenhum pagamento encontrado para os filtros selecionados.
            </div>
          ) : (
            <div className="space-y-2.5">
              {periodFilteredPayments.map((pay) => (
                <AdminTransactionCard
                  key={pay.id}
                  payment={pay}
                  itemTitle={resolvePaymentItemTitle(pay)}
                  onClick={() => setSelectedPaymentId(pay.id)}
                  onDownloadReceipt={async () => {
                    try {
                      await downloadQuickPaymentReceipt(
                        pay,
                        settings || PREVIEW_SETTINGS,
                        plans,
                        courses
                      );
                      notify("Comprovante PDF gerado!");
                    } catch {
                      notify("Não foi possível gerar o PDF do comprovante agora.");
                    }
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-ABA: LINKS DE PAGAMENTO ================= */}
      {subTab === "links" && (
        <AdminPaymentLinksManager
          paymentLinks={paymentLinks}
          setPaymentLinks={setPaymentLinks}
          plans={plans}
          courses={courses}
          payments={payments}
          callAdminApi={callAdminApi}
          notify={notify}
        />
      )}

      {/* ================= SUB-ABA: PLANOS (CRIAR E EDITAR) ================= */}
      {subTab === "plans" && (
        <AdminPlansManager
          plans={plans}
          setPlans={setPlans}
          callAdminApi={callAdminApi}
          notify={notify}
        />
      )}

      {/* ================= SUB-ABA: CUPONS ================= */}
      {subTab === "coupons" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Cupons de Desconto
              </h2>
              <p className="text-xs text-zinc-600">
                Defina se o cupom vale para todo o site ou apenas planos específicos cadastrados.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewCouponModal}
              className="h-10 px-4 rounded-xl bg-zinc-950 border border-[#0be80b]/70 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:bg-emerald-700 transition shrink-0"
            >
              <Plus className="w-4 h-4 text-[#0be80b]" />
              Novo Cupom
            </button>
          </div>

          <div className="space-y-2.5">
            {coupons.map((c) => {
              const expired = c.expires_at && new Date(c.expires_at) < new Date();
              const scopedPlanIds = Array.isArray(c.applicable_plan_ids)
                ? c.applicable_plan_ids.filter(Boolean)
                : [];
              const scopedPlans = plans.filter((p) => scopedPlanIds.includes(p.id));
              return (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-zinc-300 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm text-zinc-950 bg-zinc-100 border border-zinc-300 px-2.5 py-0.5 rounded-lg">
                        {c.code}
                      </span>
                      <span className="text-xs font-extrabold text-emerald-700">
                        {c.discount_percent
                          ? `-${c.discount_percent}%`
                          : `-${formatBRL(c.discount_cents || 0)} fixo`}
                      </span>
                      {scopedPlanIds.length > 0 ? (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-950 text-[#0be80b] text-[10px] font-bold inline-flex items-center gap-1">
                          <Layers className="w-3 h-3" />
                          {scopedPlans.length > 0
                            ? `Específico: ${scopedPlans.map((p) => p.name).join(", ")}`
                            : `Específico (${scopedPlanIds.length} plano)`}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          Geral no site
                        </span>
                      )}
                      {expired && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700">
                          Expirado
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-600">
                      Usos: <strong>{c.used_count}</strong>
                      {c.max_uses ? ` / ${c.max_uses}` : " (ilimitado)"}
                      {" · "}
                      Validade:{" "}
                      {c.expires_at ? formatDateBR(c.expires_at) : "Sem vencimento"}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditCouponModal(c)}
                      className="h-8 px-3 rounded-xl border border-zinc-300 bg-white text-zinc-800 text-xs font-bold inline-flex items-center gap-1 hover:bg-zinc-50"
                    >
                      <Pencil className="w-3 h-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await callAdminApi("toggle_coupon", {
                          id: c.id,
                          is_active: !c.is_active,
                        });
                        if (res) {
                          setCoupons((prev) =>
                            prev.map((cp) =>
                              cp.id === c.id ? { ...cp, is_active: !c.is_active } : cp
                            )
                          );
                          notify(c.is_active ? "Cupom pausado." : "Cupom ativado!");
                        }
                      }}
                      className={`h-8 px-3 rounded-xl text-xs font-bold border ${
                        c.is_active
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-zinc-300 bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {c.is_active ? "Ativo" : "Pausado"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await callAdminApi("delete_coupon", { id: c.id });
                        if (res) {
                          setCoupons((prev) => prev.filter((cp) => cp.id !== c.id));
                          notify("Cupom removido.");
                        }
                      }}
                      className="h-8 w-8 rounded-xl border border-red-200 bg-white text-red-600 inline-flex items-center justify-center hover:bg-red-50"
                      title="Excluir cupom"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA: ASSINATURAS & LEMBRETES D-1/D+1/D+3 ================= */}
      {subTab === "subscriptions" && (
        <div className="space-y-4">
          <div className="bg-zinc-950 text-white rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#0be80b] flex items-center gap-1.5">
                <Bell className="w-4 h-4" />
                Régua de Cobrança Push + E-mail (D-1, D0, D+1, D+3, D+7)
              </div>
              <p className="text-xs text-zinc-300">
                Verifica vencimentos, envia notificações Push e E-mail e atualiza assinaturas vencidas.
              </p>
              <div className="text-[11px] text-zinc-400">
                Disparos já registrados: <strong>{paymentReminders.length}</strong> · Endpoint Cron:{" "}
                <code className="text-[#0be80b]">/api/cron/billing-reminders</code>
              </div>
            </div>

            <button
              type="button"
              disabled={runningReminders}
              onClick={async () => {
                setRunningReminders(true);
                try {
                  const res = await fetch("/api/cron/billing-reminders", {
                    method: "POST",
                  });
                  const data = await res.json();
                  if (res.ok) {
                    notify(
                      `Lembretes processados: ${data.processed || 0} (Push: ${
                        data.pushSent || 0
                      }, E-mail: ${data.emailSent || 0})`
                    );
                  } else {
                    notify(data.error || "Erro ao processar lembretes.");
                  }
                } finally {
                  setRunningReminders(false);
                }
              }}
              className="h-10 px-4 rounded-xl bg-[#0be80b] text-zinc-950 text-xs font-extrabold shrink-0"
            >
              {runningReminders ? "Enviando..." : "Processar Lembretes Agora"}
            </button>
          </div>

          {subscriptions.length === 0 ? (
            <p className="text-sm text-zinc-500">Nenhuma assinatura registrada.</p>
          ) : (
            subscriptions.map((sub) => {
              const owner = members.find((m) => m.id === sub.user_id);
              const plan = plans.find((p) => p.id === sub.plan_id);
              const daysLeft = getDaysRemaining(sub.current_period_end);

              return (
                <div
                  key={sub.id}
                  className="bg-white rounded-3xl border border-zinc-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-zinc-950">
                        {owner?.full_name || owner?.email || sub.user_id}
                      </span>
                      {plan && (
                        <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[10px] font-bold uppercase">
                          {formatIntervalLabel(plan.billing_interval)}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 mt-0.5">
                      {plan?.name || "Plano"} ·{" "}
                      {sub.current_period_end
                        ? `Vence em ${formatDateBR(sub.current_period_end)} (${
                            daysLeft !== null
                              ? daysLeft >= 0
                                ? `faltam ${daysLeft}d`
                                : `atrasada ${Math.abs(daysLeft)}d`
                              : ""
                          })`
                        : "Acesso Avulso Vitalício"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                        sub.status === "active"
                          ? "bg-emerald-50 text-emerald-700"
                          : sub.status === "past_due"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {sub.status}
                    </span>
                    {sub.status === "active" && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await callAdminApi("update_subscription_status", {
                            id: sub.id,
                            status: "cancelled",
                          });
                          if (res) {
                            setSubscriptions((prev) =>
                              prev.map((s) =>
                                s.id === sub.id ? { ...s, status: "cancelled" } : s
                              )
                            );
                            notify("Assinatura cancelada.");
                          }
                        }}
                        className="h-9 px-3 rounded-xl border border-red-200 text-red-600 text-xs font-bold"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================= MODAL DETALHES & COMPROVANTE DO PAGAMENTO ================= */}
      <AdminPaymentDetailModal
        payment={selectedPayment}
        settings={settings}
        plans={plans}
        courses={courses}
        members={members}
        setPayments={setPayments}
        callAdminApi={callAdminApi}
        notify={notify}
        onClose={() => setSelectedPaymentId(null)}
        onOpenClientProfile={onOpenClientProfile}
      />

      {/* ================= MODAL CRIAR / EDITAR CUPOM ================= */}
      {showCouponModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            onClick={() => setShowCouponModal(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
          />
          <form
            onSubmit={handleSaveCoupon}
            role="dialog"
            aria-modal="true"
            aria-label="Configurar cupom de desconto"
            className="relative z-10 w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl border border-zinc-300 shadow-2xl flex flex-col overflow-hidden animate-slow-enter"
          >
            {/* Header com logo GCP ACADEMY */}
            <div className="px-5 py-4 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" href="" />
                <div className="min-w-0 border-l border-zinc-200 pl-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Desconto & Promoção
                  </div>
                  <h3 className="font-display text-base font-bold text-zinc-950 truncate">
                    {editingCoupon ? "Editar Cupom" : "Novo Cupom de Desconto"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCouponModal(false)}
                aria-label="Fechar modal"
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Corpo rolável */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Código */}
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                  Código do Cupom *
                </label>
                <div className="flex gap-2">
                  <input
                    required
                    placeholder="Ex: OFICINA20"
                    value={couponForm.code}
                    onChange={(e) =>
                      setCouponForm((f) => ({
                        ...f,
                        code: e.target.value.toUpperCase().replace(/\s+/g, ""),
                      }))
                    }
                    className="flex-1 h-11 px-3.5 rounded-xl border border-zinc-300 text-sm font-mono font-bold uppercase focus:outline-none focus:border-zinc-900"
                  />
                  <button
                    type="button"
                    onClick={generateRandomCouponCode}
                    className="h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                    Gerar
                  </button>
                </div>
              </div>

              {/* Tipo de desconto */}
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-600 mb-1.5">
                  Tipo de Desconto
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCouponForm((f) => ({ ...f, discountType: "percent" }))
                    }
                    className={`h-10 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      couponForm.discountType === "percent"
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    Porcentagem (%)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCouponForm((f) => ({ ...f, discountType: "fixed" }))
                    }
                    className={`h-10 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      couponForm.discountType === "fixed"
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    Valor Fixo (R$)
                  </button>
                </div>
              </div>

              {/* Valor / Limite / Validade */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    {couponForm.discountType === "percent"
                      ? "Desconto (%)"
                      : "Desconto (R$)"}
                  </label>
                  <input
                    required
                    type="number"
                    step={couponForm.discountType === "percent" ? "1" : "0.01"}
                    min="1"
                    max={couponForm.discountType === "percent" ? "99" : undefined}
                    value={couponForm.discountValue}
                    onChange={(e) =>
                      setCouponForm((f) => ({ ...f, discountValue: e.target.value }))
                    }
                    className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Limite de Usos
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Ilimitado"
                    value={couponForm.maxUses}
                    onChange={(e) =>
                      setCouponForm((f) => ({ ...f, maxUses: e.target.value }))
                    }
                    className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                    Validade (opcional)
                  </label>
                  <input
                    type="date"
                    value={couponForm.expiresAt}
                    onChange={(e) =>
                      setCouponForm((f) => ({ ...f, expiresAt: e.target.value }))
                    }
                    className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm"
                  />
                </div>
              </div>

              {/* Escopo: Geral no site vs Específico para Planos cadastrados */}
              <div className="space-y-2.5 pt-2 border-t border-zinc-200">
                <label className="block text-xs font-bold uppercase text-zinc-600">
                  Onde este cupom funciona? *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCouponForm((f) => ({ ...f, scope: "all" }))}
                    className={`h-11 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      couponForm.scope === "all"
                        ? "bg-zinc-950 border-[#0be80b] text-white shadow-xs"
                        : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <Globe
                      className={`w-3.5 h-3.5 ${
                        couponForm.scope === "all" ? "text-[#0be80b]" : "text-zinc-500"
                      }`}
                    />
                    Geral no site
                  </button>
                  <button
                    type="button"
                    onClick={() => setCouponForm((f) => ({ ...f, scope: "plans" }))}
                    className={`h-11 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      couponForm.scope === "plans"
                        ? "bg-zinc-950 border-[#0be80b] text-white shadow-xs"
                        : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    <Layers
                      className={`w-3.5 h-3.5 ${
                        couponForm.scope === "plans" ? "text-[#0be80b]" : "text-zinc-500"
                      }`}
                    />
                    Plano específico
                  </button>
                </div>

                {couponForm.scope === "all" ? (
                  <p className="text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5">
                    Este cupom poderá ser utilizado em <strong>qualquer plano ou curso</strong> no checkout do site.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-zinc-600">
                      Selecione em qual plano cadastrado este cupom será aceito:
                    </div>
                    {plans.length === 0 ? (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                        Nenhum plano cadastrado ainda. Crie um plano primeiro ou deixe como Geral no site.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {plans.map((pl) => {
                          const checked = couponForm.planIds.includes(pl.id);
                          const valNum =
                            Number(couponForm.discountValue.replace(",", ".")) || 0;
                          const previewDiscount =
                            couponForm.discountType === "percent"
                              ? Math.round((pl.price_cents * valNum) / 100)
                              : Math.min(pl.price_cents - 100, Math.round(valNum * 100));
                          const previewFinal = Math.max(
                            100,
                            pl.price_cents - Math.max(0, previewDiscount)
                          );

                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => toggleCouponPlan(pl.id)}
                              className={`w-full text-left rounded-xl border-2 p-3 flex items-center justify-between gap-3 transition ${
                                checked
                                  ? "bg-emerald-50/70 border-emerald-500"
                                  : "bg-white border-zinc-300 hover:border-zinc-400"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CheckCircle2
                                  className={`w-4 h-4 shrink-0 ${
                                    checked ? "text-emerald-600" : "text-zinc-300"
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="font-bold text-xs sm:text-sm text-zinc-950 truncate">
                                    {pl.name}
                                  </div>
                                  <div className="text-[11px] text-zinc-500">
                                    De {formatBRL(pl.price_cents)} →{" "}
                                    <strong className="text-emerald-700">
                                      {formatBRL(previewFinal)}
                                    </strong>{" "}
                                    com este cupom
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={couponForm.isActive}
                  onChange={(e) =>
                    setCouponForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="w-4 h-4 accent-emerald-600"
                />
                Cupom ativo para uso imediato
              </label>
            </div>

            {/* Rodapé */}
            <div className="px-5 py-4 bg-zinc-50 border-t border-zinc-200 flex gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowCouponModal(false)}
                className="h-11 px-4 rounded-xl border border-zinc-300 bg-white text-zinc-800 text-xs font-bold hover:bg-zinc-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition"
              >
                {editingCoupon ? "Salvar Alterações do Cupom" : "Criar Cupom"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
