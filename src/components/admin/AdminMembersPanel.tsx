"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  FileEdit,
  History,
  KeyRound,
  Pencil,
  Search,
  User,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { PaymentMethodIcon } from "@/components/PaymentMethodIcon";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { formatBRL, formatCpfInput, formatDateBR, formatDateTimeBR, formatPhoneInput } from "@/lib/format";
import { getPaymentCancellationDisplay } from "@/lib/payment-reasons";
import type {
  CourseWithCurriculum,
  Enrollment,
  LessonProgress,
  Payment,
  Plan,
  Profile,
  ProfileChangeRequest,
  Subscription,
} from "@/types/database";

interface AdminMembersPanelProps {
  members: Profile[];
  setMembers: React.Dispatch<React.SetStateAction<Profile[]>>;
  courses: CourseWithCurriculum[];
  plans: Plan[];
  subscriptions: Subscription[];
  setSubscriptions: React.Dispatch<React.SetStateAction<Subscription[]>>;
  enrollments: Enrollment[];
  setEnrollments: React.Dispatch<React.SetStateAction<Enrollment[]>>;
  payments: Payment[];
  lessonProgress: LessonProgress[];
  profileChangeRequests: ProfileChangeRequest[];
  setProfileChangeRequests: React.Dispatch<React.SetStateAction<ProfileChangeRequest[]>>;
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
  initialClientId?: string | null;
  initialClientTab?: "dados" | "cursos" | "assinatura" | "pagamentos";
  onClearInitialClient?: () => void;
}

