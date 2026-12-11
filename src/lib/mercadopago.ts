import crypto from "node:crypto";
import {
  MercadoPagoConfig,
  Payment as MPPayment,
  PreApproval as MPPreApproval,
  Preference as MPPreference,
} from "mercadopago";
import { getAppUrl } from "@/lib/env";
import { onlyDigits } from "@/lib/format";
import { PAYMENT_PENDING_WINDOW_MS } from "@/lib/payment-reasons";

function formatMercadoPagoIso(date: Date): string {
  return date.toISOString().replace("Z", "-00:00");
}

function getMPClient(overrideToken?: string | null) {
  const token =
    overrideToken?.trim() || process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || "";
  if (!token) {
    throw new Error(
      "Access Token do Mercado Pago não configurado ou conta ainda não conectada."
    );
  }
  return new MercadoPagoConfig({
    accessToken: token,
  });
}

export interface CreatePixParams {
  orderId: string;
  amountCents: number;
  description: string;
  payerName: string;
  payerEmail: string;
  payerCpf: string;
  accessToken?: string | null;
}

export async function createMercadoPagoPix(params: CreatePixParams) {
  const client = getMPClient(params.accessToken);
  const payment = new MPPayment(client);
  const [firstName, ...restName] = params.payerName.trim().split(/\s+/);
  const lastName = restName.join(" ") || "Aluno";
  const cpfDigits = onlyDigits(params.payerCpf);
  const expiresDate = new Date(Date.now() + PAYMENT_PENDING_WINDOW_MS);

  const response = await payment.create({
    body: {
      transaction_amount: Number((params.amountCents / 100).toFixed(2)),
      description: params.description,
      payment_method_id: "pix",
      external_reference: params.orderId,
      date_of_expiration: formatMercadoPagoIso(expiresDate),
      notification_url: `${getAppUrl()}/api/webhooks/mercadopago`,
      payer: {
        email: params.payerEmail,
        first_name: firstName || "Aluno",
        last_name: lastName,
        ...(cpfDigits.length === 11
          ? {
              identification: {
                type: "CPF",
                number: cpfDigits,
              },
            }
          : {}),
      },
    },
    requestOptions: {
      idempotencyKey: `pix-${params.orderId}`,
    },
  });

  const txData = response.point_of_interaction?.transaction_data;

  return {
    mpPaymentId: response.id ? String(response.id) : null,
    status: response.status || "pending",
    statusDetail: response.status_detail || null,
    qrCode: txData?.qr_code || null,
    qrCodeBase64: txData?.qr_code_base64 || null,
    ticketUrl: txData?.ticket_url || null,
    expiresAt: expiresDate.toISOString(),
  };
}

export interface CreateCardPreferenceParams {
  orderId: string;
  title: string;
  amountCents: number;
  payerName: string;
  payerEmail: string;
  maxInstallments?: number;
  accessToken?: string | null;
}

export async function createMercadoPagoPreference(params: CreateCardPreferenceParams) {
  const client = getMPClient(params.accessToken);
  const preference = new MPPreference(client);
  const appUrl = getAppUrl();
  const now = new Date();
  const expiresDate = new Date(now.getTime() + PAYMENT_PENDING_WINDOW_MS);
  const maxInstallments = Math.min(
    12,
    Math.max(1, Math.round(params.maxInstallments ?? 12))
  );

  const response = await preference.create({
    body: {
      external_reference: params.orderId,
      expires: true,
      expiration_date_from: formatMercadoPagoIso(now),
      expiration_date_to: formatMercadoPagoIso(expiresDate),
      items: [
        {
          id: params.orderId,
          title: params.title,
          quantity: 1,
          unit_price: Number((params.amountCents / 100).toFixed(2)),
          currency_id: "BRL",
        },
      ],
      payer: {
        name: params.payerName,
        email: params.payerEmail,
      },
      payment_methods: {
        installments: maxInstallments,
        excluded_payment_types: [{ id: "ticket" }, { id: "atm" }, { id: "debit_card" }],
      },
      back_urls: {
        success: `${appUrl}/checkout/sucesso?order=${params.orderId}`,
        pending: `${appUrl}/checkout/sucesso?order=${params.orderId}&status=pending`,
        failure: `${appUrl}/checkout?error=payment_failed`,
      },
      auto_return: "approved",
      notification_url: `${appUrl}/api/webhooks/mercadopago`,
    },
  });

  return {
    preferenceId: response.id || null,
    initPoint: response.init_point || response.sandbox_init_point || null,
  };
}

