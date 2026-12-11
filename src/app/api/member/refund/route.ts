import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getElapsedDaysSince } from "@/lib/format";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const { paymentId, reason } = (await request.json()) as {
      paymentId?: string;
      reason?: string;
    };

    if (!paymentId || !reason?.trim() || reason.trim().length < 5) {
      return NextResponse.json(
        { error: "Descreva o motivo/observação da solicitação de reembolso." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        ok: true,
        preview: true,
        request: {
          id: `ref-${Date.now()}`,
          payment_id: paymentId,
          reason: reason.trim(),
          status: "pending",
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

    const db = createAdminClient() || supabase;

    const { data: payment } = await db
      .from("payments")
      .select("*")
      .eq("id", paymentId)
      .eq("user_id", user.id)
      .single();

    if (!payment) {
      return NextResponse.json({ error: "Pagamento não encontrado." }, { status: 404 });
    }

    if (payment.status !== "approved") {
      return NextResponse.json(
        { error: "Apenas pagamentos aprovados podem solicitar reembolso." },
        { status: 400 }
      );
    }

    const purchaseDate = payment.paid_at || payment.created_at;
    const elapsedDays = getElapsedDaysSince(purchaseDate);

    if (elapsedDays > 7) {
      return NextResponse.json(
        {
          error: `Prazo legal de 7 dias expirado (compra realizada há ${elapsedDays} dias). Não há mais direito a reembolso.`,
        },
        { status: 400 }
      );
    }

    const { data: existing } = await db
      .from("refund_requests")
      .select("id")
      .eq("payment_id", paymentId)
      .eq("user_id", user.id)
      .in("status", ["pending", "approved"])
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: "Já existe uma solicitação de reembolso registrada para esta compra." },
        { status: 400 }
      );
    }

    const { data: inserted, error } = await supabase
      .from("refund_requests")
      .insert({
        user_id: user.id,
        payment_id: payment.id,
        customer_name: payment.customer_name,
        customer_email: payment.customer_email,
        amount_cents: payment.amount_cents,
        purchase_date: purchaseDate,
        days_since_purchase: elapsedDays,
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
      { error: "Erro ao registrar solicitação de reembolso." },
      { status: 500 }
    );
  }
}
