import type { SupabaseClient } from "@supabase/supabase-js";
import { fulfillApprovedPayment } from "@/lib/fulfillment";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import {
  cancelMercadoPagoPayment,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  searchMercadoPagoPaymentsByExternalRef,
} from "@/lib/mercadopago";
import {
  classifyGatewayCancellationReason,
  computePaymentExpiresAt,
  isPaymentExpired,
  PAYMENT_PENDING_WINDOW_MS,
} from "@/lib/payment-reasons";
import type { Payment } from "@/types/database";

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export async function safeInsertPayment(
  db: SupabaseClient,
  fullRow: Record<string, unknown>,
  coreRow: Record<string, unknown>
) {
  const { error } = await db.from("payments").insert(fullRow);
  if (
    error &&
    (isMissingColumnError(error) ||
      error.code === "23514" ||
      (error.message || "").includes("check constraint"))
  ) {
    return await db.from("payments").insert(coreRow);
  }
  return { error };
}

export async function safeUpdatePayment(
  db: SupabaseClient,
  paymentId: string,
  fullPatch: Record<string, unknown>,
  corePatch: Record<string, unknown>
) {
  const { error } = await db
    .from("payments")
    .update(fullPatch)
    .eq("id", paymentId);
  if (error && isMissingColumnError(error)) {
    if (Object.keys(corePatch).length === 0) return { error: null };
    return await db.from("payments").update(corePatch).eq("id", paymentId);
  }
  return { error };
}

interface GatewayProbeResult {
  queried: boolean;
  mpPaymentId: string | null;
  status: string | null;
  statusDetail: string | null;
  paidAt: string | null;
}

async function probeGatewayForPayment(
  payment: Payment,
  accessToken: string | null
): Promise<GatewayProbeResult> {
  if (!accessToken) {
    return {
      queried: false,
      mpPaymentId: payment.mp_payment_id || null,
      status: payment.gateway_status || null,
      statusDetail: payment.gateway_status_detail || null,
      paidAt: payment.paid_at || null,
    };
  }

  // 1. Pagamento direto via ID numérico no Mercado Pago (Pix ou Cartão transparente)
  if (payment.mp_payment_id && /^\d+$/.test(String(payment.mp_payment_id))) {
    try {
      const mp = await fetchMercadoPagoPayment(
        String(payment.mp_payment_id),
        accessToken
      );
      return {
        queried: true,
        mpPaymentId: mp.id ? String(mp.id) : String(payment.mp_payment_id),
        status: mp.status || payment.gateway_status || null,
        statusDetail: mp.status_detail || payment.gateway_status_detail || null,
        paidAt: mp.date_approved || null,
      };
    } catch {
      // Fallback para busca por external_reference
    }
  }

  // 2. Assinatura recorrente (PreApproval)
  if (payment.mp_preapproval_id) {
    try {
      const pre = await fetchMercadoPagoPreapproval(
        String(payment.mp_preapproval_id),
        accessToken
      );
      const mappedStatus =
        pre.status === "authorized" ? "approved" : pre.status || null;
      return {
        queried: true,
        mpPaymentId: payment.mp_payment_id || null,
        status: mappedStatus,
        statusDetail:
          pre.status === "cancelled" || pre.status === "paused"
            ? pre.status
            : payment.gateway_status_detail || null,
        paidAt: pre.status === "authorized" ? pre.last_modified || null : null,
      };
    } catch {
      // Fallback
    }
  }

  // 3. Checkout Pro / Preferência / Ordem pendente: busca tentativas pelo external_reference
  const results = await searchMercadoPagoPaymentsByExternalRef(
    payment.id,
    accessToken
  );
  if (results.length > 0) {
    const approvedMatch = results.find((r) => r.status === "approved");
    const chosen = approvedMatch || results[0];
    return {
      queried: true,
      mpPaymentId: chosen.id ? String(chosen.id) : payment.mp_payment_id || null,
      status: chosen.status || null,
      statusDetail: chosen.status_detail || null,
      paidAt: chosen.date_approved || null,
    };
  }

  return {
    queried: true,
    mpPaymentId: payment.mp_payment_id || null,
    status: payment.gateway_status || null,
    statusDetail: payment.gateway_status_detail || null,
    paidAt: payment.paid_at || null,
  };
}

