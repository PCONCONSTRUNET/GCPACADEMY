import Link from "next/link";
import { Instagram, Mail } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import type { SiteSettings } from "@/types/database";

export function SiteFooter({ settings }: { settings: SiteSettings }) {
  const year = new Date().getFullYear();
  const email =
    !settings.support_email ||
    settings.support_email === "contato@mentoriagcp.com.br"
      ? "cursogcp@proton.me"
      : settings.support_email;
  const igHandle = settings.instagram_handle || "@gcpmecanica";
  const igSlug = igHandle.replace(/^@/, "");

  return (
    <footer className="border-t border-zinc-200 bg-white py-9">
      <div className="max-w-5xl mx-auto px-4 space-y-7">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 text-xs text-zinc-600">
          {/* Coluna 1: Marca */}
          <div className="space-y-2.5">
            <BrandLogo size="sm" href="/" />
            <p className="text-xs text-zinc-500 leading-relaxed max-w-xs">
              Formação prática automotiva do zero ao diagnóstico avançado para iniciantes e profissionais.
            </p>
          </div>

          {/* Coluna 2: Contato */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-950">
              Contato
            </h3>
            <ul className="space-y-2">
              <li>
                <a
                  href={`mailto:${email}`}
                  className="inline-flex items-center gap-2 text-zinc-600 hover:text-zinc-950 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{email}</span>
                </a>
              </li>
              <li>
                <a
                  href={`https://www.instagram.com/${igSlug}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-zinc-600 hover:text-zinc-950 transition-colors"
                >
                  <Instagram className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{igHandle}</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Coluna 3: Políticas */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-950">
              Políticas e Termos
            </h3>
            <ul className="space-y-2 font-medium">
              <li>
                <Link
                  href="/termos-e-politicas#termos"
                  className="hover:text-zinc-950 transition-colors"
                >
                  Termos de Uso
                </Link>
              </li>
              <li>
                <Link
                  href="/termos-e-politicas#privacidade"
                  className="hover:text-zinc-950 transition-colors"
                >
                  Política de Dados (LGPD)
                </Link>
              </li>
              <li>
                <Link
                  href="/termos-e-politicas#reembolso"
                  className="hover:text-zinc-950 transition-colors"
                >
                  Reembolso de 7 Dias
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Barra inferior */}
        <div className="pt-5 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-zinc-500 text-center sm:text-left">
          <div>
            © {year} {settings.brand_name} · Todos os direitos reservados
          </div>
          <div className="font-semibold text-zinc-700 tracking-wide">
            Desenvolvido por{" "}
            <a
              href="https://www.instagram.com/pconconstrunet/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-zinc-300 underline-offset-2 hover:text-zinc-950 hover:decoration-emerald-600 transition-colors"
            >
              P-CON CONSTRUNET LTDA
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
