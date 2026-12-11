import { formatBRL } from "@/lib/format";
import type {
  GatewayMethod,
  GatewayPublicConfig,
  PaymentMethod,
} from "@/types/database";

export const DEFAULT_PUBLIC_GATEWAY_CONFIG: GatewayPublicConfig = {
  mp_enabled: true,
  mp_api_active: true,
  mp_sandbox_mode: false,
  mp_accepted_methods: ["pix", "credit_card"],
  mp_installments_enabled: true,
  mp_max_installments: 12,
  mp_interest_free_installments: 3,
  mp_public_key: "",
};

export function sanitizeGatewayMethods(raw: unknown): GatewayMethod[] {
  if (!Array.isArray(raw)) return ["pix", "credit_card"];
  const valid = Array.from(
    new Set(
      raw.filter(
        (m): m is GatewayMethod => m === "pix" || m === "credit_card"
      )
    )
  );
  return valid.length > 0 ? valid : ["pix", "credit_card"];
}

export function clampInstallments(value: unknown, fallback = 12): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(12, Math.max(1, n));
}

export function getEffectiveMaxInstallments(
  config: Pick<
    GatewayPublicConfig,
    "mp_installments_enabled" | "mp_max_installments"
  >
): number {
  if (!config.mp_installments_enabled) return 1;
  return clampInstallments(config.mp_max_installments, 12);
}

export function isGatewayAvailableForCharges(
  config: Pick<GatewayPublicConfig, "mp_enabled" | "mp_api_active">
): boolean {
  return Boolean(config.mp_enabled && config.mp_api_active);
}

/**
 * Resolve apenas Pix e Cartão conforme regra da Gateway Mercado Pago e do produto/link.
 */
export function resolveEffectiveAllowedMethods(
  itemMethods: PaymentMethod[] | null | undefined,
  gatewayConfig: Pick<GatewayPublicConfig, "mp_accepted_methods">
): GatewayMethod[] {
  const gwMethods = sanitizeGatewayMethods(gatewayConfig.mp_accepted_methods);
  if (!Array.isArray(itemMethods) || itemMethods.length === 0) {
    return gwMethods;
  }

  const itemDirectMethods = itemMethods.filter(
    (m): m is GatewayMethod => m === "pix" || m === "credit_card"
  );
  if (itemDirectMethods.length === 0) {
    return gwMethods;
  }

  const intersection = gwMethods.filter((m) => itemDirectMethods.includes(m));
  return intersection.length > 0 ? intersection : gwMethods;
}

export function buildGatewayInstallmentOptions(
  amountCents: number,
  config: Pick<
    GatewayPublicConfig,
    | "mp_installments_enabled"
    | "mp_max_installments"
    | "mp_interest_free_installments"
  >
): { installments: number; recommended_message: string }[] {
  const maxInst = getEffectiveMaxInstallments(config);
  const freeInst = config.mp_installments_enabled
    ? Math.min(maxInst, Math.max(0, config.mp_interest_free_installments ?? 3))
    : 1;

  const opts: { installments: number; recommended_message: string }[] = [];
  for (let i = 1; i <= maxInst; i++) {
    const perInstallment = Math.round(amountCents / i);
    const isFree = i === 1 || i <= freeInst;
    opts.push({
      installments: i,
      recommended_message:
        i === 1
          ? `1x de ${formatBRL(amountCents)} (À vista)`
          : `${i}x de ${formatBRL(perInstallment)}${isFree ? " sem juros" : ""}`,
    });
  }
  return opts;
}
