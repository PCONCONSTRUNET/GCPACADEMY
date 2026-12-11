"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CardIcon, PixIcon } from "@/components/PaymentMethodIcon";
import { slugifyLinkTitle } from "@/lib/card-utils";
import { formatBRL, formatDateBR } from "@/lib/format";
import type {
  CourseWithCurriculum,
  Payment,
  PaymentLink,
  Plan,
} from "@/types/database";

interface AdminPaymentLinksManagerProps {
  paymentLinks: PaymentLink[];
  setPaymentLinks: React.Dispatch<React.SetStateAction<PaymentLink[]>>;
  plans: Plan[];
  courses: CourseWithCurriculum[];
  payments: Payment[];
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
}

export function AdminPaymentLinksManager({
  paymentLinks,
  setPaymentLinks,
  plans,
  courses,
  payments,
  callAdminApi,
  notify,
}: AdminPaymentLinksManagerProps) {
  const [showModal, setShowModal] = useState(false);
  const [editingLink, setEditingLink] = useState<PaymentLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activePlans = useMemo(
    () => plans.filter((p) => p.is_active),
    [plans]
  );
  const activeCourses = useMemo(
    () => courses.filter((c) => c.is_published),
    [courses]
  );

  const defaultProductKey = activePlans[0]
    ? `plan:${activePlans[0].id}`
    : activeCourses[0]
    ? `course:${activeCourses[0].id}`
    : "";

  const [form, setForm] = useState({
    title: "",
    slug: "",
    slugManuallyEdited: false,
    productMode: (defaultProductKey ? "catalog" : "custom") as "catalog" | "custom",
    productKey: defaultProductKey,
    customProductName: "",
    amountReais: activePlans[0]
      ? (activePlans[0].price_cents / 100).toFixed(2)
      : activeCourses[0]
      ? (activeCourses[0].price_cents / 100).toFixed(2)
      : "97.00",
    description: "",
    acceptPix: true,
    acceptCard: true,
    isActive: true,
  });

  function resolveProductInfo(productKey: string): {
    itemType: "plan" | "course";
    planId: string | null;
    courseId: string | null;
    title: string;
    priceCents: number;
  } | null {
    const [kind, id] = productKey.split(":");
    if (kind === "plan") {
      const pl = plans.find((p) => p.id === id);
      if (!pl) return null;
      return {
        itemType: "plan",
        planId: pl.id,
        courseId: null,
        title: pl.name,
        priceCents: pl.price_cents,
      };
    }
    if (kind === "course") {
      const cr = courses.find((c) => c.id === id);
      if (!cr) return null;
      return {
        itemType: "course",
        planId: null,
        courseId: cr.id,
        title: cr.title,
        priceCents: cr.price_cents,
      };
    }
    return null;
  }

  function openNewModal() {
    setEditingLink(null);
    const firstKey = activePlans[0]
      ? `plan:${activePlans[0].id}`
      : activeCourses[0]
      ? `course:${activeCourses[0].id}`
      : "";
    const prod = firstKey ? resolveProductInfo(firstKey) : null;
    setForm({
      title: "",
      slug: "",
      slugManuallyEdited: false,
      productMode: firstKey ? "catalog" : "custom",
      productKey: firstKey,
      customProductName: "",
      amountReais: prod ? (prod.priceCents / 100).toFixed(2) : "97.00",
      description: "",
      acceptPix: true,
      acceptCard: true,
      isActive: true,
    });
    setShowModal(true);
  }

  function openEditModal(link: PaymentLink) {
    setEditingLink(link);
    const isCustom = link.item_type === "custom";
    const productKey =
      link.item_type === "course" && link.course_id
        ? `course:${link.course_id}`
        : link.plan_id
        ? `plan:${link.plan_id}`
        : defaultProductKey;
    const methods = Array.isArray(link.accepted_methods)
      ? link.accepted_methods
      : ["pix", "credit_card"];
    setForm({
      title: link.title,
      slug: link.slug,
      slugManuallyEdited: true,
      productMode: isCustom ? "custom" : "catalog",
      productKey,
      customProductName: link.custom_product_name || (isCustom ? link.title : ""),
      amountReais: (link.amount_cents / 100).toFixed(2),
      description: link.description || "",
      acceptPix: methods.includes("pix"),
      acceptCard: methods.includes("credit_card"),
      isActive: link.is_active,
    });
    setShowModal(true);
  }

  async function handleSaveLink(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      notify("Informe o título do link de pagamento.");
      return;
    }

    const isCustomMode = form.productMode === "custom";
    const cleanCustomName = form.customProductName.trim();
    const prod = !isCustomMode ? resolveProductInfo(form.productKey) : null;

    if (isCustomMode && !cleanCustomName) {
      notify("Digite o nome do produto avulso.");
      return;
    }
    if (!isCustomMode && !prod) {
      notify("Selecione um produto ativo ou mude para Avulso.");
      return;
    }

    const parsedReais = Number(form.amountReais.replace(",", ".")) || 0;
    const amountCents = Math.round(parsedReais * 100);
    if (amountCents < 100) {
      notify("O valor mínimo para pagamento é R$ 1,00.");
      return;
    }

    const acceptedMethods: ("pix" | "credit_card")[] = [];
    if (form.acceptPix) acceptedMethods.push("pix");
    if (form.acceptCard) acceptedMethods.push("credit_card");
    if (acceptedMethods.length === 0) {
      notify("Selecione ao menos Pix ou Cartão de Crédito.");
      return;
    }

    const cleanSlug =
      slugifyLinkTitle(form.slug || cleanTitle) ||
      `link-${Date.now().toString(36)}`;

    const payloadItemType = isCustomMode ? "custom" : prod!.itemType;
    const payloadPlanId = isCustomMode ? null : prod!.planId;
    const payloadCourseId = isCustomMode ? null : prod!.courseId;
    const payloadCustomName = isCustomMode ? cleanCustomName : null;

    setSaving(true);
    const res = await callAdminApi("upsert_payment_link", {
      ...(editingLink ? { id: editingLink.id } : {}),
      title: cleanTitle,
      slug: cleanSlug,
      description: form.description.trim(),
      item_type: payloadItemType,
      plan_id: payloadPlanId,
      course_id: payloadCourseId,
      custom_product_name: payloadCustomName,
      amount_cents: amountCents,
      accepted_methods: acceptedMethods,
      is_active: form.isActive,
    });
    setSaving(false);

    if (!res) return;

    const saved: PaymentLink =
      (res.data as PaymentLink | undefined) || {
        id: editingLink?.id || `plink-${Date.now()}`,
        slug: cleanSlug,
        title: cleanTitle,
        description: form.description.trim(),
        item_type: payloadItemType,
        plan_id: payloadPlanId,
        course_id: payloadCourseId,
        custom_product_name: payloadCustomName,
        amount_cents: amountCents,
        accepted_methods: acceptedMethods,
        is_active: form.isActive,
        created_at: editingLink?.created_at || new Date().toISOString(),
      };

    setPaymentLinks((prev) =>
      editingLink
        ? prev.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...prev]
    );
    setShowModal(false);
    setEditingLink(null);
    notify(
      editingLink
        ? "Link de pagamento atualizado!"
        : "Link de pagamento gerado e pronto para compartilhar!"
    );
  }

  function handleCopyLinkUrl(link: PaymentLink) {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/pagar/${link.slug}`
        : `/pagar/${link.slug}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedId(link.id);
    notify("Link de pagamento copiado!");
    setTimeout(() => {
      setCopiedId((curr) => (curr === link.id ? null : curr));
    }, 2200);
  }

  function getLinkProductName(link: PaymentLink): string {
    if (link.item_type === "custom") {
      return link.custom_product_name || link.title;
    }
    if (link.item_type === "plan" && link.plan_id) {
      return plans.find((p) => p.id === link.plan_id)?.name || "Plano / Mentoria";
    }
    if (link.item_type === "course" && link.course_id) {
      return courses.find((c) => c.id === link.course_id)?.title || "Curso";
    }
    return link.custom_product_name || "Produto Avulso";
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Links de Pagamento Direto
          </h2>
          <p className="text-xs text-zinc-600">
            Gere um link vinculando um produto ativo ou digitando um produto avulso. O
            cliente preenche apenas <strong>Nome e CPF</strong> e paga via Pix ou
            Cartão.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="h-10 px-4 rounded-xl bg-zinc-950 border border-[#0be80b]/70 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:bg-emerald-700 transition shrink-0"
        >
          <Plus className="w-4 h-4 text-[#0be80b]" />
          Gerar Link de Pagamento
        </button>
      </div>

      {paymentLinks.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-300 p-8 text-center space-y-2 shadow-sm">
          <Link2 className="w-7 h-7 text-emerald-700 mx-auto" />
          <p className="font-bold text-sm text-zinc-900">
            Nenhum link de pagamento criado ainda.
          </p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Crie seu primeiro link para enviar por WhatsApp ou Instagram — o cliente
            informa apenas Nome e CPF para gerar Pix ou Cartão.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {paymentLinks.map((link) => {
            const linkedPayments = payments.filter(
              (p) => p.payment_link_id === link.id
            );
            const paidCount = linkedPayments.filter(
              (p) => p.status === "approved"
            ).length;
            const revenueCents = linkedPayments
              .filter((p) => p.status === "approved")
              .reduce((sum, p) => sum + p.amount_cents, 0);

            return (
              <div
                key={link.id}
                className="bg-white rounded-2xl border border-zinc-300 p-4 sm:p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-extrabold text-sm sm:text-base text-zinc-950">
                        {link.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                          link.is_active
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-zinc-100 border-zinc-300 text-zinc-600"
                        }`}
                      >
                        {link.is_active ? "Ativo" : "Pausado"}
                      </span>
                      {link.item_type === "custom" && (
                        <span className="px-2 py-0.5 rounded-full bg-zinc-950 text-[#0be80b] text-[10px] font-bold uppercase">
                          Avulso
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-zinc-900">
                        {getLinkProductName(link)}
                      </span>
                      <span>·</span>
                      <span className="font-display font-extrabold text-emerald-700">
                        {formatBRL(link.amount_cents)}
                      </span>
                      <span>·</span>
                      <span>Criado em {formatDateBR(link.created_at)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                      {(link.accepted_methods || ["pix", "credit_card"]).includes(
                        "pix"
                      ) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 font-semibold text-zinc-700">
                          <PixIcon className="w-3.5 h-3.5" />
                          Pix
                        </span>
                      )}
                      {(link.accepted_methods || ["pix", "credit_card"]).includes(
                        "credit_card"
                      ) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 font-semibold text-zinc-700">
                          <CardIcon className="w-3.5 h-3.5" />
                          Cartão
                        </span>
                      )}
                      {paidCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                          {paidCount} pago(s) · {formatBRL(revenueCents)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyLinkUrl(link)}
                      className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                        copiedId === link.id
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "bg-zinc-950 border-zinc-950 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {copiedId === link.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#0be80b]" />
                          Copiar Link
                        </>
                      )}
                    </button>

                    <a
                      href={`/pagar/${link.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1"
                    >
                      Abrir
                      <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
                    </a>

                    <button
                      type="button"
                      onClick={() => openEditModal(link)}
                      className="h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await callAdminApi("toggle_payment_link", {
                          id: link.id,
                          is_active: !link.is_active,
                        });
                        if (res) {
                          setPaymentLinks((prev) =>
                            prev.map((item) =>
                              item.id === link.id
                                ? { ...item, is_active: !item.is_active }
                                : item
                            )
                          );
                          notify(
                            link.is_active ? "Link pausado." : "Link reativado!"
                          );
                        }
                      }}
                      className="h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800"
                    >
                      {link.is_active ? "Pausar" : "Ativar"}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await callAdminApi("delete_payment_link", {
                          id: link.id,
                        });
                        if (res) {
                          setPaymentLinks((prev) =>
                            prev.filter((item) => item.id !== link.id)
                          );
                          notify("Link removido.");
                        }
                      }}
                      title="Excluir link"
                      className="h-9 w-9 rounded-xl border border-red-200 bg-red-50 text-red-600 inline-flex items-center justify-center hover:bg-red-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2 text-[11px] font-mono text-zinc-700 flex items-center justify-between gap-2 truncate">
                  <span className="truncate">/pagar/{link.slug}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================= MODAL CRIAR / EDITAR LINK DE PAGAMENTO ================= */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            onClick={() => setShowModal(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
          />
          <form
            onSubmit={handleSaveLink}
            role="dialog"
            aria-modal="true"
            aria-label="Configurar link de pagamento"
            className="relative z-10 w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl border border-zinc-300 shadow-2xl flex flex-col overflow-hidden animate-slow-enter"
          >
            <div className="px-5 py-4 bg-white border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" href="" />
                <div className="min-w-0 border-l border-zinc-200 pl-3">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Link Direto · Nome + CPF
                  </div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-zinc-950 truncate">
                    {editingLink
                      ? "Editar Link de Pagamento"
                      : "Gerar Link de Pagamento"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-9 h-9 rounded-xl border border-zinc-300 bg-zinc-50 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                  Título exibido para o cliente *
                </label>
                <input
                  required
                  placeholder="Ex: Mentoria Turma VIP"
                  value={form.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((f) => ({
                      ...f,
                      title: nextTitle,
                      slug: f.slugManuallyEdited
                        ? f.slug
                        : slugifyLinkTitle(nextTitle),
                    }));
                  }}
                  className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-semibold focus:bg-white focus:outline-none focus:border-zinc-950"
                />
              </div>

              {/* Escolha entre Produto Ativo cadastrado OU Produto Avulso digitado */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase text-zinc-600">
                  Tipo de produto *
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, productMode: "catalog" }))
                    }
                    className={`h-10 px-3 rounded-xl border-2 text-xs font-bold transition ${
                      form.productMode === "catalog"
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700 hover:border-zinc-400"
                    }`}
                  >
                    Produto Ativo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, productMode: "custom" }))
                    }
                    className={`h-10 px-3 rounded-xl border-2 text-xs font-bold transition ${
                      form.productMode === "custom"
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700 hover:border-zinc-400"
                    }`}
                  >
                    Avulso (Digitar nome)
                  </button>
                </div>

                {form.productMode === "catalog" ? (
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                      Selecionar produto ativo *
                    </label>
                    <select
                      required
                      value={form.productKey}
                      onChange={(e) => {
                        const nextKey = e.target.value;
                        const info = resolveProductInfo(nextKey);
                        setForm((f) => ({
                          ...f,
                          productKey: nextKey,
                          amountReais: info
                            ? (info.priceCents / 100).toFixed(2)
                            : f.amountReais,
                        }));
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-semibold text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-950"
                    >
                      {activePlans.length > 0 && (
                        <optgroup label="Planos & Mentorias Ativos">
                          {activePlans.map((pl) => (
                            <option key={pl.id} value={`plan:${pl.id}`}>
                              {pl.name} ({formatBRL(pl.price_cents)})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {activeCourses.length > 0 && (
                        <optgroup label="Cursos Ativos">
                          {activeCourses.map((cr) => (
                            <option key={cr.id} value={`course:${cr.id}`}>
                              {cr.title} ({formatBRL(cr.price_cents)})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                      Nome do produto avulso *
                    </label>
                    <input
                      required
                      placeholder="Ex: Diagnóstico Personalizado / Consultoria Extra"
                      value={form.customProductName}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          customProductName: e.target.value,
                        }))
                      }
                      className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-semibold focus:bg-white focus:outline-none focus:border-zinc-950"
                    />
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                    Valor da cobrança (R$) *
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    placeholder="97.00"
                    value={form.amountReais}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, amountReais: e.target.value }))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/70 text-sm font-mono font-bold focus:bg-white focus:outline-none focus:border-zinc-950"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                    Final da URL (/pagar/...)
                  </label>
                  <input
                    type="text"
                    placeholder="mentoria-turma-vip"
                    value={form.slug}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        slugManuallyEdited: true,
                        slug: slugifyLinkTitle(e.target.value),
                      }))
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/70 text-xs font-mono focus:bg-white focus:outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-zinc-600 mb-1">
                  Descrição curta (opcional)
                </label>
                <input
                  placeholder="Ex: Condição especial combinada no atendimento"
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 bg-zinc-50/70 text-xs focus:bg-white focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-zinc-600">
                  Formas aceitas no link
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, acceptPix: !f.acceptPix }))
                    }
                    className={`h-11 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
                      form.acceptPix
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700"
                    }`}
                  >
                    <PixIcon className="w-4 h-4" />
                    Pix
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, acceptCard: !f.acceptCard }))
                    }
                    className={`h-11 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
                      form.acceptCard
                        ? "bg-zinc-950 border-[#0be80b] text-white"
                        : "bg-white border-zinc-300 text-zinc-700"
                    }`}
                  >
                    <CardIcon className="w-4 h-4" />
                    Cartão
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="w-4 h-4 accent-emerald-600"
                />
                Link ativo imediatamente
              </label>
            </div>

            <div className="px-5 py-4 bg-zinc-50 border-t border-zinc-200 flex gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="h-11 px-4 rounded-xl border border-zinc-300 bg-white text-zinc-800 text-xs font-bold hover:bg-zinc-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-11 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition disabled:opacity-60"
              >
                {saving
                  ? "Salvando..."
                  : editingLink
                  ? "Salvar Alterações"
                  : "Gerar Link de Pagamento"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
