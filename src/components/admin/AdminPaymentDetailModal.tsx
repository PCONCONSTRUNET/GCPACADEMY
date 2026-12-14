"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  User,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { formatBRL, formatDateTimeSecondsBR } from "@/lib/format";
import { PREVIEW_SETTINGS } from "@/lib/mock-data";
import {
  computePaymentExpiresAt,
  getPaymentCancellationDisplay,
  translateMercadoPagoStatusDetail,
} from "@/lib/payment-reasons";
import {
  downloadPaymentReceiptPdf,
  formatGatewayMethodText,
  getReceiptStatusMeta,
  type PaymentReceiptDetails,
} from "@/lib/receipt-pdf";
import type {
  CourseWithCurriculum,
  Payment,
  Plan,
  Profile,
  SiteSettings,
} from "@/types/database";

interface AdminPaymentDetailModalProps {
  payment: Payment | null;
  settings?: SiteSettings;
  plans: Plan[];
  courses?: CourseWithCurriculum[];
  members: Profile[];
  setPayments: React.Dispatch<React.SetStateAction<Payment[]>>;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
  onClose: () => void;
  onOpenClientProfile?: (
    userId: string,
    tab?: "dados" | "cursos" | "assinatura" | "pagamentos"
  ) => void;
}

function buildFallbackReceipt(
  pay: Payment,
  settings: SiteSettings,
  plans: Plan[],
  courses: CourseWithCurriculum[]
): PaymentReceiptDetails {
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
      pay.mp_payment_id || pay.mp_preapproval_id || pay.mp_preference_id || null,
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
    customerName: pay.customer_name,
    customerEmail: pay.customer_email,
    customerDocumentMasked: pay.customer_cpf || null,
    issuerBrand: settings.brand_name,
    issuerEmail:
      !settings.support_email ||
      settings.support_email === "contato@mentoriagcp.com.br"
        ? "cursogcp@proton.me"
        : settings.support_email,
    issuerAddress: settings.workshop_address || "",
  };
}

