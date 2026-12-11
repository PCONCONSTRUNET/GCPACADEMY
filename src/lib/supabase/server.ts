import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_AUTH_COOKIE,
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

export async function createClient(scope: "member" | "admin" = "member") {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const cookieStore = await cookies();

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
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options?: CookieOptions }[]
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, withPersistentOptions(options))
            );
          } catch {
            // Ignored when called from a Server Component
          }
        },
      },
    }
  );
}

export function createAdminClient() {
  if (!isSupabaseAdminConfigured()) {
    return null;
  }

  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