export function AdminMembersPanel({
  members,
  setMembers,
  courses,
  plans,
  subscriptions,
  setSubscriptions,
  enrollments,
  setEnrollments,
  payments,
  lessonProgress,
  profileChangeRequests,
  setProfileChangeRequests,
  callAdminApi,
  notify,
  initialClientId = null,
  initialClientTab = "dados",
  onClearInitialClient,
}: AdminMembersPanelProps) {
  const preselectedClient = initialClientId
    ? members.find((m) => m.id === initialClientId) || null
    : null;

  const [viewMode, setViewMode] = useState<"clients" | "active_members" | "change_requests">("clients");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "blocked">("all");
  const [changeNotesMap, setChangeNotesMap] = useState<Record<string, string>>({});

  // Controle Individual do Perfil do Cliente
  const [selectedClient, setSelectedClient] = useState<Profile | null>(preselectedClient);
  const [clientTab, setClientTab] = useState<"dados" | "cursos" | "assinatura" | "pagamentos">(
    initialClientTab
  );
  const [editingDados, setEditingDados] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [editName, setEditName] = useState(preselectedClient?.full_name || "");
  const [editEmail, setEditEmail] = useState(preselectedClient?.email || "");
  const [editCpf, setEditCpf] = useState(preselectedClient?.cpf || "");
  const [editPhone, setEditPhone] = useState(preselectedClient?.phone || "");
  const [grantPlanId, setGrantPlanId] = useState(plans[0]?.id || "");
  const [grantDays, setGrantDays] = useState("30");

  const pendingChangeCount = profileChangeRequests.filter((r) => r.status === "pending").length;

  const activeUserIds = useMemo(() => {
    const set = new Set<string>();
    const now = new Date();
    subscriptions.forEach((s) => {
      if (
        s.status === "active" &&
        (!s.current_period_end || new Date(s.current_period_end) > now)
      ) {
        set.add(s.user_id);
      }
    });
    enrollments.forEach((e) => {
      if (e.status === "active" && (!e.expires_at || new Date(e.expires_at) > now)) {
        set.add(e.user_id);
      }
    });
    return set;
  }, [subscriptions, enrollments]);

  const displayedList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (viewMode === "active_members" && !activeUserIds.has(m.id)) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.phone || "").toLowerCase().includes(q)
      );
    });
  }, [members, viewMode, activeUserIds, statusFilter, search]);

  function openClientProfile(client: Profile) {
    setSelectedClient(client);
    setClientTab("dados");
    setEditingDados(false);
    setExpandedCourseId(null);
    setCopiedField(null);
    setEditName(client.full_name || "");
    setEditEmail(client.email || "");
    setEditCpf(client.cpf || "");
    setEditPhone(client.phone || "");
    setGrantPlanId(plans[0]?.id || "");
  }

  function handleCopyClientValue(key: string, value: string, label: string) {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    notify(`${label} copiado!`);
    setTimeout(() => {
      setCopiedField((curr) => (curr === key ? null : curr));
    }, 2000);
  }

  async function handleSaveClientProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient) return;
    const nextEmail = editEmail.trim().toLowerCase();
    const res = await callAdminApi("update_member_profile", {
      user_id: selectedClient.id,
      full_name: editName.trim(),
      email: nextEmail,
      cpf: editCpf.trim() || null,
      phone: editPhone.trim(),
    });
    if (!res) return;

    setMembers((prev) =>
      prev.map((m) =>
        m.id === selectedClient.id
          ? {
              ...m,
              full_name: editName.trim(),
              email: nextEmail || m.email,
              cpf: editCpf.trim() || null,
              phone: editPhone.trim() || null,
            }
          : m
      )
    );
    setSelectedClient((c) =>
      c
        ? {
            ...c,
            full_name: editName.trim(),
            email: nextEmail || c.email,
            cpf: editCpf.trim() || null,
            phone: editPhone.trim() || null,
          }
        : null
    );
    setEditingDados(false);
    notify("Dados do cliente atualizados!");
  }

  async function handleReviewProfileChange(
    req: ProfileChangeRequest,
    decision: "approved" | "rejected"
  ) {
    const adminNotes = (changeNotesMap[req.id] || "").trim() || null;
    const res = await callAdminApi("review_profile_change", {
      request_id: req.id,
      status: decision,
      admin_notes: adminNotes,
    });
    if (!res) return;

    setProfileChangeRequests((prev) =>
      prev.map((item) =>
        item.id === req.id
          ? {
              ...item,
              status: decision,
              admin_notes: adminNotes,
              reviewed_at: new Date().toISOString(),
            }
          : item
      )
    );

    if (decision === "approved") {
      const nextVal = req.requested_value.trim();
      setMembers((prev) =>
        prev.map((m) => {
          if (m.id !== req.user_id) return m;
          if (req.field_name === "email") return { ...m, email: nextVal.toLowerCase() };
          if (req.field_name === "full_name") return { ...m, full_name: nextVal };
          if (req.field_name === "cpf") return { ...m, cpf: nextVal };
          return m;
        })
      );
    }

    notify(
      decision === "approved"
        ? "Solicitação aprovada e cadastro atualizado!"
        : "Solicitação de alteração recusada."
    );
  }

  async function handleToggleClientStatus(client: Profile) {
    const nextStatus = client.status === "active" ? "blocked" : "active";
    const res = await callAdminApi("toggle_member_status", {
      user_id: client.id,
      status: nextStatus,
    });
    if (!res) return;
    setMembers((prev) =>
      prev.map((m) => (m.id === client.id ? { ...m, status: nextStatus } : m))
    );
    if (selectedClient?.id === client.id) {
      setSelectedClient({ ...client, status: nextStatus });
    }
    notify(nextStatus === "blocked" ? "Acesso do cliente bloqueado." : "Cliente reativado!");
  }

  async function handleToggleCourseForClient(
    clientId: string,
    courseId: string,
    currentlyHasDirect: boolean
  ) {
    if (currentlyHasDirect) {
      const res = await callAdminApi("revoke_course_access", {
        user_id: clientId,
        course_id: courseId,
      });
      if (!res) return;
      setEnrollments((prev) =>
        prev.map((e) =>
          e.user_id === clientId && e.course_id === courseId
            ? { ...e, status: "revoked" }
            : e
        )
      );
      notify("Acesso ao curso revogado.");
    } else {
      const res = await callAdminApi("grant_course_access", {
        user_id: clientId,
        course_id: courseId,
      });
      if (!res) return;
      setEnrollments((prev) => [
        ...prev.filter((e) => !(e.user_id === clientId && e.course_id === courseId)),
        {
          id: `enr-${Date.now()}`,
          user_id: clientId,
          course_id: courseId,
          source: "manual",
          status: "active",
          expires_at: null,
          created_at: new Date().toISOString(),
        },
      ]);
      notify("Curso liberado na área de membros do cliente!");
    }
  }

  async function handleGrantSubscriptionForClient(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient || !grantPlanId) return;
    const days = Number(grantDays) || 30;
    const res = await callAdminApi("grant_subscription", {
      user_id: selectedClient.id,
      plan_id: grantPlanId,
      days,
    });
    if (!res) return;

    const end = new Date();
    end.setDate(end.getDate() + days);
    const created = (res.data as Subscription | undefined) || {
      id: `sub-${Date.now()}`,
      user_id: selectedClient.id,
      plan_id: grantPlanId,
      status: "active",
      mp_preapproval_id: null,
      current_period_start: new Date().toISOString(),
      current_period_end: end.toISOString(),
      cancel_at_period_end: false,
      created_at: new Date().toISOString(),
    };
    setSubscriptions((prev) => [created, ...prev]);
    notify(`Assinatura liberada por ${days} dias!`);
  }

  if (selectedClient) {
    const clientSubscriptions = subscriptions
      .filter((s) => s.user_id === selectedClient.id)
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    const activeClientSub = clientSubscriptions.find(
      (s) =>
        s.status === "active" &&
        (!s.current_period_end || new Date(s.current_period_end) > new Date())
    );
    const clientPayments = payments
      .filter((p) => p.user_id === selectedClient.id)
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    const clientApprovedPayments = clientPayments.filter(
      (p) => p.status === "approved"
    );
    const clientTotalSpentCents = clientApprovedPayments.reduce(
      (sum, p) => sum + p.amount_cents,
      0
    );
    const clientChanges = profileChangeRequests
      .filter((r) => r.user_id === selectedClient.id)
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

    const unlockedCourseCount = courses.filter((course) => {
      const hasDirect = enrollments.some(
        (e) =>
          e.user_id === selectedClient.id &&
          e.course_id === course.id &&
          e.status === "active"
      );
      const hasSubAccess = course.included_in_subscription && Boolean(activeClientSub);
      return hasDirect || hasSubAccess;
    }).length;

    const totalAllLessons = courses.reduce(
      (sum, c) => sum + c.modules.reduce((ms, m) => ms + m.lessons.length, 0),
      0
    );
    const completedAllLessons = lessonProgress.filter(
      (lp) => lp.user_id === selectedClient.id && lp.completed
    ).length;
    const overallProgressPercent =
      totalAllLessons > 0
        ? Math.min(100, Math.round((completedAllLessons / totalAllLessons) * 100))
        : 0;

    const initials = (selectedClient.full_name || selectedClient.email || "CL")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("");

    const phoneDigits = (selectedClient.phone || "").replace(/\D/g, "");
    const whatsappHref =
      phoneDigits.length >= 10
        ? `https://wa.me/${phoneDigits.startsWith("55") ? phoneDigits : `55${phoneDigits}`}`
        : null;

    const copyableFields = [
      { key: "name", label: "Nome completo", value: selectedClient.full_name || "" },
      { key: "email", label: "E-mail", value: selectedClient.email },
      { key: "phone", label: "WhatsApp", value: selectedClient.phone || "" },
      { key: "cpf", label: "CPF", value: selectedClient.cpf || "" },
      { key: "id", label: "ID da Conta", value: selectedClient.id },
    ];

    const summaryText = [
      `Nome: ${selectedClient.full_name || "Não informado"}`,
      `E-mail: ${selectedClient.email}`,
      `WhatsApp: ${selectedClient.phone || "Não informado"}`,
      `CPF: ${selectedClient.cpf || "Não informado"}`,
      `ID: ${selectedClient.id}`,
    ].join("\n");

    return (
      <div className="space-y-4">
        {/* Barra superior de retorno + ações */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSelectedClient(null);
              onClearInitialClient?.();
            }}
            className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 shadow-xs inline-flex items-center gap-1.5 hover:bg-zinc-50 hover:border-zinc-400 hover:text-zinc-950 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Clientes
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-xl border border-emerald-400 bg-emerald-50 text-xs font-bold text-emerald-900 shadow-xs inline-flex items-center gap-1.5 hover:bg-emerald-100 transition"
              >
                <WhatsAppIcon className="w-4 h-4" />
                WhatsApp
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            )}
            <button
              type="button"
              onClick={() => handleCopyClientValue("all", summaryText, "Ficha completa")}
              className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 shadow-xs inline-flex items-center gap-1.5 hover:bg-zinc-50 hover:border-zinc-400 transition"
            >
              {copiedField === "all" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar ficha
                </>
              )}
            </button>
            {selectedClient.role !== "admin" && (
              <button
                type="button"
                onClick={() => handleToggleClientStatus(selectedClient)}
                className={`h-9 px-3.5 rounded-xl border text-xs font-bold shadow-xs inline-flex items-center gap-1.5 transition ${
                  selectedClient.status === "active"
                    ? "border-red-300 bg-white text-red-700 hover:bg-red-50"
                    : "border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                }`}
              >
                {selectedClient.status === "active" ? (
                  <>
                    <Ban className="w-3.5 h-3.5" />
                    Bloquear
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" />
                    Reativar
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Identidade enxuta do cliente */}
        <div className="bg-white rounded-2xl border border-zinc-300 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-zinc-950 border border-zinc-800 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-zinc-950 truncate">
                  {selectedClient.full_name || "Sem nome"}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                    selectedClient.status === "active"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "bg-red-50 border-red-300 text-red-700"
                  }`}
                >
                  {selectedClient.status === "active" ? "Ativo" : "Bloqueado"}
                </span>
                {selectedClient.role === "admin" && (
                  <span className="px-2 py-0.5 rounded-md border border-zinc-300 bg-zinc-100 text-zinc-800 text-[11px] font-bold">
                    Admin
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-600 truncate mt-0.5">
                {selectedClient.email} · Cadastro {formatDateBR(selectedClient.created_at)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-zinc-200">
            <div>
              <span className="text-zinc-500 block text-[10px] uppercase font-bold">
                Total Gasto
              </span>
              <strong className="text-zinc-950 font-display text-sm">
                {formatBRL(clientTotalSpentCents)}
              </strong>
            </div>
            <div>
              <span className="text-zinc-500 block text-[10px] uppercase font-bold">
                Progresso
              </span>
              <strong className="text-emerald-700 font-display text-sm">
                {overallProgressPercent}%
              </strong>
            </div>
          </div>
        </div>

        {/* Seletores claros por opção (Dados | Cursos | Assinatura | Pagamentos) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              { id: "dados", label: "Dados", icon: User },
              {
                id: "cursos",
                label: `Cursos (${unlockedCourseCount})`,
                icon: BookOpen,
              },
              {
                id: "assinatura",
                label: activeClientSub ? "Assinatura ✓" : "Assinatura",
                icon: CreditCard,
              },
              {
                id: "pagamentos",
                label: `Pagamentos (${clientPayments.length})`,
                icon: History,
              },
            ] as const
          ).map((t) => {
            const active = clientTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setClientTab(t.id)}
                className={`h-11 px-3.5 rounded-xl border-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition ${
                  active
                    ? "bg-zinc-950 border-[#0be80b] text-white ring-2 ring-[#0be80b]/25 shadow-sm"
                    : "bg-white border-zinc-300 text-zinc-800 shadow-xs hover:border-zinc-400 hover:bg-zinc-50"
                }`}
              >
                <t.icon className={`w-4 h-4 shrink-0 ${active ? "text-[#0be80b]" : "text-zinc-600"}`} />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* ABA 1: SOMENTE DADOS DO CLIENTE (COPIAR + EDITAR/SALVAR) */}
        {clientTab === "dados" && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 bg-zinc-50/70 border-b border-zinc-200 flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-zinc-950">
                  Dados Cadastrais
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingDados((v) => !v)}
                  className={`h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition ${
                    editingDados
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50"
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {editingDados ? "Cancelar edição" : "Editar Dados"}
                </button>
              </div>

              {editingDados ? (
                <form onSubmit={handleSaveClientProfile} className="p-5 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1.5">
                        Nome completo
                      </label>
                      <input
                        required
                        placeholder="Nome completo"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1.5">
                        E-mail de acesso
                      </label>
                      <input
                        required
                        type="email"
                        placeholder="E-mail de acesso"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1.5">
                        WhatsApp
                      </label>
                      <input
                        placeholder="(00) 00000-0000"
                        value={editPhone}
                        onChange={(e) => setEditPhone(formatPhoneInput(e.target.value))}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1.5">
                        CPF
                      </label>
                      <input
                        placeholder="000.000.000-00"
                        value={editCpf}
                        onChange={(e) => setEditCpf(formatCpfInput(e.target.value))}
                        className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDados(false)}
                      className="h-10 px-4 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                    >
                      Voltar
                    </button>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-xl bg-zinc-950 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition"
                    >
                      Salvar Dados
                    </button>
                  </div>
                </form>
              ) : (
                <div className="divide-y divide-zinc-200/80">
                  {copyableFields.map((field) => (
                    <div
                      key={field.key}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                          {field.label}
                        </div>
                        <div className="font-semibold text-zinc-950 truncate mt-0.5">
                          {field.value || "Não informado"}
                        </div>
                      </div>
                      {field.value && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyClientValue(field.key, field.value, field.label)
                          }
                          className={`h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition ${
                            copiedField === field.key
                              ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                              : "border-zinc-300 bg-zinc-50 text-zinc-800 hover:border-zinc-400 hover:bg-zinc-100"
                          }`}
                        >
                          {copiedField === field.key ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copiar
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {clientChanges.length > 0 && (
              <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Solicitações de Alteração Cadastral ({clientChanges.length})
                </h3>
                <div className="divide-y divide-zinc-100">
                  {clientChanges.map((req) => (
                    <div
                      key={req.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <strong className="text-zinc-950">{req.field_name}:</strong>{" "}
                        {req.requested_value}
                        <span className="text-zinc-500 ml-2">
                          ({formatDateTimeBR(req.created_at)})
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-semibold uppercase text-[10px]">
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 2: SOMENTE CURSOS & PROGRESSO DO ALUNO */}
        {clientTab === "cursos" && (
          <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
            <div className="px-5 py-4 bg-zinc-50/70 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-zinc-950">
                  Cursos & Progresso do Aluno
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {completedAllLessons} de {totalAllLessons} aulas concluídas ({overallProgressPercent}%)
                </p>
              </div>
              <span className="text-xs font-bold text-zinc-600">
                {unlockedCourseCount} de {courses.length} liberado(s)
              </span>
            </div>

            <div className="divide-y divide-zinc-100">
              {courses.map((course) => {
                const hasDirect = enrollments.some(
                  (e) =>
                    e.user_id === selectedClient.id &&
                    e.course_id === course.id &&
                    e.status === "active"
                );
                const hasSubAccess =
                  course.included_in_subscription && Boolean(activeClientSub);
                const allLessons = course.modules.flatMap((m) => m.lessons);
                const doneMap = new Map(
                  lessonProgress
                    .filter(
                      (lp) =>
                        lp.user_id === selectedClient.id &&
                        lp.course_id === course.id &&
                        lp.completed
                    )
                    .map((lp) => [lp.lesson_id, lp])
                );
                const doneCount = doneMap.size;
                const pct =
                  allLessons.length > 0
                    ? Math.min(100, Math.round((doneCount / allLessons.length) * 100))
                    : 0;
                const expanded = expandedCourseId === course.id;

                return (
                  <div key={course.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-zinc-950">
                            {course.title}
                          </span>
                          {hasDirect ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                              Liberação Manual
                            </span>
                          ) : hasSubAccess ? (
                            <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[10px] font-bold uppercase">
                              Via Assinatura
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-500 text-[10px] font-semibold uppercase">
                              Sem Acesso
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {doneCount} de {allLessons.length} aulas concluídas ({pct}%)
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {allLessons.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCourseId(expanded ? null : course.id)
                            }
                            className="h-9 px-3 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 inline-flex items-center gap-1 hover:bg-zinc-50 transition"
                          >
                            Aulas
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                expanded ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCourseForClient(
                              selectedClient.id,
                              course.id,
                              hasDirect
                            )
                          }
                          className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                            hasDirect
                              ? "border border-red-200 bg-white text-red-600 hover:bg-red-50"
                              : "bg-zinc-950 text-white hover:bg-emerald-700"
                          }`}
                        >
                          {hasDirect ? (
                            "Revogar Manual"
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0be80b]" />
                              Liberar Curso
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {expanded && (
                      <div className="pt-2 space-y-3 border-t border-zinc-100">
                        {course.modules.map((mod) => (
                          <div key={mod.id} className="space-y-1.5">
                            <div className="text-xs font-bold text-zinc-800">
                              {mod.title}
                            </div>
                            <div className="grid sm:grid-cols-2 gap-1.5">
                              {mod.lessons.map((les) => {
                                const lp = doneMap.get(les.id);
                                return (
                                  <div
                                    key={les.id}
                                    className={`rounded-lg px-3 py-2 border text-xs flex items-center justify-between gap-2 ${
                                      lp
                                        ? "bg-emerald-50/50 border-emerald-200 text-emerald-950"
                                        : "bg-zinc-50 border-zinc-200 text-zinc-600"
                                    }`}
                                  >
                                    <span className="truncate flex items-center gap-1.5">
                                      <CheckCircle2
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          lp ? "text-emerald-600" : "text-zinc-300"
                                        }`}
                                      />
                                      {les.title}
                                    </span>
                                    {lp?.completed_at && (
                                      <span className="text-[10px] text-emerald-700 shrink-0">
                                        {formatDateBR(lp.completed_at)}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ABA 3: SOMENTE ASSINATURA DO CLIENTE */}
        {clientTab === "assinatura" && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm space-y-4">
              <h3 className="font-display text-base font-bold text-zinc-950">
                Assinatura Atual & Liberação de Plano
              </h3>

              {clientSubscriptions
                .filter((s) => s.status === "active")
                .map((sub) => {
                  const p = plans.find((pl) => pl.id === sub.plan_id);
                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <strong className="text-emerald-950 text-sm">
                          {p?.name || "Assinatura Ativa"}
                        </strong>
                        <div className="text-emerald-800 mt-0.5">
                          Válida até {formatDateBR(sub.current_period_end)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await callAdminApi("update_subscription_status", {
                            id: sub.id,
                            status: "cancelled",
                          });
                          if (res) {
                            setSubscriptions((prev) =>
                              prev.map((s) =>
                                s.id === sub.id ? { ...s, status: "cancelled" } : s
                              )
                            );
                            notify("Assinatura do cliente cancelada.");
                          }
                        }}
                        className="h-9 px-3.5 rounded-xl bg-white border border-red-200 text-red-600 font-semibold hover:bg-red-50 transition"
                      >
                        Cancelar
                      </button>
                    </div>
                  );
                })}

              {clientSubscriptions.filter((s) => s.status === "active").length === 0 && (
                <div className="rounded-xl bg-zinc-50 border border-zinc-200 px-4 py-3 text-xs text-zinc-600">
                  Este cliente não possui assinatura ativa no momento.
                </div>
              )}

              <form
                onSubmit={handleGrantSubscriptionForClient}
                className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-zinc-100"
              >
                <select
                  value={grantPlanId}
                  onChange={(e) => setGrantPlanId(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl border border-zinc-300 text-xs font-semibold bg-white"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={grantDays}
                  onChange={(e) => setGrantDays(e.target.value)}
                  className="sm:w-36 h-10 px-3 rounded-xl border border-zinc-300 text-xs font-semibold bg-white"
                >
                  <option value="30">30d (Mensal)</option>
                  <option value="90">90d (Trimestral)</option>
                  <option value="180">180d (Semestral)</option>
                  <option value="365">365d (Anual)</option>
                </select>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold shrink-0 inline-flex items-center justify-center gap-1.5 hover:bg-emerald-700 transition"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#0be80b]" />
                  Liberar Plano
                </button>
              </form>
            </div>

            {clientSubscriptions.length > 0 && (
              <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-zinc-100">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Histórico de Assinaturas ({clientSubscriptions.length})
                  </h4>
                </div>
                <div className="divide-y divide-zinc-100">
                  {clientSubscriptions.map((sub) => {
                    const planObj = plans.find((pl) => pl.id === sub.plan_id);
                    return (
                      <div
                        key={sub.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-bold text-zinc-950">
                            {planObj?.name || "Plano"}
                          </div>
                          <div className="text-zinc-500">
                            Criada em {formatDateBR(sub.created_at)}
                            {sub.current_period_end
                              ? ` · Término: ${formatDateBR(sub.current_period_end)}`
                              : ""}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            sub.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {sub.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 4: SOMENTE PAGAMENTOS DO CLIENTE */}
        {clientTab === "pagamentos" && (
          <div className="bg-white rounded-2xl border border-zinc-300 shadow-sm overflow-hidden">
            <div className="px-5 py-4 bg-zinc-50/70 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-zinc-950">
                  Histórico de Pagamentos
                </h3>
                <p className="text-xs text-zinc-500">
                  Total investido aprovado: {formatBRL(clientTotalSpentCents)}
                </p>
              </div>
              <span className="text-xs font-bold text-zinc-600">
                {clientPayments.length} registro(s)
              </span>
            </div>

            {clientPayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Nenhum pagamento registrado para este cliente.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100">
                {clientPayments.map((p) => {
                  const cancelInfo = getPaymentCancellationDisplay(p);
                  const isCancelled = p.status === "cancelled" || p.status === "rejected";
                  return (
                  <div
                    key={p.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <PaymentMethodIcon
                        method={p.method}
                        className="w-6 h-6 shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-sm text-zinc-950">
                          {p.custom_product_name ||
                            (p.item_type === "plan"
                              ? "Assinatura de Plano"
                              : p.item_type === "custom"
                              ? "Produto Avulso"
                              : "Curso Avulso")}{" "}
                          · <span className="uppercase">{p.method}</span>
                        </div>
                        <div className="text-zinc-500">
                          {formatDateTimeBR(p.created_at)}
                          {p.coupon_code ? ` · Cupom ${p.coupon_code}` : ""}
                        </div>
                        {cancelInfo.reason && (
                          <div className="text-[11px] font-semibold text-red-700 pt-0.5">
                            Motivo: {cancelInfo.reason}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="font-mono text-[11px] text-zinc-500">
                            ID: {p.mp_payment_id || p.id}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyClientValue(
                                `pay-${p.id}`,
                                p.mp_payment_id || p.id,
                                "ID do pagamento"
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-700 hover:text-zinc-950 underline"
                          >
                            {copiedField === `pay-${p.id}` ? "Copiado" : "Copiar ID"}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                      <span className="font-display text-base font-bold text-zinc-950">
                        {formatBRL(p.amount_cents)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          p.status === "approved"
                            ? "bg-emerald-50 text-emerald-700"
                            : p.status === "refunded" || isCancelled
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {p.status === "approved"
                          ? "Aprovado"
                          : p.status === "refunded"
                          ? "Reembolsado"
                          : isCancelled
                          ? "Cancelado"
                          : p.status === "pending"
                          ? "Pendente"
                          : p.status}
                      </span>
                    </div>
                  </div>
                );})}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
          Clientes & Membros
        </h1>
        <p className="text-xs sm:text-sm text-zinc-600">
          Toque em um cliente para abrir o perfil completo, copiar dados, ver histórico e liberar cursos.
        </p>
      </div>

      {/* Abas limpas */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-zinc-200 border border-zinc-300 max-w-xl shadow-2xs">
        <button
          type="button"
          onClick={() => setViewMode("clients")}
          className={`h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
            viewMode === "clients"
              ? "bg-zinc-950 text-white border border-[#0be80b]/70 shadow-sm"
              : "text-zinc-700 hover:text-zinc-950"
          }`}
        >
          <Users className={`w-4 h-4 ${viewMode === "clients" ? "text-[#0be80b]" : ""}`} />
          <span className="truncate">Clientes ({members.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode("active_members")}
          className={`h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
            viewMode === "active_members"
              ? "bg-zinc-950 text-white border border-[#0be80b]/70 shadow-sm"
              : "text-zinc-700 hover:text-zinc-950"
          }`}
        >
          <UserCheck className={`w-4 h-4 ${viewMode === "active_members" ? "text-[#0be80b]" : "text-emerald-700"}`} />
          <span className="truncate">Ativos ({activeUserIds.size})</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode("change_requests")}
          className={`h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
            viewMode === "change_requests"
              ? "bg-zinc-950 text-white border border-[#0be80b]/70 shadow-sm"
              : "text-zinc-700 hover:text-zinc-950"
          }`}
        >
          <FileEdit className={`w-4 h-4 ${viewMode === "change_requests" ? "text-[#0be80b]" : "text-amber-600"}`} />
          <span className="truncate">Alterações</span>
          {pendingChangeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold">
              {pendingChangeCount}
            </span>
          )}
        </button>
      </div>

      {viewMode === "change_requests" ? (
        <div className="space-y-3">
          {profileChangeRequests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center space-y-2">
              <FileEdit className="w-7 h-7 text-zinc-400 mx-auto" />
              <p className="text-sm font-semibold text-zinc-600">
                Nenhuma solicitação de alteração cadastral recebida até o momento.
              </p>
            </div>
          ) : (
            profileChangeRequests.map((req) => {
              const fieldLabel =
                req.field_name === "email"
                  ? "Troca de E-mail"
                  : req.field_name === "full_name"
                  ? "Alteração de Nome"
                  : req.field_name === "cpf"
                  ? "Correção de CPF"
                  : "Outra Alteração";

              return (
                <div
                  key={req.id}
                  className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-xs space-y-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base text-zinc-950">
                          {req.customer_name || req.current_email}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-800 text-[10px] font-bold uppercase">
                          {fieldLabel}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5">
                        Atual: <strong>{req.current_email}</strong> · Enviado em{" "}
                        {formatDateTimeBR(req.created_at)}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                        req.status === "approved"
                          ? "bg-emerald-50 text-emerald-700"
                          : req.status === "rejected"
                          ? "bg-red-50 text-red-700"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {req.status === "approved"
                        ? "Aprovado"
                        : req.status === "rejected"
                        ? "Recusado"
                        : "Pendente"}
                    </span>
                  </div>

                  <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-1.5 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-zinc-500 block">
                        Novo dado solicitado
                      </span>
                      <span className="font-bold text-sm text-zinc-950">
                        {req.requested_value}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-zinc-500 block">
                        Motivo do aluno
                      </span>
                      <p className="text-zinc-700">{req.reason}</p>
                    </div>
                  </div>

                  {req.status === "pending" ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        placeholder="Observação do administrador (opcional)"
                        value={changeNotesMap[req.id] || ""}
                        onChange={(e) =>
                          setChangeNotesMap((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        className="w-full h-10 px-3.5 rounded-xl border border-zinc-300 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewProfileChange(req, "approved")}
                          className="flex-1 sm:flex-none h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-zinc-800"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#0be80b]" />
                          Aprovar e Aplicar Troca
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewProfileChange(req, "rejected")}
                          className="flex-1 sm:flex-none h-10 px-4 rounded-xl border border-red-200 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-50"
                        >
                          <XCircle className="w-4 h-4" />
                          Recusar
                        </button>
                      </div>
                    </div>
                  ) : (
                    req.admin_notes && (
                      <div className="text-xs text-zinc-600">
                        <strong>Retorno admin:</strong> {req.admin_notes}
                      </div>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <>
          {/* Busca e Filtro limpos */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nome, e-mail ou WhatsApp..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-zinc-300 bg-white text-sm shadow-xs focus:outline-none focus:border-zinc-900"
              />
            </div>
            <div className="inline-flex rounded-xl bg-white border border-zinc-300 p-1 shadow-xs">
              {(["all", "active", "blocked"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    statusFilter === f
                      ? "bg-zinc-950 text-white border border-[#0be80b]/70 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {f === "all" ? "Todos" : f === "active" ? "Ativos" : "Bloqueados"}
                </button>
              ))}
            </div>
          </div>

          {/* Lista Clean Clicável de Ponta a Ponta */}
          {displayedList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-zinc-300 p-8 text-center text-sm text-zinc-500 shadow-sm">
              Nenhum cliente encontrado para este filtro.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-zinc-300 divide-y divide-zinc-200/80 overflow-hidden shadow-sm">
              {displayedList.map((client) => {
                const clientSub = subscriptions.find(
                  (s) =>
                    s.user_id === client.id &&
                    s.status === "active" &&
                    (!s.current_period_end ||
                      new Date(s.current_period_end) > new Date())
                );
                const clientEnrollments = enrollments.filter(
                  (e) => e.user_id === client.id && e.status === "active"
                );
                const totalSpentCents = payments
                  .filter((p) => p.user_id === client.id && p.status === "approved")
                  .reduce((sum, p) => sum + p.amount_cents, 0);

                const rowInitials = (client.full_name || client.email || "CL")
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || "")
                  .join("");

                const accessLabel = clientSub
                  ? `Assinatura até ${formatDateBR(clientSub.current_period_end)}`
                  : clientEnrollments.length > 0
                  ? `${clientEnrollments.length} curso(s) liberado(s)`
                  : "Sem cursos liberados";

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => openClientProfile(client)}
                    className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-zinc-50 active:bg-zinc-100/80 transition flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-800 font-display font-bold text-xs flex items-center justify-center shrink-0">
                        {rowInitials}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-zinc-950 truncate">
                            {client.full_name || "Sem nome"}
                          </span>
                          {client.role === "admin" && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[10px] font-semibold">
                              Admin
                            </span>
                          )}
                          {client.status === "blocked" && (
                            <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-semibold">
                              Bloqueado
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 truncate mt-0.5">
                          {client.email}
                          {client.phone ? ` · ${client.phone}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-bold text-zinc-950">
                          {formatBRL(totalSpentCents)}
                        </div>
                        <div
                          className={`text-[11px] truncate max-w-[140px] sm:max-w-none ${
                            activeUserIds.has(client.id)
                              ? "text-emerald-700 font-medium"
                              : "text-zinc-400"
                          }`}
                        >
                          {accessLabel}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-800 group-hover:translate-x-0.5 transition shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
