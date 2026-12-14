export function getCloudflareConfig() {
  return {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || "",
    apiToken: process.env.CLOUDFLARE_API_TOKEN?.trim() || "",
    kvNamespaceId: process.env.CLOUDFLARE_KV_NAMESPACE_ID?.trim() || "",
    d1DatabaseId: process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || "",
    turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "",
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY?.trim() || "",
    r2Bucket: process.env.CLOUDFLARE_R2_BUCKET?.trim() || "",
    r2PublicUrl: process.env.CLOUDFLARE_R2_PUBLIC_URL?.trim().replace(/\/+$/, "") || "",
    r2AccessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID?.trim() || "",
    r2SecretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY?.trim() || "",
  };
}

export function isCloudflareKvConfigured(): boolean {
  const { accountId, apiToken, kvNamespaceId } = getCloudflareConfig();
  return Boolean(accountId && apiToken && kvNamespaceId);
}

export function isCloudflareD1Configured(): boolean {
  const { accountId, apiToken, d1DatabaseId } = getCloudflareConfig();
  return Boolean(accountId && apiToken && d1DatabaseId);
}

export function isCloudflareR2Configured(): boolean {
  const { accountId, r2Bucket, r2PublicUrl, r2AccessKeyId, r2SecretAccessKey } =
    getCloudflareConfig();
  return Boolean(accountId && r2Bucket && r2PublicUrl && r2AccessKeyId && r2SecretAccessKey);
}

export function isTurnstileConfigured(): boolean {
  const { turnstileSiteKey, turnstileSecretKey } = getCloudflareConfig();
  return Boolean(turnstileSiteKey && turnstileSecretKey);
}