export async function reconcileSinglePayment(
  db: SupabaseClient,
  payment: Payment,
  options?: { forceGatewayCheck?: boolean }
): Promise<Payment> {
  if (payment.status !== "pending") {
    return payment;
  }

  const expiresAtIso = computePaymentExpiresAt(
    payment.created_at,
    payment.expires_at
  );
  const expired = isPaymentExpired(payment.created_at, expiresAtIso);

  if (!expired && !options?.forceGatewayCheck) {
    return payment;
  }

  const runtime = await getServerMercadoPagoRuntime({ db });
  const probe = await probeGatewayForPayment(payment, runtime.accessToken);
  const effectiveGwStatus = probe.status || payment.gateway_status || null;
  const effectiveGwDetail =
    probe.statusDetail || payment.gateway_status_detail || null;
  const effectiveMpId = probe.mpPaymentId || payment.mp_payment_id || null;

  // 1. Se a Gateway confirmar aprovação, libera o acesso normalmente
  if (effectiveGwStatus === "approved") {
    await safeUpdatePayment(
      db,
      payment.id,
      {
        mp_payment_id: effectiveMpId,
        gateway_status: "approved",
        gateway_status_detail: effectiveGwDetail || "accredited",
      },
      {
        mp_payment_id: effectiveMpId,
      }
    );
    await fulfillApprovedPayment(payment.id);
    return {
      ...payment,
      mp_payment_id: effectiveMpId,
      status: "approved",
      paid_at: probe.paidAt || payment.paid_at || new Date().toISOString(),
      expires_at: expiresAtIso,
      gateway_status: "approved",
      gateway_status_detail: effectiveGwDetail || "accredited",
    };
  }

  // 2. Se a Gateway cancelou explicitamente, muda para cancelado com motivo detalhado
  if (effectiveGwStatus === "cancelled") {
    const cancelledIso = new Date().toISOString();
    const reason =
      payment.cancellation_reason ||
      classifyGatewayCancellationReason({
        method: payment.method,
        gatewayStatus: "cancelled",
        gatewayStatusDetail: effectiveGwDetail,
        expiredByTimeout: expired,
      });

    await safeUpdatePayment(
      db,
      payment.id,
      {
        status: "cancelled",
        mp_payment_id: effectiveMpId,
        expires_at: expiresAtIso,
        cancelled_at: cancelledIso,
        cancellation_reason: reason,
        gateway_status: "cancelled",
        gateway_status_detail: effectiveGwDetail || (expired ? "expired" : null),
      },
      {
        status: "cancelled",
        mp_payment_id: effectiveMpId,
      }
    );

    return {
      ...payment,
      mp_payment_id: effectiveMpId,
      status: "cancelled",
      expires_at: expiresAtIso,
      cancelled_at: cancelledIso,
      cancellation_reason: reason,
      gateway_status: "cancelled",
      gateway_status_detail: effectiveGwDetail || (expired ? "expired" : null),
    };
  }

  // 3. Passaram os 30 minutos: muda para cancelado e identifica motivo com a Gateway
  if (expired) {
    if (
      runtime.accessToken &&
      effectiveMpId &&
      (effectiveGwStatus === "pending" ||
        effectiveGwStatus === "in_process" ||
        !effectiveGwStatus)
    ) {
      await cancelMercadoPagoPayment(effectiveMpId, runtime.accessToken);
    }

    const cancelledIso = new Date().toISOString();
    const preservedErrorReason =
      effectiveGwStatus === "rejected" || effectiveGwStatus === "error"
        ? classifyGatewayCancellationReason({
            method: payment.method,
            gatewayStatus: effectiveGwStatus,
            gatewayStatusDetail: effectiveGwDetail,
            expiredByTimeout: true,
          })
        : payment.cancellation_reason ||
          classifyGatewayCancellationReason({
            method: payment.method,
            gatewayStatus: effectiveGwStatus || "expired",
            gatewayStatusDetail: effectiveGwDetail || "timeout_30m",
            expiredByTimeout: true,
          });

    const finalGwStatus = effectiveGwStatus || "expired";
    const finalGwDetail = effectiveGwDetail || "timeout_30m";

    await safeUpdatePayment(
      db,
      payment.id,
      {
        status: "cancelled",
        mp_payment_id: effectiveMpId,
        expires_at: expiresAtIso,
        cancelled_at: cancelledIso,
        cancellation_reason: preservedErrorReason,
        gateway_status: finalGwStatus,
        gateway_status_detail: finalGwDetail,
      },
      {
        status: "cancelled",
        mp_payment_id: effectiveMpId,
      }
    );

    return {
      ...payment,
      mp_payment_id: effectiveMpId,
      status: "cancelled",
      expires_at: expiresAtIso,
      cancelled_at: cancelledIso,
      cancellation_reason: preservedErrorReason,
      gateway_status: finalGwStatus,
      gateway_status_detail: finalGwDetail,
    };
  }

  // 4. Ainda dentro dos 30 minutos, mas houve erro/recusa na tentativa pela Gateway:
  // mantém pendente por 30 minutos (para nova tentativa ou expiração) e já salva o motivo detectado.
  if (effectiveGwStatus === "rejected") {
    const attemptReason = classifyGatewayCancellationReason({
      method: payment.method,
      gatewayStatus: "rejected",
      gatewayStatusDetail: effectiveGwDetail,
      expiredByTimeout: false,
    });

    await safeUpdatePayment(
      db,
      payment.id,
      {
        mp_payment_id: effectiveMpId,
        expires_at: expiresAtIso,
        cancellation_reason: attemptReason,
        gateway_status: "rejected",
        gateway_status_detail: effectiveGwDetail,
      },
      {
        mp_payment_id: effectiveMpId,
      }
    );

    return {
      ...payment,
      mp_payment_id: effectiveMpId,
      expires_at: expiresAtIso,
      cancellation_reason: attemptReason,
      gateway_status: "rejected",
      gateway_status_detail: effectiveGwDetail,
    };
  }

  return {
    ...payment,
    mp_payment_id: effectiveMpId,
    expires_at: expiresAtIso,
    gateway_status: effectiveGwStatus,
    gateway_status_detail: effectiveGwDetail,
  };
}

export async function reconcileExpiredPendingPayments(
  db: SupabaseClient,
  filterUserId?: string
): Promise<number> {
  try {
    let query = db
      .from("payments")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50);

    if (filterUserId) {
      query = query.eq("user_id", filterUserId);
    }

    const { data: pendingRows, error } = await query;
    if (error || !pendingRows?.length) return 0;

    const nowMs = Date.now();
    const expiredRows = (pendingRows as Payment[]).filter((p) =>
      isPaymentExpired(
        p.created_at,
        p.expires_at ||
          new Date(
            new Date(p.created_at).getTime() + PAYMENT_PENDING_WINDOW_MS
          ).toISOString(),
        nowMs
      )
    );

    if (expiredRows.length === 0) return 0;

    await Promise.all(
      expiredRows.map((row) =>
        reconcileSinglePayment(db, row, { forceGatewayCheck: true })
      )
    );

    return expiredRows.length;
  } catch {
    return 0;
  }
}
