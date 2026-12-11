"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

const PILLARS = [
  {
    id: "oficina",
    number: "01",
    tabLabel: "Oficina",
    tag: "Prática de Bancada",
    title: "Diagnóstico direto do elevador",
    description:
      "Casos reais gravados dentro da GCP Mecânica, explicados do zero ao avançado sem teoria cansativa.",
    highlight: "+10 anos de experiência aplicada",
    href: null,
  },
  {
    id: "celular",
    number: "02",
    tabLabel: "Celular",
    tag: "Estudo na Bancada",
    title: "Leve e rápido no seu celular",
    description:
      "Assista às aulas de qualquer lugar, baixe checklists em PDF e marque seu progresso com um toque.",
    highlight: "Acesso 24h em qualquer tela",
    href: null,
  },
  {
    id: "garantia",
    number: "03",
    tabLabel: "Garantia",
    tag: "Compra Protegida",
    title: "Pix imediato e garantia de 7 dias",
    description:
      "Pagamento via Mercado Pago com liberação automática no seu e-mail e direito a reembolso integral em até 7 dias.",
    highlight: "Ver política de reembolso",
    href: "/termos-e-politicas#reembolso",
  },
] as const;

export function DifferentialsSection() {
  const [activeId, setActiveId] = useState<(typeof PILLARS)[number]["id"]>("oficina");
  const activeItem = PILLARS.find((p) => p.id === activeId) || PILLARS[0];

  return (
    <div className="space-y-4">
      {/* Mobile: Seletor interativo compacto sem empilhamento */}
      <div className="md:hidden space-y-3">
        <div className="grid grid-cols-3 p-1 rounded-xl bg-zinc-200/70 border border-zinc-200">
          {PILLARS.map((pillar) => {
            const active = pillar.id === activeItem.id;
            return (
              <button
                key={pillar.id}
                type="button"
                onClick={() => setActiveId(pillar.id)}
                className={`h-9 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 ${
                  active
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <span className="text-emerald-700 font-display">{pillar.number}</span>
                <span>{pillar.tabLabel}</span>
              </button>
            );
          })}
        </div>

        <div key={activeItem.id} className="animate-slow-enter">
          <PillarCard item={activeItem} />
        </div>
      </div>

      {/* Desktop: 3 colunas numeradas no mesmo padrão visual */}
      <div className="hidden md:grid md:grid-cols-3 gap-5">
        {PILLARS.map((pillar) => (
          <PillarCard key={pillar.id} item={pillar} />
        ))}
      </div>
    </div>
  );
}

function PillarCard({ item }: { item: (typeof PILLARS)[number] }) {
  return (
    <div className="h-full rounded-2xl border border-zinc-200 bg-white overflow-hidden shadow-sm flex flex-col justify-between">
      <div className="px-4 py-2.5 bg-white border-b border-zinc-100 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          {item.tag}
        </span>
        <span className="font-display text-sm font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
          {item.number}
        </span>
      </div>

      <div className="flex-1 bg-gradient-to-b from-zinc-50/90 to-zinc-100/70 p-4 sm:p-5 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 leading-snug">
            {item.title}
          </h3>
          <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
            {item.description}
          </p>
        </div>

        <div className="pt-3 border-t border-zinc-200/80 flex items-center justify-between text-xs">
          {item.href ? (
            <Link
              href={item.href}
              className="font-bold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
            >
              {item.highlight}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          ) : (
            <span className="font-semibold text-zinc-700">{item.highlight}</span>
          )}
          <span className="h-1.5 w-8 rounded-full bg-[#0be80b]" />
        </div>
      </div>
    </div>
  );
}
