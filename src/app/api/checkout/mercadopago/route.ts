import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { extractClientIp, verifyTurnstileToken } from "@/lib/cloudflare/turnstile";
import { evaluateCouponForCheckout } from "@/lib/coupon-utils";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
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
  createMercadoPagoSubscription,
} from "@/lib/mercadopago";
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
import { PREVIEW_COUPONS, PREVIEW_COURSES, PREVIEW_PLANS } from "@/lib/mock-data";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { BillingInterval, Coupon, Payment, PaymentMethod } from "@/types/database";

interface CheckoutBody {
  itemType: "plan" | "course";
  itemSlug: string;
  method: PaymentMethod;
  mode?: "init_pending" | "charge";
  existingOrderId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerCpf: string;
  customerPassword?: string;
  couponCode?: string;
  turnstileToken?: string;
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
  return "Pagamento no cartão não foi aprovado pela Gateway. Tente novamente ou pague via Pix.";
}

export async function POST(request: Request) {
  let activeOrderId: string | null = null;
  let activeMethod: PaymentMethod = "pix";
  let insertedOrderInThisRequest = false;

  try {
    const body = (await request.json()) as CheckoutBody;

    if (body.mode !== "charge") {
      const turnstile = await verifyTurnstileToken(
        body.turnstileToken,
        extractClientIp(request)
      );
      if (!turnstile.ok) {
        await logAuditEvent({
          category: "security",
          action: "checkout.turnstile_failed",
          actorEmail: body.customerEmail || null,
          actorRole: "guest",
          request,
          details: { itemSlug: body.itemSlug, method: body.method, errorCodes: turnstile.errorCodes },
        });
        return NextResponse.json(
          { error: "Confirme a verificação de segurança (Cloudflare Turnstile) para continuar." },
          { status: 400 }
        );
      }
    }

    await logAuditEvent({
      category: "payment",
      action: `checkout.${body.mode === "charge" ? "charge_attempt" : "order_attempt"}`,
      actorEmail: body.customerEmail || null,
      actorRole: "guest",
      entityType: body.itemType,
      entityId: body.existingOrderId || body.itemSlug,
      request,
      details: { itemSlug: body.itemSlug, method: body.method, mode: body.mode || "default" },
    });

    if (!body.customerName?.trim() || !body.customerEmail?.trim()) {
      return NextResponse.json(
        { error: "Informe seu nome completo e e-mail para continuar." },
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
    const email = body.customerEmail.trim().toLowerCase();
    let method: PaymentMethod = body.method || "pix";
    activeMethod = method;

    // 1. Resolve item e valor oficial no servidor
    let itemTitle = "";
    let baseAmountCents = 0;
    let planId: string | null = null;
    let courseId: string | null = null;
    let billingInterval: BillingInterval = "month";
    let acceptedMethods: PaymentMethod[] = ["pix", "credit_card", "subscription"];

    if (isSupabaseConfigured()) {
      const db = createAdminClient() || (await createClient());
      if (db) {
        if (body.itemType === "plan") {
          const { data: plan } = await db
            .from("plans")
            .select("*")
            .eq("slug", body.itemSlug)
            .eq("is_active", true)
            .maybeSingle();
          if (plan) {
            itemTitle = plan.name;
            baseAmountCents = plan.price_cents;
            planId = plan.id;
            billingInterval = plan.billing_interval;
            if (Array.isArray(plan.accepted_methods) && plan.accepted_methods.length > 0) {
              acceptedMethods = plan.accepted_methods;
            }
          }
        } else {
          const { data: course } = await db
            .from("courses")
            .select("*")
            .eq("slug", body.itemSlug)
            .eq("is_published", true)
            .maybeSingle();
          if (course) {
            itemTitle = course.title;
            baseAmountCents = course.price_cents;
            courseId = course.id;
          }
        }
      }
    }

    if (!itemTitle) {
      if (body.itemType === "plan") {
        const plan = PREVIEW_PLANS.find((p) => p.slug === body.itemSlug);
        if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
        itemTitle = plan.name;
        baseAmountCents = plan.price_cents;
        planId = plan.id;
        billingInterval = plan.billing_interval;
        acceptedMethods = plan.accepted_methods;
      } else {
        const course = PREVIEW_COURSES.find((c) => c.slug === body.itemSlug);
        if (!course) return NextResponse.json({ error: "Curso não encontrado." }, { status: 404 });
        itemTitle = course.title;
        baseAmountCents = course.price_cents;
        courseId = course.id;
      }
    }

    const effectiveGatewayMethods = resolveEffectiveAllowedMethods(
      body.itemType === "plan" ? acceptedMethods : ["pix", "credit_card"],
      runtime.config
    );
    if (!effectiveGatewayMethods.includes(method as "pix" | "credit_card")) {
      method = effectiveGatewayMethods[0] || "pix";
    }
    activeMethod = method;

    // 2. Aplica e valida cupom (validade + limite de usos + fixo ou %)
    let discountCents = 0;
    const normalizedCoupon = body.couponCode?.trim().toUpperCase() || null;

    if (normalizedCoupon) {
      let coupon: Coupon | null =
        PREVIEW_COUPONS.find((c) => c.code === normalizedCoupon && c.is_active) || null;

      if (isSupabaseConfigured()) {
        const admin = createAdminClient();
        if (admin) {
          const { data } = await admin
            .from("coupons")
            .select("*")
            .eq("code", normalizedCoupon)
            .eq("is_active", true)
            .maybeSingle();
          coupon = (data as Coupon | null) || null;
        } else {
          const supabase = await createClient();
          if (supabase) {
            const { data } = await supabase.rpc("validate_coupon", {
              p_code: normalizedCoupon,
            });
            const row = Array.isArray(data) ? data[0] : data;
            coupon = (row as Coupon | null) || null;
          }
        }
      }

      if (coupon) {
        const result = evaluateCouponForCheckout({
          coupon,
          baseAmountCents,
          itemType: body.itemType,
          planId,
        });
        if (result.valid) {
          discountCents = result.discountCents;
        }
      }
    }

    const finalAmountCents = Math.max(100, baseAmountCents - discountCents);
    let orderId: string = crypto.randomUUID();
    let expiresAtIso = new Date(
      Date.now() + PAYMENT_PENDING_WINDOW_MS
    ).toISOString();

    // 3. Autentica ou cria o acesso privado do cliente durante o checkout
    let currentUserId: string | null = null;
    if (isSupabaseConfigured()) {
      const supabase = await createClient();
      const { data } = (await supabase?.auth.getUser()) || { data: { user: null } };
      currentUserId = data.user?.id || null;

      if (!currentUserId) {
        const password = body.customerPassword || "";
        if (password.length < 6) {
          return NextResponse.json(
            { error: "Crie uma senha com pelo menos 6 caracteres para acessar a Área de Membros." },
            { status: 400 }
          );
        }

        if (isSupabaseAdminConfigured()) {
          const admin = createAdminClient()!;
          const { data: existingProfile } = await admin
            .from("profiles")
            .select("id")
            .eq("email", email)
            .maybeSingle();

          if (existingProfile?.id) {
            const { data: signed, error: signInError } =
              await supabase!.auth.signInWithPassword({ email, password });
            if (signInError || !signed.user) {
              return NextResponse.json(
                {
                  error:
                    "Este e-mail já possui uma conta na GCP ACADEMY. Digite sua senha atual ou faça login em /membros/login antes de continuar.",
                },
                { status: 409 }
              );
            }
            currentUserId = signed.user.id;
          } else {
            const { data: created, error: createError } =
              await admin.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: {
                  full_name: body.customerName.trim(),
                  phone: body.customerPhone?.trim() || null,
                },
              });

            if (createError || !created.user) {
              const msg = createError?.message?.toLowerCase() || "";
              if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
                const { data: fallbackSignIn } = await supabase!.auth.signInWithPassword({
                  email,
                  password,
                });
                if (fallbackSignIn?.user) {
                  currentUserId = fallbackSignIn.user.id;
                } else {
                  return NextResponse.json(
                    {
                      error:
                        "Este e-mail já possui uma conta na Mentoria GCP. Digite sua senha atual ou faça login em /membros/login antes de continuar.",
                    },
                    { status: 409 }
                  );
                }
              } else {
                return NextResponse.json(
                  {
                    error:
                      "Não foi possível criar seu acesso com este e-mail. Verifique os dados ou faça login.",
                  },
                  { status: 400 }
                );
              }
            } else {
              currentUserId = created.user.id;
              await admin.from("profiles").upsert({
                id: currentUserId,
                email,
                full_name: body.customerName.trim(),
                phone: body.customerPhone?.trim() || null,
                cpf: body.customerCpf?.trim() || null,
              });

              await supabase?.auth.signInWithPassword({ email, password });
            }
          }
        } else if (supabase) {
          const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: {
                full_name: body.customerName.trim(),
                phone: body.customerPhone?.trim() || null,
              },
            },
          });

          const alreadyRegistered =
            signUpError?.message?.toLowerCase().includes("already registered") ||
            (signUpData.user &&
              Array.isArray(signUpData.user.identities) &&
              signUpData.user.identities.length === 0);

          if (alreadyRegistered) {
            const { data: signInData, error: signInError } =
              await supabase.auth.signInWithPassword({ email, password });
            if (signInError || !signInData.user) {
              return NextResponse.json(
                {
                  error:
                    "Este e-mail já possui uma conta na GCP ACADEMY. Digite sua senha atual ou faça login em /membros/login antes de continuar.",
                },
                { status: 409 }
              );
            }
            currentUserId = signInData.user.id;
          } else if (signUpError) {
            return NextResponse.json(
              { error: signUpError.message || "Erro ao criar seu acesso." },
              { status: 400 }
            );
          } else if (signUpData.user) {
            currentUserId = signUpData.user.id;
            if (signUpData.session) {
              await supabase
                .from("profiles")
                .update({
                  full_name: body.customerName.trim(),
                  phone: body.customerPhone?.trim() || null,
                  cpf: body.customerCpf?.trim() || null,
                })
                .eq("id", currentUserId);
            }
          }
        }
      } else if (isSupabaseAdminConfigured()) {
        const admin = createAdminClient()!;
        await admin
          .from("profiles")
          .update({
            full_name: body.customerName.trim(),
            phone: body.customerPhone?.trim() || null,
            cpf: body.customerCpf?.trim() || null,
          })
          .eq("id", currentUserId);
      }
    }

    // 4. Registra (ou reaproveita) pedido pendente de 30 minutos no Supabase
    if (isSupabaseAdminConfigured()) {
      const admin = createAdminClient()!;
      const requestedOrderId = body.existingOrderId?.trim();
      let reusedExisting = false;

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
          typedOrder.customer_email?.toLowerCase() === email &&
          !isPaymentExpired(typedOrder.created_at, typedOrder.expires_at)
        ) {
          orderId = typedOrder.id;
          expiresAtIso = computePaymentExpiresAt(
            typedOrder.created_at,
            typedOrder.expires_at
          );
          reusedExisting = true;
          await safeUpdatePayment(
            admin,
            orderId,
            {
              user_id: currentUserId || typedOrder.user_id,
              customer_name: body.customerName.trim(),
              customer_phone: body.customerPhone?.trim() || null,
              customer_cpf: body.customerCpf?.trim() || null,
              coupon_code: discountCents > 0 ? normalizedCoupon : null,
              amount_cents: finalAmountCents,
              discount_cents: discountCents,
              method,
              expires_at: expiresAtIso,
            },
            {
              user_id: currentUserId || typedOrder.user_id,
              customer_name: body.customerName.trim(),
              customer_phone: body.customerPhone?.trim() || null,
              customer_cpf: body.customerCpf?.trim() || null,
              coupon_code: discountCents > 0 ? normalizedCoupon : null,
              amount_cents: finalAmountCents,
              discount_cents: discountCents,
              method,
            }
          );
        }
      }

      if (!reusedExisting) {
        await safeInsertPayment(
          admin,
          {
            id: orderId,
            user_id: currentUserId,
            customer_name: body.customerName.trim(),
            customer_email: email,
            customer_phone: body.customerPhone?.trim() || null,
            customer_cpf: body.customerCpf?.trim() || null,
            item_type: body.itemType,
            plan_id: planId,
            course_id: courseId,
            coupon_code: discountCents > 0 ? normalizedCoupon : null,
            amount_cents: finalAmountCents,
            discount_cents: discountCents,
            method,
            status: "pending",
            expires_at: expiresAtIso,
            gateway_status: "pending",
            gateway_status_detail:
              method === "pix"
                ? "pending_waiting_transfer"
                : "pending_waiting_payment",
          },
          {
            id: orderId,
            user_id: currentUserId,
            customer_name: body.customerName.trim(),
            customer_email: email,
            customer_phone: body.customerPhone?.trim() || null,
            customer_cpf: body.customerCpf?.trim() || null,
            item_type: body.itemType,
            plan_id: planId,
            course_id: courseId,
            coupon_code: discountCents > 0 ? normalizedCoupon : null,
            amount_cents: finalAmountCents,
            discount_cents: discountCents,
            method,
            status: "pending",
          }
        );
        insertedOrderInThisRequest = true;
      }
    }

    activeOrderId = orderId;

    // Quando o cliente abre o modal do Cartão, o pedido já nasce pendente por 30 minutos
    if (body.mode === "init_pending") {
      return NextResponse.json({
        ok: true,
        pendingInit: true,
        orderId,
        method,
        status: "pending",
        expiresAt: expiresAtIso,
        amountCents: finalAmountCents,
        itemTitle,
      });
    }

    // 5. Chama Mercado Pago se token estiver configurado; caso contrário retorna Preview Sandbox
    if (!runtime.accessToken) {
      const fakePix =
        method === "pix"
          ? `00020126580014BR.GOV.BCB.PIX0136mentoriagcp-sandbox-${orderId.slice(0, 8)}5204000053039865406${(
              finalAmountCents / 100
            ).toFixed(2)}5802BR5911MENTORIAGCP6009URUSSANGA62070503***6304ABCD`
          : null;

      return NextResponse.json({
        sandboxPreview: true,
        orderId,
        method,
        status: "pending",
        expiresAt: expiresAtIso,
        amountCents: finalAmountCents,
        itemTitle,
        pixQrCode: fakePix,
        pixQrCodeBase64: null,
        initPoint: method !== "pix" ? `/checkout/sucesso?order=${orderId}&sandbox=1` : null,
      });
    }

    if (method === "pix") {
      const pix = await createMercadoPagoPix({
        orderId,
        amountCents: finalAmountCents,
        description: `GCP ACADEMY - ${itemTitle}`,
        payerName: body.customerName,
        payerEmail: email,
        payerCpf: body.customerCpf || "",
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
            gateway_status_detail: pix.statusDetail || "pending_waiting_transfer",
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
        itemTitle,
        pixQrCode: pix.qrCode,
        pixQrCodeBase64: pix.qrCodeBase64,
      });
    }

    if (method === "subscription" && body.itemType === "plan") {
      const sub = await createMercadoPagoSubscription({
        orderId,
        reason: `Assinatura ${itemTitle} - GCP ACADEMY`,
        amountCents: finalAmountCents,
        interval: billingInterval,
        payerEmail: email,
        accessToken: runtime.accessToken,
      });

      if (isSupabaseAdminConfigured()) {
        const admin = createAdminClient()!;
        await safeUpdatePayment(
          admin,
          orderId,
          {
            mp_preapproval_id: sub.preapprovalId,
            expires_at: expiresAtIso,
            gateway_status: sub.status || "pending",
            gateway_status_detail: "pending_waiting_payment",
          },
          {
            mp_preapproval_id: sub.preapprovalId,
          }
        );
      }

      return NextResponse.json({
        sandboxPreview: false,
        orderId,
        method: "subscription",
        status: "pending",
        expiresAt: expiresAtIso,
        amountCents: finalAmountCents,
        itemTitle,
        initPoint: sub.initPoint,
      });
    }

    if (method === "credit_card" && body.cardToken?.trim()) {
      const safeInstallments = Math.min(
        maxGatewayInstallments,
        Math.max(1, Math.round(body.installments || 1))
      );
      const cardPay = await createMercadoPagoCardPayment({
        orderId,
        amountCents: finalAmountCents,
        description: `GCP ACADEMY - ${itemTitle}`,
        token: body.cardToken.trim(),
        installments: safeInstallments,
        maxInstallments: maxGatewayInstallments,
        paymentMethodId: body.paymentMethodId || undefined,
        issuerId: body.issuerId,
        payerName: body.customerName,
        payerEmail: email,
        payerCpf: body.customerCpf || "",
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
        itemTitle,
        initPoint: `/checkout/sucesso?order=${orderId}`,
      });
    }

    const pref = await createMercadoPagoPreference({
      orderId,
      title: `GCP ACADEMY - ${itemTitle}`,
      amountCents: finalAmountCents,
      payerName: body.customerName,
      payerEmail: email,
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
      itemTitle,
      initPoint: pref.initPoint,
    });
  } catch (err) {
    console.error("Erro no checkout:", err);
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
          ...(insertedOrderInThisRequest ? {} : {}),
        },
        {}
      ).catch(() => null);
    }
    return NextResponse.json(
      { error: "Não foi possível iniciar o pagamento. Verifique suas credenciais ou tente novamente." },
      { status: 500 }
    );
  }
}
