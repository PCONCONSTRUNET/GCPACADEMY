"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { isTurnstileEnabledClient, TurnstileWidget } from "@/components/TurnstileWidget";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import {
  createAdminBrowserClient,
  createClient,
  createTempAuthBrowserClient,
} from "@/lib/supabase/client";
import {
  clearSessionBackup,
  readSessionBackup,
  restorePersistedSession,
  saveSessionBackup,
  syncServerSessionCookie,
} from "@/lib/supabase/session-persistence";

interface LoginFormProps {
  defaultNext?: string;
  mode?: "auto" | "member" | "admin";
}

export function LoginForm({ defaultNext, mode = "auto" }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [urlAdminContext, setUrlAdminContext] = useState(false);
  const [restoringSession, setRestoringSession] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    let active = true;
    const sp = new URLSearchParams(window.location.search);
    const nextVal = sp.get("next") || "";
    const reasonVal = sp.get("reason") || "";
    const isAdminRouteContext =
      mode === "admin" ||
      nextVal.startsWith("/nadmin") ||
      reasonVal === "admin_required";

    void (async () => {
      await Promise.resolve();
      if (!active) return;

      if (nextVal.startsWith("/nadmin") || reasonVal === "admin_required") {
        setUrlAdminContext(true);
      }

      const targetScope = isAdminRouteContext ? "admin" : "member";
      if (readSessionBackup(targetScope)) {
        setRestoringSession(true);
      }

      const status = await restorePersistedSession(targetScope);
      if (!active) return;

      if (status === "active" || status === "restored") {
        if (targetScope === "admin") {
          const target =
            nextVal.startsWith("/nadmin") && !nextVal.startsWith("/nadmin/login")
              ? nextVal
              : "/nadmin";
          window.location.replace(target);
          return;
        }

        const safeMember =
          nextVal.startsWith("/") &&
          !nextVal.startsWith("//") &&
          !nextVal.startsWith("/nadmin") &&
          !nextVal.startsWith("/admin")
            ? nextVal
            : defaultNext || "/membros";
        window.location.replace(safeMember);
        return;
      }

      if (active) setRestoringSession(false);
    })();

    return () => {
      active = false;
    };
  }, [defaultNext, mode]);

  const isAdminUi = mode === "admin" || urlAdminContext;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setNeedsConfirm(false);
    setMessage(null);

    const trimmedEmail = email.trim();
    const nextParam = new URLSearchParams(window.location.search).get("next");

    const tempOrMember = createClient();
    if (!tempOrMember) {
      window.location.assign(
        isAdminUi ? "/nadmin" : defaultNext || "/membros"
      );
      return;
    }

    if (isTurnstileEnabledClient()) {
      const verifyRes = await fetch("/api/auth/turnstile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: turnstileToken }),
      }).catch(() => null);
      if (!verifyRes || !verifyRes.ok) {
        setMessage("Confirme a verificação de segurança (Cloudflare Turnstile) para continuar.");
        setTurnstileResetKey((k) => k + 1);
        setLoading(false);
        return;
      }
    }

    // 1. Login exclusivo do Painel Admin (somente gcpacademy@gmail.com)
    if (isAdminUi) {
      if (!isAllowedAdminEmail(trimmedEmail)) {
        setMessage("Acesso restrito ao administrador autorizado.");
        setLoading(false);
        return;
      }

      const adminSb = createAdminBrowserClient();
      if (!adminSb) {
        window.location.assign("/nadmin");
        return;
      }

      const { data, error } = await adminSb.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setNeedsConfirm(true);
          setMessage(
            "Seu e-mail ainda não foi confirmado. Confira sua caixa de entrada."
          );
        } else {
          setMessage("E-mail ou senha incorretos. Verifique e tente novamente.");
        }
        setLoading(false);
        return;
      }

      if (data.user) {
        const { data: profile } = await adminSb
          .from("profiles")
          .select("role, status")
          .eq("id", data.user.id)
          .single();

        if (!profile || profile.role !== "admin" || profile.status !== "active") {
          await adminSb.auth.signOut({ scope: "local" });
          clearSessionBackup("admin");
          setMessage(
            "Esta conta não possui acesso administrativo. Utilize suas credenciais de administrador."
          );
          setLoading(false);
          return;
        }
      }

      if (data.session) {
        saveSessionBackup("admin", data.session);
        await syncServerSessionCookie("admin", {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }

      const adminTarget =
        nextParam && nextParam.startsWith("/nadmin") ? nextParam : "/nadmin";
      window.location.assign(adminTarget);
      return;
    }

    // 2. Login exclusivo da Área de Membros (sessão isolada de aluno)
    if (mode === "member") {
      const { data, error } = await tempOrMember.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setNeedsConfirm(true);
          setMessage(
            "Seu e-mail ainda não foi confirmado. Clique no link enviado para a sua caixa de entrada."
          );
        } else {
          setMessage("E-mail ou senha incorretos. Verifique e tente novamente.");
        }
        setLoading(false);
        return;
      }

      if (data.session) {
        saveSessionBackup("member", data.session);
        await syncServerSessionCookie("member", {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }

      const memberTarget =
        nextParam &&
        nextParam.startsWith("/") &&
        !nextParam.startsWith("/nadmin") &&
        !nextParam.startsWith("/admin")
          ? nextParam
          : defaultNext || "/membros";
      window.location.assign(memberTarget);
      return;
    }

    // 3. Login inteligente em /login: separa sessão Admin vs Aluno sem sobrescrever o outro cookie
    const tempSb = createTempAuthBrowserClient() || tempOrMember;
    const { data, error } = await tempSb.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (error || !data.session || !data.user) {
      if (error?.message.toLowerCase().includes("email not confirmed")) {
        setNeedsConfirm(true);
        setMessage(
          "Seu e-mail ainda não foi confirmado. Clique no link enviado para a sua caixa de entrada."
        );
      } else {
        setMessage("E-mail ou senha incorretos. Verifique e tente novamente.");
      }
      setLoading(false);
      return;
    }

    const { data: profile } = await tempSb
      .from("profiles")
      .select("role, status")
      .eq("id", data.user.id)
      .single();

    const isAdmin = profile?.role === "admin" && profile?.status === "active";

    if (isAdmin) {
      const adminSb = createAdminBrowserClient();
      if (adminSb) {
        await adminSb.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }
      saveSessionBackup("admin", data.session);
      await syncServerSessionCookie("admin", {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      const adminTarget =
        nextParam && nextParam.startsWith("/nadmin") ? nextParam : "/nadmin";
      window.location.assign(adminTarget);
      return;
    }

    await tempOrMember.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    saveSessionBackup("member", data.session);
    await syncServerSessionCookie("member", {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    const memberTarget =
      nextParam &&
      nextParam.startsWith("/") &&
      !nextParam.startsWith("/nadmin") &&
      !nextParam.startsWith("/admin")
        ? nextParam
        : defaultNext || "/membros";
    window.location.assign(memberTarget);
  }

  async function handleResendConfirmation() {
    const supabase = createClient();
    if (!supabase || !email.trim()) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
    });
    setResending(false);
    setMessage(
      error
        ? "Não foi possível reenviar agora. Aguarde alguns instantes e tente novamente."
        : "Novo e-mail de confirmação enviado! Confira sua caixa de entrada e spam."
    );
  }

  // ==================== TELA INTEIRA: PAINEL ADMIN ====================
  if (isAdminUi) {
    return (
      <div className="min-h-[100dvh] w-full flex flex-col bg-[#07090d] text-white">
        <header className="w-full bg-white border-b border-zinc-200 px-6 py-4 flex items-center justify-center sm:justify-start">
          <BrandLogo size="md" href="" />
        </header>

        <main className="relative flex-1 px-6 py-10 sm:px-10 flex flex-col justify-center overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(11,232,11,0.12),transparent_55%)]"
          />

          <div className="relative z-10 w-full max-w-md mx-auto space-y-6 animate-slow-enter">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Painel Admin
            </h1>

            {restoringSession ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 flex items-center gap-3 text-sm text-zinc-200">
                <Loader2 className="w-5 h-5 animate-spin text-[#0be80b] shrink-0" />
                <span>Restaurando sua sessão administrativa...</span>
              </div>
            ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label
                  htmlFor="admin-email-input"
                  className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2"
                >
                  Login
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-email-input"
                    name="nadmin-login"
                    autoComplete="off"
                    required
                    type="email"
                    placeholder="E-mail"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-13 pl-11 pr-4 rounded-xl border border-zinc-800 bg-zinc-900/90 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0be80b] focus:ring-2 focus:ring-[#0be80b]/20 transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2"
                >
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-password-input"
                    name="nadmin-password"
                    autoComplete="new-password"
                    required
                    type={showPassword ? "text" : "password"}
                    placeholder="Senha"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-13 pl-11 pr-12 rounded-xl border border-zinc-800 bg-zinc-900/90 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0be80b] focus:ring-2 focus:ring-[#0be80b]/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1.5 transition"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {message && (
                <div className="rounded-xl bg-red-950/70 border border-red-800/80 p-3.5 text-xs font-semibold text-red-200 space-y-2">
                  <p>{message}</p>
                  {needsConfirm && (
                    <button
                      type="button"
                      disabled={resending}
                      onClick={handleResendConfirmation}
                      className="underline font-bold text-red-100 hover:text-white"
                    >
                      {resending ? "Reenviando..." : "Reenviar e-mail de confirmação"}
                    </button>
                  )}
                </div>
              )}

              <TurnstileWidget
                theme="dark"
                onToken={setTurnstileToken}
                resetKey={turnstileResetKey}
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full h-13 rounded-xl bg-[#0be80b] text-zinc-950 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 hover:bg-[#19f619] active:scale-[0.99] transition shadow-[0_10px_28px_rgba(11,232,11,0.25)] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  <>
                    Entrar no Painel Admin
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ==================== TELA INTEIRA: ÁREA DO ALUNO ====================
  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:grid lg:grid-cols-12 bg-white">
      {/* Header edge-to-edge no Mobile */}
      <header className="lg:hidden w-full bg-zinc-50 border-b border-zinc-200 px-5 py-3.5 flex items-center justify-between gap-3">
        <BrandLogo size="sm" href="/" />
        <Link
          href="/planos"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-zinc-950 text-white text-xs font-bold hover:bg-zinc-800 transition"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#0be80b]" />
          Ver Planos
        </Link>
      </header>

      {/* Coluna Esquerda Desktop Showcase */}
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

        <div className="p-10 xl:p-14 space-y-6 my-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0be80b]/15 border border-[#0be80b]/35 text-[#0be80b] text-[10px] font-extrabold uppercase tracking-widest">
            <Lock className="w-3 h-3" />
            Campus Digital Privado
          </span>

          <h2 className="font-display text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight">
            Evolua na mecânica automotiva direto da bancada.
          </h2>
          <p className="text-sm text-zinc-300 leading-relaxed max-w-md">
            Assista às videoaulas práticas, consulte PDFs técnicos, diagramas elétricos e acompanhe seu avanço de qualquer dispositivo.
          </p>

          <ul className="space-y-3 text-sm text-zinc-200 pt-2">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0be80b] shrink-0" />
              <span>Aulas gravadas do zero ao diagnóstico avançado multimarcas</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0be80b] shrink-0" />
              <span>Materiais complementares e PDFs liberados para download</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0be80b] shrink-0" />
              <span>Comprovantes, histórico financeiro e suporte direto no WhatsApp</span>
            </li>
          </ul>
        </div>

        <div className="px-10 py-6 border-t border-zinc-800/80 text-xs text-zinc-500">
          © {new Date().getFullYear()} GCP ACADEMY · Acesso Exclusivo para Alunos
        </div>
      </aside>

      {/* Coluna Principal do Formulário — ocupa 100% da área útil sem modal */}
      <main className="flex-1 lg:col-span-7 bg-white px-6 py-10 sm:px-10 lg:px-16 flex flex-col justify-center">
        <div className="w-full max-w-md mx-auto space-y-7 animate-slow-enter">
          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-950 text-[#0be80b] text-[10px] font-extrabold uppercase tracking-widest">
              <Lock className="w-3 h-3" />
              Área de Membros
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
              Entrar na GCP ACADEMY
            </h1>
            <p className="text-sm text-zinc-600">
              Entre com o e-mail e a senha cadastrados na sua compra para acessar seus cursos.
            </p>
          </div>

          {restoringSession ? (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 flex items-center gap-3 text-sm font-semibold text-zinc-800">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-700 shrink-0" />
              <span>Entrando automaticamente na sua conta...</span>
            </div>
          ) : (
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label
                htmlFor="member-email-input"
                className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-2"
              >
                E-mail de acesso
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  id="member-email-input"
                  name="member-email"
                  autoComplete="section-member email"
                  required
                  type="email"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-13 pl-11 pr-4 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="member-password-input"
                className="block text-xs font-bold uppercase tracking-wide text-zinc-700 mb-2"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  id="member-password-input"
                  name="member-password"
                  autoComplete="section-member current-password"
                  required
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-13 pl-11 pr-12 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm focus:bg-white focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-emerald-600/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 p-1.5"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {message && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs font-semibold text-red-700 space-y-2">
                <p>{message}</p>
                {needsConfirm && (
                  <button
                    type="button"
                    disabled={resending}
                    onClick={handleResendConfirmation}
                    className="underline font-bold text-red-800 hover:text-red-950"
                  >
                    {resending ? "Reenviando..." : "Reenviar e-mail de confirmação"}
                  </button>
                )}
              </div>
            )}

            <TurnstileWidget
              theme="light"
              onToken={setTurnstileToken}
              resetKey={turnstileResetKey}
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full h-13 rounded-xl bg-zinc-950 text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
                  Entrando...
                </>
              ) : (
                <>
                  Entrar na Área do Aluno
                  <ArrowRight className="w-4 h-4 text-[#0be80b]" />
                </>
              )}
            </button>
          </form>
          )}

          <div className="pt-5 border-t border-zinc-200 space-y-2 text-xs text-zinc-600">
            <p>
              Ainda não é aluno?{" "}
              <Link href="/planos" className="font-bold text-emerald-700 hover:underline">
                Conheça os planos e garanta seu acesso
              </Link>
            </p>
            <p className="text-[11px] text-zinc-400">
              Acesso exclusivo para assinantes e compradores da GCP ACADEMY.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
