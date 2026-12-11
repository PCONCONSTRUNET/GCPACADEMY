import Link from "next/link";
import { ArrowLeft, FileCheck2, Lock, RotateCcw } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { SiteFooter } from "@/components/SiteFooter";
import { getSiteSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function TermosEPoliticasPage() {
  const settings = await getSiteSettings();

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50/70 text-zinc-900">
      {/* Header limpo */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200/80">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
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

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-12 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
            Transparência & Segurança
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-zinc-950">
            Termos, Privacidade e Reembolso
          </h1>
          <p className="text-sm text-zinc-600">
            Regras de utilização da plataforma digital <strong>{settings.brand_name}</strong>,
            tratamento de dados pessoais (LGPD) e política de garantia de 7 dias.
          </p>

          {/* Navegação rápida mobile-friendly */}
          <div className="flex flex-wrap gap-2 pt-2">
            <a
              href="#termos"
              className="h-9 px-3.5 rounded-xl bg-white border border-zinc-200 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 hover:border-zinc-300"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
              Termos de Uso
            </a>
            <a
              href="#privacidade"
              className="h-9 px-3.5 rounded-xl bg-white border border-zinc-200 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 hover:border-zinc-300"
            >
              <Lock className="w-3.5 h-3.5 text-emerald-700" />
              Política de Dados (LGPD)
            </a>
            <a
              href="#reembolso"
              className="h-9 px-3.5 rounded-xl bg-white border border-zinc-200 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 hover:border-zinc-300"
            >
              <RotateCcw className="w-3.5 h-3.5 text-emerald-700" />
              Reembolso de 7 Dias
            </a>
          </div>
        </div>

        {/* 1. Termos de Uso */}
        <section
          id="termos"
          className="scroll-mt-20 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 space-y-3"
        >
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase tracking-wider">
            <FileCheck2 className="w-4 h-4" />
            1. Termos de Uso da Plataforma
          </div>
          <h2 className="font-display text-xl font-bold text-zinc-950">
            Condições Gerais e Acesso Digital
          </h2>
          <div className="space-y-2.5 text-sm text-zinc-600 leading-relaxed">
            <p>
              Ao adquirir um plano de assinatura ou curso avulso da{" "}
              <strong>{settings.brand_name}</strong>, o aluno recebe uma licença pessoal,
              intransferível e não exclusiva para assistir às videoaulas e baixar os materiais
              de apoio em PDF disponibilizados na área de membros.
            </p>
            <p>
              <strong>Uso individual:</strong> é proibido compartilhar credenciais de login com
              terceiros, gravar, copiar ou redistribuir as aulas e apostilas sem autorização
              prévia por escrito. Acessos simultâneos suspeitos poderão ser bloqueados para
              proteção do conteúdo.
            </p>
            <p>
              <strong>Responsabilidade técnica:</strong> o conteúdo tem caráter educacional e
              informativo baseado em prática de oficina. Na execução de qualquer procedimento em
              veículos — especialmente em sistemas de injeção direta, diesel e alta tensão
              (híbridos e elétricos) — devem ser utilizados os EPIs adequados e as normas de
              segurança do fabricante.
            </p>
          </div>
        </section>

        {/* 2. Política de Privacidade e Dados Digitais */}
        <section
          id="privacidade"
          className="scroll-mt-20 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 space-y-3"
        >
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase tracking-wider">
            <Lock className="w-4 h-4" />
            2. Política de Privacidade e Dados Digitais (LGPD)
          </div>
          <h2 className="font-display text-xl font-bold text-zinc-950">
            Coleta, Uso e Proteção das Informações
          </h2>
          <div className="space-y-2.5 text-sm text-zinc-600 leading-relaxed">
            <p>
              Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), coletamos
              apenas os dados estritamente necessários para criação da sua conta e liberação do
              seu acesso: nome completo, e-mail, número de WhatsApp, CPF (exigido pelo gateway
              para emissão de Pix e validações antifraude) e registro de progresso nas aulas.
            </p>
            <p>
              <strong>Acesso a telefone e e-mail somente para notificações:</strong> a{" "}
              <strong>{settings.brand_name}</strong> tem acesso ao número de telefone e ao
              e-mail informados no seu cadastro <strong>exclusivamente para o envio de
              notificações</strong> importantes da plataforma (como confirmação de pagamento,
              liberação de acesso, avisos de aulas e lembretes de vencimento). Esses dados não
              são vendidos nem utilizados para spam.
            </p>
            <p>
              <strong>Segurança nos pagamentos:</strong> todas as transações via Pix e Cartão de
              Crédito são processadas em ambiente criptografado pelo <strong>Mercado Pago</strong>.
              A plataforma não armazena números de cartão de crédito ou códigos de segurança.
            </p>
            <p>
              <strong>Direitos do titular:</strong> você pode solicitar a qualquer momento a
              atualização, exportação ou exclusão dos seus dados pessoais pelos canais oficiais
              de atendimento informados abaixo.
            </p>
          </div>
        </section>

        {/* 3. Política de Reembolso de 7 Dias */}
        <section
          id="reembolso"
          className="scroll-mt-20 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 space-y-3"
        >
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase tracking-wider">
            <RotateCcw className="w-4 h-4" />
            3. Garantia Incondicional e Reembolso de 7 Dias
          </div>
          <h2 className="font-display text-xl font-bold text-zinc-950">
            Direito de Arrependimento e Cancelamento
          </h2>
          <div className="space-y-2.5 text-sm text-zinc-600 leading-relaxed">
            <p>
              Conforme o <strong>artigo 49 do Código de Defesa do Consumidor</strong>, o aluno tem
              o direito de solicitar o cancelamento e o <strong>reembolso integral (100%)</strong>{" "}
              em até <strong>7 (sete) dias corridos</strong> a contar da data de confirmação da
              compra ou da contratação inicial da assinatura, sem necessidade de justificativa.
            </p>
            <p>
              <strong>Como solicitar o reembolso:</strong> basta entrar em contato com o suporte da{" "}
              <strong>{settings.brand_name}</strong> pelo e-mail oficial (
              {settings.support_email || "cursogcp@proton.me"}) informando o e-mail de cadastro e
              o código do pedido.
            </p>
            <p>
              <strong>Prazo e forma de estorno:</strong> após a solicitação dentro do prazo de 7
              dias, o estorno é processado imediatamente via Mercado Pago. Pagamentos em Pix são
              devolvidos na conta bancária de origem em até 24 horas úteis; compras no cartão de
              crédito são estornadas na fatura seguinte ou subsequente conforme regras da operadora.
            </p>
            <p>
              <strong>Assinaturas recorrentes:</strong> após o período de 7 dias, você pode
              cancelar a renovação futura a qualquer momento sem multas, mantendo o acesso ativo
              até o término do ciclo já pago.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter settings={settings} />
    </div>
  );
}
