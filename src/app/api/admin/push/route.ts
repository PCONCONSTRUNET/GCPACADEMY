import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { listAllPushSubscriptionsD1 } from "@/lib/cloudflare/d1";
import {
  getPushTemplates,
  savePushTemplates,
  type PushAudience,
  type PushTemplate,
} from "@/lib/cloudflare/push-templates";
import { isSupabaseConfigured } from "@/lib/env";
import { sendPushToAudience } from "@/lib/notifications";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import { createAdminClient, createClient } from "@/lib/supabase/server";

async function requireAdmin() {
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      throw new Error("UNAUTHORIZED");
    }
    return { preview: true, admin: null, user: null };
  }

  const supabase = await createClient("admin");
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) || { data: { user: null } };

  if (!supabase || !user || !isAllowedAdminEmail(user.email)) {
    throw new Error("UNAUTHORIZED");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    throw new Error("FORBIDDEN");
  }

  return { preview: false, admin: createAdminClient() || supabase, user };
}

export async function GET() {
  try {
    await requireAdmin();
    const osAppId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID?.trim() || "";
    const osApiKey = process.env.ONESIGNAL_REST_API_KEY?.trim() || "";
    const oneSignalConfigured = Boolean(osAppId && osApiKey);

    const [templates, d1Subs, osPlayers] = await Promise.all([
      getPushTemplates(),
      listAllPushSubscriptionsD1(),
      oneSignalConfigured
        ? fetch(`https://api.onesignal.com/apps/${osAppId}`, {
            headers: { Authorization: `Key ${osApiKey}` },
            cache: "no-store",
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { messageable_players?: number } | null) =>
              Number(d?.messageable_players || 0)
            )
            .catch(() => 0)
        : Promise.resolve(0),
    ]);

    return NextResponse.json({
      ok: true,
      templates,
      subscribersCount: Math.max(d1Subs?.length ?? 0, osPlayers),
      oneSignalConfigured,
      vapidConfigured: Boolean(
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireAdmin();
    const body = (await request.json()) as {
      action: "save_templates" | "send_broadcast";
      templates?: PushTemplate[];
      audience?: PushAudience;
      title?: string;
      body?: string;
      url?: string;
    };

    if (body.action === "save_templates" && Array.isArray(body.templates)) {
      const saved = await savePushTemplates(body.templates);
      await logAuditEvent({
        category: "admin",
        action: "admin.save_push_templates",
        actorId: user?.id || "preview-admin",
        actorEmail: user?.email || "preview@admin",
        actorRole: "admin",
        request,
        details: { count: body.templates.length, saved },
      });
      return NextResponse.json({ ok: true, saved });
    }

    if (body.action === "send_broadcast") {
      const title = (body.title || "").trim();
      const message = (body.body || "").trim();
      if (!title || !message) {
        return NextResponse.json(
          { error: "Informe título e mensagem para enviar o push." },
          { status: 400 }
        );
      }

      const audience: PushAudience =
        body.audience === "admin" || body.audience === "member" ? body.audience : "all";
      const result = await sendPushToAudience({
        audience,
        title,
        body: message,
        url: body.url || (audience === "admin" ? "/nadmin" : "/membros"),
      });

      await logAuditEvent({
        category: "admin",
        action: "admin.send_push_broadcast",
        actorId: user?.id || "preview-admin",
        actorEmail: user?.email || "preview@admin",
        actorRole: "admin",
        request,
        details: { audience, title, sent: result.sent, total: result.total },
      });

      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    return NextResponse.json({ error: "Erro ao processar push." }, { status: 500 });
  }
}
