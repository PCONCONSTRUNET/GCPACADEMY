import { getCloudflareConfig, isTurnstileConfigured } from "@/lib/cloudflare/config";

interface TurnstileVerifyResponse {
  success: boolean;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string | null
): Promise<{ ok: boolean; skipped?: boolean; errorCodes?: string[] }> {
  if (!isTurnstileConfigured()) {
    return { ok: true, skipped: true };
  }

  const trimmed = (token || "").trim();
  if (!trimmed) {
    return { ok: false, errorCodes: ["missing-input-response"] };
  }

  const { turnstileSecretKey } = getCloudflareConfig();
  const body = new URLSearchParams();
  body.set("secret", turnstileSecretKey);
  body.set("response", trimmed);
  if (remoteIp) {
    body.set("remoteip", remoteIp);
  }

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) {
      return { ok: false, errorCodes: ["siteverify-http-error"] };
    }
    const data = (await res.json()) as TurnstileVerifyResponse;
    return {
      ok: Boolean(data.success),
      errorCodes: data["error-codes"],
    };
  } catch {
    return { ok: false, errorCodes: ["siteverify-network-error"] };
  }
}

export function extractClientIp(request: Request): string | null {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return null;
}
