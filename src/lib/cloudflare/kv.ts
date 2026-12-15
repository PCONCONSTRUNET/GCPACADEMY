import { getCloudflareConfig, isCloudflareKvConfigured } from "@/lib/cloudflare/config";

export const KV_KEYS = {
  SITE_SETTINGS: "catalog:site_settings",
  ACTIVE_PLANS: "catalog:active_plans",
  ACTIVE_SOCIAL_LINKS: "catalog:active_social_links",
  PUBLISHED_COURSES: "catalog:published_courses",
  PRESENTATION_VIDEO: "config:presentation_video_url",
  PUSH_TEMPLATES: "config:push_templates",
} as const;

const DEFAULT_TTL_SECONDS = 300; // 5 minutos

function kvValueUrl(key: string): string {
  const { accountId, kvNamespaceId } = getCloudflareConfig();
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${kvNamespaceId}/values/${encodeURIComponent(
    key
  )}`;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  if (!isCloudflareKvConfigured()) return null;
  const { apiToken } = getCloudflareConfig();
  try {
    const res = await fetch(kvValueUrl(key), {
      method: "GET",
      headers: { Authorization: `Bearer ${apiToken}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function kvPut<T>(
  key: string,
  value: T,
  ttlSeconds?: number
): Promise<boolean> {
  if (!isCloudflareKvConfigured()) return false;
  const { apiToken } = getCloudflareConfig();
  try {
    const query =
      typeof ttlSeconds === "number"
        ? `?expiration_ttl=${Math.max(60, Math.floor(ttlSeconds))}`
        : "";
    const url = `${kvValueUrl(key)}${query}`;
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(value),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function kvDelete(key: string): Promise<boolean> {
  if (!isCloudflareKvConfigured()) return false;
  const { apiToken } = getCloudflareConfig();
  try {
    const res = await fetch(kvValueUrl(key), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Tenta ler do Cloudflare KV; em cache miss ou erro, busca no Supabase e popula o KV.
 */
export async function cachedWithKV<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<T> {
  if (isCloudflareKvConfigured()) {
    const cached = await kvGet<T>(key);
    if (cached !== null) {
      return cached;
    }
  }

  const fresh = await fetcher();

  if (isCloudflareKvConfigured()) {
    void kvPut(key, fresh, ttlSeconds);
  }

  return fresh;
}

export async function invalidateCatalogCache(
  keys: string[] = Object.values(KV_KEYS)
): Promise<void> {
  if (!isCloudflareKvConfigured()) return;
  await Promise.allSettled(keys.map((k) => kvDelete(k)));
}
