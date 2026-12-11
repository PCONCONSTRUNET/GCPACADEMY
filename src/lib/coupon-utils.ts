import type { Coupon } from "@/types/database";

export interface CouponCheckInput {
  coupon: Coupon;
  baseAmountCents: number;
  itemType?: "plan" | "course";
  planId?: string | null;
}

export interface CouponCheckResult {
  valid: boolean;
  discountCents: number;
  errorMessage?: string;
}

/**
 * Valida regras de expiração, limite de uso e escopo por plano de um cupom.
 * Quando `applicable_plan_ids` é null ou vazio, o cupom é válido no site inteiro.
 */
export function evaluateCouponForCheckout({
  coupon,
  baseAmountCents,
  itemType,
  planId,
}: CouponCheckInput): CouponCheckResult {
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
    return { valid: false, discountCents: 0, errorMessage: "Este cupom já expirou." };
  }

  if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
    return {
      valid: false,
      discountCents: 0,
      errorMessage: "Limite de usos do cupom atingido.",
    };
  }

  const scopedPlanIds = Array.isArray(coupon.applicable_plan_ids)
    ? coupon.applicable_plan_ids.filter(Boolean)
    : [];

  if (scopedPlanIds.length > 0) {
    if (itemType !== "plan" || !planId || !scopedPlanIds.includes(planId)) {
      return {
        valid: false,
        discountCents: 0,
        errorMessage: "Este cupom é exclusivo para planos específicos selecionados.",
      };
    }
  }

  let discountCents = 0;
  if (coupon.discount_percent) {
    discountCents = Math.round((baseAmountCents * coupon.discount_percent) / 100);
  } else if (coupon.discount_cents) {
    discountCents = Math.min(baseAmountCents - 100, coupon.discount_cents);
  }

  discountCents = Math.max(0, discountCents);

  return {
    valid: true,
    discountCents,
  };
}
