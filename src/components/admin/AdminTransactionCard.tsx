"use client";

import { AlertCircle, ChevronRight, Clock, FileText } from "lucide-react";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { formatBRL, formatDateTimeBR } from "@/lib/format";
import {
  getPaymentCancellationDisplay,
  getRemainingPendingSeconds,
} from "@/lib/payment-reasons";
import type { Payment } from "@/types/database";

interface AdminTransactionCardProps {
  payment: Payment;
  itemTitle: string;
  onClick: () => void;
  onDownloadReceipt?: () => void;
}

export function AdminTransactionCard({
  payment,
  itemTitle,
  onClick,
  onDownloadReceipt,
}: AdminTransactionCardProps) {
  const isApproved = payment.status === "approved";
  const isPending = payment.status === "pending";
  const isCancelled = payment.status === "cancelled" || payment.status === "rejected";
  const isRefunded = payment.status === "refunded";
  const cancelInfo = getPaymentCancellationDisplay(payment);

  const remainingMin = isPending
    ? Math.max(
        1,
        Math.ceil(
          getRemainingPendingSeconds(payment.created_at, payment.expires_at) / 60
        )
      )
    : 0;

  const accentBorder = isApproved
    ? "border-l-emerald-500"
    : isPending
    ? "border-l-amber-500"
    : isCancelled || isRefunded
    ? "border-l-red-500"
    : "border-l-zinc-400";

  const eventLabel = isApproved
    ? "Pagamento confirmado"
    : isPending
    ? "Aguardando pagamento"
    : isCancelled
    ? cancelInfo.isGatewayError
      ? "Cancelado · erro na Gateway"
      : "Cancelado · sem pagamento"
    : isRefunded
    ? "Pagamento estornado"
    : "Pedido registrado";

  const eventTextColor = isApproved
    ? "text-emerald-700"
    : isPending
    ? "text-amber-700"
    : isCancelled || isRefunded
    ? "text-red-700"
    : "text-zinc-600";

  const badgeMeta = isApproved
    ? {
        label: "Pago",
        cls: "bg-emerald-50 border-emerald-200 text-emerald-800",
      }
    : isPending
    ? {
        label: "Pendente",
        cls: "bg-amber-50 border-amber-200 text-amber-800",
      }
    : isCancelled
    ? {
        label: "Cancelado",
        cls: "bg-red-50 border-red-200 text-red-700",
      }
    : isRefunded
    ? {
        label: "Estornado",
        cls: "bg-zinc-100 border-zinc-300 text-zinc-700",
      }
    : {
        label: payment.status,
        cls: "bg-zinc-100 border-zinc-200 text-zinc-700",
      };

  const methodLabel =
    payment.method === "pix"
      ? "Pix"
      : payment.method === "credit_card"
      ? "Cartão"
      : "Assinatura";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={`w-full text-left rounded-2xl bg-white border border-zinc-300 border-l-4 ${accentBorder} p-3.5 sm:p-4 shadow-xs hover:border-emerald-500 hover:shadow-md active:scale-[0.995] transition flex items-center justify-between gap-3 group cursor-pointer`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <PaymentMethodIcon method={payment.method} className="w-5 h-5" />
        </div>

        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-extrabold uppercase tracking-wider">
            <span className={eventTextColor}>{eventLabel}</span>
            <span className="text-zinc-400">·</span>
            <span className="text-zinc-500 font-semibold normal-case tracking-normal">
              {formatDateTimeBR(
                payment.paid_at || payment.cancelled_at || payment.created_at
              )}
            </span>
            {payment.coupon_code && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-mono font-bold text-emerald-800">
                {payment.coupon_code}
              </span>
            )}
          </div>

          <div className="font-bold text-sm text-zinc-950 truncate">
            {payment.customer_name}
          </div>

          <div className="text-xs text-zinc-500 truncate">
            {itemTitle} · {methodLabel}
          </div>

          {isPending && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-semibold text-amber-800">
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                Janela de 30 min · resta(m) ~{remainingMin} min
              </span>
              {cancelInfo.reason && (
                <span className="text-red-700 font-bold">
                  · Última tentativa: {cancelInfo.reason}
                </span>
              )}
            </div>
          )}

          {isCancelled && cancelInfo.reason && (
            <div className="flex items-start gap-1.5 pt-0.5 text-[11px] font-semibold text-red-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="line-clamp-2">{cancelInfo.reason}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {onDownloadReceipt && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownloadReceipt();
            }}
            title="Gerar / Baixar Comprovante PDF"
            className="h-8 px-2.5 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-emerald-50 hover:border-emerald-400 text-[11px] font-bold text-zinc-800 inline-flex items-center gap-1 transition"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-700" />
            <span className="hidden sm:inline">Comprovante</span>
          </button>
        )}
        <div className="text-right space-y-1">
          <div className="font-display text-sm sm:text-base font-extrabold text-zinc-950 whitespace-nowrap">
            {formatBRL(payment.amount_cents)}
          </div>
          <div>
            <span
              className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${badgeMeta.cls}`}
            >
              {badgeMeta.label}
            </span>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition shrink-0" />
      </div>
    </div>
  );
}