export interface CreateSubscriptionParams {
  orderId: string;
  reason: string;
  amountCents: number;
  interval: "one_time" | "month" | "quarter" | "semester" | "year";
  payerEmail: string;
  accessToken?: string | null;
}

export async function createMercadoPagoSubscription(params: CreateSubscriptionParams) {
  const client = getMPClient(params.accessToken);
  const preapproval = new MPPreApproval(client);
  const appUrl = getAppUrl();

  const frequencyMonths: Record<CreateSubscriptionParams["interval"], number> = {
    one_time: 12,
    month: 1,
    quarter: 3,
    semester: 6,
    year: 12,
  };

  const response = await preapproval.create({
    body: {
      reason: params.reason,
      external_reference: params.orderId,
      payer_email: params.payerEmail,
      auto_recurring: {
        frequency: frequencyMonths[params.interval] || 1,
        frequency_type: "months",
        transaction_amount: Number((params.amountCents / 100).toFixed(2)),
        currency_id: "BRL",
      },
      back_url: `${appUrl}/checkout/sucesso?order=${params.orderId}`,
      status: "pending",
    },
  });

  return {
    preapprovalId: response.id || null,
    initPoint: response.init_point || null,
    status: response.status || "pending",
  };
}

export interface CreateCardTokenPaymentParams {
  orderId: string;
  amountCents: number;
  description: string;
  token: string;
  installments: number;
  maxInstallments?: number;
  paymentMethodId?: string;
  issuerId?: string | number | null;
  payerName: string;
  payerEmail: string;
  payerCpf?: string;
  accessToken?: string | null;
}

export async function createMercadoPagoCardPayment(
  params: CreateCardTokenPaymentParams
) {
  const client = getMPClient(params.accessToken);
  const payment = new MPPayment(client);
  const [firstName, ...restName] = params.payerName.trim().split(/\s+/);
  const lastName = restName.join(" ") || "Aluno";
  const cpfDigits = onlyDigits(params.payerCpf || "");
  const numericIssuer =
    params.issuerId !== undefined &&
    params.issuerId !== null &&
    String(params.issuerId).trim() !== ""
      ? Number(params.issuerId)
      : undefined;
  const maxAllowed = Math.min(12, Math.max(1, Math.round(params.maxInstallments ?? 12)));

  const response = await payment.create({
    body: {
      transaction_amount: Number((params.amountCents / 100).toFixed(2)),
      token: params.token,
      description: params.description,
      installments: Math.min(maxAllowed, Math.max(1, Math.round(params.installments || 1))),
      ...(params.paymentMethodId
        ? { payment_method_id: params.paymentMethodId }
        : {}),
      ...(numericIssuer && Number.isFinite(numericIssuer)
        ? { issuer_id: numericIssuer }
        : {}),
      external_reference: params.orderId,
      statement_descriptor: "GCP ACADEMY",
      notification_url: `${getAppUrl()}/api/webhooks/mercadopago`,
      payer: {
        email: params.payerEmail,
        first_name: firstName || "Aluno",
        last_name: lastName,
        ...(cpfDigits.length === 11
          ? {
              identification: {
                type: "CPF",
                number: cpfDigits,
              },
            }
          : {}),
      },
    },
    requestOptions: {
      idempotencyKey: `card-${params.orderId}`,
    },
  });

  return {
    mpPaymentId: response.id ? String(response.id) : null,
    status: response.status || "pending",
    statusDetail: response.status_detail || null,
    authorizationCode: response.authorization_code || null,
    lastFourDigits: response.card?.last_four_digits || null,
  };
}

