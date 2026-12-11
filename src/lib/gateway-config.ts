import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import {
  clampInstallments,
  getEffectiveMaxInstallments,
  sanitizeGatewayMethods,
} from "@/lib/gateway-utils";
import { PREVIEW_SETTINGS } from "@/lib/mock-data";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type {
  GatewayPublicConfig,
  GatewaySecretStatus,
  SiteSettings,
} from "@/types/database";

export {
  clampInstallments,
  getEffectiveMaxInstallments,
  sanitizeGatewayMethods,
};

interface GatewaySecretsRow {
  mp_access_token?: string | null;
  mp_refresh_token?: string | null;
  mp_client_secret?: string | null;
  mp_webhook_secret?: string | null;
}

export function extractPublicGatewayConfig(
  settings?: SiteSettings | null
): GatewayPublicConfig {
  const s = settings || PREVIEW_SETTINGS;
  const maxInst = clampInstallments(s.mp_max_installments ?? 12, 12);
  const rawFree = Math.round(Number(s.mp_interest_free_installments ?? 3));
  const freeInst = Number.isFinite(rawFree)
    ? Math.min(maxInst, Math.max(0, rawFree))
    : 3;

  return {
    mp_enabled: s.mp_enabled ?? true,
    mp_api_active: s.mp_api_active ?? true,
    mp_sandbox_mode: s.mp_sandbox_mode ?? false,
    mp_accepted_methods: sanitizeGatewayMethods(s.mp_accepted_methods),
    mp_installments_enabled: s.mp_installments_enabled ?? true,
    mp_max_installments: maxInst,
    mp_interest_free_installments: freeInst,
    mp_public_key:
      (s.mp_public_key || process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY || "").trim(),
  };
}

export function sanitizeSettingsWithGatewayDefaults(
  raw: SiteSettings | null | undefined
): SiteSettings {
  const base = raw || PREVIEW_SETTINGS;
  const config = extractPublicGatewayConfig(base);
  return {
    ...base,
    support_email:
      !base.support_email || base.support_email === "contato@mentoriagcp.com.br"
        ? "cursogcp@proton.me"
        : base.support_email,
    mp_enabled: config.mp_enabled,
    mp_api_active: config.mp_api_active,
    mp_sandbox_mode: config.mp_sandbox_mode,
    mp_accepted_methods: config.mp_accepted_methods,
    mp_installments_enabled: config.mp_installments_enabled,
    mp_max_installments: config.mp_max_installments,
    mp_interest_free_installments: config.mp_interest_free_installments,
    mp_public_key: base.mp_public_key ?? null,
    mp_client_id: base.mp_client_id ?? null,
    mp_user_id: base.mp_user_id ?? null,
    mp_account_name: base.mp_account_name ?? null,
    mp_account_email: base.mp_account_email ?? null,
    mp_connected_at: base.mp_connected_at ?? null,
    mp_token_expires_at: base.mp_token_expires_at ?? null,
  };
}

export async function getPublicGatewayConfig(): Promise<GatewayPublicConfig> {
  if (!isSupabaseConfigured()) {
    return extractPublicGatewayConfig(PREVIEW_SETTINGS);
  }
  const db = createAdminClient() || (await createClient());
  if (!db) {
    return extractPublicGatewayConfig(PREVIEW_SETTINGS);
  }
  const { data } = await db
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  return extractPublicGatewayConfig(
    (data as SiteSettings | null) || PREVIEW_SETTINGS
  );
}

export function buildGatewaySecretStatus(
  secrets: GatewaySecretsRow | null
): GatewaySecretStatus {
  const dbToken = secrets?.mp_access_token?.trim() || "";
  const envToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || "";
  const activeToken = dbToken || envToken;

  return {
    hasAccessToken: Boolean(activeToken),
    accessTokenLast4: activeToken.length >= 4 ? activeToken.slice(-4) : null,
    hasRefreshToken: Boolean(secrets?.mp_refresh_token?.trim()),
    hasClientSecret: Boolean(
      secrets?.mp_client_secret?.trim() ||
        process.env.MERCADOPAGO_CLIENT_SECRET?.trim()
    ),
    hasWebhookSecret: Boolean(
      secrets?.mp_webhook_secret?.trim() ||
        process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim()
    ),
    envAccessTokenActive: Boolean(envToken),
    envClientIdActive: Boolean(process.env.MERCADOPAGO_CLIENT_ID?.trim()),
    envClientSecretActive: Boolean(process.env.MERCADOPAGO_CLIENT_SECRET?.trim()),
    envWebhookSecretActive: Boolean(process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim()),
    envPublicKeyActive: Boolean(
      process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY?.trim()
    ),
    serviceRoleActive: isSupabaseAdminConfigured(),
  };
}