function AdminPaymentDetailModalContent({
  payment,
  settings = PREVIEW_SETTINGS,
  plans,
  courses = [],
  members,
  setPayments,
  callAdminApi,
  notify,
  onClose,
  onOpenClientProfile,
}: Omit<AdminPaymentDetailModalProps, "payment"> & { payment: Payment }) {
  const [receiptData, setReceiptData] = useState<PaymentReceiptDetails>(() =>
    buildFallbackReceipt(payment, settings, plans, courses)
  );
  const [receiptLoading, setReceiptLoading] = useState(true);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/member/payments/${payment.id}/receipt`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.receipt) {
          const r = data.receipt as PaymentReceiptDetails;
          setReceiptData(r);
          setReceiptError(null);
          if (
            data.reconciledStatus &&
            data.reconciledStatus !== payment.status
          ) {
            setPayments((prev) =>
              prev.map((p) =>
                p.id === payment.id
                  ? {
                      ...p,
                      status: data.reconciledStatus,
                      paid_at: r.paidAt || p.paid_at,
                      cancelled_at: r.cancelledAt || p.cancelled_at,
                      cancellation_reason:
                        r.cancellationReason || p.cancellation_reason,
                      gateway_status: r.gatewayStatus || p.gateway_status,
                      gateway_status_detail:
                        r.gatewayStatusDetail || p.gateway_status_detail,
                    }
                  : p
              )
            );
          }
        } else if (!res.ok) {
          setReceiptError(
            data.error || "Não foi possível consultar o gateway no momento."
          );
        }
      } catch {
        if (active) {
          setReceiptError("Erro de conexão ao consultar o gateway.");
        }
      } finally {
        if (active) {
          setReceiptLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [payment.id, payment.status, setPayments]);

  async function refreshGatewayReceipt() {
    setReceiptLoading(true);
    setReceiptError(null);
    try {
      const res = await fetch(`/api/member/payments/${payment.id}/receipt`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.receipt) {
        const r = data.receipt as PaymentReceiptDetails;
        setReceiptData(r);
        if (data.reconciledStatus && data.reconciledStatus !== payment.status) {
          setPayments((prev) =>
            prev.map((p) =>
              p.id === payment.id
                ? {
                    ...p,
                    status: data.reconciledStatus,
                    paid_at: r.paidAt || p.paid_at,
                    cancelled_at: r.cancelledAt || p.cancelled_at,
                    cancellation_reason:
                      r.cancellationReason || p.cancellation_reason,
                    gateway_status: r.gatewayStatus || p.gateway_status,
                    gateway_status_detail:
                      r.gatewayStatusDetail || p.gateway_status_detail,
                  }
                : p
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

  function handleCopyValue(key: string, value: string, label: string) {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    notify(`${label} copiado!`);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  }

  async function handleDownloadPdf() {
    if (generatingPdf) return;
    setGeneratingPdf(true);
    try {
      await downloadPaymentReceiptPdf(receiptData);
    } catch {
      notify("Não foi possível gerar o PDF do comprovante agora.");
    } finally {
      setGeneratingPdf(false);
    }
  }

  const statusMeta = getReceiptStatusMeta(receiptData.status);
  const buyer = members.find((m) => m.id === payment.user_id) || null;
  const rawPhone = buyer?.phone || payment.customer_phone || "";
  const phoneDigits = rawPhone.replace(/\D/g, "");
  const whatsappUrl =
    phoneDigits.length >= 10
      ? `https://wa.me/${phoneDigits.startsWith("55") ? phoneDigits : `55${phoneDigits}`}`
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do pagamento e comprovante"
        className="relative z-10 w-full sm:max-w-xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl border border-zinc-300 shadow-2xl flex flex-col overflow-hidden animate-slow-enter"
      >
        {/* Cabeçalho com logo GCP ACADEMY */}
        <div className="px-5 py-4 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" href="" />
            <div className="min-w-0 border-l border-zinc-200 pl-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                Comprovante & Auditoria
              </div>
              <h3 className="font-display text-sm sm:text-base font-bold text-zinc-950 truncate">
                Detalhes do Pagamento
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              style={{
                backgroundColor: statusMeta.bg,
                borderColor: statusMeta.border,
                color: statusMeta.text,
              }}
              className="px-3 py-1 rounded-full border text-xs font-extrabold uppercase tracking-wide"
            >
              {statusMeta.label}
            </span>

            <div className="flex items-center gap-1.5">
              {receiptLoading ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-100 border border-zinc-200 text-[11px] font-semibold text-zinc-600">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Consultando {receiptData.gatewayProvider}...
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                    receiptData.gatewayLive
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-zinc-100 border-zinc-200 text-zinc-700"
                  }`}
                >
                  {receiptData.gatewayLive
                    ? `✓ Ao vivo · ${receiptData.gatewayProvider}`
                    : `Registro · ${receiptData.gatewayProvider}`}
                </span>
              )}
              <button
                type="button"
                onClick={() => void refreshGatewayReceipt()}
                disabled={receiptLoading}
                title="Atualizar dados do gateway"
                className="w-7 h-7 rounded-full border border-zinc-300 bg-white flex items-center justify-center text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 disabled:opacity-40 transition"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${receiptLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {receiptError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
              {receiptError}
            </div>
          )}

          {receiptData.cancellationReason && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-extrabold uppercase tracking-wider text-[10px] text-red-700">
                  {receiptData.status === "pending"
                    ? "Falha identificada na tentativa com a Gateway"
                    : "Motivo do Cancelamento (Gateway / Prazo 30 min)"}
                </div>
                <div className="font-semibold">{receiptData.cancellationReason}</div>
                {receiptData.gatewayStatusDetail && (
                  <div className="text-[10px] font-mono text-red-700/90">
                    Código Gateway: {receiptData.gatewayStatus || "—"} /{" "}
                    {receiptData.gatewayStatusDetail}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Card destaque do valor e método */}
          <div className="rounded-2xl bg-zinc-950 text-white p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Valor do pagamento
                </div>
                <div className="font-display text-3xl font-extrabold text-[#0be80b] mt-0.5">
                  {formatBRL(receiptData.amountCents)}
                </div>
                {receiptData.discountCents > 0 && (
                  <div className="text-[11px] text-zinc-300 mt-0.5">
                    Original {formatBRL(receiptData.originalAmountCents)} · Cupom{" "}
                    <strong>{receiptData.couponCode || "Aplicado"}</strong> (-
                    {formatBRL(receiptData.discountCents)})
                  </div>
                )}
              </div>
              <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <PaymentMethodIcon method={payment.method} className="w-7 h-7" />
              </div>
            </div>

            <div className="pt-2.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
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

          {/* Lista completa de informações e IDs */}
          <div className="rounded-2xl border border-zinc-300 bg-zinc-50/70 divide-y divide-zinc-200/80 text-xs overflow-hidden">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">Produto / Plano</span>
              <span className="font-bold text-zinc-950 text-right">
                {receiptData.itemTitle}
              </span>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">
                Data e horário do pedido
              </span>
              <span className="font-semibold text-zinc-900 text-right">
                {formatDateTimeSecondsBR(receiptData.createdAt)}
              </span>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">
                Confirmação / Status
              </span>
              <span className="font-semibold text-zinc-900 text-right">
                {receiptData.paidAt
                  ? formatDateTimeSecondsBR(receiptData.paidAt)
                  : receiptData.cancelledAt
                  ? `Cancelado em ${formatDateTimeSecondsBR(receiptData.cancelledAt)}`
                  : receiptData.status === "cancelled"
                  ? "Cancelado (prazo/gateway)"
                  : "Aguardando confirmação (30 min)"}
              </span>
            </div>

            {receiptData.expiresAt && !receiptData.paidAt && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  Limite de Pagamento (30 min)
                </span>
                <span className="font-semibold text-zinc-900 text-right">
                  {formatDateTimeSecondsBR(receiptData.expiresAt)}
                </span>
              </div>
            )}

            <div className="p-3.5 flex items-center justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">
                ID no Gateway ({receiptData.gatewayProvider})
              </span>
              {receiptData.gatewayTransactionId ? (
                <button
                  type="button"
                  onClick={() =>
                    handleCopyValue(
                      "gw",
                      receiptData.gatewayTransactionId!,
                      "ID no Gateway"
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-mono font-bold text-zinc-950 hover:text-emerald-700 text-right break-all"
                >
                  <span>{receiptData.gatewayTransactionId}</span>
                  {copiedKey === "gw" ? (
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

            <div className="p-3.5 flex items-center justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">ID do Pedido</span>
              <button
                type="button"
                onClick={() =>
                  handleCopyValue("order", receiptData.paymentId, "ID do Pedido")
                }
                className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
              >
                <span>{receiptData.paymentId}</span>
                {copiedKey === "order" ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
              </button>
            </div>

            {receiptData.e2eTransactionId && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  ID EndToEnd / Transação
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyValue(
                      "e2e",
                      receiptData.e2eTransactionId!,
                      "ID EndToEnd"
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
                >
                  <span>{receiptData.e2eTransactionId}</span>
                  {copiedKey === "e2e" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  )}
                </button>
              </div>
            )}

            {receiptData.authorizationCode && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  Código de Autorização
                </span>
                <span className="font-mono font-bold text-zinc-950">
                  {receiptData.authorizationCode}
                </span>
              </div>
            )}

            {payment.mp_preference_id && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  ID Preferência (MP)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyValue(
                      "pref",
                      payment.mp_preference_id!,
                      "ID de Preferência"
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
                >
                  <span>{payment.mp_preference_id}</span>
                  {copiedKey === "pref" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  )}
                </button>
              </div>
            )}

            {payment.mp_preapproval_id && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  ID Assinatura (MP)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyValue(
                      "pre",
                      payment.mp_preapproval_id!,
                      "ID da Assinatura"
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-800 hover:text-emerald-700 text-right break-all"
                >
                  <span>{payment.mp_preapproval_id}</span>
                  {copiedKey === "pre" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  )}
                </button>
              </div>
            )}

            {receiptData.payerBankName && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-zinc-500 font-medium shrink-0">
                  Instituição Pagadora
                </span>
                <span className="font-semibold text-zinc-900 text-right">
                  {receiptData.payerBankName}
                </span>
              </div>
            )}

            <div className="p-3.5 flex items-start justify-between gap-3">
              <span className="text-zinc-500 font-medium shrink-0">Pagador</span>
              <div className="text-right space-y-1">
                <div className="font-bold text-zinc-950">{receiptData.customerName}</div>
                <div className="text-[11px] text-zinc-600">
                  {receiptData.customerEmail}
                  {rawPhone ? ` · ${rawPhone}` : ""}
                  {receiptData.customerDocumentMasked
                    ? ` · CPF ${receiptData.customerDocumentMasked}`
                    : ""}
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 pt-0.5">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1.5"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                  {buyer && onOpenClientProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenClientProfile(buyer.id, "dados");
                      }}
                      className="h-7 px-2.5 rounded-lg bg-zinc-950 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <User className="w-3 h-3 text-[#0be80b]" />
                      Abrir Perfil
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Rodapé do modal com Gerar PDF + Ações Admin */}
        <div className="px-5 py-4 bg-zinc-50 border-t border-zinc-200 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={generatingPdf}
              className="flex-1 h-11 px-4 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-700 transition disabled:opacity-60"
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
                className="h-11 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 hover:bg-zinc-100 transition"
              >
                Mercado Pago
                <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {payment.status === "pending" && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await callAdminApi("approve_payment", {
                      payment_id: payment.id,
                    });
                    if (res) {
                      const paidIso = new Date().toISOString();
                      setPayments((prev) =>
                        prev.map((p) =>
                          p.id === payment.id
                            ? { ...p, status: "approved", paid_at: paidIso }
                            : p
                        )
                      );
                      setReceiptData((r) => ({
                        ...r,
                        status: "approved",
                        statusDetail: "Pagamento confirmado e creditado",
                        paidAt: paidIso,
                      }));
                      notify("Pagamento aprovado e acesso liberado!");
                    }
                  }}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
                >
                  Aprovar Manualmente
                </button>
              )}
              {payment.status === "approved" && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await callAdminApi("update_payment_status", {
                      payment_id: payment.id,
                      status: "refunded",
                    });
                    if (res) {
                      setPayments((prev) =>
                        prev.map((p) =>
                          p.id === payment.id ? { ...p, status: "refunded" } : p
                        )
                      );
                      setReceiptData((r) => ({
                        ...r,
                        status: "refunded",
                        statusDetail: "Valor estornado administrativamente",
                      }));
                      notify("Pagamento marcado como reembolsado.");
                    }
                  }}
                  className="h-9 px-3.5 rounded-xl border border-red-300 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition"
                >
                  Estornar / Reembolsado
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700 hover:bg-zinc-100 transition ml-auto"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export async function downloadQuickPaymentReceipt(
  pay: Payment,
  settings: SiteSettings,
  plans: Plan[],
  courses: CourseWithCurriculum[]
): Promise<void> {
  let details = buildFallbackReceipt(pay, settings, plans, courses);
  try {
    const res = await fetch(`/api/member/payments/${pay.id}/receipt`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { receipt?: PaymentReceiptDetails };
      if (data.receipt) details = data.receipt;
    }
  } catch {
    // usa fallback local
  }
  await downloadPaymentReceiptPdf(details);
}

export function AdminPaymentDetailModal(props: AdminPaymentDetailModalProps) {
  if (!props.payment) return null;
  return (
    <AdminPaymentDetailModalContent
      key={props.payment.id}
      {...props}
      payment={props.payment}
    />
  );
}
