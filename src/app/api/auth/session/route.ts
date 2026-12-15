import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_AUTH_COOKIE,
  isAllowedAdminEmail,
  PERSISTENT_COOKIE_BASE_OPTIONS,
  PERSISTENT_COOKIE_MAX_AGE,
} from "@/lib/supabase/constants";

function createRouteCookieClient(
  request: NextRequest,
  scope: "member" | "admin",
  pendingCookies: { name: string; value: string; options: CookieOptions }[]
) {
  const isHttps = request.nextUrl.protocol === "https:";
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions:
        scope === "admin"
          ? { ...PERSISTENT_COOKIE_BASE_OPTIONS, name: ADMIN_AUTH_COOKIE }
          : { ...PERSISTENT_COOKIE_BASE_OPTIONS },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options?: CookieOptions }[]
        ) {
          cookiesToSet.forEach(({ name, value, options }) => {
            const isDeleting = options?.maxAge === 0;
            pendingCookies.push({
              name,
              value,
              options: {
                ...PERSISTENT_COOKIE_BASE_OPTIONS,
                ...options,
                path: options?.path ?? "/",
                sameSite: options?.sameSite ?? "lax",
                httpOnly: options?.httpOnly ?? false,
                secure: isHttps,
                maxAge: isDeleting ? 0 : PERSISTENT_COOKIE_MAX_AGE,
              },
            });
          });
        },
      },
    }
  );
}

function applyCookies(
  response: NextResponse,
  pendingCookies: { name: string; value: string; options: CookieOptions }[]
) {
  pendingCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });
  return response;
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, preview: true });
  }

  let body: {
    scope?: string;
    access_token?: string;
    refresh_token?: string;
  } = {};

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }

  const scope = body.scope === "admin" ? "admin" : "member";
  const accessToken = String(body.access_token || "").trim();
  const refreshToken = String(body.refresh_token || "").trim();

  if (!accessToken || !refreshToken) {
    return NextResponse.json(
      { error: "Tokens de sessão ausentes." },
      { status: 400 }
    );
  }

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] =
    [];
  const supabase = createRouteCookieClient(request, scope, pendingCookies);

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error || !data.session || !data.user) {
    return applyCookies(
      NextResponse.json(
        { ok: false, error: error?.message || "Sessão inválida." },
        { status: 401 }
      ),
      pendingCookies
    );
  }

  if (scope === "admin") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, status")
      .eq("id", data.user.id)
      .single();

    if (
      !isAllowedAdminEmail(data.user.email) ||
      !profile ||
      profile.role !== "admin" ||
      profile.status !== "active"
    ) {
      await supabase.auth.signOut({ scope: "local" });
      return applyCookies(
        NextResponse.json(
          { ok: false, error: "Conta sem permissão administrativa." },
          { status: 403 }
        ),
        pendingCookies
      );
    }
  }

  await logAuditEvent({
    category: "auth",
    action: scope === "admin" ? "auth.admin_login" : "auth.login_success",
    actorId: data.user.id,
    actorEmail: data.user.email,
    actorRole: scope,
    request,
    details: { scope },
  });

  return applyCookies(
    NextResponse.json({
      ok: true,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user_id: data.user.id,
      },
    }),
    pendingCookies
  );
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, preview: true });
  }

  const scopeParam = request.nextUrl.searchParams.get("scope");
  const scope = scopeParam === "admin" ? "admin" : "member";

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] =
    [];
  const supabase = createRouteCookieClient(request, scope, pendingCookies);

  await supabase.auth.signOut({ scope: "local" });

  return applyCookies(NextResponse.json({ ok: true }), pendingCookies);
}
