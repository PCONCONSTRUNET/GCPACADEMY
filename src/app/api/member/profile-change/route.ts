import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { ProfileChangeField } from "@/types/database";

const ALLOWED_FIELDS: ProfileChangeField[] = ["email", "full_name", "cpf", "other"];

export async function POST(request: Request) {
  try {
    const { fieldName, requestedValue, reason } = (await request.json()) as {
      fieldName?: ProfileChangeField;
      requestedValue?: string;
      reason?: string;
    };

    if (!fieldName || !ALLOWED_FIELDS.includes(fieldName)) {
      return NextResponse.json(
        { error: "Selecione o tipo de dado que deseja alterar." },
        { status: 400 }
      );
    }

    if (!requestedValue?.trim() || requestedValue.trim().length < 3) {
      return NextResponse.json(
        { error: "Informe o novo valor desejado." },
        { status: 400 }
      );
    }

    if (fieldName === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedValue.trim())) {
      return NextResponse.json(
        { error: "Informe um novo e-mail válido." },
        { status: 400 }
      );
    }

    if (!reason?.trim() || reason.trim().length < 5) {
      return NextResponse.json(
        { error: "Explique brevemente o motivo da solicitação (mín. 5 caracteres)." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        ok: true,
        preview: true,
        request: {
          id: `chg-${Date.now()}`,
          user_id: "preview",
          customer_name: "Aluno Teste",
          current_email: "teste@mentoriagcp.com.br",
          field_name: fieldName,
          requested_value: requestedValue.trim(),
          reason: reason.trim(),
          status: "pending",
          admin_notes: null,
          reviewed_at: null,
          created_at: new Date().toISOString(),
        },
      });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = (await supabase?.auth.getUser()) || { data: { user: null } };

    if (!supabase || !user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .single();

    const { data: inserted, error } = await supabase
      .from("profile_change_requests")
      .insert({
        user_id: user.id,
        customer_name: profile?.full_name || "",
        current_email: profile?.email || user.email || "",
        field_name: fieldName,
        requested_value:
          fieldName === "email"
            ? requestedValue.trim().toLowerCase()
            : requestedValue.trim(),
        reason: reason.trim(),
        status: "pending",
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, request: inserted });
  } catch {
    return NextResponse.json(
      { error: "Erro ao enviar solicitação ao administrador." },
      { status: 500 }
    );
  }
}
