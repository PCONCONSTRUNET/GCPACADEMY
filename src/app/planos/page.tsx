import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PlansSection } from "@/components/PlansSection";
import { SiteFooter } from "@/components/SiteFooter";
import { getActivePlans, getSiteSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function PlanosPage() {
  const [settings, plans] = await Promise.all([
    getSiteSettings(),
    getActivePlans(),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-zinc-100 via-zinc-50 to-zinc-100 text-zinc-900">
      {/* Header limpo */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200/80">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <BrandLogo size="sm" href="/" />

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-zinc-200 bg-white text-xs sm:text-sm font-semibold text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </Link>
        </div>
      </header>

      {/* Somente os Planos */}
      <main className="flex-1 py-10 sm:py-16">
        <div className="max-w-5xl mx-auto px-4 space-y-8">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
              Acesso Completo
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-zinc-950">
              Escolha o melhor plano para você
            </h1>
            <div className="h-[3px] w-20 bg-gradient-to-r from-[#16a34a] to-[#0be80b] rounded-full mx-auto" />
            <p className="text-sm text-zinc-600 pt-1">
              Acesso completo do nível iniciante ao diagnóstico avançado, com materiais em PDF.
            </p>
          </div>

          <PlansSection plans={plans} />
        </div>
      </main>

      <SiteFooter settings={settings} />
    </div>
  );
}
