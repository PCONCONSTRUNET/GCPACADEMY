import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { deletePushSubscriptionD1, upsertPushSubscriptionD1 } from "@/lib/cloudflare/d1";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };

    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
      return NextResponse.json({ error: "Dados de push inválidos." }, { status: 400 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: true, preview: true });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = (await supabase?.auth.getUser()) || { data: { user: null } };

    if (!supabase || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const userAgent = request.headers.get("user-agent") || null;
    const savedD1 = await upsertPushSubscriptionD1({
      userId: user.id,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent,
    });

    if (!savedD1) {
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user.id,
          endpoint: body.endpoint,
          p256dh: body.keys.p256dh,
          auth: body.keys.auth,
          user_agent: userAgent,
        },
        { onConflict: "endpoint" }
      );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    await logAuditEvent({
      category: "member",
      action: "member.push_subscribe",
      actorId: user.id,
      actorEmail: user.email,
      actorRole: "member",
      entityType: "push_subscription",
      request,
      details: { storage: savedD1 ? "d1" : "supabase" },
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erro ao ativar notificações push." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { endpoint } = (await request.json()) as { endpoint?: string };
    if (!endpoint) return NextResponse.json({ ok: true });
    if (!isSupabaseConfigured()) return NextResponse.json({ ok: true });

    const supabase = await createClient();
    const {
      data: { user },
    } = (await supabase?.auth.getUser()) || { data: { user: null } };
    if (!supabase || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const deletedD1 = await deletePushSubscriptionD1(user.id, endpoint);
    if (!deletedD1) {
      await supabase
        .from("push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .eq("endpoint", endpoint);
    }

    await logAuditEvent({
      category: "member",
      action: "member.push_unsubscribe",
      actorId: user.id,
      actorEmail: user.email,
      actorRole: "member",
      entityType: "push_subscription",
      request,
      details: { storage: deletedD1 ? "d1" : "supabase" },
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erro ao remover inscrição push." }, { status: 500 });
  }
}
