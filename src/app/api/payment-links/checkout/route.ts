import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/env";
import { onlyDigits } from "@/lib/format";
import { fulfillApprovedPayment } from "@/lib/fulfillment";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import {
  getEffectiveMaxInstallments,
  isGatewayAvailableForCharges,
  resolveEffectiveAllowedMethods,
} from "@/lib/gateway-utils";
import {
  createMercadoPagoCardPayment,
  createMercadoPagoPix,
  createMercadoPagoPreference,
} from "@/lib/mercadopago";
import {
  PREVIEW_COURSES,
  PREVIEW_PAYMENT_LINKS,
  PREVIEW_PLANS,
} from "@/lib/mock-data";
import {
  classifyGatewayCancellationReason,
  computePaymentExpiresAt,
  isPaymentExpired,
  PAYMENT_PENDING_WINDOW_MS,
  translateMercadoPagoStatusDetail,
} from "@/lib/payment-reasons";
import {
  safeInsertPayment,
  safeUpdatePayment,
} from "@/lib/payment-reconciliation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Payment, PaymentLink, PaymentMethod } from "@/types/database";

interface PaymentLinkCheckoutBody {
  linkSlug: string;
  method: "pix" | "credit_card";
  mode?: "init_pending" | "charge";
  existingOrderId?: string;
  customerName: string;
  customerCpf: string;
  cardToken?: string;
  paymentMethodId?: string;
  issuerId?: string | number | null;
  installments?: number;
}

function translateCardRejection(detail: string | null | undefined): string {
  const translated = translateMercadoPagoStatusDetail(detail);
  if (translated) {
    return `${translated}. Tente outro cartão ou pague via Pix.`;
  }
  return "Pagamento no cartão não foi aprovado pela Gateway. Tente outro cartão ou pague via Pix.";
}

