import type { AuditCategory, AuditLogEntry } from "@/lib/cloudflare/audit";

export const AUDIT_CATEGORY_LABELS: Record<"all" | AuditCategory, string> = {
  all: "Todas",
  admin: "Administração",
  payment: "Pagamentos",
  member: "Alunos",
  security: "Segurança",
  auth: "Autenticação",
  system: "Sistema",
};

const ROLE_PT: Record<string, string> = {
  admin: "Administrador",
  member: "Aluno / Cliente",
  system: "Sistema Automático",
  webhook: "Gateway (Webhook)",
  guest: "Visitante",
};

export function translateActorRole(role: string | null | undefined): string {
  if (!role) return "Não identificado";
  return ROLE_PT[role] || role;
}

const ACTION_PT: Record<string, string> = {
  "admin.upsert_course": "Novo curso criado ou editado",
  "admin.delete_course": "Curso excluído",
  "admin.upsert_module": "Módulo de curso criado ou editado",
  "admin.delete_module": "Módulo de curso excluído",
  "admin.upsert_lesson": "Aula criada ou editada",
  "admin.delete_lesson": "Aula excluída",
  "admin.upsert_material": "Material de aula adicionado ou editado",
  "admin.delete_material": "Material de aula excluído",
  "admin.upsert_plan": "Plano criado ou editado",
  "admin.delete_plan": "Plano excluído",
  "admin.upsert_coupon": "Cupom criado ou editado",
  "admin.toggle_coupon": "Status de cupom alterado",
  "admin.delete_coupon": "Cupom excluído",
  "admin.upsert_broadcast": "Comunicado publicado ou editado",
  "admin.delete_broadcast": "Comunicado excluído",
  "admin.grant_course_access": "Acesso a curso liberado manualmente",
  "admin.revoke_course_access": "Acesso a curso revogado",
  "admin.grant_subscription": "Assinatura concedida manualmente",
  "admin.update_subscription_status": "Status de assinatura alterado",
  "admin.toggle_member_status": "Status do aluno ativado ou bloqueado",
  "admin.update_member_profile": "Cadastro de aluno editado",
  "admin.review_profile_change": "Solicitação de alteração cadastral analisada",
  "admin.approve_payment": "Pagamento aprovado manualmente",
  "admin.update_payment_status": "Status de pagamento atualizado",
  "admin.review_refund": "Solicitação de reembolso analisada",
  "admin.update_settings": "Ajuste nas configurações da plataforma",
  "admin.upsert_social_link": "Link de rede social criado ou editado",
  "admin.delete_social_link": "Link de rede social excluído",
  "admin.upsert_payment_link": "Link de pagamento criado ou editado",
  "admin.toggle_payment_link": "Status de link de pagamento alterado",
  "admin.delete_payment_link": "Link de pagamento excluído",
  "admin.update_gateway_settings": "Ajuste nas configurações do Mercado Pago",
  "admin.test_gateway_connection": "Teste de conexão com o Mercado Pago",
  "admin.disconnect_mercadopago": "Conta Mercado Pago desconectada",
  "admin.upload_media": "Upload de arquivo ou mídia realizado",
  "admin.save_push_templates": "Modelos de notificações push atualizados",
  "admin.send_push_broadcast": "Notificação push disparada pelo painel",
  "auth.admin_login": "Novo login no Painel Admin",
  "auth.login_success": "Novo login de aluno realizado",
  "auth.turnstile_passed": "Verificação de segurança (Turnstile) aprovada",
  "auth.turnstile_failed": "Verificação de segurança (Turnstile) bloqueada",
  "checkout.order_attempt": "Novo pedido iniciado no checkout",
  "checkout.charge_attempt": "Tentativa de pagamento no checkout",
  "checkout.turnstile_failed": "Tentativa bloqueada no checkout (Turnstile)",
  "webhook.mercadopago_received": "Notificação do Mercado Pago recebida",
  "webhook.mercadopago_invalid_signature": "Webhook com assinatura inválida bloqueado",
  "member.lesson_progress": "Progresso de aula atualizado pelo aluno",
  "member.push_subscribe": "Notificações push ativadas pelo aluno",
  "member.push_unsubscribe": "Notificações push desativadas pelo aluno",
  "cron.billing_reminders": "Rotina automática de lembretes executada",
};

export function translateAuditAction(action: string): string {
  if (ACTION_PT[action]) return ACTION_PT[action];
  if (action.startsWith("admin.")) {
    return `Ação administrativa: ${action.replace("admin.", "").replace(/_/g, " ")}`;
  }
  return action.replace(/[._]/g, " ");
}

const KEY_PT: Record<string, string> = {
  title: "Título",
  name: "Nome",
  email: "E-mail",
  customerEmail: "E-mail do cliente",
  brand_name: "Marca",
  tagline: "Frase principal",
  presentation_video_url: "Vídeo de apresentação",
  method: "Método",
  status: "Status",
  decision: "Decisão",
  provider: "Provedor",
  folder: "Pasta",
  contentType: "Tipo do arquivo",
  size: "Tamanho (bytes)",
  audience: "Público",
  sent: "Enviados",
  total: "Total",
  count: "Quantidade",
  saved: "Salvo",
  ok: "Concluído",
  skipped: "Ignorado",
  preview: "Modo preview",
  completed: "Concluída",
  courseId: "ID do curso",
  itemSlug: "Item",
  mode: "Modo",
  topic: "Tópico",
  dataId: "ID externo",
  processed: "Processados",
  pushSent: "Pushs enviados",
  emailSent: "E-mails enviados",
  expiredPaymentsCancelled: "Pagamentos expirados cancelados",
  storage: "Armazenamento",
  scope: "Escopo",
};

function formatValuePt(val: unknown): string {
  if (val === true) return "Sim";
  if (val === false) return "Não";
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function formatAuditDetailsPt(details: string | null | undefined): string {
  if (!details) return "";
  try {
    const parsed = JSON.parse(details) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return details;
    }
    const parts: string[] = [];
    for (const [k, v] of Object.entries(parsed)) {
      if (v === undefined || v === null || v === "") continue;
      const label = KEY_PT[k] || k.replace(/_/g, " ");
      parts.push(`${label}: ${formatValuePt(v)}`);
    }
    return parts.join(" · ");
  } catch {
    return details;
  }
}

export function describeAuditLogPt(log: AuditLogEntry): {
  titlePt: string;
  rolePt: string;
  detailsPt: string;
} {
  return {
    titlePt: translateAuditAction(log.action),
    rolePt: translateActorRole(log.actor_role),
    detailsPt: formatAuditDetailsPt(log.details),
  };
}
