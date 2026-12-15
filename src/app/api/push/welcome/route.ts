import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { sendPushToAudience } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      role?: "admin" | "member";
      subscriptionId?: string | null;
    };

    const role = body.role === "admin" ? "admin" : "member";
    let userId: string | null = null;

    if (isSupabaseConfigured()) {
      const supabase = await createClient(role === "admin" ? "admin" : "member");
      const {
        data: { user },
      } = (await supabase?.auth.getUser()) || { data: { user: null } };
      if (!user) {
        return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
      }
      userId = user.id;
    }

    const result = await sendPushToAudience({
      audience: role,
      targetUserId: userId,
      subscriptionId: body.subscriptionId || null,
      title:
        role === "admin"
          ? "Alertas do Admin ativados!"
          : "Notificações ativadas!",
      body:
        role === "admin"
          ? "Tudo certo! Você receberá alertas de vendas, Pix e reembolsos por aqui."
          : "Tudo certo! Você será avisado sobre novas aulas e comunicados da GCP ACADEMY.",
      url: role === "admin" ? "/nadmin" : "/membros",
    });

    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Erro ao enviar push de teste." }, { status: 500 });
  }
}