export async function POST(request: Request) {
  let activeOrderId: string | null = null;
  let activeMethod: PaymentMethod = "pix";

  try {
    const body = (await request.json()) as PaymentLinkCheckoutBody;
    const customerName = String(body.customerName || "").trim();
    const cpfDigits = onlyDigits(String(body.customerCpf || ""));
    const cleanSlug = String(body.linkSlug || "").trim();

    if (!cleanSlug) {
      return NextResponse.json(
        { error: "Link de pagamento não informado." },
        { status: 400 }
      );
    }

    if (customerName.length < 3) {
      return NextResponse.json(
        { error: "Informe seu nome completo para gerar o pagamento." },
        { status: 400 }
      );
    }

    if (cpfDigits.length !== 11) {
      return NextResponse.json(
        { error: "Informe um CPF válido com 11 dígitos." },
        { status: 400 }
      );
    }

    const runtime = await getServerMercadoPagoRuntime();
    if (!isGatewayAvailableForCharges(runtime.config)) {
      return NextResponse.json(
        {
          error:
            "O gateway Mercado Pago está desativado ou com a API pausada no painel administrativo.",
        },
        { status: 403 }
      );
    }

    const maxGatewayInstallments = getEffectiveMaxInstallments(runtime.config);

    let link: PaymentLink | null = null;
    let productTitle = "";

    if (isSupabaseConfigured()) {
      const db = createAdminClient() || (await createClient());
      if (db) {
        const { data: linkRow } = await db
          .from("payment_links")
          .select("*")
          .eq("slug", cleanSlug)
          .eq("is_active", true)
          .maybeSingle();

        if (linkRow) {
          link = linkRow as PaymentLink;
          if (link.item_type === "custom") {
            productTitle = link.custom_product_name || link.title;
          } else if (link.item_type === "plan" && link.plan_id) {
            const { data: pl } = await db
              .from("plans")
              .select("name")
              .eq("id", link.plan_id)
              .maybeSingle();
            productTitle = pl?.name || "";
          } else if (link.item_type === "course" && link.course_id) {
            const { data: cr } = await db
              .from("courses")
              .select("title")
              .eq("id", link.course_id)
              .maybeSingle();
            productTitle = cr?.title || "";
          }
        }
      }
    } else {
      link =
        PREVIEW_PAYMENT_LINKS.find(
          (l) => l.slug === cleanSlug && l.is_active
        ) || null;
      if (link) {
        productTitle =
          link.item_type === "custom"
            ? link.custom_product_name || link.title
            : (link.plan_id &&
                PREVIEW_PLANS.find((p) => p.id === link!.plan_id)?.name) ||
              (link.course_id &&
                PREVIEW_COURSES.find((c) => c.id === link!.course_id)?.title) ||
              link.title;
      }
    }

    if (!link) {
      return NextResponse.json(
        { error: "Este link de pagamento não existe ou foi desativado." },
        { status: 404 }
      );
    }

    const effectiveAllowedMethods = resolveEffectiveAllowedMethods(
      link.accepted_methods,
      runtime.config
    );
    let method: "pix" | "credit_card" =
      body.method === "credit_card" ? "credit_card" : "pix";
    if (!effectiveAllowedMethods.includes(method)) {
      method = effectiveAllowedMethods[0] === "credit_card" ? "credit_card" : "pix";
    }
    activeMethod = method;

    const finalAmountCents = Math.max(100, link.amount_cents);
    const descriptionTitle = link.title || productTitle || "GCP ACADEMY";
    const formattedCpf = `${cpfDigits.slice(0, 3)}.${cpfDigits.slice(
      3,
      6
    )}.${cpfDigits.slice(6, 9)}-${cpfDigits.slice(9, 11)}`;

    // Identifica cliente existente por CPF (se houver), caso contrário registra sem exigir conta/e-mail
    let matchedUserId: string | null = null;
    let resolvedEmail = `cliente.${cpfDigits}@pagador.gcpacademy.com.br`;

    if (isSupabaseAdminConfigured()) {
      const admin = createAdminClient()!;
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, email, cpf")
        .not("cpf", "is", null)
        .limit(500);
      const matched = (profiles || []).find(
        (pr) => onlyDigits(String(pr.cpf || "")) === cpfDigits
      );
      if (matched?.id) {
        matchedUserId = matched.id;
        if (matched.email) resolvedEmail = matched.email;
      }
    }

    let orderId: string = crypto.randomUUID();
    let expiresAtIso = new Date(
      Date.now() + PAYMENT_PENDING_WINDOW_MS
    ).toISOString();

    if (isSupabaseAdminConfigured()) {
      const admin = createAdminClient()!;
      const requestedOrderId = body.existingOrderId?.trim();
      let reused = false;

      if (requestedOrderId) {
        const { data: existingOrder } = await admin
          .from("payments")
          .select("*")
          .eq("id", requestedOrderId)
          .maybeSingle();

        const typedOrder = existingOrder as Payment | null;
        if (
          typedOrder &&
          typedOrder.status === "pending" &&
          onlyDigits(typedOrder.customer_cpf || "") === cpfDigits &&
          !isPaymentExpired(typedOrder.created_at, typedOrder.expires_at)
        ) {
          orderId = typedOrder.id;
          expiresAtIso = computePaymentExpiresAt(
            typedOrder.created_at,
            typedOrder.expires_at
          );
          reused = true;
          await safeUpdatePayment(
            admin,
            orderId,
            {
              user_id: matchedUserId || typedOrder.user_id,
              customer_name: customerName,
              customer_email: resolvedEmail,
              customer_cpf: formattedCpf,
              amount_cents: finalAmountCents,
              method,
              payment_link_id: link.id,
              expires_at: expiresAtIso,
            },
            {
              user_id: matchedUserId || typedOrder.user_id,
              customer_name: customerName,
              customer_email: resolvedEmail,
              customer_cpf: formattedCpf,
              amount_cents: finalAmountCents,
              method,
            }
          );
        }
      }

      if (!reused) {
        await safeInsertPayment(
          admin,
          {
            id: orderId,
            user_id: matchedUserId,
            customer_name: customerName,
            customer_email: resolvedEmail,
            customer_phone: null,
            customer_cpf: formattedCpf,
            item_type: link.item_type,
            plan_id: link.plan_id,
            course_id: link.course_id,
            custom_product_name:
              link.item_type === "custom"
                ? link.custom_product_name || link.title
                : null,
            coupon_code: null,
            amount_cents: finalAmountCents,
            discount_cents: 0,
            method,
            status: "pending",
            payment_link_id: link.id,
            expires_at: expiresAtIso,
            gateway_status: "pending",
            gateway_status_detail:
              method === "pix"
                ? "pending_waiting_transfer"
                : "pending_waiting_payment",
          },
          {
            id: orderId,
            user_id: matchedUserId,
            customer_name: customerName,
            customer_email: resolvedEmail,
            customer_phone: null,
            customer_cpf: formattedCpf,
            item_type: link.item_type === "custom" ? "course" : link.item_type,
            plan_id: link.plan_id,
            course_id: link.course_id,
            coupon_code: null,
            amount_cents: finalAmountCents,
            discount_cents: 0,
            method,
            status: "pending",
          }
        );
      }
    }

    activeOrderId = orderId;

    if (body.mode === "init_pending") {
      return NextResponse.json({
        ok: true,
        pendingInit: true,
        orderId,
        method,
        status: "pending",
        expiresAt: expiresAtIso,
        amountCents: finalAmountCents,
        itemTitle: descriptionTitle,
      });
    }

    if (!runtime.accessToken) {
      const fakePix =
        method === "pix"
          ? `00020126580014BR.GOV.BCB.PIX0136gcpacademy-link-${orderId.slice(
              0,
              8
            )}5204000053039865406${(finalAmountCents / 100).toFixed(
              2
            )}5802BR5911GCPACADEMY6009URUSSANGA62070503***6304ABCD`
          : null;

      return NextResponse.json({
        sandboxPreview: true,
        orderId,
        method,
        status: "pending",
        expiresAt: expiresAtIso,
        amountCents: finalAmountCents,
        itemTitle: descriptionTitle,
        pixQrCode: fakePix,
        pixQrCodeBase64: null,
        initPoint:
          method !== "pix"
            ? `/checkout/sucesso?order=${orderId}&sandbox=1&link=1`
            : null,
      });
    }

    if (method === "pix") {
      const pix = await createMercadoPagoPix({
        orderId,
        amountCents: finalAmountCents,
        description: `GCP ACADEMY - ${descriptionTitle}`,
        payerName: customerName,
        payerEmail: resolvedEmail,
        payerCpf: cpfDigits,
        accessToken: runtime.accessToken,
      });

      const finalPixExpiresAt = pix.expiresAt || expiresAtIso;

      if (isSupabaseAdminConfigured()) {
        const admin = createAdminClient()!;
        await safeUpdatePayment(
          admin,
          orderId,
          {
            mp_payment_id: pix.mpPaymentId,
            pix_qr_code: pix.qrCode,
            pix_qr_code_base64: pix.qrCodeBase64,
            expires_at: finalPixExpiresAt,
            gateway_status: pix.status || "pending",
            gateway_status_detail:
              pix.statusDetail || "pending_waiting_transfer",
          },
          {
            mp_payment_id: pix.mpPaymentId,
            pix_qr_code: pix.qrCode,
            pix_qr_code_base64: pix.qrCodeBase64,
          }
        );
      }

      return NextResponse.json({
        sandboxPreview: false,
        orderId,
        method: "pix",
        status: "pending",
        expiresAt: finalPixExpiresAt,
        amountCents: finalAmountCents,
        itemTitle: descriptionTitle,
        pixQrCode: pix.qrCode,
        pixQrCodeBase64: pix.qrCodeBase64,
      });
    }

    if (body.cardToken?.trim()) {
      const safeInstallments = Math.min(
        maxGatewayInstallments,
        Math.max(1, Math.round(body.installments || 1))
      );
      const cardPay = await createMercadoPagoCardPayment({
        orderId,
        amountCents: finalAmountCents,
        description: `GCP ACADEMY - ${descriptionTitle}`,
        token: body.cardToken.trim(),
        installments: safeInstallments,
        maxInstallments: maxGatewayInstallments,
        paymentMethodId: body.paymentMethodId || undefined,
        issuerId: body.issuerId,
        payerName: customerName,
        payerEmail: resolvedEmail,
        payerCpf: cpfDigits,
        accessToken: runtime.accessToken,
      });

      if (cardPay.status === "rejected" || cardPay.status === "cancelled") {
        const attemptReason = classifyGatewayCancellationReason({
          method: "credit_card",
          gatewayStatus: cardPay.status,
          gatewayStatusDetail: cardPay.statusDetail,
          expiredByTimeout: false,
        });

        if (isSupabaseAdminConfigured()) {
          const admin = createAdminClient()!;
          await safeUpdatePayment(
            admin,
            orderId,
            {
              mp_payment_id: cardPay.mpPaymentId,
              gateway_status: cardPay.status,
              gateway_status_detail: cardPay.statusDetail,
              cancellation_reason: attemptReason,
              ...(cardPay.status === "cancelled"
                ? { status: "cancelled", cancelled_at: new Date().toISOString() }
                : {}),
            },
            {
              mp_payment_id: cardPay.mpPaymentId,
              ...(cardPay.status === "cancelled" ? { status: "cancelled" } : {}),
            }
          );
        }

        return NextResponse.json(
          {
            error: translateCardRejection(cardPay.statusDetail),
            orderId,
            expiresAt: expiresAtIso,
            gatewayStatus: cardPay.status,
            gatewayStatusDetail: cardPay.statusDetail,
          },
          { status: 402 }
        );
      }

      if (isSupabaseAdminConfigured()) {
        const admin = createAdminClient()!;
        await safeUpdatePayment(
          admin,
          orderId,
          {
            mp_payment_id: cardPay.mpPaymentId,
            gateway_status: cardPay.status,
            gateway_status_detail: cardPay.statusDetail,
            cancellation_reason: null,
          },
          {
            mp_payment_id: cardPay.mpPaymentId,
          }
        );
      }

      if (cardPay.status === "approved") {
        await fulfillApprovedPayment(orderId);
      }

      return NextResponse.json({
        sandboxPreview: false,
        orderId,
        method: "credit_card",
        status: cardPay.status,
        expiresAt: expiresAtIso,
        approvedImmediately: cardPay.status === "approved",
        amountCents: finalAmountCents,
        itemTitle: descriptionTitle,
        initPoint: `/checkout/sucesso?order=${orderId}&link=1`,
      });
    }

    const pref = await createMercadoPagoPreference({
      orderId,
      title: `GCP ACADEMY - ${descriptionTitle}`,
      amountCents: finalAmountCents,
      payerName: customerName,
      payerEmail: resolvedEmail,
      maxInstallments: maxGatewayInstallments,
      accessToken: runtime.accessToken,
    });

    if (isSupabaseAdminConfigured()) {
      const admin = createAdminClient()!;
      await safeUpdatePayment(
        admin,
        orderId,
        {
          mp_preference_id: pref.preferenceId,
          expires_at: expiresAtIso,
          gateway_status: "pending",
          gateway_status_detail: "pending_waiting_payment",
        },
        {
          mp_preference_id: pref.preferenceId,
        }
      );
    }

    return NextResponse.json({
      sandboxPreview: false,
      orderId,
      method: "credit_card",
      status: "pending",
      expiresAt: expiresAtIso,
      amountCents: finalAmountCents,
      itemTitle: descriptionTitle,
      initPoint: pref.initPoint,
    });
  } catch (err) {
    console.error("Erro no checkout por link:", err);
    if (activeOrderId && isSupabaseAdminConfigured()) {
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : "Falha ao processar na Gateway";
      const reason = classifyGatewayCancellationReason({
        method: activeMethod,
        gatewayStatus: "error",
        fallbackError: errMsg,
      });
      const admin = createAdminClient()!;
      await safeUpdatePayment(
        admin,
        activeOrderId,
        {
          gateway_status: "error",
          gateway_status_detail: errMsg.slice(0, 180),
          cancellation_reason: reason,
        },
        {}
      ).catch(() => null);
    }
    return NextResponse.json(
      { error: "Não foi possível gerar o pagamento deste link." },
      { status: 500 }
    );
  }
}
