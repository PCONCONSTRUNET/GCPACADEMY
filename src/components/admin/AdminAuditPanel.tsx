"use client";

import { useMemo, useState } from "react";
import {
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { downloadAuditPdf } from "@/lib/audit-pdf";
import {
  AUDIT_CATEGORY_LABELS,
  describeAuditLogPt,
} from "@/lib/audit-pt";
import type { AuditCategory, AuditLogEntry } from "@/lib/cloudflare/audit";
import { formatDateTimeSecondsBR } from "@/lib/format";

interface AdminAuditPanelProps {
  initialLogs: AuditLogEntry[];
  notify: (msg: string) => void;
}

const CATEGORY_BADGE: Record<AuditCategory, string> = {
  admin: "bg-indigo-50 border-indigo-200 text-indigo-800",
  payment: "bg-emerald-50 border-emerald-200 text-emerald-800",
  member: "bg-sky-50 border-sky-200 text-sky-800",
  security: "bg-amber-50 border-amber-200 text-amber-800",
  auth: "bg-purple-50 border-purple-200 text-purple-800",
  system: "bg-zinc-100 border-zinc-300 text-zinc-700",
};

export function AdminAuditPanel({ initialLogs, notify }: AdminAuditPanelProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>(initialLogs);
  const [category, setCategory] = useState<"all" | AuditCategory>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (category !== "all" && log.category !== category) return false;
      if (!q) return true;
      const pt = describeAuditLogPt(log);
      return (
        pt.titlePt.toLowerCase().includes(q) ||
        pt.rolePt.toLowerCase().includes(q) ||
        pt.detailsPt.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.actor_email || "").toLowerCase().includes(q) ||
        (log.entity_id || "").toLowerCase().includes(q) ||
        (log.ip_address || "").toLowerCase().includes(q)
      );
    });
  }, [logs, category, query]);

  async function handleRefresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/audit?limit=250", { cache: "no-store" });
      if (!res.ok) {
        notify("Não foi possível atualizar os logs de auditoria.");
        return;
      }
      const data = (await res.json()) as { logs?: AuditLogEntry[] };
      setLogs(data.logs || []);
      notify("Registros de auditoria atualizados!");
    } catch {
      notify("Erro de conexão ao consultar auditoria.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadPdf() {
    setExportingPdf(true);
    try {
      await downloadAuditPdf({
        logs: filtered,
        filterLabel: AUDIT_CATEGORY_LABELS[category],
      });
      notify("Relatório PDF da auditoria gerado!");
    } catch {
      notify("Não foi possível gerar o PDF da auditoria agora.");
    } finally {
      setExportingPdf(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      "ID",
      "Data/Hora (BRT)",
      "Categoria",
      "Ação",
      "Código Técnico",
      "Responsável (E-mail)",
      "Perfil",
      "ID Entidade",
      "IP",
      "Resumo",
    ];
    const escape = (val: string | null | undefined) =>
      `"${String(val || "").replace(/"/g, '""')}"`;

    const rows = filtered.map((l) => {
      const pt = describeAuditLogPt(l);
      return [
        escape(l.id),
        escape(formatDateTimeSecondsBR(l.created_at)),
        escape(AUDIT_CATEGORY_LABELS[l.category] || l.category),
        escape(pt.titlePt),
        escape(l.action),
        escape(l.actor_email),
        escape(pt.rolePt),
        escape(l.entity_id),
        escape(l.ip_address),
        escape(pt.detailsPt),
      ].join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria-gcp-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Planilha CSV de auditoria exportada!");
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-zinc-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-950 text-[#0be80b] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-zinc-950">
                Auditoria Geral &amp; Conformidade (LGPD)
              </h2>
              <p className="text-xs text-zinc-500">
                Histórico completo em português de logins, edições, exclusões, pagamentos, notificações e verificações de segurança.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="h-10 px-3.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-10 px-3.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="h-10 px-3.5 rounded-xl bg-zinc-950 hover:bg-emerald-700 text-xs font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-60 transition"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0be80b]" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#0be80b]" />
              )}
              Baixar PDF
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por ação, e-mail, IP ou descrição..."
              className="w-full h-10 pl-10 pr-3.5 rounded-xl border border-zinc-300 text-sm bg-white"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(AUDIT_CATEGORY_LABELS) as Array<"all" | AuditCategory>).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`h-10 px-3 rounded-xl text-xs font-bold border transition ${
                  category === cat
                    ? "bg-zinc-950 text-white border-zinc-950"
                    : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                {AUDIT_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-zinc-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">
            Nenhum evento de auditoria registrado para este filtro ainda.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200/80">
            {filtered.map((log) => {
              const pt = describeAuditLogPt(log);
              return (
                <div
                  key={log.id}
                  className="p-3.5 sm:p-4 hover:bg-zinc-50/70 transition space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${
                          CATEGORY_BADGE[log.category] || CATEGORY_BADGE.system
                        }`}
                      >
                        {AUDIT_CATEGORY_LABELS[log.category] || log.category}
                      </span>
                      <span className="text-sm font-bold text-zinc-950">
                        {pt.titlePt}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-zinc-500">
                      {formatDateTimeSecondsBR(log.created_at)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                    {log.actor_email && (
                      <span>
                        Responsável: <strong className="text-zinc-900">{log.actor_email}</strong>
                      </span>
                    )}
                    <span>Perfil: {pt.rolePt}</span>
                    {log.ip_address && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        IP: {log.ip_address}
                      </span>
                    )}
                    {log.entity_id && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        Ref.: {log.entity_id}
                      </span>
                    )}
                  </div>

                  {pt.detailsPt && (
                    <div className="text-xs bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-2 text-zinc-700">
                      {pt.detailsPt}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
