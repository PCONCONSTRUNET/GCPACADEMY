import type { Payment } from "@/types/database";

export const PAYMENT_PENDING_WINDOW_MINUTES = 30;
export const PAYMENT_PENDING_WINDOW_MS =
  PAYMENT_PENDING_WINDOW_MINUTES * 60 * 1000;

export function computePaymentExpiresAt(
  createdAtIso: string,
  expiresAt?: string | null
): string {
  if (expiresAt) return expiresAt;
  const createdMs = new Date(createdAtIso).getTime();
  const baseMs = Number.isFinite(createdMs) ? createdMs : Date.now();
  return new Date(baseMs + PAYMENT_PENDING_WINDOW_MS).toISOString();
}

export function isPaymentExpired(
  createdAtIso: string,
  expiresAt?: string | null,
  nowMs = Date.now()
): boolean {
  const expMs = new Date(computePaymentExpiresAt(createdAtIso, expiresAt)).getTime();
  return nowMs >= expMs;
}

export function getRemainingPendingSeconds(
  createdAtIso: string,
  expiresAt?: string | null,
  nowMs = Date.now()
): number {
  const expMs = new Date(computePaymentExpiresAt(createdAtIso, expiresAt)).getTime();
  return Math.max(0, Math.floor((expMs - nowMs) / 1000));
}

export function formatMethodPtBr(method: string): string {
  if (method === "pix") return "Pix";
  if (method === "credit_card") return "Cartão de Crédito";
  if (method === "subscription") return "Assinatura";
  return "Pagamento";
}

export function translateMercadoPagoStatusDetail(
  detail: string | null | undefined
): string | null {
  if (!detail) return null;
  const normalized = detail.trim().toLowerCase();
  const map: Record<string, string> = {
    accredited: "Pagamento confirmado e creditado",
    pending_waiting_transfer: "Aguardando pagamento via Pix",
    pending_waiting_payment: "Aguardando conclusão do pagamento",
    pending_contingency: "Em processamento pela Gateway",
    pending_review_manual: "Em análise antifraude pela Gateway",
    cc_rejected_insufficient_amount: "Saldo ou limite insuficiente no cartão",
    cc_rejected_bad_filled_card_number: "Número do cartão inválido",
    cc_rejected_bad_filled_date: "Data de validade do cartão inválida",
    cc_rejected_bad_filled_security_code: "Código de segurança (CVV) inválido",
    cc_rejected_bad_filled_other: "Dados do cartão ou titular incorretos",
    cc_rejected_call_for_authorize: "Autorização recusada pelo banco emissor",
    cc_rejected_card_disabled: "Cartão desabilitado para compras online",
    cc_rejected_card_error: "Erro na operadora ao processar o cartão",
    cc_rejected_duplicated_payment: "Pagamento duplicado recusado por segurança",
    cc_rejected_high_risk: "Transação recusada pela análise antifraude",
    cc_rejected_max_attempts: "Limite de tentativas excedido no cartão",
    cc_rejected_blacklist: "Cartão bloqueado pela operadora",
    cc_rejected_other_reason: "Recusado pelo banco emissor do cartão",
    rejected_by_bank: "Recusado pelo banco emissor",
    rejected_insufficient_data: "Dados obrigatórios incompletos na Gateway",
    rejected_high_risk: "Recusado pela análise de segurança da Gateway",
    rejected_by_regulations: "Recusado por regras regulatórias na Gateway",
    expired: "Prazo de 30 minutos expirado sem pagamento",
    by_admin: "Cancelado administrativamente",
    by_collector: "Cancelado pelo lojista",
    by_payer: "Cancelado pelo comprador durante a tentativa",
    refunded: "Valor estornado integralmente ao pagador",
    timeout_30m: "Prazo de 30 minutos expirado sem pagamento",
  };
  return map[normalized] || detail.replace(/_/g, " ");
}