export async function fetchMercadoPagoPayment(
  mpPaymentId: string,
  accessToken?: string | null
) {
  const client = getMPClient(accessToken);
  const payment = new MPPayment(client);
  return await payment.get({ id: mpPaymentId });
}

export async function fetchMercadoPagoPreapproval(
  preapprovalId: string,
  accessToken?: string | null
) {
  const client = getMPClient(accessToken);
  const preapproval = new MPPreApproval(client);
  return await preapproval.get({ id: preapprovalId });
}

export async function searchMercadoPagoPaymentsByExternalRef(
  orderId: string,
  accessToken?: string | null
) {
  try {
    const client = getMPClient(accessToken);
    const payment = new MPPayment(client);
    const res = await payment.search({
      options: {
        external_reference: orderId,
        sort: "date_created",
        criteria: "desc",
      },
    });
    return res.results || [];
  } catch {
    return [];
  }
}

export async function cancelMercadoPagoPayment(
  mpPaymentId: string,
  accessToken?: string | null
): Promise<boolean> {
  try {
    if (!/^\d+$/.test(String(mpPaymentId))) return false;
    const client = getMPClient(accessToken);
    const payment = new MPPayment(client);
    await payment.cancel({ id: String(mpPaymentId) });
    return true;
  } catch {
    return false;
  }
}

export function verifyMercadoPagoWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  webhookSecret?: string | null;
}): boolean {
  const secret =
    params.webhookSecret?.trim() || process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) {
    // Sem secret configurado, permite validação consultando diretamente a API do MP
    return true;
  }

  if (!params.xSignature || !params.xRequestId || !params.dataId) {
    return false;
  }

  const parts = Object.fromEntries(
    params.xSignature.split(",").map((kv) => {
      const [k, v] = kv.trim().split("=");
      return [k, v];
    })
  );

  if (!parts.ts || !parts.v1) {
    return false;
  }

  const manifest = `id:${params.dataId};request-id:${params.xRequestId};ts:${parts.ts};`;
  const computed = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(parts.v1));
}

export function buildMercadoPagoOAuthAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const search = new URLSearchParams({
    client_id: params.clientId,
    response_type: "code",
    platform_id: "mp",
    redirect_uri: params.redirectUri,
    state: params.state,
  });
  return `https://auth.mercadopago.com.br/authorization?${search.toString()}`;
}

export interface MercadoPagoOAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  public_key?: string;
  user_id?: number | string;
  expires_in?: number;
  live_mode?: boolean;
  scope?: string;
}

export async function exchangeMercadoPagoOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<MercadoPagoOAuthTokenResponse> {
  const res = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.message ||
        data?.error_description ||
        data?.error ||
        "Não foi possível concluir a troca de token OAuth no Mercado Pago."
    );
  }

  return data as MercadoPagoOAuthTokenResponse;
}

export interface MercadoPagoSellerProfile {
  id: string;
  nickname: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  siteId: string | null;
}

export async function fetchMercadoPagoUserProfile(
  accessToken: string
): Promise<MercadoPagoSellerProfile> {
  const res = await fetch("https://api.mercadopago.com/users/me", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(
      data?.message ||
        "Token do Mercado Pago inválido ou sem permissão para consultar a conta."
    );
  }

  return {
    id: String(data.id),
    nickname: String(data.nickname || data.first_name || "Conta Mercado Pago"),
    email: data.email ? String(data.email) : null,
    firstName: data.first_name ? String(data.first_name) : null,
    lastName: data.last_name ? String(data.last_name) : null,
    siteId: data.site_id ? String(data.site_id) : null,
  };
}
