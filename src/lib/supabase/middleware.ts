import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_AUTH_COOKIE,
  isAllowedAdminEmail,
  PERSISTENT_COOKIE_BASE_OPTIONS,
  PERSISTENT_COOKIE_MAX_AGE,
} from "@/lib/supabase/constants";

function withPersistentOptions(options?: CookieOptions): CookieOptions {
  const isDeleting = options?.maxAge === 0;
  return {
    ...PERSISTENT_COOKIE_BASE_OPTIONS,
    ...options,
    path: options?.path ?? "/",
    sameSite: options?.sameSite ?? "lax",
    httpOnly: options?.httpOnly ?? false,
    maxAge: isDeleting ? 0 : PERSISTENT_COOKIE_MAX_AGE,
  };
}

function getSafeMemberNext(nextParam: string | null): string {
  if (
    nextParam &&
    nextParam.startsWith("/") &&
    !nextParam.startsWith("//") &&
    !nextParam.startsWith("/nadmin") &&
    !nextParam.startsWith("/admin")
  ) {
    return nextParam;
  }
  return "/membros";
}

function getSafeAdminNext(nextParam: string | null): string {
  if (
    nextParam &&
    nextParam.startsWith("/nadmin") &&
    !nextParam.startsWith("/nadmin/login")
  ) {
    return nextParam;
  }
  return "/nadmin";
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const pathname = request.nextUrl.pathname;
  const nextParam = request.nextUrl.searchParams.get("next");
  const isAdminRoute = pathname.startsWith("/nadmin");

  if (!isSupabaseConfigured()) {
    const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
    if (isProd) {
      if (
        isAdminRoute &&
        pathname !== "/nadmin/login" &&
        pathname !== "/nadmin/manifest.webmanifest"
      ) {
        const adminLoginUrl = new URL("/nadmin/login", request.url);
        adminLoginUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(adminLoginUrl);
      }
      if (
        pathname.startsWith("/membros") &&
        pathname !== "/membros/login" &&
        pathname !== "/membros/manifest.webmanifest"
      ) {
        const memberLoginUrl = new URL("/membros/login", request.url);
        memberLoginUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(memberLoginUrl);
      }
    }
    return response;
  }

  // Sessão completamente isolada entre Admin (/nadmin*) e Área do Aluno (/membros*)
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: isAdminRoute
        ? { ...PERSISTENT_COOKIE_BASE_OPTIONS, name: ADMIN_AUTH_COOKIE }
        : { ...PERSISTENT_COOKIE_BASE_OPTIONS },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options?: CookieOptions }[]
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, withPersistentOptions(options))
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 1. Login exclusivo do Admin (/nadmin/login): só enxerga a sessão gcp-admin-auth
  if (pathname === "/nadmin/login") {
    if (user && isAllowedAdminEmail(user.email)) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, status")
        .eq("id", user.id)
        .single();

      if (profile?.role === "admin" && profile?.status === "active") {
        return NextResponse.redirect(
          new URL(getSafeAdminNext(nextParam), request.url)
        );
      }
    }
    return response;
  }

  // 2. Rotas protegidas do Painel Admin (/nadmin*): isoladas no cookie gcp-admin-auth
  if (isAdminRoute) {
    if (!user || !isAllowedAdminEmail(user.email)) {
      const adminLoginUrl = new URL("/nadmin/login", request.url);
      adminLoginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(adminLoginUrl);
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, status")
      .eq("id", user.id)
      .single();

    if (!profile || profile.role !== "admin" || profile.status !== "active") {
      const adminLoginUrl = new URL("/nadmin/login", request.url);
      adminLoginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(adminLoginUrl);
    }

    return response;
  }

  // 3. Login da Área de Membros (/membros/login) ou rota genérica /login
  if (pathname === "/membros/login" || pathname === "/login") {
    if (user && !(pathname === "/login" && nextParam?.startsWith("/nadmin"))) {
      return NextResponse.redirect(
        new URL(getSafeMemberNext(nextParam), request.url)
      );
    }

    if (pathname === "/login" && nextParam?.startsWith("/nadmin")) {
      const adminClient = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookieOptions: {
            ...PERSISTENT_COOKIE_BASE_OPTIONS,
            name: ADMIN_AUTH_COOKIE,
          },
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll() {},
          },
        }
      );
      const {
        data: { user: adminUser },
      } = await adminClient.auth.getUser();
      if (adminUser) {
        const { data: adminProfile } = await adminClient
          .from("profiles")
          .select("role, status")
          .eq("id", adminUser.id)
          .single();
        if (adminProfile?.role === "admin" && adminProfile?.status === "active") {
          return NextResponse.redirect(
            new URL(getSafeAdminNext(nextParam), request.url)
          );
        }
      }
    }
    return response;
  }

  // 4. Rotas protegidas da Área do Aluno (/membros*)
  if (pathname.startsWith("/membros") && !user) {
    const loginUrl = new URL("/membros/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}
