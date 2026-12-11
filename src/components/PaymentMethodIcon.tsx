import { RefreshCw } from "lucide-react";
import type { PaymentMethod } from "@/types/database";

export function PixIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      width="48"
      height="48"
      src="https://img.icons8.com/fluency/48/pix.png"
      alt="pix"
      className={`${className} object-contain shrink-0`}
    />
  );
}

export function CardIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      width="48"
      height="48"
      src="https://img.icons8.com/fluency/48/bank-card-back-side.png"
      alt="bank-card-back-side"
      className={`${className} object-contain shrink-0`}
    />
  );
}

export function PaymentMethodIcon({
  method,
  className = "w-5 h-5",
}: {
  method: PaymentMethod | string;
  className?: string;
}) {
  if (method === "pix") {
    return <PixIcon className={className} />;
  }
  if (method === "credit_card") {
    return <CardIcon className={className} />;
  }
  if (method === "subscription") {
    return <RefreshCw className={`${className} text-emerald-700 shrink-0`} />;
  }
  return <CardIcon className={className} />;
}
