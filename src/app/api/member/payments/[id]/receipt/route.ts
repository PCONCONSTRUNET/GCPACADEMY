import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { onlyDigits } from "@/lib/format";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import {
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  searchMercadoPagoPaymentsByExternalRef,
} from "@/lib/mercadopago";
import {
  PREVIEW_COURSES,
  PREVIEW_PAYMENTS,
  PREVIEW_PLANS,
  PREVIEW_SETTINGS,
} from "@/lib/mock-data";
import {
  computePaymentExpiresAt,
  getPaymentCancellationDisplay,
  translateMercadoPagoStatusDetail,
} from "@/lib/payment-reasons";
import { reconcileSinglePayment } from "@/lib/payment-reconciliation";
import type { PaymentReceiptDetails } from "@/lib/receipt-pdf";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Payment } from "@/types/database";

function maskCpf(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = onlyDigits(raw);
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  return raw;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id) {
      return NextResponse.json(
        { error: "ID do pagamento não informado." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      const preview =
        PREVIEW_PAYMENTS.find((p) => p.id === id) || PREVIEW_PAYMENTS[0];
      if (!preview) {
        return NextResponse.json(
          { error: "Pagamento não encontrado." },
          { status: 404 }
        );
      }

      const plan = preview.plan_id
        ? PREVIEW_PLANS.find((p) => p.id === preview.plan_id)
        : null;
      const course = preview.course_id
        ? PREVIEW_COURSES.find((c) => c.id === preview.course_id)
        : null;
      const cancelDisplay = getPaymentCancellationDisplay(preview);

      const receipt: PaymentReceiptDetails = {
        paymentId: preview.id,
        gatewayProvider: "Mercado Pago",
        gatewayLive: false,
        gatewayTransactionId:
          preview.mp_payment_id ||
          preview.mp_preapproval_id ||
          preview.mp_preference_id ||
          null,
        externalReference: preview.id,
        authorizationCode: null,
        e2eTransactionId: null,
        payerBankName: null,
        ticketUrl: null,
        status: preview.status,
        statusDetail:
          cancelDisplay.reason ||
          (preview.status === "approved"
            ? "Pagamento confirmado e creditado"
            : null),
        amountCents: preview.amount_cents,
        originalAmountCents:
          preview.amount_cents + (preview.discount_cents || 0),
        discountCents: preview.discount_cents || 0,
        couponCode: preview.coupon_code || null,
        currency: "BRL",
        method: preview.method,
        gatewayMethodId: preview.method === "pix" ? "pix" : "credit_card",
        gatewayMethodType:
          preview.method === "pix" ? "bank_transfer" : "credit_card",
        installments: 1,
        cardLastFour: null,
        statementDescriptor: PREVIEW_SETTINGS.brand_name,
        createdAt: preview.created_at,
        paidAt: preview.paid_at,
        expiresAt: computePaymentExpiresAt(preview.created_at, preview.expires_at),
        cancelledAt: preview.cancelled_at || null,
        cancellationReason: cancelDisplay.reason,
        gatewayStatus: preview.gateway_status || preview.status,
        gatewayStatusDetail: preview.gateway_status_detail || null,
        itemType: preview.item_type,
        itemTitle:
          plan?.name ||
          course?.title ||
          (preview.item_type === "plan"
            ? `Assinatura ${PREVIEW_SETTINGS.brand_name}`
            : "Curso Avulso"),
        customerName: preview.customer_name,
        customerEmail: preview.customer_email,
        customerDocumentMasked: maskCpf(preview.customer_cpf),
        issuerBrand: PREVIEW_SETTINGS.brand_name,
        issuerEmail: PREVIEW_SETTINGS.support_email || "cursogcp@proton.me",
        issuerAddress: PREVIEW_SETTINGS.workshop_address || "",
      };

      return NextResponse.json({ receipt });
    }

    const [memberClient, adminClient] = await Promise.all([
      createClient("member"),
      createClient("admin"),
    ]);

    const [memberAuth, adminAuth] = await Promise.all([
      memberClient
        ? memberClient.auth.getUser()
        : Promise.resolve({ data: { user: null } }),
      adminClient
        ? adminClient.auth.getUser()
        : Promise.resolve({ data: { user: null } }),
    ]);

    const memberUser = memberAuth.data?.user || null;
    const adminUser = adminAuth.data?.user || null;
    const baseClient = adminClient || memberClient;

    if (!baseClient || (!memberUser && !adminUser)) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const db = createAdminClient() || baseClient;

    const [
      { data: rawPayment },
      { data: memberRoleRow },
      { data: adminRoleRow },
      { data: settingsRow },
    ] = await Promise.all([
      db.from("payments").select("*").eq("id", id).maybeSingle(),
      memberUser
        ? db.from("profiles").select("role").eq("id", memberUser.id).maybeSingle()
        : Promise.resolve({ data: null }),
      adminUser
        ? db.from("profiles").select("role").eq("id", adminUser.id).maybeSingle()
        : Promise.resolve({ data: null }),
      db.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    ]);

    if (!rawPayment) {
      return NextResponse.json(
        { error: "Pagamento não encontrado." },
        { status: 404 }
      );
    }

    const typedRaw = rawPayment as Payment;
    const isOwner = Boolean(
      memberUser &&
        (typedRaw.user_id === memberUser.id ||
          (typedRaw.customer_email &&
            memberUser.email &&
            typedRaw.customer_email.toLowerCase() ===
              memberUser.email.toLowerCase()))
    );
    const isAdmin =
      adminRoleRow?.role === "admin" || memberRoleRow?.role === "admin";

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: "Você não tem permissão para acessar este comprovante." },
        { status: 403 }
      );
    }

    // Reconcilia pendentes (verifica expiração de 30min + consulta Gateway automaticamente)
    const payment =
      typedRaw.status === "pending"
        ? await reconcileSinglePayment(db, typedRaw, { forceGatewayCheck: true })
        : typedRaw;

    const [{ data: planRow }, { data: courseRow }] = await Promise.all([
      payment.plan_id
        ? db.from("plans").select("name").eq("id", payment.plan_id).maybeSingle()
        : Promise.resolve({ data: null }),
      payment.course_id
        ? db
            .from("courses")
            .select("title")
            .eq("id", payment.course_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const settings = settingsRow || PREVIEW_SETTINGS;
    const normalizedSupportEmail =
      !settings.support_email ||
      settings.support_email === "contato@mentoriagcp.com.br"
        ? "cursogcp@proton.me"
        : settings.support_email;
    let gatewayLive = false;
    let gatewayTransactionId: string | null =
      payment.mp_payment_id ||
      payment.mp_preapproval_id ||
      payment.mp_preference_id ||
      null;
    let externalReference: string | null = payment.id;
    let authorizationCode: string | null = null;
    let e2eTransactionId: string | null = null;
    let payerBankName: string | null = null;
    let ticketUrl: string | null = null;
    let status: string = payment.status;
    let gatewayStatus = payment.gateway_status || payment.status;
    let gatewayStatusDetail = payment.gateway_status_detail || null;
    const cancelInfo = getPaymentCancellationDisplay(payment);
    let statusDetail: string | null =
      cancelInfo.reason ||
      translateMercadoPagoStatusDetail(payment.gateway_status_detail) ||
      (payment.status === "approved"
        ? "Pagamento confirmado e creditado"
        : payment.status === "pending"
        ? "Aguardando confirmação"
        : null);
    let amountCents = payment.amount_cents;
    let currency = "BRL";
    let gatewayMethodId: string | null =
      payment.method === "pix" ? "pix" : "credit_card";
    let gatewayMethodType: string | null =
      payment.method === "pix" ? "bank_transfer" : "credit_card";
    let installments = 1;
    let cardLastFour: string | null = null;
    let statementDescriptor: string | null = settings.brand_name;
    let createdAt = payment.created_at;
    let paidAt = payment.paid_at;
    let customerEmail = payment.customer_email;
    let customerDocumentMasked = maskCpf(payment.customer_cpf);

    const runtime = await getServerMercadoPagoRuntime({ db });
    if (runtime.accessToken) {
      let resolvedMpId =
        payment.mp_payment_id && /^\d+$/.test(String(payment.mp_payment_id))
          ? String(payment.mp_payment_id)
          : null;

      if (!resolvedMpId && !payment.mp_preapproval_id) {
        const searchHits = await searchMercadoPagoPaymentsByExternalRef(
          payment.id,
          runtime.accessToken
        );
        if (searchHits.length > 0 && searchHits[0].id) {
          resolvedMpId = String(searchHits[0].id);
        }
      }

      if (resolvedMpId) {
        try {
          const mp = await fetchMercadoPagoPayment(
            resolvedMpId,
            runtime.accessToken
          );
          gatewayLive = true;
          gatewayTransactionId = mp.id ? String(mp.id) : gatewayTransactionId;
          externalReference = mp.external_reference || externalReference;
          authorizationCode = mp.authorization_code || null;
          e2eTransactionId =
            mp.transaction_details?.transaction_id ||
            mp.point_of_interaction?.transaction_data?.transaction_id ||
            mp.transaction_details?.acquirer_reference ||
            mp.transaction_details?.payment_method_reference_id ||
            null;
          payerBankName =
            mp.point_of_interaction?.transaction_data?.bank_info?.payer
              ?.long_name ||
            mp.transaction_details?.financial_institution ||
            null;
          ticketUrl =
            mp.point_of_interaction?.transaction_data?.ticket_url || null;
          gatewayStatus = mp.status || gatewayStatus;
          gatewayStatusDetail = mp.status_detail || gatewayStatusDetail;

          // Se localmente expirou em 30 min e foi cancelado, preserva 'cancelled' como status local
          if (payment.status === "cancelled") {
            status = "cancelled";
          } else {
            status = mp.status || status;
          }

          statusDetail =
            cancelInfo.reason ||
            translateMercadoPagoStatusDetail(mp.status_detail) ||
            statusDetail;

          if (typeof mp.transaction_amount === "number") {
            amountCents = Math.round(mp.transaction_amount * 100);
          }
          currency = mp.currency_id || currency;
          gatewayMethodId = mp.payment_method_id || gatewayMethodId;
          gatewayMethodType = mp.payment_type_id || gatewayMethodType;
          installments = mp.installments || installments;
          cardLastFour = mp.card?.last_four_digits || null;
          statementDescriptor =
            mp.statement_descriptor || statementDescriptor;
          createdAt = mp.date_created || createdAt;
          paidAt = mp.date_approved || paidAt;
          customerEmail = mp.payer?.email || customerEmail;
          if (mp.payer?.identification?.number) {
            customerDocumentMasked =
              maskCpf(mp.payer.identification.number) || customerDocumentMasked;
          }
        } catch {
          // Mantém dados consolidados do banco caso o ID seja local/sandbox ou indisponível
        }
      } else if (payment.mp_preapproval_id) {
        try {
          const pre = await fetchMercadoPagoPreapproval(
            String(payment.mp_preapproval_id),
            runtime.accessToken
          );
          gatewayLive = true;
          gatewayTransactionId = pre.id || gatewayTransactionId;
          externalReference = pre.external_reference || externalReference;
          gatewayStatus = pre.status || gatewayStatus;
          if (payment.status !== "cancelled") {
            status = pre.status === "authorized" ? "approved" : pre.status || status;
          }
          if (typeof pre.auto_recurring?.transaction_amount === "number") {
            amountCents = Math.round(pre.auto_recurring.transaction_amount * 100);
          }
          currency = pre.auto_recurring?.currency_id || currency;
          gatewayMethodId = pre.payment_method_id
            ? String(pre.payment_method_id)
            : "subscription";
          createdAt = pre.date_created || createdAt;
          customerEmail = pre.payer_email || customerEmail;
        } catch {
          // Mantém dados consolidados do banco
        }
      }
    }

    const expiresAtIso = computePaymentExpiresAt(createdAt, payment.expires_at);
    const updatedPaymentForCancel: Payment = {
      ...payment,
      status:
        status === "approved" ||
        status === "pending" ||
        status === "rejected" ||
        status === "refunded" ||
        status === "cancelled"
          ? status
          : payment.status,
      gateway_status: gatewayStatus,
      gateway_status_detail: gatewayStatusDetail,
      expires_at: expiresAtIso,
    };
    const finalCancelInfo = getPaymentCancellationDisplay(updatedPaymentForCancel);

    const receipt: PaymentReceiptDetails = {
      paymentId: payment.id,
      gatewayProvider: "Mercado Pago",
      gatewayLive,
      gatewayTransactionId,
      externalReference,
      authorizationCode,
      e2eTransactionId,
      payerBankName,
      ticketUrl,
      status,
      statusDetail,
      amountCents,
      originalAmountCents:
        (payment.amount_cents || amountCents) + (payment.discount_cents || 0),
      discountCents: payment.discount_cents || 0,
      couponCode: payment.coupon_code || null,
      currency,
      method: payment.method,
      gatewayMethodId,
      gatewayMethodType,
      installments,
      cardLastFour,
      statementDescriptor,
      createdAt,
      paidAt,
      expiresAt: expiresAtIso,
      cancelledAt: payment.cancelled_at || null,
      cancellationReason: finalCancelInfo.reason,
      gatewayStatus,
      gatewayStatusDetail,
      itemType: payment.item_type,
      itemTitle:
        payment.custom_product_name ||
        planRow?.name ||
        courseRow?.title ||
        (payment.item_type === "plan"
          ? `Assinatura ${settings.brand_name}`
          : payment.item_type === "custom"
          ? "Produto Avulso"
          : "Curso Avulso"),
      customerName: payment.customer_name,
      customerEmail,
      customerDocumentMasked,
      issuerBrand: settings.brand_name,
      issuerEmail: normalizedSupportEmail,
      issuerAddress: settings.workshop_address || "",
    };

    return NextResponse.json({ receipt, reconciledStatus: payment.status });
  } catch (err) {
    console.error("Erro ao buscar comprovante do pagamento:", err);
    return NextResponse.json(
      { error: "Erro ao consultar detalhes do pagamento." },
      { status: 500 }
    );
  }
}