export function classifyGatewayCancellationReason(params: {
  method: string;
  gatewayStatus?: string | null;
  gatewayStatusDetail?: string | null;
  expiredByTimeout?: boolean;
  fallbackError?: string | null;
}): string {
  const methodLabel = formatMethodPtBr(params.method);

  if (params.fallbackError && params.fallbackError.trim()) {
    return `Erro ao tentar pagar (${methodLabel}): ${params.fallbackError.trim()}`;
  }

  const gwStatus = (params.gatewayStatus || "").trim().toLowerCase();
  const detail = params.gatewayStatusDetail?.trim() || null;
  const translated = translateMercadoPagoStatusDetail(detail);

  if (gwStatus === "rejected") {
    return translated
      ? `Erro ao tentar pagar (${methodLabel}): ${translated}`
      : `Erro ao tentar pagar (${methodLabel}): pagamento recusado pela Gateway`;
  }

  if (gwStatus === "error") {
    return translated
      ? `Erro ao tentar pagar (${methodLabel}): ${translated}`
      : `Erro na comunicação com a Gateway ao processar ${methodLabel}`;
  }

  if (gwStatus === "cancelled") {
    if (detail === "expired") {
      return `Não pago dentro de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (${methodLabel} expirado na Gateway)`;
    }
    if (detail === "by_payer") {
      return `Cancelado pelo comprador ao tentar pagar (${methodLabel})`;
    }
    if (translated) {
      return `Cancelado na Gateway (${methodLabel}): ${translated}`;
    }
    return params.expiredByTimeout
      ? `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (${methodLabel})`
      : `Cancelado pela Gateway (${methodLabel})`;
  }

  if (params.expiredByTimeout) {
    if (
      gwStatus === "in_process" ||
      detail === "pending_review_manual" ||
      detail === "pending_contingency"
    ) {
      return `Cancelado após ${PAYMENT_PENDING_WINDOW_MINUTES} minutos: ${
        translated || "pagamento não confirmado a tempo pela Gateway"
      }`;
    }

    if (params.method === "pix") {
      return `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (Pix expirado)`;
    }

    return `Não pago dentro do prazo de ${PAYMENT_PENDING_WINDOW_MINUTES} minutos (${methodLabel} não concluído)`;
  }

  if (translated) {
    return `${methodLabel}: ${translated}`;
  }

  return `Cancelado (${methodLabel})`;
}

export function getPaymentCancellationDisplay(
  payment: Pick<
    Payment,
    | "status"
    | "method"
    | "created_at"
    | "expires_at"
    | "cancellation_reason"
    | "gateway_status"
    | "gateway_status_detail"
  >
): { reason: string | null; isGatewayError: boolean } {
  const gwStatus = (payment.gateway_status || "").toLowerCase();
  const isErrorFromGw =
    gwStatus === "rejected" ||
    gwStatus === "error" ||
    Boolean(payment.gateway_status_detail?.startsWith("cc_rejected")) ||
    Boolean(payment.gateway_status_detail?.startsWith("rejected_"));

  if (payment.cancellation_reason) {
    return {
      reason: payment.cancellation_reason,
      isGatewayError:
        isErrorFromGw ||
        payment.cancellation_reason.toLowerCase().includes("erro"),
    };
  }

  if (payment.status === "cancelled" || payment.status === "rejected") {
    const inferred = classifyGatewayCancellationReason({
      method: payment.method,
      gatewayStatus:
        payment.gateway_status ||
        (payment.status === "rejected" ? "rejected" : "cancelled"),
      gatewayStatusDetail: payment.gateway_status_detail,
      expiredByTimeout: isPaymentExpired(payment.created_at, payment.expires_at),
    });
    return {
      reason: inferred,
      isGatewayError: isErrorFromGw || payment.status === "rejected",
    };
  }

  if (payment.status === "pending" && gwStatus === "rejected") {
    return {
      reason: classifyGatewayCancellationReason({
        method: payment.method,
        gatewayStatus: "rejected",
        gatewayStatusDetail: payment.gateway_status_detail,
      }),
      isGatewayError: true,
    };
  }

  return { reason: null, isGatewayError: false };
}
