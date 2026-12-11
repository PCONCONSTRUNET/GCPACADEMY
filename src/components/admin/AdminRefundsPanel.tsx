"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, RotateCcw, XCircle } from "lucide-react";
import { formatBRL, formatDateBR, formatDateTimeBR } from "@/lib/format";
import type { Payment, RefundRequest } from "@/types/database";

interface AdminRefundsPanelProps {
  refundRequests: RefundRequest[];
  setRefundRequests: React.Dispatch<React.SetStateAction<RefundRequest[]>>;
  setPayments: React.Dispatch<React.SetStateAction<Payment[]>>;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
}

export function AdminRefundsPanel({
  refundRequests,
  setRefundRequests,
  setPayments,
  callAdminApi,
  notify,
}: AdminRefundsPanelProps) {
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    return refundRequests.filter((r) => filter === "all" || r.status === filter);
  }, [refundRequests, filter]);

  const pendingCount = refundRequests.filter((r) => r.status === "pending").length;

  async function handleReview(req: RefundRequest, decision: "approved" | "rejected") {
    const adminNotes = (notesMap[req.id] || "").trim() || null;
    const res = await callAdminApi("review_refund", {
      refund_id: req.id,
      status: decision,
      admin_notes: adminNotes,
    });
    if (!res) return;

    setRefundRequests((prev) =>
      prev.map((item) =>
        item.id === req.id
          ? {
              ...item,
              status: decision,
              admin_notes: adminNotes,
              reviewed_at: new Date().toISOString(),
            }
          : item
      )
    );

    if (decision === "approved" && req.payment_id) {
      setPayments((prev) =>
        prev.map((p) =>
          p.id === req.payment_id ? { ...p, status: "refunded" } : p
        )
      );
    }

    notify(
      decision === "approved"
        ? "Reembolso aprovado e acesso revogado!"
        : "Solicitação de reembolso recusada."
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
            Solicitações de Reembolso
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            Analise pedidos feitos dentro da garantia de 7 dias com a observação enviada pelo aluno.
          </p>
        </div>

        <span className="self-start px-3 py-1 rounded-full bg-zinc-950 text-[#0be80b] text-xs font-extrabold uppercase">
          {pendingCount} pendente(s)
        </span>
      </div>

      {/* Filtros */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: "all", label: "Todos" },
            { id: "pending", label: "Pendentes" },
            { id: "approved", label: "Aprovados" },
            { id: "rejected", label: "Recusados" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold shrink-0 ${
              filter === item.id
                ? "bg-zinc-950 text-white"
                : "bg-white border border-zinc-200 text-zinc-600"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-zinc-200 p-8 text-center space-y-2">
          <RotateCcw className="w-7 h-7 text-zinc-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-600">
            Nenhuma solicitação de reembolso encontrada.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((req) => (
            <div
              key={req.id}
              className="bg-white rounded-3xl border border-zinc-200 p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-base text-zinc-950">
                      {req.customer_name}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                        req.status === "approved"
                          ? "bg-emerald-50 text-emerald-700"
                          : req.status === "rejected"
                          ? "bg-red-50 text-red-700"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {req.status === "approved"
                        ? "Aprovado"
                        : req.status === "rejected"
                        ? "Recusado"
                        : "Pendente"}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-500">
                    {req.customer_email} · Solicitado em {formatDateTimeBR(req.created_at)}
                  </div>
                  <div className="text-xs text-zinc-500 inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-700" />
                    Compra em {formatDateBR(req.purchase_date)} ·{" "}
                    <strong>{req.days_since_purchase} dia(s) após a compra</strong>
                  </div>
                </div>

                <div className="font-display text-xl font-extrabold text-zinc-950 shrink-0">
                  {formatBRL(req.amount_cents)}
                </div>
              </div>

              {/* Observação / Motivo do Cliente */}
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500">
                  Motivo / Observação do Cliente
                </div>
                <p className="text-xs sm:text-sm text-zinc-800 leading-relaxed">
                  {req.reason}
                </p>
              </div>

              {req.status === "pending" ? (
                <div className="space-y-2.5 pt-1">
                  <input
                    type="text"
                    placeholder="Observação / resposta do administrador (opcional)"
                    value={notesMap[req.id] || ""}
                    onChange={(e) =>
                      setNotesMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-zinc-300 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleReview(req, "approved")}
                      className="flex-1 sm:flex-none h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-zinc-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#0be80b]" />
                      Aprovar Reembolso
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(req, "rejected")}
                      className="flex-1 sm:flex-none h-10 px-4 rounded-xl border border-red-200 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-50"
                    >
                      <XCircle className="w-4 h-4" />
                      Recusar
                    </button>
                  </div>
                </div>
              ) : (
                req.admin_notes && (
                  <div className="text-xs text-zinc-600">
                    <strong>Retorno admin:</strong> {req.admin_notes}
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
