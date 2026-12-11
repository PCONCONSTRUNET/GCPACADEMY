import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; sandbox?: string; link?: string }>;
}) {
  const params = await searchParams;
  const isDirectLink = params.link === "1";

  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:grid lg:grid-cols-12 bg-white">
      <header className="lg:hidden w-full bg-zinc-50 border-b border-zinc-200 px-5 py-3.5 flex items-center justify-between gap-3">
        <BrandLogo size="sm" href="/" />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Início
        </Link>
      </header>

      <aside className="hidden lg:flex lg:col-span-5 bg-zinc-950 text-white border-r border-zinc-800 flex-col justify-between">
        <div className="bg-white px-10 py-6 border-b border-zinc-200 flex items-center justify-between">
          <BrandLogo size="md" href="/" />
        </div>
        <div className="p-10 xl:p-14 space-y-5 my-auto">
          <div className="w-16 h-16 rounded-3xl bg-[#0be80b]/15 border-2 border-[#0be80b] text-[#0be80b] flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="font-display text-3xl xl:text-4xl font-extrabold leading-tight">
            Bem-vindo à GCP ACADEMY!
          </h2>
          <p className="text-sm text-zinc-300 leading-relaxed max-w-md">
            Sua vaga está garantida. Acesse agora a Área de Membros para começar as aulas práticas e baixar os PDFs complementares.
          </p>
        </div>
        <div className="px-10 py-6 border-t border-zinc-800/80 text-xs text-zinc-500 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0be80b]" />
          <span>Garantia de 7 dias e suporte completo</span>
        </div>
      </aside>

      <main className="flex-1 lg:col-span-7 px-6 py-10 sm:px-10 lg:px-16 flex flex-col justify-center">
        <div className="w-full max-w-lg mx-auto space-y-6">
          <div className="lg:hidden w-14 h-14 rounded-2xl bg-emerald-50 border-2 border-[#0be80b] text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold uppercase tracking-wider">
              Pedido Recebido
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
              Inscrição Confirmada!
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
              Seu pagamento foi recebido{params.sandbox ? " (Simulação Sandbox)" : ""}. Seu acesso à{" "}
              <strong>Área de Membros GCP ACADEMY</strong> já está sendo liberado.
            </p>
          </div>

          {params.order && (
            <div className="rounded-2xl bg-zinc-50 border border-zinc-300 px-4 py-3 text-xs text-zinc-600">
              Código do pedido:{" "}
              <span className="font-mono font-bold text-zinc-950 break-all">
                {params.order}
              </span>
            </div>
          )}

          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 text-left flex items-start gap-3 text-xs sm:text-sm text-emerald-950">
            <Mail className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              {isDirectLink ? (
                <>
                  Seu pagamento pelo <strong>Link Direto GCP ACADEMY</strong> foi recebido e registrado no sistema. Caso já possua conta com seu CPF, o acesso é vinculado automaticamente.
                </>
              ) : (
                <>
                  Entre com o <strong>e-mail e a senha cadastrados agora no checkout</strong>. Caso o provedor solicite confirmação de e-mail, confira caixa de entrada e spam.
                </>
              )}
            </span>
          </div>

          <div className="space-y-2.5 pt-2">
            <Link
              href="/membros"
              className="w-full h-12 rounded-xl bg-zinc-950 text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-700 transition"
            >
              Acessar Área de Membros
              <ArrowRight className="w-4 h-4 text-[#0be80b]" />
            </Link>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <Link
                href="/membros/login"
                className="h-11 rounded-xl border border-zinc-300 bg-white text-zinc-800 font-bold text-xs sm:text-sm inline-flex items-center justify-center hover:bg-zinc-50 transition"
              >
                Ir para Login de Aluno
              </Link>
              <Link
                href="/"
                className="h-11 rounded-xl border border-zinc-200 text-zinc-600 font-semibold text-xs sm:text-sm inline-flex items-center justify-center hover:bg-zinc-50 transition"
              >
                Voltar ao início
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
