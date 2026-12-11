"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Sparkles } from "lucide-react";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { ScrollReveal } from "@/components/ScrollMotion";
import { formatBRL, formatIntervalLabel, formatIntervalUnit } from "@/lib/format";
import type { Plan } from "@/types/database";

export function PlansSection({ plans }: { plans: Plan[] }) {
  const defaultFeatured =
    plans.find((p) => p.is_featured)?.slug || plans[0]?.slug || "";
  const [selectedSlug, setSelectedSlug] = useState<string>(defaultFeatured);

  const activeMobilePlan =
    plans.find((p) => p.slug === selectedSlug) || plans[0];

  if (!plans.length) return null;

  return (
    <div className="space-y-5">
      {/* Seletor Mobile compacto e bem contornado */}
      <ScrollReveal delayMs={90} className="md:hidden max-w-md mx-auto">
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-zinc-200/85 border border-zinc-300 shadow-inner">
          {plans.map((plan) => {
            const active = plan.slug === activeMobilePlan?.slug;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedSlug(plan.slug)}
                className={`h-10 px-2.5 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                  active
                    ? plan.is_featured
                      ? "bg-zinc-950 text-white shadow-sm"
                      : "bg-white text-zinc-950 shadow-sm border border-zinc-300/80"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <span>
                  Plano {formatIntervalLabel(plan.billing_interval)}
                </span>
                {plan.billing_interval === "year" && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                      active && plan.is_featured
                        ? "bg-[#0be80b] text-zinc-950"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    -32%
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeMobilePlan && (
          <div key={activeMobilePlan.id} className="mt-4 animate-slow-enter">
            <PlanCard plan={activeMobilePlan} />
          </div>
        )}
      </ScrollReveal>

      {/* Desktop: Lado a lado com destaque executivo + cascata câmera lenta */}
      <div className="hidden md:grid md:grid-cols-2 gap-7 max-w-4xl mx-auto items-stretch">
        {plans.map((plan, idx) => (
          <ScrollReveal key={plan.id} delayMs={90 + idx * 140} className="h-full">
            <PlanCard plan={plan} />
          </ScrollReveal>
        ))}
      </div>
    </div>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const isFeatured = plan.is_featured;
  const savingsCents =
    plan.original_price_cents && plan.original_price_cents > plan.price_cents
      ? plan.original_price_cents - plan.price_cents
      : 0;

  return (
    <div
      className={`relative h-full rounded-3xl overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 ${
        isFeatured
          ? "bg-gradient-to-b from-[#0d1218] via-[#090c10] to-[#050709] text-white border-2 border-[#0be80b]/80 ring-4 ring-[#0be80b]/12 shadow-[0_24px_60px_rgba(11,232,11,0.16),0_20px_48px_rgba(0,0,0,0.3)]"
          : "bg-white text-zinc-900 border-2 border-zinc-300 hover:border-zinc-400 shadow-[0_14px_40px_rgba(9,9,11,0.08)] hover:shadow-[0_20px_48px_rgba(9,9,11,0.13)]"
      }`}
    >
      {/* Brilho sutil ambiente no plano em destaque */}
      {isFeatured && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-[#0be80b]/12 blur-3xl"
        />
      )}

      {/* Cabeçalho do card com selo de destaque + logo nítida */}
      <div
        className={`relative z-10 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-2 border-b ${
          isFeatured
            ? "bg-white/[0.04] border-zinc-800"
            : "bg-zinc-100/90 border-zinc-200"
        }`}
      >
        {plan.badge ? (
          <span
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider ${
              isFeatured
                ? "bg-[#0be80b] text-zinc-950 shadow-[0_0_20px_rgba(11,232,11,0.3)]"
                : "bg-white border border-zinc-300 text-zinc-800 shadow-2xs"
            }`}
          >
            {isFeatured && <Sparkles className="w-3 h-3" />}
            {plan.badge}
          </span>
        ) : (
          <span
            className={`inline-flex items-center px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider ${
              isFeatured
                ? "bg-white/10 text-zinc-200 border border-zinc-700"
                : "bg-white border border-zinc-300 text-zinc-700"
            }`}
          >
            Assinatura
          </span>
        )}

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/gcp-academy-logo.png"
          alt="GCP Academy"
          className={`h-8 w-auto object-contain shrink-0 ${
            isFeatured ? "drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]" : ""
          }`}
        />
      </div>

      {/* Foto opcional do plano */}
      {plan.image_url && (
        <div
          className={`relative z-10 aspect-[16/7] border-b ${
            isFeatured ? "bg-zinc-900 border-zinc-800" : "bg-zinc-100 border-zinc-200"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={plan.image_url}
            alt={plan.name}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Corpo principal bem estruturado e contornado */}
      <div className="relative z-10 flex-1 p-5 sm:p-7 flex flex-col justify-between gap-6">
        <div className="space-y-5">
          <div>
            <h3
              className={`font-display text-xl sm:text-2xl font-extrabold tracking-tight ${
                isFeatured ? "text-white" : "text-zinc-950"
              }`}
            >
              {plan.name}
            </h3>
            <p
              className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${
                isFeatured ? "text-zinc-300" : "text-zinc-600"
              }`}
            >
              {plan.description}
            </p>
          </div>

          {/* Bloco de preço contornado tipo painel */}
          <div
            className={`rounded-2xl p-4 border space-y-1.5 ${
              isFeatured
                ? "bg-white/[0.04] border-zinc-800"
                : "bg-zinc-50 border-zinc-300/90"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {plan.original_price_cents ? (
                <span
                  className={`line-through font-medium ${
                    isFeatured ? "text-zinc-500" : "text-zinc-400"
                  }`}
                >
                  De {formatBRL(plan.original_price_cents)}
                </span>
              ) : (
                <span
                  className={`font-semibold uppercase tracking-wider text-[10px] ${
                    isFeatured ? "text-zinc-400" : "text-zinc-500"
                  }`}
                >
                  Investimento
                </span>
              )}

              {savingsCents > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] ${
                    isFeatured
                      ? "bg-[#0be80b]/15 border border-[#0be80b]/40 text-[#0be80b]"
                      : "bg-emerald-50 border border-emerald-200 text-emerald-700"
                  }`}
                >
                  Economize {formatBRL(savingsCents)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight ${
                    isFeatured ? "text-white" : "text-zinc-950"
                  }`}
                >
                  {formatBRL(plan.price_cents)}
                </span>
                <span
                  className={`text-xs sm:text-sm font-semibold ${
                    isFeatured ? "text-[#0be80b]" : "text-zinc-500"
                  }`}
                >
                  /{formatIntervalUnit(plan.billing_interval)}
                </span>
              </div>

              {plan.billing_interval === "year" && (
                <span
                  className={`text-[11px] font-semibold ${
                    isFeatured ? "text-zinc-300" : "text-zinc-500"
                  }`}
                >
                  ou até 12x no cartão
                </span>
              )}
            </div>
          </div>

          {/* Lista de benefícios com check circular */}
          <ul className="space-y-2.5">
            {plan.features.map((feat, i) => (
              <li
                key={i}
                className={`flex items-start gap-2.5 text-xs sm:text-sm ${
                  isFeatured ? "text-zinc-100" : "text-zinc-700"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                    isFeatured
                      ? "bg-[#0be80b]/15 border-[#0be80b]/45 text-[#0be80b]"
                      : "bg-emerald-100 border-emerald-200 text-emerald-700"
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[2.75]" />
                </span>
                <span className="leading-snug">{feat}</span>
              </li>
            ))}
          </ul>

          {/* Chips de meios de pagamento bem contornados (Pix e Cartão) */}
          {(() => {
            const directMethods = (plan.accepted_methods || []).filter(
              (m) => m === "pix" || m === "credit_card"
            );
            const shown =
              directMethods.length > 0
                ? directMethods
                : (["pix", "credit_card"] as const);
            return (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {shown.map((m) => (
                  <span
                    key={m}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                      isFeatured
                        ? "bg-zinc-900 border-zinc-700/90 text-zinc-100"
                        : "bg-zinc-50 border-zinc-300 text-zinc-800 shadow-2xs"
                    }`}
                  >
                    <PaymentMethodIcon method={m} className="w-3.5 h-3.5" />
                    {m === "pix" ? "Pix" : "Cartão"}
                  </span>
                ))}
              </div>
            );
          })()}
        </div>

        <Link
          href={`/checkout?type=plan&slug=${plan.slug}`}
          className={`w-full h-12 rounded-2xl font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.99] ${
            isFeatured
              ? "bg-[#0be80b] text-zinc-950 hover:bg-[#19f619] shadow-[0_10px_28px_rgba(11,232,11,0.28)]"
              : "bg-white border-2 border-zinc-900 text-zinc-950 hover:bg-zinc-950 hover:text-white shadow-xs"
          }`}
        >
          Selecionar Plano {formatIntervalLabel(plan.billing_interval)}
          <ChevronRight
            className={`w-4 h-4 ${
              isFeatured ? "text-zinc-950" : "text-emerald-700"
            }`}
          />
        </Link>
      </div>
    </div>
  );
}
