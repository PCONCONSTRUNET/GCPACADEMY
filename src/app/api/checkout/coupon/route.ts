import { NextResponse } from "next/server";
import { evaluateCouponForCheckout } from "@/lib/coupon-utils";
import { isSupabaseConfigured } from "@/lib/env";
import { formatBRL } from "@/lib/format";
import { PREVIEW_COUPONS } from "@/lib/mock-data";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Coupon } from "@/types/database";

export async function POST(request: Request) {
  try {
    const { code, amountCents, itemType, planId } = (await request.json()) as {
      code?: string;
      amountCents?: number;
      itemType?: "plan" | "course";
      planId?: string | null;
    };

    const normalized = (code || "").trim().toUpperCase();
    if (!normalized || !amountCents || amountCents <= 0) {
      return NextResponse.json({ valid: false, message: "Cupom inválido." }, { status: 400 });
    }

    let coupon: Coupon | null =
      PREVIEW_COUPONS.find((c) => c.code === normalized && c.is_active) || null;

    if (isSupabaseConfigured()) {
      const admin = createAdminClient();
      if (admin) {
        const { data } = await admin
          .from("coupons")
          .select("*")
          .eq("code", normalized)
          .eq("is_active", true)
          .maybeSingle();
        coupon = (data as Coupon | null) || null;
      } else {
        const supabase = await createClient();
        if (supabase) {
          const { data } = await supabase.rpc("validate_coupon", {
            p_code: normalized,
          });
          const row = Array.isArray(data) ? data[0] : data;
          coupon = (row as Coupon | null) || null;
        }
      }
    }

    if (!coupon) {
      return NextResponse.json({
        valid: false,
        message: "Cupom não encontrado ou inativo.",
      });
    }

    const result = evaluateCouponForCheckout({
      coupon,
      baseAmountCents: amountCents,
      itemType,
      planId,
    });

    if (!result.valid) {
      return NextResponse.json({
        valid: false,
        message: result.errorMessage || "Cupom não aplicável a este item.",
      });
    }

    const discountCents = result.discountCents;

    return NextResponse.json({
      valid: true,
      code: coupon.code,
      discountCents,
      finalAmountCents: Math.max(100, amountCents - discountCents),
      message: coupon.discount_percent
        ? `Cupom ${coupon.code} aplicado (-${coupon.discount_percent}%).`
        : `Cupom ${coupon.code} aplicado (-${formatBRL(discountCents)}).`,
    });
  } catch {
    return NextResponse.json({ valid: false, message: "Erro ao validar cupom." }, { status: 500 });
  }
}
