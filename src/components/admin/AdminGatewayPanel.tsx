"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Power,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { CardIcon, PixIcon } from "@/components/PaymentMethodIcon";
import { clampInstallments, sanitizeGatewayMethods } from "@/lib/gateway-utils";
import type {
  GatewayMethod,
  GatewaySecretStatus,
  SiteSettings,
} from "@/types/database";

interface AdminGatewayPanelProps {
  isPreviewMode: boolean;
  settings: SiteSettings;
  setSettings: React.Dispatch<React.SetStateAction<SiteSettings>>;
  gatewaySecretStatus: GatewaySecretStatus;
  setGatewaySecretStatus: React.Dispatch<
    React.SetStateAction<GatewaySecretStatus>
  >;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<Record<string, unknown> | null>;
  notify: (msg: string) => void;
  oauthFeedback?: { type: "success" | "error"; message: string } | null;
  onDismissFeedback?: () => void;
}

export function AdminGatewayPanel({
  isPreviewMode,
  settings,
  setSettings,
  gatewaySecretStatus,
  setGatewaySecretStatus,
  callAdminApi,
  notify,
  oauthFeedback = null,
  onDismissFeedback,
}: AdminGatewayPanelProps) {
  const router = useRouter();
  const [mpEnabled, setMpEnabled] = useState(settings.mp_enabled ?? true);
  const [apiActive, setApiActive] = useState(settings.mp_api_active ?? true);
  const [sandboxMode, setSandboxMode] = useState(
    settings.mp_sandbox_mode ?? false
  );
  const [acceptedMethods, setAcceptedMethods] = useState<GatewayMethod[]>(
    sanitizeGatewayMethods(settings.mp_accepted_methods)
  );
  const [installmentsEnabled, setInstallmentsEnabled] = useState(
    settings.mp_installments_enabled ?? true
  );
  const [maxInstallments, setMaxInstallments] = useState(
    clampInstallments(settings.mp_max_installments ?? 12, 12)
  );
  const [interestFreeInstallments, setInterestFreeInstallments] = useState(
    Math.min(
      clampInstallments(settings.mp_max_installments ?? 12, 12),
      Math.max(0, Number(settings.mp_interest_free_installments ?? 3))
    )
  );

  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [connectingOAuth, setConnectingOAuth] = useState(false);

  const isConnected = Boolean(
    settings.mp_user_id || gatewaySecretStatus.hasAccessToken
  );

  function toggleMethod(method: GatewayMethod) {
    setAcceptedMethods((prev) => {
      const exists = prev.includes(method);
      if (exists && prev.length === 1) {
        notify("Mantenha ao menos Pix ou Cartão ativo.");
        return prev;
      }
      return exists
        ? prev.filter((m) => m !== method)
        : ([...prev, method] as GatewayMethod[]);
    });
  }

  async function saveGatewaySettings() {
    setSaving(true);
    try {
      const nextMethods = sanitizeGatewayMethods(acceptedMethods);
      const nextMaxInst = clampInstallments(maxInstallments, 12);
      const nextFreeInst = Math.min(
        nextMaxInst,
        Math.max(0, Math.round(interestFreeInstallments))
      );

      const res = await callAdminApi("update_gateway_settings", {
        mp_enabled: mpEnabled,
        mp_api_active: apiActive,
        mp_sandbox_mode: sandboxMode,
        mp_accepted_methods: nextMethods,
        mp_installments_enabled: installmentsEnabled,
        mp_max_installments: nextMaxInst,
        mp_interest_free_installments: nextFreeInst,
      });
      if (!res) return;

      setSettings((prev) => ({
        ...prev,
        ...((res.data as Partial<SiteSettings> | undefined) || {}),
        mp_enabled: mpEnabled,
        mp_api_active: apiActive,
        mp_sandbox_mode: sandboxMode,
        mp_accepted_methods: nextMethods,
        mp_installments_enabled: installmentsEnabled,
        mp_max_installments: nextMaxInst,
        mp_interest_free_installments: nextFreeInst,
      }));

      if (res.gatewaySecretStatus) {
        setGatewaySecretStatus(
          res.gatewaySecretStatus as GatewaySecretStatus
        );
      }

      notify("Configurações do Mercado Pago salvas!");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  function handleConnectOAuth() {
    if (isPreviewMode) {
      notify("Conecte o Supabase ao ambiente para autenticar o OAuth ao vivo.");
      return;
    }
    setConnectingOAuth(true);
    window.location.href = "/api/mercadopago/oauth/connect";
  }

  async function handleDisconnectOAuth() {
    setDisconnecting(true);
    try {
      const res = await callAdminApi("disconnect_mercadopago", {});
      if (!res) return;

      setApiActive(false);
      setSettings((prev) => ({
        ...prev,
        mp_api_active: false,
        mp_public_key: null,
        mp_user_id: null,
        mp_account_name: null,
        mp_account_email: null,
        mp_connected_at: null,
        mp_token_expires_at: null,
      }));

      if (res.gatewaySecretStatus) {
        setGatewaySecretStatus(
          res.gatewaySecretStatus as GatewaySecretStatus
        );
      } else {
        setGatewaySecretStatus((prev) => ({
          ...prev,
          hasAccessToken: false,
          accessTokenLast4: null,
          hasRefreshToken: false,
        }));
      }

      notify("Mercado Pago desconectado com sucesso.");
      router.refresh();
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-3.5 max-w-2xl w-full min-w-0">
      {/* Cabeçalho enxuto */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-zinc-950 truncate">
            Mercado Pago
          </h1>
          <p className="text-xs text-zinc-600">
            Conexão da conta, ativação da API, Pix/Cartão e parcelas.
          </p>
        </div>

        <span
          className={`px-3 py-1 rounded-full border text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 ${
            isConnected && mpEnabled && apiActive
              ? "bg-emerald-50 border-emerald-300 text-emerald-800"
              : "bg-zinc-100 border-zinc-300 text-zinc-700"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected && mpEnabled && apiActive
                ? "bg-[#0be80b]"
                : "bg-zinc-400"
            }`}
          />
          {isConnected
            ? mpEnabled && apiActive
              ? "Conectado e Ativo"
              : "Conectado (Pausado)"
            : "Desconectado"}
        </span>
      </div>

      {/* Feedback de retorno do OAuth */}
      {oauthFeedback && (
        <div
          className={`rounded-2xl border px-3.5 py-2.5 flex items-start justify-between gap-2.5 text-xs font-semibold ${
            oauthFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {oauthFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{oauthFeedback.message}</span>
          </div>
          {onDismissFeedback && (
            <button
              type="button"
              onClick={onDismissFeedback}
              className="text-[11px] font-bold underline shrink-0"
            >
              Fechar
            </button>
          )}
        </div>
      )}

      {/* ================= CARD COMPACTO: CONEXÃO MERCADO PAGO ================= */}
      <section className="rounded-2xl bg-zinc-950 text-white border border-zinc-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-white rounded-xl px-2.5 py-1.5 border border-zinc-200 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/mercado-pago-logo.png"
                alt="Mercado Pago"
                className="h-6 w-auto object-contain"
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide ${
                    isConnected ? "text-[#0be80b]" : "text-amber-300"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isConnected ? "bg-[#0be80b]" : "bg-amber-400"
                    }`}
                  />
                  {isConnected ? "Conta Conectada" : "Não Conectado"}
                </span>
              </div>
              <p className="text-xs text-zinc-300 truncate mt-0.5">
                {isConnected
                  ? settings.mp_account_name ||
                    settings.mp_account_email ||
                    `Conta ID ${settings.mp_user_id || "Vinculada"}`
                  : "Clique para autorizar sua conta Mercado Pago."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            {isConnected ? (
              <>
                <button
                  type="button"
                  onClick={handleConnectOAuth}
                  disabled={connectingOAuth}
                  className="flex-1 sm:flex-none h-9 px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:border-[#0be80b] transition disabled:opacity-60"
                >
                  {connectingOAuth ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0be80b]" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-[#0be80b]" />
                  )}
                  Reconectar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnectOAuth()}
                  disabled={disconnecting}
                  className="flex-1 sm:flex-none h-9 px-3.5 rounded-xl bg-red-600/90 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-red-600 transition disabled:opacity-60"
                >
                  {disconnecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Unplug className="w-3.5 h-3.5" />
                  )}
                  Desconectar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnectOAuth}
                disabled={connectingOAuth}
                className="w-full sm:w-auto h-10 px-4 rounded-xl bg-[#0be80b] text-zinc-950 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 hover:bg-[#19f619] transition disabled:opacity-60 shadow-xs"
              >
                {connectingOAuth ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Conectando...
                  </>
                ) : (
                  <>Conectar com o Mercado Pago</>
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ================= ATIVAR / DESATIVAR GATEWAY & API ================= */}
      <section className="bg-white rounded-2xl border border-zinc-300 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-zinc-950 flex items-center gap-1.5">
                <Power className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Mercado Pago</span>
              </div>
              <div className="text-[11px] text-zinc-500">
                Ativar ou desativar no checkout
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mpEnabled}
              onClick={() => setMpEnabled((v) => !v)}
              className={`h-8 px-3 rounded-lg border text-[11px] font-extrabold shrink-0 transition ${
                mpEnabled
                  ? "bg-zinc-950 border-[#0be80b] text-[#0be80b]"
                  : "bg-white border-zinc-300 text-zinc-600"
              }`}
            >
              {mpEnabled ? "Ativado" : "Desativado"}
            </button>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-zinc-950">
                Status da API
              </div>
              <div className="text-[11px] text-zinc-500">
                {sandboxMode ? "Modo Teste (Sandbox)" : "Modo Produção"}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSandboxMode((v) => !v)}
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold transition ${
                  sandboxMode
                    ? "bg-amber-100 border-amber-300 text-amber-900"
                    : "bg-white border-zinc-300 text-zinc-700"
                }`}
              >
                {sandboxMode ? "Sandbox" : "Prod"}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={apiActive}
                onClick={() => setApiActive((v) => !v)}
                className={`h-8 px-3 rounded-lg border text-[11px] font-extrabold transition ${
                  apiActive
                    ? "bg-zinc-950 border-[#0be80b] text-[#0be80b]"
                    : "bg-white border-zinc-300 text-zinc-600"
                }`}
              >
                {apiActive ? "Ligada" : "Desligada"}
              </button>
            </div>
          </div>
        </div>

        {/* ================= FORMAS DE PAGAMENTO (PIX E CARTÃO SOMENTE) ================= */}
        <div className="pt-2 border-t border-zinc-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-zinc-950">
              Formas de Pagamento (Pix e Cartão)
            </span>
            <span className="text-[10px] font-bold uppercase text-zinc-500">
              Somente Pix e Cartão
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => toggleMethod("pix")}
              className={`h-11 px-3 rounded-xl border-2 flex items-center justify-between gap-2 text-xs font-extrabold transition ${
                acceptedMethods.includes("pix")
                  ? "bg-zinc-950 border-[#0be80b] text-white"
                  : "bg-white border-zinc-300 text-zinc-700"
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <PixIcon className="w-5 h-5" />
                <span>Pix</span>
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                  acceptedMethods.includes("pix")
                    ? "bg-[#0be80b] text-zinc-950"
                    : "bg-zinc-200 text-zinc-600"
                }`}
              >
                {acceptedMethods.includes("pix") ? "ON" : "OFF"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMethod("credit_card")}
              className={`h-11 px-3 rounded-xl border-2 flex items-center justify-between gap-2 text-xs font-extrabold transition ${
                acceptedMethods.includes("credit_card")
                  ? "bg-zinc-950 border-[#0be80b] text-white"
                  : "bg-white border-zinc-300 text-zinc-700"
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <CardIcon className="w-5 h-5" />
                <span>Cartão</span>
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                  acceptedMethods.includes("credit_card")
                    ? "bg-[#0be80b] text-zinc-950"
                    : "bg-zinc-200 text-zinc-600"
                }`}
              >
                {acceptedMethods.includes("credit_card") ? "ON" : "OFF"}
              </span>
            </button>
          </div>
        </div>

        {/* ================= PARCELAMENTO NO CARTÃO ================= */}
        <div className="pt-2 border-t border-zinc-200 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-extrabold text-zinc-950 block">
                Parcelamento no Cartão
              </span>
              <span className="text-[11px] text-zinc-500">
                {installmentsEnabled
                  ? `Ativo até ${maxInstallments}x`
                  : "Desativado (apenas 1x à vista)"}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={installmentsEnabled}
              onClick={() => setInstallmentsEnabled((v) => !v)}
              className={`h-8 px-3 rounded-lg border text-[11px] font-extrabold shrink-0 transition ${
                installmentsEnabled
                  ? "bg-zinc-950 border-[#0be80b] text-[#0be80b]"
                  : "bg-white border-zinc-300 text-zinc-600"
              }`}
            >
              {installmentsEnabled ? "Ativado" : "Desativado"}
            </button>
          </div>

          {installmentsEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                  Máximo de Parcelas
                </label>
                <select
                  value={maxInstallments}
                  onChange={(e) => {
                    const nextMax = Number(e.target.value);
                    setMaxInstallments(nextMax);
                    if (interestFreeInstallments > nextMax) {
                      setInterestFreeInstallments(nextMax);
                    }
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-950"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                    <option key={n} value={n}>
                      Até {n}x
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                  Sem Juros
                </label>
                <select
                  value={interestFreeInstallments}
                  onChange={(e) =>
                    setInterestFreeInstallments(Number(e.target.value))
                  }
                  className="w-full h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-950"
                >
                  <option value={0}>Sem parcelamento sem juros (apenas 1x)</option>
                  {Array.from({ length: maxInstallments }, (_, i) => i + 1).map(
                    (n) => (
                      <option key={n} value={n}>
                        Até {n}x sem juros
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Botão único de Salvar */}
        <div className="pt-2 border-t border-zinc-200 flex justify-end">
          <button
            type="button"
            onClick={() => void saveGatewaySettings()}
            disabled={saving}
            className="w-full sm:w-auto h-10 px-5 rounded-xl bg-zinc-950 border-2 border-[#0be80b] text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-zinc-900 disabled:opacity-60 transition"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 text-[#0be80b] animate-spin" />
                Salvando...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0be80b]" />
                Salvar Configurações
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
