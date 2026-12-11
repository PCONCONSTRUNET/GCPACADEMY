"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  ImagePlus,
  Link2,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { SocialLink } from "@/types/database";

interface AdminSocialLinksPanelProps {
  socialLinks: SocialLink[];
  setSocialLinks: React.Dispatch<React.SetStateAction<SocialLink[]>>;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
}

export function AdminSocialLinksPanel({
  socialLinks,
  setSocialLinks,
  callAdminApi,
  notify,
}: AdminSocialLinksPanelProps) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SocialLink | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    url: "/",
    icon_url: "/images/gcp-academy-logo.png",
    sort_order: "1",
    is_featured: false,
    is_active: true,
  });

  function openNew() {
    setEditing(null);
    setForm({
      title: "",
      subtitle: "",
      url: "/",
      icon_url: "/images/gcp-academy-logo.png",
      sort_order: String(socialLinks.length + 1),
      is_featured: false,
      is_active: true,
    });
    setShowModal(true);
  }

  function openEdit(item: SocialLink) {
    setEditing(item);
    setForm({
      title: item.title,
      subtitle: item.subtitle || "",
      url: item.url,
      icon_url: item.icon_url || "",
      sort_order: String(item.sort_order),
      is_featured: item.is_featured,
      is_active: item.is_active,
    });
    setShowModal(true);
  }

  async function handleUploadIcon(file: File) {
    const supabase = createClient();
    if (!supabase) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setForm((f) => ({ ...f, icon_url: reader.result as string }));
          notify("Ícone carregado!");
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `social/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const { error } = await supabase.storage.from("media").upload(filePath, file, {
        upsert: true,
      });
      if (error) {
        notify("Erro ao enviar imagem. Cole uma URL direta se preferir.");
        return;
      }
      const { data: pub } = supabase.storage.from("media").getPublicUrl(filePath);
      setForm((f) => ({ ...f, icon_url: pub.publicUrl }));
      notify("Imagem do ícone enviada!");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...(editing ? { id: editing.id } : {}),
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      url: form.url.trim(),
      icon_url: form.icon_url.trim() || null,
      sort_order: Number(form.sort_order) || 0,
      is_featured: form.is_featured,
      is_active: form.is_active,
    };

    const res = await callAdminApi("upsert_social_link", payload);
    if (!res) return;

    const saved = (res.data as SocialLink | undefined) || {
      ...payload,
      id: editing?.id || `soc-${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    setSocialLinks((prev) => {
      const next = editing
        ? prev.map((s) => (s.id === editing.id ? saved : s))
        : [...prev, saved];
      return [...next].sort((a, b) => a.sort_order - b.sort_order);
    });

    setShowModal(false);
    notify(editing ? "Botão atualizado em /redes!" : "Botão adicionado em /redes!");
  }

  if (showModal) {
    return (
      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </button>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                Página /redes
              </div>
              <h3 className="font-display text-xl font-bold text-zinc-950">
                {editing ? "Editar Botão (/redes)" : "Novo Botão (/redes)"}
              </h3>
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Título do Botão *
            </label>
            <input
              required
              placeholder="Ex: Conhecer a GCP ACADEMY"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Subtítulo (opcional)
            </label>
            <input
              placeholder="Ex: Curso completo do zero ao avançado"
              value={form.subtitle}
              onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
            Link de Destino *
          </label>
          <input
            required
            placeholder="Ex: / ou /planos ou https://wa.me/..."
            value={form.url}
            onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
            className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
          />
        </div>

        {/* Imagem do Ícone */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-zinc-600">
            Imagem do Ícone (opcional)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-12 h-12 rounded-xl border border-zinc-200 bg-zinc-50 p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {form.icon_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={form.icon_url}
                  alt="Ícone"
                  className="w-full h-full object-contain rounded"
                />
              ) : (
                <Link2 className="w-5 h-5 text-zinc-400" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer hover:bg-zinc-100">
                <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                {uploading ? "Enviando..." : "Enviar Ícone"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadIcon(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    icon_url: "/images/gcp-academy-logo.png",
                  }))
                }
                className="h-9 px-3 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Usar Logo GCP
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    icon_url: "",
                  }))
                }
                className="h-9 px-3 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Ícone Automático
              </button>
            </div>
          </div>
          <input
            type="text"
            placeholder="Deixe vazio para ícone automático (Telegram, WhatsApp, Instagram)"
            value={form.icon_url}
            onChange={(e) => setForm((f) => ({ ...f, icon_url: e.target.value }))}
            className="w-full h-10 px-3 rounded-xl border border-zinc-300 text-xs"
          />
        </div>

        <div className="grid grid-cols-3 gap-3 items-center pt-1">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Ordem
            </label>
            <input
              type="number"
              value={form.sort_order}
              onChange={(e) =>
                setForm((f) => ({ ...f, sort_order: e.target.value }))
              }
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 text-xs font-bold"
            />
          </div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 pt-4">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_featured: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Destaque
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 pt-4">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_active: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Ativo
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowModal(false)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            Salvar Botão
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 inline-flex items-center gap-1">
            <Link2 className="w-3.5 h-3.5" />
            Página Bio / Linktree
          </span>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Botões e Links da Rota /redes
          </h2>
          <p className="text-xs text-zinc-500">
            Configure os botões, links e imagens dos ícones exibidos em <code>/redes</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/redes"
            target="_blank"
            className="h-9 px-3 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-700 inline-flex items-center gap-1.5 hover:bg-zinc-100"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ver /redes
          </Link>
          <button
            type="button"
            onClick={openNew}
            className="h-9 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-[#0be80b]" />
            Novo Botão
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {socialLinks.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl border border-zinc-200 p-3.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-zinc-50 border border-zinc-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                {item.icon_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.icon_url}
                    alt={item.title}
                    className="w-full h-full object-contain rounded"
                  />
                ) : (
                  <Link2 className="w-4 h-4 text-zinc-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm text-zinc-950 truncate">
                    {item.title}
                  </span>
                  {item.is_featured && (
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                  )}
                </div>
                <div className="text-[11px] text-zinc-500 truncate">
                  Ordem {item.sort_order} · {item.url}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="h-8 px-2.5 rounded-lg border border-zinc-200 text-xs font-bold text-zinc-700 inline-flex items-center gap-1 hover:bg-zinc-50"
              >
                <Pencil className="w-3 h-3" />
                Editar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await callAdminApi("delete_social_link", { id: item.id });
                  if (res) {
                    setSocialLinks((prev) => prev.filter((s) => s.id !== item.id));
                    notify("Botão removido.");
                  }
                }}
                className="h-8 w-8 rounded-lg border border-red-200 text-red-600 inline-flex items-center justify-center hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
