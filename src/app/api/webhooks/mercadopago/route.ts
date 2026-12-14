import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { fulfillApprovedPayment } from "@/lib/fulfillment";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import {
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";
import {
  classifyGatewayCancellationReason,
  isPaymentExpired,
} from "@/lib/payment-reasons";
import { safeUpdatePayment } from "@/lib/payment-reconciliation";
import { createAdminClient } from "@/lib/supabase/server";
import type { Payment } from "@/types/database";

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const body = await request.json().catch(() => ({}));

    const topic =
      body.type ||
      body.topic ||
      url.searchParams.get("type") ||
      url.searchParams.get("topic");
    const dataId =
      body.data?.id ||
      url.searchParams.get("data.id") ||
      url.searchParams.get("id") ||
      null;

    const admin = isSupabaseAdminConfigured() ? createAdminClient() : null;
    const runtime = await getServerMercadoPagoRuntime({ db: admin });

    const signatureOk = verifyMercadoPagoWebhookSignature({
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: dataId ? String(dataId) : null,
      webhookSecret: runtime.webhookSecret,
    });

    if (!signatureOk) {
      await logAuditEvent({
        category: "security",
        action: "webhook.mercadopago_invalid_signature",
        actorRole: "webhook",
        entityType: "payment",
        entityId: dataId ? String(dataId) : null,
        request,
        details: { topic },
      });
      return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
    }

    await logAuditEvent({
      category: "payment",
      action: "webhook.mercadopago_received",
      actorRole: "webhook",
      entityType: topic ? String(topic) : "webhook",
      entityId: dataId ? String(dataId) : null,
      request,
      details: { topic, dataId },
    });

    if (!runtime.accessToken || !admin || !dataId) {
      return NextResponse.json({ received: true });
    }

    if (topic === "payment") {
      const mpPayment = await fetchMercadoPagoPayment(
        String(dataId),
        runtime.accessToken
      );
      const externalRef = mpPayment.external_reference;
      const mpStatus = mpPayment.status || "pending";
      const mpDetail = mpPayment.status_detail || null;

      let localPayment: Payment | null = null;

      if (externalRef) {
        const { data } = await admin
          .from("payments")
          .select("*")
          .eq("id", externalRef)
          .maybeSingle();
        localPayment = (data as Payment | null) || null;
      }

      if (!localPayment) {
        const { data } = await admin
          .from("payments")
          .select("*")
          .eq("mp_payment_id", String(dataId))
          .maybeSingle();
        localPayment = (data as Payment | null) || null;
      }

      if (localPayment) {
        if (mpStatus === "approved") {
          await safeUpdatePayment(
            admin,
            localPayment.id,
            {
              mp_payment_id: String(dataId),
              gateway_status: "approved",
              gateway_status_detail: mpDetail || "accredited",
            },
            { mp_payment_id: String(dataId) }
          );
          await fulfillApprovedPayment(localPayment.id);
        } else if (mpStatus === "cancelled") {
          const cancelledIso = new Date().toISOString();
          const expired = isPaymentExpired(
            localPayment.created_at,
            localPayment.expires_at
          );
          const reason = classifyGatewayCancellationReason({
            method: localPayment.method,
            gatewayStatus: "cancelled",
            gatewayStatusDetail: mpDetail,
            expiredByTimeout: expired,
          });
          await safeUpdatePayment(
            admin,
            localPayment.id,
            {
              mp_payment_id: String(dataId),
              status: "cancelled",
              cancelled_at: cancelledIso,
              cancellation_reason: reason,
              gateway_status: "cancelled",
              gateway_status_detail: mpDetail,
            },
            {
              mp_payment_id: String(dataId),
              status: "cancelled",
            }
          );
        } else if (mpStatus === "rejected") {
          const expired = isPaymentExpired(
            localPayment.created_at,
            localPayment.expires_at
          );
          const reason = classifyGatewayCancellationReason({
            method: localPayment.method,
            gatewayStatus: "rejected",
            gatewayStatusDetail: mpDetail,
            expiredByTimeout: expired,
          });
          await safeUpdatePayment(
            admin,
            localPayment.id,
            {
              mp_payment_id: String(dataId),
              gateway_status: "rejected",
              gateway_status_detail: mpDetail,
              cancellation_reason: reason,
              ...(expired
                ? {
                    status: "cancelled",
                    cancelled_at: new Date().toISOString(),
                  }
                : {}),
            },
            {
              mp_payment_id: String(dataId),
              ...(expired ? { status: "cancelled" } : {}),
            }
          );
        } else if (mpStatus === "refunded") {
          await safeUpdatePayment(
            admin,
            localPayment.id,
            {
              mp_payment_id: String(dataId),
              status: "refunded",
              gateway_status: "refunded",
              gateway_status_detail: mpDetail || "refunded",
            },
            {
              mp_payment_id: String(dataId),
              status: "refunded",
            }
          );
        } else {
          await safeUpdatePayment(
            admin,
            localPayment.id,
            {
              mp_payment_id: String(dataId),
              gateway_status: mpStatus,
              gateway_status_detail: mpDetail,
            },
            { mp_payment_id: String(dataId) }
          );
        }
      }
    }

    if (topic === "subscription_preapproval" || topic === "preapproval") {
      const preapproval = await fetchMercadoPagoPreapproval(
        String(dataId),
        runtime.accessToken
      );
      const externalRef = preapproval.external_reference;

      if (preapproval.status === "authorized" && externalRef) {
        await fulfillApprovedPayment(externalRef);
      } else if (preapproval.status === "cancelled" || preapproval.status === "paused") {
        await admin
          .from("subscriptions")
          .update({ status: "cancelled" })
          .eq("mp_preapproval_id", String(dataId));

        const targetOrderQuery = externalRef
          ? admin.from("payments").select("*").eq("id", externalRef).maybeSingle()
          : admin
              .from("payments")
              .select("*")
              .eq("mp_preapproval_id", String(dataId))
              .maybeSingle();

        const { data: subPay } = await targetOrderQuery;
        const payRow = subPay as Payment | null;
        if (payRow && payRow.status === "pending") {
          const reason = classifyGatewayCancellationReason({
            method: payRow.method,
            gatewayStatus: "cancelled",
            gatewayStatusDetail: preapproval.status,
            expiredByTimeout: isPaymentExpired(
              payRow.created_at,
              payRow.expires_at
            ),
          });
          await safeUpdatePayment(
            admin,
            payRow.id,
            {
              status: "cancelled",
              cancelled_at: new Date().toISOString(),
              cancellation_reason: reason,
              gateway_status: "cancelled",
              gateway_status_detail: preapproval.status,
            },
            { status: "cancelled" }
          );
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("Webhook Mercado Pago erro:", err);
    return NextResponse.json(
      { error: "Erro no processamento do webhook." },
      { status: 500 }
    );
  }
}
