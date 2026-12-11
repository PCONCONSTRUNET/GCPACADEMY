import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAppUrl, isSupabaseConfigured } from "@/lib/env";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import {
  exchangeMercadoPagoOAuthCode,
  fetchMercadoPagoUserProfile,
} from "@/lib/mercadopago";
import { createAdminClient, createClient } from "@/lib/supabase/server";

function resolveRequestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost) {
    const proto = forwardedProto || "https";
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}

export async function GET(request: Request) {
  const origin = resolveRequestOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() || "";
  const state = url.searchParams.get("state")?.trim() || "";
  const oauthError = url.searchParams.get("error")?.trim() || "";

  const clearCookieRedirect = (targetPath: string) => {
    const res = NextResponse.redirect(new URL(targetPath, origin));
    res.cookies.delete("mp_oauth_ctx");
    return res;
  };

  if (oauthError || !code) {
    return clearCookieRedirect(
      `/nadmin?tab=gateway&mp_error=${encodeURIComponent(oauthError || "oauth_denied")}`
    );
  }

  if (!isSupabaseConfigured()) {
    return clearCookieRedirect("/nadmin?tab=gateway&mp_error=preview_mode");
  }

  const supabase = await createClient("admin");
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) || { data: { user: null } };

  if (!supabase || !user) {
    return clearCookieRedirect("/nadmin/login?next=/nadmin");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    return clearCookieRedirect("/nadmin/login?next=/nadmin");
  }

  const cookieStore = await cookies();
  const rawCtx = cookieStore.get("mp_oauth_ctx")?.value;
  let parsedCtx: { state?: string; redirectUri?: string } = {};
  if (rawCtx) {
    try {
      parsedCtx = JSON.parse(rawCtx) as { state?: string; redirectUri?: string };
    } catch {
      parsedCtx = {};
    }
  }

  if (!parsedCtx.state || !state || parsedCtx.state !== state) {
    return clearCookieRedirect("/nadmin?tab=gateway&mp_error=invalid_state");
  }

  const db = createAdminClient() || supabase;
  const runtime = await getServerMercadoPagoRuntime({ db });

  if (!runtime.clientId || !runtime.clientSecret) {
    return clearCookieRedirect(
      "/nadmin?tab=gateway&mp_error=missing_app_credentials"
    );
  }

  const redirectUri =
    parsedCtx.redirectUri ||
    process.env.MERCADOPAGO_OAUTH_REDIRECT_URI?.trim() ||
    `${
      getAppUrl().startsWith("https://") ? getAppUrl() : origin
    }/api/mercadopago/oauth/callback`;

  try {
    const tokenData = await exchangeMercadoPagoOAuthCode({
      clientId: runtime.clientId,
      clientSecret: runtime.clientSecret,
      code,
      redirectUri,
    });

    const seller = await fetchMercadoPagoUserProfile(
      tokenData.access_token
    ).catch(() => null);

    const expiresAtIso = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
      : null;

    const { error: secretErr } = await db.from("gateway_secrets").upsert({
      id: 1,
      mp_access_token: tokenData.access_token,
      mp_refresh_token: tokenData.refresh_token || null,
    });

    if (secretErr) {
      return clearCookieRedirect(
        `/nadmin?tab=gateway&mp_error=${encodeURIComponent(secretErr.message)}`
      );
    }

    const accountDisplayName = seller
      ? [seller.firstName, seller.lastName].filter(Boolean).join(" ").trim() ||
        seller.nickname
      : null;

    const { error: settingsErr } = await db
      .from("site_settings")
      .update({
        mp_enabled: true,
        mp_api_active: true,
        ...(tokenData.public_key ? { mp_public_key: tokenData.public_key } : {}),
        mp_user_id: seller?.id || (tokenData.user_id ? String(tokenData.user_id) : null),
        mp_account_name: accountDisplayName,
        mp_account_email: seller?.email || null,
        mp_connected_at: new Date().toISOString(),
        ...(expiresAtIso ? { mp_token_expires_at: expiresAtIso } : {}),
      })
      .eq("id", 1);

    if (settingsErr) {
      return clearCookieRedirect(
        `/nadmin?tab=gateway&mp_error=${encodeURIComponent(settingsErr.message)}`
      );
    }

    return clearCookieRedirect("/nadmin?tab=gateway&mp_connected=1");
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "oauth_exchange_failed";
    return clearCookieRedirect(
      `/nadmin?tab=gateway&mp_error=${encodeURIComponent(msg)}`
    );
  }
}
