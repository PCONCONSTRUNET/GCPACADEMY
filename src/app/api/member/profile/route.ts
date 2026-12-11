import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request) {
  try {
    const { phone } = (await request.json()) as {
      phone?: string;
    };

    const normalizedPhone = phone?.trim() || null;

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: true, preview: true, phone: normalizedPhone });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = (await supabase?.auth.getUser()) || { data: { user: null } };

    if (!supabase || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    // Por segurança, após cadastrado o aluno só pode atualizar diretamente o WhatsApp.
    const { error } = await supabase
      .from("profiles")
      .update({
        phone: normalizedPhone,
      })
      .eq("id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Sincroniza também nos pagamentos vinculados para que o Admin visualize o WhatsApp atualizado
    const admin = createAdminClient();
    if (admin) {
      await admin
        .from("payments")
        .update({ customer_phone: normalizedPhone })
        .eq("user_id", user.id);
    }

    return NextResponse.json({ ok: true, phone: normalizedPhone });
  } catch {
    return NextResponse.json({ error: "Erro ao atualizar WhatsApp." }, { status: 500 });
  }
}
