import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronRight, Play } from "lucide-react";

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
};
import { DifferentialsSection } from "@/components/DifferentialsSection";
import { PlansSection } from "@/components/PlansSection";
import { PresentationVideoPlayer } from "@/components/PresentationVideoPlayer";
import { PublicHeader } from "@/components/PublicHeader";
import { SiteFooter } from "@/components/SiteFooter";
import {
  ScrollFillLine,
  ScrollFillVerticalLine,
  ScrollReveal,
} from "@/components/ScrollMotion";
import {
  getActivePlans,
  getPublishedCoursesWithCurriculum,
  getSiteSettings,
} from "@/lib/data";
import { formatBRL } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [settings, plans, courses] = await Promise.all([
    getSiteSettings(),
    getActivePlans(),
    getPublishedCoursesWithCurriculum(),
  ]);

  return (
    <div className="min-h-screen bg-white text-zinc-900">

      {/* Header com Menu Mobile em Câmera Lenta */}
      <PublicHeader brandName={settings.brand_name} />

      {/* Hero Editorial Clean */}
      <section className="border-b border-zinc-200/70">
        <div className="max-w-5xl mx-auto px-4 py-10 sm:py-16">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <ScrollReveal>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                  {settings.experience_badge}
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={100}>
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-zinc-950 leading-[1.12]">
                  Carreira de Mecânico
                  <span className="block text-xl sm:text-2xl font-semibold text-zinc-600 mt-2.5">
                    {settings.tagline}
                  </span>
                </h1>
                <ScrollFillLine mode="hero" widthClass="w-28" className="mt-3" />
              </ScrollReveal>

              <ScrollReveal delayMs={200}>
                <p className="text-base text-zinc-600 leading-relaxed max-w-xl">
                  Formação prática na mecânica automotiva <strong>multimarcas</strong>, do zero ao
                  diagnóstico avançado. Para iniciantes, entusiastas ou profissionais de oficina que
                  desejam dominar{" "}
                  <strong>injeção eletrônica e direta, linha leve, diesel, turbos</strong> e{" "}
                  <strong>híbridos e elétricos</strong> de qualquer montadora.
                </p>
              </ScrollReveal>

              <ScrollReveal delayMs={300}>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <a
                    href="#planos"
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-zinc-950 text-white font-semibold text-sm sm:text-base hover:bg-zinc-800 transition"
                  >
                    Conhecer Planos de Acesso
                    <ArrowRight className="w-4 h-4 text-[#0be80b]" />
                  </a>
                  <a
                    href="#cursos"
                    className="inline-flex items-center justify-center h-12 px-5 rounded-xl border border-zinc-300 bg-white text-zinc-800 font-semibold text-sm hover:bg-zinc-50 transition"
                  >
                    Ver cursos individuais
                  </a>
                </div>
              </ScrollReveal>
            </div>

            {/* Bloco técnico enxuto com entrada câmera lenta */}
            <div className="lg:col-span-5">
              <ScrollReveal delayMs={220}>
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-6 space-y-4">
                  <div className="flex items-stretch gap-3.5">
                    <ScrollFillVerticalLine mode="hero" />
                    <div>
                      <h2 className="font-display text-lg font-bold text-zinc-950">
                        Para quem é a GCP ACADEMY
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Para iniciantes e profissionais da mecânica automotiva em geral, multimarcas.
                      </p>
                    </div>
                  </div>

                  <ul className="divide-y divide-zinc-200/80 text-sm text-zinc-700">
                    <li className="py-2.5">
                      Quem está começando do zero e quer aprender manutenção geral e ferramentas
                    </li>
                    <li className="py-2.5">
                      Mecânicos e oficinas multimarcas (motores flex, gasolina, turbo e diesel)
                    </li>
                    <li className="py-2.5">
                      Diagnóstico prático de injeção direta, eletrônica, híbridos e elétricos
                    </li>
                    <li className="pt-2.5">
                      Profissionais que querem cobrar pelo diagnóstico, fidelizar e crescer na área
                    </li>
                  </ul>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </div>
      </section>

      {/* Vídeo de Apresentação (16:9 Câmera Deitada) */}
      <section className="py-10 sm:py-14 bg-zinc-50/70 border-b border-zinc-200/80">
        <div className="max-w-4xl mx-auto px-4 space-y-6">
          <ScrollReveal>
            <div className="text-center max-w-xl mx-auto space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                Apresentação
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Conheça a {settings.brand_name} por dentro
              </h2>
              <ScrollFillLine widthClass="w-20" className="mx-auto pt-0.5" />
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={120}>
            {settings.presentation_video_url ? (
              <PresentationVideoPlayer
                url={settings.presentation_video_url}
                title={`Apresentação ${settings.brand_name}`}
              />
            ) : (
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 shadow-lg flex flex-col items-center justify-center text-center px-6 gap-3">
                <div className="w-16 h-16 rounded-full bg-[#0be80b]/15 border border-[#0be80b]/40 text-[#0be80b] flex items-center justify-center shadow-[0_0_30px_rgba(11,232,11,0.18)]">
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                </div>
                <div className="space-y-1 max-w-md">
                  <p className="font-display text-base sm:text-lg font-bold text-white">
                    Vídeo de Apresentação da Mentoria
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Em breve disponível aqui — adicione o link do vídeo no painel administrativo para exibir em 16:9.
                  </p>
                </div>
              </div>
            )}
          </ScrollReveal>
        </div>
      </section>

      {/* Planos em destaque (Toggle no mobile, Lado a lado no desktop) */}
      <section
        id="planos"
        className="py-12 sm:py-16 bg-gradient-to-b from-zinc-100 via-zinc-100/80 to-white border-b border-zinc-200"
      >
        <div className="max-w-5xl mx-auto px-4 space-y-8">
          <ScrollReveal>
            <div className="text-center max-w-xl mx-auto space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                Acesso Completo
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-zinc-950">
                Escolha o melhor plano para você
              </h2>
              <ScrollFillLine widthClass="w-24" className="mx-auto pt-0.5" />
              <p className="text-sm text-zinc-600 pt-1">
                Acesso completo do nível iniciante ao diagnóstico avançado, com materiais em PDF.
              </p>
            </div>
          </ScrollReveal>

          <PlansSection plans={plans} />
        </div>
      </section>

      {/* Cursos Avulsos */}
      <section id="cursos" className="py-12 sm:py-16 bg-zinc-50/70 border-b border-zinc-200">
        <div className="max-w-5xl mx-auto px-4 space-y-8">
          <ScrollReveal>
            <div className="space-y-1.5 max-w-xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                Treinamentos Individuais
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Cursos disponíveis na plataforma
              </h2>
              <ScrollFillLine widthClass="w-20" className="pt-0.5" />
              <p className="text-sm text-zinc-600 pt-1">
                Comece pelos fundamentos da profissão ou escolha uma especialidade com pagamento único.
              </p>
            </div>
          </ScrollReveal>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {courses.map((course, idx) => {
              const totalLessons = course.modules.reduce(
                (acc, m) => acc + m.lessons.length,
                0
              );

              return (
                <ScrollReveal key={course.id} delayMs={idx * 90}>
                  <article className="h-full rounded-3xl border-2 border-zinc-300 bg-white overflow-hidden flex flex-col justify-between hover:border-emerald-500/80 hover:-translate-y-1 shadow-[0_12px_32px_rgba(9,9,11,0.07)] hover:shadow-[0_20px_48px_rgba(9,9,11,0.13)] transition-all duration-300">
                    {/* Cabeçalho escuro de estúdio + logo nítida */}
                    <div className="px-5 py-3.5 bg-gradient-to-r from-zinc-950 via-[#11171d] to-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-[#0be80b]/15 border border-[#0be80b]/40 text-[#0be80b] text-[10px] font-extrabold uppercase tracking-wider truncate">
                        {course.category}
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/gcp-academy-logo.png"
                        alt="GCP Academy"
                        className="h-8 w-auto object-contain shrink-0 drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
                      />
                    </div>

                    {/* Corpo do card */}
                    <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <h3 className="font-display text-lg font-extrabold text-zinc-950 leading-snug">
                          {course.title}
                        </h3>
                        <p className="text-sm text-zinc-600 leading-relaxed">
                          {course.subtitle}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-zinc-800 pt-1">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-300 shadow-2xs">
                          {course.modules.length}{" "}
                          {course.modules.length === 1 ? "módulo" : "módulos"}
                        </span>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-300 shadow-2xs">
                          {totalLessons}{" "}
                          {totalLessons === 1 ? "aula gravada" : "aulas gravadas"}
                        </span>
                      </div>
                    </div>

                    {/* Rodapé de investimento contornado */}
                    <div className="px-5 sm:px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-3">
                      <div>
                        {course.original_price_cents && (
                          <div className="text-xs text-zinc-400 line-through">
                            {formatBRL(course.original_price_cents)}
                          </div>
                        )}
                        <div className="font-display text-xl font-extrabold text-zinc-950">
                          {formatBRL(course.price_cents)}
                        </div>
                      </div>

                      <Link
                        href={`/checkout?type=course&slug=${course.slug}`}
                        className="h-11 px-4 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1 hover:bg-emerald-700 transition-colors shrink-0 shadow-xs"
                      >
                        Inscrever-se
                        <ChevronRight className="w-4 h-4 text-[#0be80b]" />
                      </Link>
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Diferenciais numerados e interativos */}
      <section id="sobre" className="py-12 sm:py-14 bg-zinc-50/60">
        <div className="max-w-5xl mx-auto px-4 space-y-6">
          <ScrollReveal>
            <div className="space-y-1.5 max-w-xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
                Estrutura da Plataforma
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Como funciona na prática
              </h2>
              <ScrollFillLine widthClass="w-20" className="pt-0.5" />
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={80}>
            <DifferentialsSection />
          </ScrollReveal>
        </div>
      </section>

      <SiteFooter settings={settings} />
    </div>
  );
}
