import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PaymentLinkClient } from "@/components/PaymentLinkClient";
import { getPublicPaymentLinkBySlug } from "@/lib/data";
import { getPublicGatewayConfig } from "@/lib/gateway-config";

export const dynamic = "force-dynamic";

export default async function PublicPaymentLinkPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [resolved, gatewayConfig] = await Promise.all([
    getPublicPaymentLinkBySlug(slug),
    getPublicGatewayConfig(),
  ]);

  if (!resolved) {
    return (
      <div className="min-h-screen bg-zinc-100 text-zinc-900 flex flex-col">
        <header className="bg-white border-b border-zinc-200 px-4 h-16 flex items-center">
          <div className="max-w-3xl mx-auto w-full flex items-center justify-between">
            <BrandLogo size="sm" href="/" />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 hover:text-zinc-950"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Ir para o site
            </Link>
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-zinc-300 p-7 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-extrabold text-zinc-950">
              Link de pagamento indisponível
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600">
              Este link não existe, expirou ou foi pausado pela equipe da GCP ACADEMY.
            </p>
            <Link
              href="/planos"
              className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-emerald-700 transition"
            >
              Ver Planos Disponíveis
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <PaymentLinkClient
      settings={resolved.settings}
      link={resolved.link}
      productTitle={resolved.productTitle}
      mpPublicKey={gatewayConfig.mp_public_key}
      gatewayConfig={gatewayConfig}
    />
  );
}
