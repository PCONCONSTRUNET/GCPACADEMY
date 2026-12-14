import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { extractClientIp, verifyTurnstileToken } from "@/lib/cloudflare/turnstile";

export async function POST(request: Request) {
  try {
    const { token } = (await request.json()) as { token?: string };
    const result = await verifyTurnstileToken(token, extractClientIp(request));

    await logAuditEvent({
      category: "security",
      action: result.ok ? "auth.turnstile_passed" : "auth.turnstile_failed",
      actorRole: "guest",
      request,
      details: { ok: result.ok, skipped: Boolean(result.skipped), errorCodes: result.errorCodes },
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "Confirme a verificação de segurança (Cloudflare Turnstile) para continuar.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, skipped: Boolean(result.skipped) });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Erro ao validar verificação de segurança." },
      { status: 500 }
    );
  }
}
