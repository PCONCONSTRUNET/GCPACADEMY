import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured } from "@/lib/env";
import {
  ADMIN_AUTH_COOKIE,
  PERSISTENT_COOKIE_BASE_OPTIONS,
} from "@/lib/supabase/constants";

type BrowserSupabaseClient = ReturnType<typeof createBrowserClient>;

let cachedAdminClient: BrowserSupabaseClient | null = null;

export function createClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        ...PERSISTENT_COOKIE_BASE_OPTIONS,
      },
    }
  );
}

export function createAdminBrowserClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  cachedAdminClient = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      isSingleton: false,
      cookieOptions: {
        ...PERSISTENT_COOKIE_BASE_OPTIONS,
        name: ADMIN_AUTH_COOKIE,
      },
    }
  );

  return cachedAdminClient;
}

export function createTempAuthBrowserClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      isSingleton: false,
      cookies: {
        getAll: () => [],
        setAll: () => {},
      },
    }
  );
}