export interface ServerMercadoPagoRuntime {
  config: GatewayPublicConfig;
  settings: SiteSettings;
  accessToken: string | null;
  refreshToken: string | null;
  clientId: string | null;
  clientSecret: string | null;
  webhookSecret: string | null;
  userId: string | null;
  tokenExpiresAt: string | null;
}

async function tryRefreshOAuthToken(params: {
  db: SupabaseClient;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{
  accessToken: string;
  refreshToken: string | null;
  publicKey: string | null;
  expiresAtIso: string | null;
} | null> {
  try {
    const res = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: params.clientId,
        client_secret: params.clientSecret,
        grant_type: "refresh_token",
        refresh_token: params.refreshToken,
      }),
      cache: "no-store",
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      public_key?: string;
      expires_in?: number;
    };

    if (!data.access_token) return null;

    const expiresAtIso = data.expires_in
      ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
      : null;

    await params.db
      .from("gateway_secrets")
      .upsert({
        id: 1,
        mp_access_token: data.access_token,
        mp_refresh_token: data.refresh_token || params.refreshToken,
      })
      .select()
      .maybeSingle();

    await params.db
      .from("site_settings")
      .update({
        ...(data.public_key ? { mp_public_key: data.public_key } : {}),
        ...(expiresAtIso ? { mp_token_expires_at: expiresAtIso } : {}),
      })
      .eq("id", 1);

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || params.refreshToken,
      publicKey: data.public_key || null,
      expiresAtIso,
    };
  } catch {
    return null;
  }
}

export async function getServerMercadoPagoRuntime(options?: {
  db?: SupabaseClient | null;
}): Promise<ServerMercadoPagoRuntime> {
  let settings: SiteSettings = PREVIEW_SETTINGS;
  let secrets: GatewaySecretsRow | null = null;
  const db =
    options?.db ||
    createAdminClient() ||
    (isSupabaseConfigured() ? await createClient() : null);

  if (db) {
    const [{ data: settingsRow }, { data: secretRow }] = await Promise.all([
      db.from("site_settings").select("*").eq("id", 1).maybeSingle(),
      db
        .from("gateway_secrets")
        .select(
          "mp_access_token, mp_refresh_token, mp_client_secret, mp_webhook_secret"
        )
        .eq("id", 1)
        .maybeSingle()
        .then(
          (r) => r,
          () => ({ data: null })
        ),
    ]);
    if (settingsRow) {
      settings = sanitizeSettingsWithGatewayDefaults(settingsRow as SiteSettings);
    }
    if (secretRow) {
      secrets = secretRow as GatewaySecretsRow;
    }
  }

  let accessToken =
    secrets?.mp_access_token?.trim() ||
    process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() ||
    null;
  let refreshToken = secrets?.mp_refresh_token?.trim() || null;
  const clientId =
    settings.mp_client_id?.trim() ||
    process.env.MERCADOPAGO_CLIENT_ID?.trim() ||
    null;
  const clientSecret =
    secrets?.mp_client_secret?.trim() ||
    process.env.MERCADOPAGO_CLIENT_SECRET?.trim() ||
    null;
  const webhookSecret =
    secrets?.mp_webhook_secret?.trim() ||
    process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim() ||
    null;

  // Auto-renova token OAuth se estiver próximo de expirar (7 dias)
  if (
    db &&
    secrets?.mp_access_token &&
    refreshToken &&
    clientId &&
    clientSecret &&
    settings.mp_token_expires_at
  ) {
    const expMs = new Date(settings.mp_token_expires_at).getTime();
    const sevenDaysMs = 7 * 86400000;
    if (Number.isFinite(expMs) && expMs - Date.now() < sevenDaysMs) {
      const refreshed = await tryRefreshOAuthToken({
        db,
        clientId,
        clientSecret,
        refreshToken,
      });
      if (refreshed) {
        accessToken = refreshed.accessToken;
        refreshToken = refreshed.refreshToken;
        if (refreshed.publicKey) settings.mp_public_key = refreshed.publicKey;
        if (refreshed.expiresAtIso) {
          settings.mp_token_expires_at = refreshed.expiresAtIso;
        }
      }
    }
  }

  const config = extractPublicGatewayConfig(settings);

  return {
    config,
    settings,
    accessToken,
    refreshToken,
    clientId,
    clientSecret,
    webhookSecret,
    userId: settings.mp_user_id || null,
    tokenExpiresAt: settings.mp_token_expires_at || null,
  };
}
