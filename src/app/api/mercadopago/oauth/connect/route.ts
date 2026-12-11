import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAppUrl, isSupabaseConfigured } from "@/lib/env";
import { getServerMercadoPagoRuntime } from "@/lib/gateway-config";
import { buildMercadoPagoOAuthAuthorizeUrl } from "@/lib/mercadopago";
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

function resolveOAuthRedirectUri(request: Request): string {
  const explicit = process.env.MERCADOPAGO_OAUTH_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  const appUrl = getAppUrl();
  if (appUrl.startsWith("https://")) {
    return `${appUrl}/api/mercadopago/oauth/callback`;
  }
  return `${resolveRequestOrigin(request)}/api/mercadopago/oauth/callback`;
}

export async function GET(request: Request) {
  const origin = resolveRequestOrigin(request);

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(
      new URL("/nadmin?tab=gateway&mp_error=preview_mode", origin)
    );
  }

  const supabase = await createClient("admin");
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) || { data: { user: null } };

  if (!supabase || !user) {
    return NextResponse.redirect(new URL("/nadmin/login?next=/nadmin", origin));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    return NextResponse.redirect(new URL("/nadmin/login?next=/nadmin", origin));
  }

  const db = createAdminClient() || supabase;
  const runtime = await getServerMercadoPagoRuntime({ db });

  if (!runtime.clientId || !runtime.clientSecret) {
    return NextResponse.redirect(
      new URL("/nadmin?tab=gateway&mp_error=missing_app_credentials", origin)
    );
  }

  const redirectUri = resolveOAuthRedirectUri(request);
  const nonce = crypto.randomBytes(24).toString("hex");
  const authUrl = buildMercadoPagoOAuthAuthorizeUrl({
    clientId: runtime.clientId,
    redirectUri,
    state: nonce,
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(
    "mp_oauth_ctx",
    JSON.stringify({ state: nonce, redirectUri }),
    {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: redirectUri.startsWith("https://"),
      maxAge: 600,
    }
  );
  return response;
}
