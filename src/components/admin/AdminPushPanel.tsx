"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Loader2,
  Plus,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import {
  DEFAULT_PUSH_TEMPLATES,
  type PushAudience,
  type PushTemplate,
} from "@/lib/cloudflare/push-templates";

interface AdminPushPanelProps {
  notify: (msg: string) => void;
}

const AUDIENCE_LABEL: Record<PushAudience, string> = {
  all: "Geral (Todos)",
  admin: "Admin",
  member: "Cliente / Aluno",
};

const AUDIENCE_BADGE: Record<PushAudience, string> = {
  all: "bg-zinc-900 text-white border-zinc-900",
  admin: "bg-indigo-50 text-indigo-800 border-indigo-200",
  member: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export function AdminPushPanel({ notify }: AdminPushPanelProps) {
  const [templates, setTemplates] = useState<PushTemplate[]>(DEFAULT_PUSH_TEMPLATES);
  const [subscribersCount, setSubscribersCount] = useState<number>(0);
  const [oneSignalConfigured, setOneSignalConfigured] = useState<boolean>(false);
  const [vapidConfigured, setVapidConfigured] = useState<boolean>(false);
  const [deviceSubscribed, setDeviceSubscribed] = useState<boolean>(false);
  const [togglingDevice, setTogglingDevice] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filterAudience, setFilterAudience] = useState<"all_filter" | PushAudience>("all_filter");

  // Envio em massa / geral
  const [broadcastAudience, setBroadcastAudience] = useState<PushAudience>("all");
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastBody, setBroadcastBody] = useState("");
  const [broadcastUrl, setBroadcastUrl] = useState("/membros");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Criar novo modelo
  const [showNewForm, setShowNewForm] = useState(false);
  const [newAudience, setNewAudience] = useState<PushAudience>("member");
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newUrl, setNewUrl] = useState("/membros");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/admin/push", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          templates?: PushTemplate[];
          subscribersCount?: number;
          oneSignalConfigured?: boolean;
          vapidConfigured?: boolean;
        };
        if (!active) return;
        if (Array.isArray(data.templates) && data.templates.length > 0) {
          setTemplates(data.templates);
        }
        setSubscribersCount(data.subscribersCount ?? 0);
        setOneSignalConfigured(Boolean(data.oneSignalConfigured));
        setVapidConfigured(Boolean(data.vapidConfigured));
      } finally {
        if (active) setLoading(false);
      }
    })();
    const syncDeviceStatus = () => {
      if (typeof window === "undefined" || !("Notification" in window)) return;
      const permGranted = Notification.permission === "granted";
      if (!permGranted) {
        setDeviceSubscribed(false);
        return;
      }
      if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
        window.OneSignalDeferred = window.OneSignalDeferred || [];
        window.OneSignalDeferred.push((OneSignal) => {
          const opted = OneSignal.User?.PushSubscription?.optedIn;
          setDeviceSubscribed(opted !== false);
        });
      } else {
        setDeviceSubscribed(true);
      }
    };

    syncDeviceStatus();
    window.addEventListener("gcp-push-status-changed", syncDeviceStatus);

    return () => {
      active = false;
      window.removeEventListener("gcp-push-status-changed", syncDeviceStatus);
    };
  }, []);

  async function handleToggleDevicePush() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      notify("Este navegador não suporta notificações push.");
      return;
    }

    setTogglingDevice(true);
    try {
      if (deviceSubscribed) {
        if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
          await new Promise<void>((resolve) => {
            window.OneSignalDeferred = window.OneSignalDeferred || [];
            window.OneSignalDeferred.push(async (OneSignal) => {
              try {
                await OneSignal.User?.PushSubscription?.optOut?.();
              } catch {
                // ignore
              } finally {
                resolve();
              }
            });
            window.setTimeout(resolve, 3000);
          });
        }
        setDeviceSubscribed(false);
        notify("Notificações desativadas neste aparelho.");
      } else {
        let oneSignalSubId: string | null = null;
        if (process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) {
          await new Promise<void>((resolve) => {
            window.OneSignalDeferred = window.OneSignalDeferred || [];
            window.OneSignalDeferred.push(async (OneSignal) => {
              try {
                OneSignal.User?.addTag?.("role", "admin");
                await OneSignal.Notifications?.requestPermission?.();
                await OneSignal.User?.PushSubscription?.optIn?.();
                oneSignalSubId = OneSignal.User?.PushSubscription?.id || null;
              } catch {
                // ignore
              } finally {
                resolve();
              }
            });
            window.setTimeout(resolve, 4000);
          });
        } else {
          await Notification.requestPermission();
        }

        if (Notification.permission !== "granted") {
          setDeviceSubscribed(false);
          notify("Permissão negada no navegador. Libere nas configurações do site.");
          return;
        }

        setDeviceSubscribed(true);
        void fetch("/api/push/welcome", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "admin", subscriptionId: oneSignalSubId }),
        }).catch(() => null);
        notify("Notificações ativadas neste aparelho! Enviamos um push de teste.");
      }
    } finally {
      setTogglingDevice(false);
    }
  }

  const filteredTemplates = useMemo(() => {
    if (filterAudience === "all_filter") return templates;
    return templates.filter((t) => t.audience === filterAudience);
  }, [templates, filterAudience]);

  async function persistTemplates(next: PushTemplate[], successMsg?: string) {
    setTemplates(next);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_templates", templates: next }),
      });
      if (!res.ok) {
        notify("Erro ao salvar configurações de push.");
        return;
      }
      if (successMsg) notify(successMsg);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(id: string) {
    const next = templates.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t));
    const target = next.find((t) => t.id === id);
    await persistTemplates(
      next,
      target?.enabled ? "Notificação ativada!" : "Notificação desativada!"
    );
  }

  function handleUpdateField(
    id: string,
    field: "title" | "body" | "url",
    value: string
  ) {
    setTemplates((prev) =>
      prev.map((t) => (t.id === id ? { ...t, [field]: value } : t))
    );
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim()) {
      notify("Preencha título e mensagem do novo push.");
      return;
    }

    const created: PushTemplate = {
      id: `tpl-custom-${Date.now()}`,
      eventKey: "custom",
      audience: newAudience,
      title: newTitle.trim(),
      body: newBody.trim(),
      url: newUrl.trim() || (newAudience === "admin" ? "/nadmin" : "/membros"),
      enabled: true,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };

    const next = [created, ...templates];
    setNewTitle("");
    setNewBody("");
    setNewUrl(newAudience === "admin" ? "/nadmin" : "/membros");
    setShowNewForm(false);
    await persistTemplates(next, "Novo push criado e ativado!");
  }

  async function handleDeleteTemplate(id: string) {
    const next = templates.filter((t) => t.id !== id);
    await persistTemplates(next, "Modelo de push removido.");
  }

  async function handleSendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastBody.trim()) {
      notify("Informe título e mensagem para enviar o push.");
      return;
    }
    setSendingBroadcast(true);
    try {
      const res = await fetch("/api/admin/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_broadcast",
          audience: broadcastAudience,
          title: broadcastTitle.trim(),
          body: broadcastBody.trim(),
          url: broadcastUrl.trim() || "/membros",
        }),
      });
      const data = (await res.json()) as { sent?: number; total?: number; error?: string };
      if (!res.ok) {
        notify(data.error || "Erro ao enviar push.");
        return;
      }
      notify(
        `Push enviado para ${data.sent ?? 0} de ${data.total ?? 0} aparelho(s) inscrito(s)!`
      );
      setBroadcastTitle("");
      setBroadcastBody("");
    } finally {
      setSendingBroadcast(false);
    }
  }

  async function handleQuickSendTemplate(tpl: PushTemplate) {
    setSendingBroadcast(true);
    try {
      const res = await fetch("/api/admin/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_broadcast",
          audience: tpl.audience,
          title: tpl.title,
          body: tpl.body,
          url: tpl.url,
        }),
      });
      const data = (await res.json()) as { sent?: number; total?: number; error?: string };
      if (!res.ok) {
        notify(data.error || "Erro ao disparar push.");
        return;
      }
      notify(`Disparado para ${data.sent ?? 0} de ${data.total ?? 0} aparelho(s)!`);
    } finally {
      setSendingBroadcast(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Status */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-950 text-[#0be80b] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-zinc-950">
              Central de Notificações Push
            </h2>
            <p className="text-xs text-zinc-500">
              Configure os pushes automáticos do Admin e dos Alunos, crie novos modelos ou envie avisos para geral.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span
            className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 ${
              oneSignalConfigured || vapidConfigured
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {oneSignalConfigured
              ? "OneSignal Ativo"
              : vapidConfigured
              ? "Web Push VAPID Ativo"
              : "Push pendente na Vercel"}
          </span>
          <span className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-700" />
            {subscribersCount} aparelho(s) inscrito(s)
          </span>
          <button
            type="button"
            onClick={handleToggleDevicePush}
            disabled={togglingDevice}
            className={`px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
              deviceSubscribed
                ? "bg-emerald-600 border-emerald-600 text-white hover:bg-red-600 hover:border-red-600"
                : "bg-zinc-950 border-zinc-950 text-white hover:bg-emerald-700"
            }`}
          >
            {togglingDevice ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : deviceSubscribed ? (
              <Bell className="w-3.5 h-3.5" />
            ) : (
              <BellOff className="w-3.5 h-3.5" />
            )}
            {deviceSubscribed ? "Ativado neste Aparelho (Desativar)" : "Ativar neste Aparelho"}
          </button>
        </div>
      </div>

      {/* Enviar Push para Geral */}
      <form
        onSubmit={handleSendBroadcast}
        className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-zinc-950">
              Enviar Push Agora (Geral ou Segmentado)
            </h3>
            <p className="text-xs text-zinc-500">
              Dispare uma notificação imediata para todos os aparelhos inscritos, só alunos ou só admins.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
              Público-alvo
            </label>
            <select
              value={broadcastAudience}
              onChange={(e) => setBroadcastAudience(e.target.value as PushAudience)}
              className="w-full h-11 px-3 rounded-xl border border-zinc-300 bg-white text-sm font-medium"
            >
              <option value="all">Geral (Todos)</option>
              <option value="member">Somente Clientes / Alunos</option>
              <option value="admin">Somente Admins</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
              Título do Push
            </label>
            <input
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="Ex.: Nova aula liberada hoje!"
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
              Link ao clicar
            </label>
            <input
              value={broadcastUrl}
              onChange={(e) => setBroadcastUrl(e.target.value)}
              placeholder="/membros"
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
            Mensagem
          </label>
          <textarea
            rows={2}
            value={broadcastBody}
            onChange={(e) => setBroadcastBody(e.target.value)}
            placeholder="Escreva o conteúdo da notificação push..."
            className="w-full p-3 rounded-xl border border-zinc-300 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={sendingBroadcast}
          className="h-11 px-5 rounded-xl bg-zinc-950 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center gap-2 transition disabled:opacity-60"
        >
          {sendingBroadcast ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#0be80b]" />
              Enviando...
            </>
          ) : (
            <>
              <Send className="w-4 h-4 text-[#0be80b]" />
              Enviar Push Agora
            </>
          )}
        </button>
      </form>

      {/* Modelos de Push (Admin e Cliente) */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-zinc-950">
              Pushes Automáticos &amp; Modelos ({filteredTemplates.length})
            </h3>
            <p className="text-xs text-zinc-500">
              Ative, desative, edite textos ou crie novos modelos para Admin e Alunos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="h-10 px-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-[#0be80b]" />
              Criar Novo Push
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistTemplates(templates, "Alterações salvas!")}
              className="h-10 px-3.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Salvar Edições"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all_filter", label: "Todos" },
            { id: "admin", label: "Admin" },
            { id: "member", label: "Cliente / Aluno" },
            { id: "all", label: "Geral" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterAudience(f.id as "all_filter" | PushAudience)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold transition ${
                filterAudience === f.id
                  ? "bg-zinc-950 text-white border-zinc-950"
                  : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {showNewForm && (
          <form
            onSubmit={handleCreateTemplate}
            className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3"
          >
            <div className="font-bold text-xs uppercase text-emerald-900">
              Novo Modelo de Notificação Push
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <select
                value={newAudience}
                onChange={(e) => setNewAudience(e.target.value as PushAudience)}
                className="h-10 px-3 rounded-xl border border-zinc-300 bg-white text-sm"
              >
                <option value="member">Cliente / Aluno</option>
                <option value="admin">Admin</option>
                <option value="all">Geral (Todos)</option>
              </select>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Título da notificação"
                className="h-10 px-3 rounded-xl border border-zinc-300 bg-white text-sm"
              />
              <input
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="/membros"
                className="h-10 px-3 rounded-xl border border-zinc-300 bg-white text-sm"
              />
            </div>
            <textarea
              rows={2}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Mensagem do push..."
              className="w-full p-3 rounded-xl border border-zinc-300 bg-white text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="h-9 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
              >
                Adicionar Modelo
              </button>
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="h-9 px-4 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="py-8 text-center text-sm text-zinc-500">
            Carregando modelos de push...
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className={`rounded-xl border p-4 space-y-3 transition ${
                  tpl.enabled
                    ? "bg-white border-zinc-200"
                    : "bg-zinc-50/70 border-zinc-200 opacity-75"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${
                        AUDIENCE_BADGE[tpl.audience]
                      }`}
                    >
                      {AUDIENCE_LABEL[tpl.audience]}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {tpl.eventKey}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickSendTemplate(tpl)}
                      disabled={sendingBroadcast}
                      className="h-8 px-2.5 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-emerald-50 text-[11px] font-bold text-zinc-800 inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3 text-emerald-700" />
                      Disparar
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle(tpl.id)}
                      className={`h-8 px-3 rounded-lg text-[11px] font-extrabold border transition ${
                        tpl.enabled
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-zinc-200 text-zinc-700 border-zinc-300"
                      }`}
                    >
                      {tpl.enabled ? "Ativado" : "Desativado"}
                    </button>

                    {!tpl.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        className="h-8 w-8 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                        title="Excluir modelo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-2.5">
                  <input
                    value={tpl.title}
                    onChange={(e) => handleUpdateField(tpl.id, "title", e.target.value)}
                    className="sm:col-span-2 h-10 px-3 rounded-xl border border-zinc-300 text-sm font-semibold"
                  />
                  <input
                    value={tpl.url}
                    onChange={(e) => handleUpdateField(tpl.id, "url", e.target.value)}
                    className="h-10 px-3 rounded-xl border border-zinc-300 text-xs font-mono"
                  />
                </div>

                <textarea
                  rows={2}
                  value={tpl.body}
                  onChange={(e) => handleUpdateField(tpl.id, "body", e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-zinc-300 text-xs sm:text-sm"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
