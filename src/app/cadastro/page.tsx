import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function CadastroPrivadoPage() {
  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:grid lg:grid-cols-12 bg-white">
      <header className="lg:hidden w-full bg-zinc-50 border-b border-zinc-200 px-5 py-3.5 flex items-center justify-between gap-3">
        <BrandLogo size="sm" href="/" />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar
        </Link>
      </header>

      <aside className="hidden lg:flex lg:col-span-5 bg-zinc-950 text-white border-r border-zinc-800 flex-col justify-between">
        <div className="bg-white px-10 py-6 border-b border-zinc-200 flex items-center justify-between">
          <BrandLogo size="md" href="/" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-700 hover:bg-zinc-100 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao site
          </Link>
        </div>

        <div className="p-10 xl:p-14 space-y-5 my-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0be80b]/15 border border-[#0be80b]/35 text-[#0be80b] text-[10px] font-extrabold uppercase tracking-widest">
            <Lock className="w-3 h-3" />
            Plataforma Exclusiva
          </span>
          <h2 className="font-display text-3xl xl:text-4xl font-extrabold leading-tight">
            Liberação automática assim que o pedido é confirmado.
          </h2>
          <ul className="space-y-3 text-sm text-zinc-300 pt-2">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0be80b] shrink-0" />
              <span>Crie seu e-mail e senha direto na tela de checkout</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0be80b] shrink-0" />
              <span>Acesso imediato no Pix ou Cartão de Crédito</span>
            </li>
          </ul>
        </div>

        <div className="px-10 py-6 border-t border-zinc-800/80 text-xs text-zinc-500">
          © {new Date().getFullYear()} GCP ACADEMY
        </div>
      </aside>

      <main className="flex-1 lg:col-span-7 px-6 py-10 sm:px-10 lg:px-16 flex flex-col justify-center">
        <div className="w-full max-w-lg mx-auto space-y-6">
          <div className="w-12 h-12 rounded-2xl bg-zinc-950 text-[#0be80b] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>

          <div className="space-y-2.5">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
              Acesso Privado para Alunos
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
              A GCP ACADEMY não possui cadastro gratuito aberto. Você cria o seu{" "}
              <strong>e-mail e senha de acesso direto no checkout</strong> ao escolher um
              plano ou curso.
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-4 flex items-start gap-3 text-xs sm:text-sm text-emerald-950">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Assim que o pagamento for confirmado, sua Área de Membros é liberada
              automaticamente para entrar com o login que você cadastrou na compra.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/planos"
              className="flex-1 h-12 px-5 rounded-xl bg-zinc-950 text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-700 transition"
            >
              Escolher Plano e Criar Acesso
              <ArrowRight className="w-4 h-4 text-[#0be80b]" />
            </Link>
            <Link
              href="/membros/login"
              className="h-12 px-5 rounded-xl border border-zinc-300 bg-white text-zinc-800 font-bold text-sm inline-flex items-center justify-center hover:bg-zinc-50 transition"
            >
              Já sou aluno
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
