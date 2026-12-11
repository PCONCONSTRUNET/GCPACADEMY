"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CreditCard,
  LogIn,
  Menu,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { createClient } from "@/lib/supabase/client";
import { readSessionBackup } from "@/lib/supabase/session-persistence";

interface PublicHeaderProps {
  brandName: string;
}

const MOBILE_LINKS = [
  {
    label: "Planos de Acesso",
    href: "#planos",
    icon: CreditCard,
    badge: "Mais Visto",
    isAnchor: true,
  },
  {
    label: "Cursos Individuais",
    href: "#cursos",
    icon: BookOpen,
    isAnchor: true,
  },
  {
    label: "Metodologia & Garantia",
    href: "#sobre",
    icon: Sparkles,
    isAnchor: true,
  },
  {
    label: "Redes & Comunidade",
    href: "/redes",
    icon: Share2,
    isAnchor: false,
  },
  {
    label: "Área do Aluno",
    href: "/membros/login",
    icon: LogIn,
    isAnchor: false,
  },
];

export function PublicHeader({ brandName }: PublicHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [memberLoggedIn, setMemberLoggedIn] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const backup = readSessionBackup("member");
      const sb = createClient();
      const sessionRes = sb ? await sb.auth.getSession() : null;
      if (!active) return;
      if (sessionRes?.data?.session || backup) {
        setMemberLoggedIn(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const memberHref = memberLoggedIn ? "/membros" : "/membros/login";

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200/80">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menu do site"
              aria-expanded={menuOpen}
              className="md:hidden h-10 w-10 rounded-xl border border-zinc-300 bg-zinc-100/80 flex items-center justify-center text-zinc-800 hover:bg-zinc-200/70 active:scale-90 transition-all duration-300"
            >
              <Menu
                className={`w-5 h-5 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  menuOpen ? "rotate-90 scale-90" : "rotate-0 scale-100"
                }`}
              />
            </button>
            <BrandLogo size="sm" href="/" />
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600">
            <Link href="/planos" className="hover:text-zinc-950 transition-colors">
              Planos
            </Link>
            <a href="#cursos" className="hover:text-zinc-950 transition-colors">
              Cursos
            </a>
            <a href="#sobre" className="hover:text-zinc-950 transition-colors">
              Metodologia
            </a>
            <Link href="/redes" className="hover:text-zinc-950 transition-colors">
              Redes
            </Link>
            <Link
              href={memberHref}
              className={`transition-colors ${
                memberLoggedIn
                  ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100"
                  : "hover:text-zinc-950"
              }`}
            >
              {memberLoggedIn ? "Minha Área" : "Área do Aluno"}
            </Link>
          </nav>

          <Link
            href="/planos"
            className="inline-flex items-center justify-center h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-semibold hover:bg-zinc-800 transition shrink-0"
          >
            Ver Planos
          </Link>
        </div>
      </header>

      {/* Menu Lateral Mobile em Câmera Lenta */}
      <div
        aria-hidden={!menuOpen}
        className={`md:hidden fixed inset-0 z-50 flex transition-[visibility] duration-700 ${
          menuOpen
            ? "visible pointer-events-auto"
            : "invisible pointer-events-none"
        }`}
      >
        <div
          onClick={() => setMenuOpen(false)}
          className={`fixed inset-0 bg-black/55 backdrop-blur-sm transition-opacity duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            menuOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <aside
          className={`relative z-10 w-[82%] max-w-xs bg-white h-full shadow-2xl flex flex-col justify-between p-5 overflow-y-auto origin-left will-change-[translate,scale,opacity] transition-[translate,scale,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            menuOpen
              ? "translate-x-0 opacity-100 scale-100"
              : "-translate-x-full opacity-0 scale-[0.96]"
          }`}
        >
          <div className="space-y-5">
            <div
              className={`flex items-center justify-between transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                menuOpen
                  ? "translate-x-0 opacity-100 delay-75"
                  : "-translate-x-3 opacity-0 delay-0"
              }`}
            >
              <BrandLogo size="sm" href="/" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Fechar menu"
                className="w-9 h-9 rounded-xl border border-zinc-200 flex items-center justify-center text-zinc-600 hover:bg-zinc-100 active:scale-90 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className={`p-3.5 rounded-2xl bg-zinc-950 text-white space-y-1 transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                menuOpen
                  ? "translate-x-0 opacity-100 delay-100"
                  : "-translate-x-4 opacity-0 delay-0"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#0be80b]">
                {brandName}
              </div>
              <div className="font-bold text-sm leading-snug">
                Carreira de Mecânico do Zero ao Avançado
              </div>
              <p className="text-[11px] text-zinc-400">
                Aulas práticas, PDFs e acesso imediato.
              </p>
            </div>

            <nav className="space-y-1.5">
              {MOBILE_LINKS.map((item, idx) => {
                const Icon = item.icon;
                const sharedClass = `w-full h-11 px-3.5 rounded-xl text-sm font-semibold flex items-center justify-between duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  menuOpen
                    ? "translate-x-0 opacity-100"
                    : "-translate-x-5 opacity-0"
                } ${
                  idx === 0
                    ? "bg-zinc-950 text-white"
                    : "text-zinc-700 hover:bg-zinc-100"
                }`;
                const sharedStyle = {
                  transitionDelay: menuOpen ? `${120 + idx * 45}ms` : "0ms",
                  transitionProperty: "translate, opacity",
                };

                if (item.isAnchor) {
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      style={sharedStyle}
                      className={sharedClass}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon
                          className={`w-4 h-4 ${
                            idx === 0 ? "text-[#0be80b]" : "text-zinc-600"
                          }`}
                        />
                        {item.label}
                      </span>
                      {item.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-800 text-[#0be80b]">
                          {item.badge}
                        </span>
                      )}
                    </a>
                  );
                }

                return (
                  <Link
                    key={item.href}
                    href={item.href === "/membros/login" ? memberHref : item.href}
                    onClick={() => setMenuOpen(false)}
                    style={sharedStyle}
                    className={sharedClass}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-zinc-600" />
                      {item.href === "/membros/login" && memberLoggedIn
                        ? "Acessar Área do Aluno"
                        : item.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div
            style={{
              transitionDelay: menuOpen ? "300ms" : "0ms",
              transitionProperty: "translate, opacity",
            }}
            className={`pt-4 border-t border-zinc-200 space-y-2.5 duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              menuOpen
                ? "translate-y-0 opacity-100"
                : "translate-y-3 opacity-0"
            }`}
          >
            <a
              href="#planos"
              onClick={() => setMenuOpen(false)}
              className="w-full h-11 px-4 rounded-xl bg-[#0be80b] text-zinc-950 text-xs font-extrabold flex items-center justify-center gap-1.5 hover:brightness-95 transition"
            >
              Escolher Meu Plano
              <ArrowRight className="w-4 h-4" />
            </a>
            <Link
              href="/termos-e-politicas"
              onClick={() => setMenuOpen(false)}
              className="w-full h-9 px-3 rounded-xl text-zinc-600 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-zinc-100 transition"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Termos e Garantia 7 Dias
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
