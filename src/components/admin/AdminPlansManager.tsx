"use client";

import { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { formatBRL, formatIntervalLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { BillingInterval, PaymentMethod, Plan } from "@/types/database";

const QUICK_INCLUSION_OPTIONS = [
  {
    id: "videoaulas",
    label: "Videoaulas gravadas",
    featureLine: "Videoaulas gravadas do zero ao avançado",
  },
  {
    id: "pdfs",
    label: "Checklists e materiais em PDF",
    featureLine: "Checklists e materiais em PDF para download",
  },
  {
    id: "certificado",
    label: "Certificado de conclusão",
    featureLine: "Certificado de conclusão GCP ACADEMY",
  },
  {
    id: "suporte",
    label: "Suporte e grupo VIP",
    featureLine: "Suporte técnico e grupo exclusivo de alunos",
  },
  {
    id: "aovivo",
    label: "Aulas / mentorias ao vivo",
    featureLine: "Encontros e mentorias ao vivo com tira-dúvidas",
  },
] as const;

interface AdminPlansManagerProps {
  plans: Plan[];
  setPlans: React.Dispatch<React.SetStateAction<Plan[]>>;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
}

export function AdminPlansManager({
  plans,
  setPlans,
  callAdminApi,
  notify,
}: AdminPlansManagerProps) {
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [planForm, setPlanForm] = useState({
    name: "",
    slug: "",
    badge: "",
    description: "",
    billing_interval: "month" as BillingInterval,
    priceReais: "97",
    originalPriceReais: "",
    image_url: "",
    featuresText:
      "Videoaulas gravadas do zero ao avançado\nChecklists e materiais em PDF para download\nAcesso a todos os cursos da plataforma",
    accepted_methods: ["pix", "credit_card", "subscription"] as PaymentMethod[],
    is_featured: false,
    is_active: true,
  });

  function openNewPlanForm() {
    setEditingPlan(null);
    setPlanForm({
      name: "",
      slug: "",
      badge: "",
      description: "",
      billing_interval: "month",
      priceReais: "97",
      originalPriceReais: "",
      image_url: "",
      featuresText:
        "Videoaulas gravadas do zero ao avançado\nChecklists e materiais em PDF para download\nAcesso a todos os cursos da plataforma",
      accepted_methods: ["pix", "credit_card", "subscription"],
      is_featured: false,
      is_active: true,
    });
    setShowPlanForm(true);
  }

  function openEditPlanForm(plan: Plan) {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      slug: plan.slug,
      badge: plan.badge || "",
      description: plan.description,
      billing_interval: plan.billing_interval,
      priceReais: String((plan.price_cents / 100).toFixed(2)).replace(".00", ""),
      originalPriceReais: plan.original_price_cents
        ? String((plan.original_price_cents / 100).toFixed(2)).replace(".00", "")
        : "",
      image_url: plan.image_url || "",
      featuresText: (plan.features || []).join("\n"),
      accepted_methods:
        plan.accepted_methods && plan.accepted_methods.length > 0
          ? plan.accepted_methods
          : ["pix", "credit_card", "subscription"],
      is_featured: plan.is_featured,
      is_active: plan.is_active,
    });
    setShowPlanForm(true);
  }

  function togglePlanMethod(method: PaymentMethod) {
    setPlanForm((prev) => {
      const exists = prev.accepted_methods.includes(method);
      const next = exists
        ? prev.accepted_methods.filter((m) => m !== method)
        : [...prev.accepted_methods, method];
      return { ...prev, accepted_methods: next.length > 0 ? next : [method] };
    });
  }

  function hasQuickInclusion(featureLine: string): boolean {
    const lines = planForm.featuresText
      .split("\n")
      .map((l) => l.trim().toLowerCase());
    const prefix = featureLine.toLowerCase().slice(0, 14);
    return lines.some((l) => l.includes(prefix));
  }

  function toggleQuickInclusion(featureLine: string) {
    const lines = planForm.featuresText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const prefix = featureLine.toLowerCase().slice(0, 14);
    const exists = lines.some((l) => l.toLowerCase().includes(prefix));
    const next = exists
      ? lines.filter((l) => !l.toLowerCase().includes(prefix))
      : [featureLine, ...lines];
    setPlanForm((prev) => ({ ...prev, featuresText: next.join("\n") }));
  }

  async function handleUploadPlanImage(file: File) {
    const supabase = createClient();
    if (!supabase) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setPlanForm((f) => ({ ...f, image_url: reader.result as string }));
          notify("Imagem carregada!");
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    setUploadingPhoto(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const filePath = `plans/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const { error } = await supabase.storage.from("media").upload(filePath, file, {
        upsert: true,
      });
      if (error) {
        notify("Não foi possível enviar para o Storage. Cole a URL da foto se preferir.");
        return;
      }
      const { data: pub } = supabase.storage.from("media").getPublicUrl(filePath);
      setPlanForm((f) => ({ ...f, image_url: pub.publicUrl }));
      notify("Foto do plano enviada!");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = planForm.name.trim();
    if (!cleanName) return;

    const slug = (planForm.slug || cleanName)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const priceCents = Math.round(Number(planForm.priceReais.replace(",", ".")) * 100) || 0;
    const origCents = planForm.originalPriceReais.trim()
      ? Math.round(Number(planForm.originalPriceReais.replace(",", ".")) * 100) || null
      : null;
    const features = planForm.featuresText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      ...(editingPlan ? { id: editingPlan.id } : {}),
      name: cleanName,
      slug,
      badge: planForm.badge.trim() || null,
      description: planForm.description.trim(),
      billing_interval: planForm.billing_interval,
      price_cents: priceCents,
      original_price_cents: origCents,
      image_url: planForm.image_url.trim() || null,
      accepted_methods: planForm.accepted_methods,
      features,
      is_featured: planForm.is_featured,
      is_active: planForm.is_active,
      sort_order: editingPlan?.sort_order ?? plans.length + 1,
    };

    const res = await callAdminApi("upsert_plan", payload);
    if (!res) return;

    const saved = (res.data as Plan | undefined) || {
      ...payload,
      id: editingPlan?.id || `plan-${Date.now()}`,
      mp_preapproval_plan_id: null,
    };

    setPlans((prev) =>
      editingPlan
        ? prev.map((p) => (p.id === editingPlan.id ? saved : p))
        : [...prev, saved]
    );
    setShowPlanForm(false);
    notify(editingPlan ? "Plano / Mentoria atualizado!" : "Plano / Mentoria criado!");
  }

  async function handleDeletePlan(plan: Plan) {
    const res = await callAdminApi("delete_plan", { id: plan.id });
    if (!res) return;
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    notify("Plano removido.");
  }

  if (showPlanForm) {
    return (
      <form
        onSubmit={handleSavePlan}
        className="bg-white rounded-2xl border border-zinc-300 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setShowPlanForm(false)}
            className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-50 hover:border-zinc-400"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 block">
              Produto & Planos
            </span>
            <h3 className="font-display text-xl font-bold text-zinc-950">
              {editingPlan ? "Editar Plano / Mentoria" : "Criar Novo Plano / Mentoria"}
            </h3>
          </div>
        </div>

        {/* Foto / Capa */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-zinc-600">
            Foto / Capa (opcional)
          </label>
          {planForm.image_url && (
            <div className="relative rounded-2xl overflow-hidden border border-zinc-300 aspect-[16/7] max-w-md bg-zinc-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={planForm.image_url}
                alt="Preview do plano"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setPlanForm((f) => ({ ...f, image_url: "" }))}
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="h-10 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:bg-zinc-100">
              <ImagePlus className="w-4 h-4 text-emerald-700" />
              {uploadingPhoto ? "Enviando..." : "Enviar Foto"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadPlanImage(f);
                }}
              />
            </label>
            <input
              type="text"
              placeholder="Ou cole a URL da imagem"
              value={planForm.image_url}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, image_url: e.target.value }))
              }
              className="flex-1 h-10 px-3 rounded-xl border border-zinc-300 text-xs"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Nome do Plano / Mentoria *
            </label>
            <input
              required
              placeholder="Ex: Mentoria GCP ACADEMY VIP"
              value={planForm.name}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, name: e.target.value }))
              }
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Selo de Destaque (opcional)
            </label>
            <input
              placeholder="Ex: Mais escolhido"
              value={planForm.badge}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, badge: e.target.value }))
              }
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Cobrança / Período
            </label>
            <select
              value={planForm.billing_interval}
              onChange={(e) =>
                setPlanForm((f) => ({
                  ...f,
                  billing_interval: e.target.value as BillingInterval,
                }))
              }
              className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-xs font-bold bg-white"
            >
              <option value="one_time">Pagamento Único</option>
              <option value="month">Mensal</option>
              <option value="quarter">Trimestral</option>
              <option value="semester">Semestral</option>
              <option value="year">Anual</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Valor de Venda (R$) *
            </label>
            <input
              required
              type="number"
              step="0.01"
              value={planForm.priceReais}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, priceReais: e.target.value }))
              }
              className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Preço Original De (R$)
            </label>
            <input
              type="number"
              step="0.01"
              placeholder="Opcional"
              value={planForm.originalPriceReais}
              onChange={(e) =>
                setPlanForm((f) => ({
                  ...f,
                  originalPriceReais: e.target.value,
                }))
              }
              className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
            Descrição da Mentoria / Plano
          </label>
          <textarea
            rows={2}
            placeholder="Explique o que o aluno vai aprender e receber neste plano..."
            value={planForm.description}
            onChange={(e) =>
              setPlanForm((f) => ({ ...f, description: e.target.value }))
            }
            className="w-full p-3 rounded-xl border border-zinc-300 text-sm"
          />
        </div>

        {/* Marcação rápida: Videoaula, PDF, Certificado, Suporte */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-zinc-600">
            Marcar o que está incluído neste produto
          </label>
          <div className="flex flex-wrap gap-2">
            {QUICK_INCLUSION_OPTIONS.map((opt) => {
              const checked = hasQuickInclusion(opt.featureLine);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleQuickInclusion(opt.featureLine)}
                  className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    checked
                      ? "bg-emerald-50 border-emerald-500 text-emerald-900 shadow-2xs"
                      : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      checked ? "text-emerald-600" : "text-zinc-300"
                    }`}
                  />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
            Lista de Benefícios exibida na página de venda (1 por linha)
          </label>
          <textarea
            rows={4}
            value={planForm.featuresText}
            onChange={(e) =>
              setPlanForm((f) => ({ ...f, featuresText: e.target.value }))
            }
            className="w-full p-3 rounded-xl border border-zinc-300 text-xs"
          />
        </div>

        {/* Formas de pagamento */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-zinc-600">
            Formas de Pagamento no Checkout
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "pix", label: "Pix" },
                { id: "credit_card", label: "Cartão" },
                { id: "subscription", label: "Assinatura" },
              ] as const
            ).map((pm) => {
              const checked = planForm.accepted_methods.includes(pm.id);
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => togglePlanMethod(pm.id)}
                  className={`h-10 rounded-xl border-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    checked
                      ? "bg-zinc-950 border-[#0be80b] text-white"
                      : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <PaymentMethodIcon method={pm.id} className="w-4 h-4" />
                  {pm.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={planForm.is_featured}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, is_featured: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Destacar como Mais Escolhido
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={planForm.is_active}
              onChange={(e) =>
                setPlanForm((f) => ({ ...f, is_active: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Ativo para venda no site
          </label>
        </div>

        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowPlanForm(false)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-800 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            {editingPlan ? "Salvar Alterações" : "Publicar Plano / Mentoria"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950">
            Planos & Mentorias
          </h2>
          <p className="text-xs text-zinc-600">
            Crie e edite seus produtos de assinatura, valores, descrição e benefícios exibidos na venda.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewPlanForm}
          className="h-10 px-4 rounded-xl bg-zinc-950 border border-[#0be80b]/70 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:bg-emerald-700 transition shrink-0"
        >
          <Plus className="w-4 h-4 text-[#0be80b]" />
          Criar Plano / Mentoria
        </button>
      </div>

      {plans.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-300 p-8 text-center space-y-3 shadow-sm">
          <CreditCard className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm text-zinc-600">
            Nenhum plano ou mentoria cadastrado ainda.
          </p>
          <button
            type="button"
            onClick={openNewPlanForm}
            className="h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-[#0be80b]" />
            Criar Primeiro Plano
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="bg-white rounded-2xl border border-zinc-300 overflow-hidden shadow-sm flex flex-col justify-between"
            >
              {plan.image_url && (
                <div className="aspect-[16/7] bg-zinc-100 border-b border-zinc-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={plan.image_url}
                    alt={plan.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-5 space-y-3 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-display font-bold text-lg text-zinc-950">
                      {plan.name}
                    </span>
                    <div className="text-xs text-zinc-500 mt-0.5">
                      {formatIntervalLabel(plan.billing_interval)}
                      {plan.badge ? ` · ${plan.badge}` : ""}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${
                      plan.is_active
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-zinc-100 border-zinc-300 text-zinc-600"
                    }`}
                  >
                    {plan.is_active ? "Ativo" : "Pausado"}
                  </span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-extrabold text-zinc-950">
                    {formatBRL(plan.price_cents)}
                  </span>
                  {plan.original_price_cents && (
                    <span className="text-xs text-zinc-400 line-through">
                      {formatBRL(plan.original_price_cents)}
                    </span>
                  )}
                </div>

                <p className="text-xs text-zinc-600">{plan.description}</p>

                {Array.isArray(plan.features) && plan.features.length > 0 && (
                  <ul className="space-y-1 pt-1 text-[11px] text-zinc-700">
                    {plan.features.slice(0, 4).map((feat, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(plan.accepted_methods || []).map((m) => (
                    <span
                      key={m}
                      className="px-2 py-0.5 rounded-lg bg-zinc-50 border border-zinc-300 text-[10px] font-bold uppercase text-zinc-800 inline-flex items-center gap-1"
                    >
                      <PaymentMethodIcon method={m} className="w-3.5 h-3.5" />
                      {m === "pix" ? "Pix" : m === "credit_card" ? "Cartão" : "Assinatura"}
                    </span>
                  ))}
                </div>
              </div>

              <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEditPlanForm(plan)}
                  className="h-9 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-700 transition"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#0be80b]" />
                  Editar
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextActive = !plan.is_active;
                      const res = await callAdminApi("upsert_plan", {
                        ...plan,
                        is_active: nextActive,
                      });
                      if (res) {
                        setPlans((prev) =>
                          prev.map((p) =>
                            p.id === plan.id ? { ...p, is_active: nextActive } : p
                          )
                        );
                        notify(nextActive ? "Plano ativado!" : "Plano pausado.");
                      }
                    }}
                    className="h-9 px-3 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    {plan.is_active ? "Pausar" : "Ativar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePlan(plan)}
                    className="h-9 w-9 rounded-xl border border-red-200 bg-white text-red-600 inline-flex items-center justify-center hover:bg-red-50"
                    title="Excluir plano"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
