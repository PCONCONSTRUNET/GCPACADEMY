import { NextResponse } from "next/server";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { computePaymentExpiresAt } from "@/lib/payment-reasons";
import { reconcileSinglePayment } from "@/lib/payment-reconciliation";
import { createAdminClient } from "@/lib/supabase/server";
import type { Payment } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderId = searchParams.get("order");

  if (!orderId) {
    return NextResponse.json({ error: "Pedido não informado." }, { status: 400 });
  }

  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ status: "pending", sandbox: true });
  }

  const admin = createAdminClient()!;
  const { data } = await admin
    .from("payments")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (!data) {
    return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  }

  const currentPayment = data as Payment;
  const reconciled =
    currentPayment.status === "pending"
      ? await reconcileSinglePayment(admin, currentPayment, {
          forceGatewayCheck: true,
        })
      : currentPayment;

  return NextResponse.json({
    id: reconciled.id,
    status: reconciled.status,
    amount_cents: reconciled.amount_cents,
    method: reconciled.method,
    paid_at: reconciled.paid_at,
    expires_at: computePaymentExpiresAt(
      reconciled.created_at,
      reconciled.expires_at
    ),
    cancelled_at: reconciled.cancelled_at || null,
    cancellation_reason: reconciled.cancellation_reason || null,
    gateway_status: reconciled.gateway_status || null,
    gateway_status_detail: reconciled.gateway_status_detail || null,
  });
}
