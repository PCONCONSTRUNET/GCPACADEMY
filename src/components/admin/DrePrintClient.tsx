"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CardIcon, PixIcon } from "@/components/PaymentMethodIcon";
import { downloadDrePdf } from "@/lib/dre-pdf";
import { formatBRL, formatDateBR, formatDateTimeBR } from "@/lib/format";
import type { Payment, SiteSettings } from "@/types/database";

interface DrePrintClientProps {
  settings: SiteSettings;
  payments: Payment[];
  periodLabel: string;
  gatewayFeePercent: number;
  taxPercent: number;
  fixedCostCents: number;
}

export function DrePrintClient({
  settings,
  payments,
  periodLabel,
  gatewayFeePercent,
  taxPercent,
  fixedCostCents,
}: DrePrintClientProps) {
  const [downloading, setDownloading] = useState(false);

  async function handleDownloadPdf() {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadDrePdf({
        settings,
        payments,
        periodLabel,
        gatewayFeePercent,
        taxPercent,
        fixedCostCents,
      });
    } finally {
      setDownloading(false);
    }
  }

  const approved = payments.filter((p) => p.status === "approved");
  const refunded = payments.filter((p) => p.status === "refunded");

  const grossApprovedCents = approved.reduce(
    (sum, p) => sum + p.amount_cents + (p.discount_cents || 0),
    0
  );
  const couponDiscountsCents = approved.reduce(
    (sum, p) => sum + (p.discount_cents || 0),
    0
  );
  const refundsCents = refunded.reduce((sum, p) => sum + p.amount_cents, 0);

  const netRevenueCents = Math.max(
    0,
    grossApprovedCents - couponDiscountsCents - refundsCents
  );

  const subscriptionsRevenueCents = approved
    .filter((p) => p.item_type === "plan")
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const coursesRevenueCents = approved
    .filter((p) => p.item_type === "course")
    .reduce((sum, p) => sum + p.amount_cents, 0);

  const pixRevenueCents = approved
    .filter((p) => p.method === "pix")
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const cardRevenueCents = approved
    .filter((p) => p.method !== "pix")
    .reduce((sum, p) => sum + p.amount_cents, 0);

  const gatewayFeeCents = Math.round((netRevenueCents * gatewayFeePercent) / 100);
  const taxesCents = Math.round((netRevenueCents * taxPercent) / 100);
  const operatingProfitCents =
    netRevenueCents - gatewayFeeCents - taxesCents - fixedCostCents;
  const marginPercent =
    netRevenueCents > 0
      ? ((operatingProfitCents / netRevenueCents) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="min-h-screen bg-zinc-100 py-6 px-4 print:bg-white print:p-0">
      {/* Barra de ações (oculta na impressão PDF) */}
      <div className="max-w-3xl mx-auto mb-5 flex items-center justify-between gap-3 print:hidden">
        <Link
          href="/nadmin"
          className="h-10 px-4 rounded-xl bg-white border border-zinc-200 text-xs font-bold text-zinc-700 inline-flex items-center gap-1.5 hover:bg-zinc-50"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar ao Admin
        </Link>

        <button
          type="button"
          onClick={() => void handleDownloadPdf()}
          disabled={downloading}
          className="h-10 px-5 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:bg-zinc-800 disabled:opacity-60 shadow-sm"
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 text-[#0be80b] animate-spin" />
          ) : (
            <Printer className="w-4 h-4 text-[#0be80b]" />
          )}
          {downloading ? "Gerando PDF..." : "Imprimir DRE (PDF)"}
        </button>
      </div>

      {/* Folha A4 do DRE Simplificado */}
      <article className="max-w-3xl mx-auto bg-white border border-zinc-200 rounded-2xl p-6 sm:p-10 shadow-sm space-y-6 print:border-0 print:shadow-none print:rounded-none print:p-6">
        {/* Cabeçalho formal do documento */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-2 border-zinc-900">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" href="" />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950">
                DRE Completo — {settings.brand_name}
              </h1>
              <p className="text-xs text-zinc-500">
                Demonstrativo Gerencial de Resultado do Exercício
              </p>
            </div>
          </div>
          <div className="text-xs text-zinc-600 sm:text-right">
            <div>
              <strong>Período:</strong> {periodLabel}
            </div>
            <div>
              <strong>Emitido em:</strong> {formatDateTimeBR(new Date().toISOString())}
            </div>
            <div>
              <strong>Transações pagas:</strong> {approved.length}
            </div>
          </div>
        </header>

        {/* Tabela DRE Contábil Simplificada */}
        <section className="space-y-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
            Apuração de Resultado
          </h2>
          <div className="border border-zinc-200 rounded-xl overflow-hidden text-sm">
            <div className="flex items-center justify-between px-4 py-3 bg-zinc-50 font-bold text-zinc-950 border-b border-zinc-200">
              <span>(+) Receita Bruta de Vendas (antes de cupons)</span>
              <span>{formatBRL(grossApprovedCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-zinc-600 border-b border-zinc-100">
              <span className="pl-3">• Planos e Assinaturas</span>
              <span>{formatBRL(subscriptionsRevenueCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-zinc-600 border-b border-zinc-100">
              <span className="pl-3">• Cursos Avulsos</span>
              <span>{formatBRL(coursesRevenueCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-red-700 border-b border-zinc-100">
              <span>(-) Descontos Concedidos (Cupons)</span>
              <span>- {formatBRL(couponDiscountsCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-red-700 border-b border-zinc-200">
              <span>(-) Estornos e Reembolsos</span>
              <span>- {formatBRL(refundsCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-emerald-50/70 font-extrabold text-zinc-950 border-b border-zinc-200">
              <span>(=) Receita Líquida Realizada</span>
              <span>{formatBRL(netRevenueCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-zinc-700 border-b border-zinc-100">
              <span>(-) Taxas Estimadas de Gateway ({gatewayFeePercent.toFixed(2)}%)</span>
              <span>- {formatBRL(gatewayFeeCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-zinc-700 border-b border-zinc-100">
              <span>(-) Provisão de Impostos ({taxPercent.toFixed(2)}%)</span>
              <span>- {formatBRL(taxesCents)}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-zinc-700 border-b border-zinc-200">
              <span>(-) Despesas Fixas / Operacionais Informadas</span>
              <span>- {formatBRL(fixedCostCents)}</span>
            </div>
            <div
              className={`flex items-center justify-between px-4 py-3.5 font-display text-base sm:text-lg font-extrabold ${
                operatingProfitCents >= 0
                  ? "bg-zinc-950 text-white"
                  : "bg-red-950 text-white"
              }`}
            >
              <span>(=) Resultado Líquido do Período</span>
              <span className="text-[#0be80b]">{formatBRL(operatingProfitCents)}</span>
            </div>
          </div>
        </section>

        {/* Quebra por Meio de Pagamento */}
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-zinc-200 p-3.5">
            <div className="text-zinc-500 font-semibold flex items-center gap-1.5">
              <PixIcon className="w-4 h-4" />
              Recebido via Pix
            </div>
            <div className="font-display text-base font-extrabold text-zinc-950 mt-1">
              {formatBRL(pixRevenueCents)}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 p-3.5">
            <div className="text-zinc-500 font-semibold flex items-center gap-1.5">
              <CardIcon className="w-4 h-4" />
              Cartão / Assinatura
            </div>
            <div className="font-display text-base font-extrabold text-zinc-950 mt-1">
              {formatBRL(cardRevenueCents)}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 p-3.5 col-span-2 sm:col-span-1">
            <div className="text-zinc-500 font-semibold">Margem Líquida</div>
            <div className="font-display text-base font-extrabold text-emerald-700 mt-1">
              {marginPercent}%
            </div>
          </div>
        </section>

        {/* Lista resumida das últimas transações do período */}
        {approved.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
              Lançamentos Aprovados no Período ({approved.length})
            </h2>
            <table className="w-full text-xs border border-zinc-200 rounded-xl overflow-hidden">
              <thead className="bg-zinc-50 text-zinc-600 border-b border-zinc-200">
                <tr>
                  <th className="text-left px-3 py-2 font-bold">Data</th>
                  <th className="text-left px-3 py-2 font-bold">Cliente</th>
                  <th className="text-left px-3 py-2 font-bold">Meio</th>
                  <th className="text-right px-3 py-2 font-bold">Valor Líq.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {approved.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 text-zinc-500">{formatDateBR(p.created_at)}</td>
                    <td className="px-3 py-2 font-medium text-zinc-900">{p.customer_name}</td>
                    <td className="px-3 py-2 uppercase text-zinc-600">{p.method}</td>
                    <td className="px-3 py-2 text-right font-bold text-zinc-950">
                      {formatBRL(p.amount_cents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <footer className="pt-4 border-t border-zinc-200 flex items-center justify-between text-[11px] text-zinc-500">
          <span>{settings.brand_name} · Documento gerencial interno</span>
          <span>Desenvolvido por P-CON CONSTRUNET LTDA</span>
        </footer>
      </article>
    </div>
  );
}
