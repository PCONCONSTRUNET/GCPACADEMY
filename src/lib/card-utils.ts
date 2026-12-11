import { onlyDigits } from "@/lib/format";

export interface MPInstallmentCost {
  installments: number;
  recommended_message: string;
}

export interface MPPaymentMethodItem {
  id: string;
  name: string;
  issuer?: { id?: number | string; name?: string };
}

export interface MPInstance {
  getPaymentMethods: (params: {
    bin: string;
  }) => Promise<{ results?: MPPaymentMethodItem[] }>;
  getInstallments: (params: {
    amount: string;
    bin: string;
  }) => Promise<
    Array<{
      payer_costs?: MPInstallmentCost[];
      issuer?: { id?: number | string };
    }>
  >;
  createCardToken: (params: {
    cardNumber: string;
    cardholderName: string;
    cardExpirationMonth: string;
    cardExpirationYear: string;
    securityCode: string;
    identificationType: string;
    identificationNumber: string;
  }) => Promise<{ id?: string }>;
}

export function formatCardNumberInput(value: string): string {
  const digits = onlyDigits(value).slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

export function formatCardExpiryInput(value: string): string {
  const digits = onlyDigits(value).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function detectCardBrandLocal(digits: string): {
  label: string;
  methodId: string;
} {
  if (/^4/.test(digits)) return { label: "VISA", methodId: "visa" };
  if (/^(5[1-5]|2[2-7])/.test(digits)) {
    return { label: "MASTERCARD", methodId: "master" };
  }
  if (/^(34|37)/.test(digits)) return { label: "AMEX", methodId: "amex" };
  if (
    /^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|651|655)/.test(
      digits
    )
  ) {
    return { label: "ELO", methodId: "elo" };
  }
  if (/^(606282|3841)/.test(digits)) {
    return { label: "HIPERCARD", methodId: "hipercard" };
  }
  return { label: "CARTÃO", methodId: "" };
}

export function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function slugifyLinkTitle(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
