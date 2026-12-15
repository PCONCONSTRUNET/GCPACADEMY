import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateCouponForCheckout } from "../src/lib/coupon-utils.ts";
import {
  computePaymentExpiresAt,
  formatMethodPtBr,
  getRemainingPendingSeconds,
  isPaymentExpired,
  PAYMENT_PENDING_WINDOW_MS,
  translateMercadoPagoStatusDetail,
} from "../src/lib/payment-reasons.ts";
import type { Coupon } from "../src/types/database.ts";

function makeCoupon(overrides: Partial<Coupon> = {}): Coupon {
  return {
    id: "cupom-1",
    code: "GCP10",
    discount_percent: 10,
    discount_cents: null,
    max_uses: null,
    used_count: 0,
    applicable_plan_ids: null,
    expires_at: null,
    is_active: true,
    ...overrides,
  };
}

describe("evaluateCouponForCheckout", () => {
  it("calculates percentage discount correctly", () => {
    const res = evaluateCouponForCheckout({
      coupon: makeCoupon({ discount_percent: 20 }),
      baseAmountCents: 10000,
    });
    assert.equal(res.valid, true);
    assert.equal(res.discountCents, 2000);
  });

  it("clamps fixed cents discount to leave at least R$ 1,00", () => {
    const res = evaluateCouponForCheckout({
      coupon: makeCoupon({ discount_percent: null, discount_cents: 5000 }),
      baseAmountCents: 3000,
    });
    assert.equal(res.valid, true);
    assert.equal(res.discountCents, 2900);
  });

  it("rejects expired coupons", () => {
    const res = evaluateCouponForCheckout({
      coupon: makeCoupon({ expires_at: "2020-01-01T00:00:00.000Z" }),
      baseAmountCents: 10000,
    });
    assert.equal(res.valid, false);
    assert.equal(res.discountCents, 0);
  });

  it("rejects coupons that reached max_uses", () => {
    const res = evaluateCouponForCheckout({
      coupon: makeCoupon({ max_uses: 5, used_count: 5 }),
      baseAmountCents: 10000,
    });
    assert.equal(res.valid, false);
    assert.equal(res.discountCents, 0);
  });

  it("enforces applicable_plan_ids scope", () => {
    const scoped = makeCoupon({ applicable_plan_ids: ["plan-pro"] });
    const rejectedCourse = evaluateCouponForCheckout({
      coupon: scoped,
      baseAmountCents: 10000,
      itemType: "course",
      planId: "plan-pro",
    });
    assert.equal(rejectedCourse.valid, false);

    const rejectedWrongPlan = evaluateCouponForCheckout({
      coupon: scoped,
      baseAmountCents: 10000,
      itemType: "plan",
      planId: "plan-basic",
    });
    assert.equal(rejectedWrongPlan.valid, false);

    const accepted = evaluateCouponForCheckout({
      coupon: scoped,
      baseAmountCents: 10000,
      itemType: "plan",
      planId: "plan-pro",
    });
    assert.equal(accepted.valid, true);
    assert.equal(accepted.discountCents, 1000);
  });
});

describe("payment-reasons & expiration", () => {
  it("computes 30-minute pending window by default", () => {
    const createdAt = "2026-12-14T12:00:00.000Z";
    const expiresAt = computePaymentExpiresAt(createdAt);
    assert.equal(
      new Date(expiresAt).getTime() - new Date(createdAt).getTime(),
      PAYMENT_PENDING_WINDOW_MS
    );
  });

  it("detects expiration and remaining seconds accurately", () => {
    const createdAt = "2026-12-14T12:00:00.000Z";
    const tenMinLater = new Date("2026-12-14T12:10:00.000Z").getTime();
    const thirtyOneMinLater = new Date("2026-12-14T12:31:00.000Z").getTime();

    assert.equal(isPaymentExpired(createdAt, null, tenMinLater), false);
    assert.equal(getRemainingPendingSeconds(createdAt, null, tenMinLater), 1200);

    assert.equal(isPaymentExpired(createdAt, null, thirtyOneMinLater), true);
    assert.equal(getRemainingPendingSeconds(createdAt, null, thirtyOneMinLater), 0);
  });

  it("translates Mercado Pago status details and methods", () => {
    assert.equal(formatMethodPtBr("pix"), "Pix");
    assert.equal(formatMethodPtBr("credit_card"), "Cartão de Crédito");
    assert.equal(
      translateMercadoPagoStatusDetail("cc_rejected_insufficient_amount"),
      "Saldo ou limite insuficiente no cartão"
    );
    assert.equal(
      translateMercadoPagoStatusDetail("accredited"),
      "Pagamento confirmado e creditado"
    );
  });
});
