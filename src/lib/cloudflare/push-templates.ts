import { KV_KEYS, kvGet, kvPut } from "@/lib/cloudflare/kv";

export type PushAudience = "admin" | "member" | "all";

export interface PushTemplate {
  id: string;
  eventKey: string;
  audience: PushAudience;
  title: string;
  body: string;
  url: string;
  enabled: boolean;
  isDefault?: boolean;
  createdAt: string;
}

export const DEFAULT_PUSH_TEMPLATES: PushTemplate[] = [
  {
    id: "tpl-admin-new-sale",
    eventKey: "admin_new_sale",
    audience: "admin",
    title: "Nova venda confirmada!",
    body: "Pagamento aprovado de {{customer_name}} ({{amount}}) em {{item_title}}.",
    url: "/nadmin?tab=finance",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-admin-pix-pending",
    eventKey: "admin_pix_pending",
    audience: "admin",
    title: "Novo Pix gerado no checkout",
    body: "{{customer_name}} gerou um Pix de {{amount}} para {{item_title}}.",
    url: "/nadmin?tab=finance",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-admin-refund-request",
    eventKey: "admin_refund_request",
    audience: "admin",
    title: "Nova solicitação de reembolso",
    body: "{{customer_name}} pediu análise de reembolso. Confira na aba Reembolsos.",
    url: "/nadmin?tab=refunds",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-admin-profile-change",
    eventKey: "admin_profile_change",
    audience: "admin",
    title: "Solicitação de alteração cadastral",
    body: "{{customer_name}} solicitou revisão de dados na Área de Membros.",
    url: "/nadmin?tab=clients",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-member-purchase-approved",
    eventKey: "member_purchase_approved",
    audience: "member",
    title: "Acesso liberado na GCP ACADEMY!",
    body: "Parabéns, {{customer_name}}! Seu acesso ao {{item_title}} já está ativo.",
    url: "/membros",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-member-new-content",
    eventKey: "member_new_content",
    audience: "member",
    title: "Novo conteúdo na Área de Membros!",
    body: "Acabamos de publicar novidade na mentoria: {{content_title}}. Bora assistir!",
    url: "/membros",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-member-billing-reminder",
    eventKey: "member_billing_reminder",
    audience: "member",
    title: "Lembrete de vencimento",
    body: "Sua assinatura {{item_title}} vence em breve. Mantenha seu acesso ativo.",
    url: "/membros",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
  {
    id: "tpl-member-broadcast",
    eventKey: "member_broadcast",
    audience: "member",
    title: "Aviso oficial da Mentoria GCP",
    body: "{{content_title}} — acesse sua Área de Membros para conferir.",
    url: "/membros",
    enabled: true,
    isDefault: true,
    createdAt: "2026-12-14T00:00:00.000Z",
  },
];

export async function getPushTemplates(): Promise<PushTemplate[]> {
  const stored = await kvGet<PushTemplate[]>(KV_KEYS.PUSH_TEMPLATES);
  if (!Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_PUSH_TEMPLATES;
  }
  return stored;
}

export async function savePushTemplates(templates: PushTemplate[]): Promise<boolean> {
  return kvPut(KV_KEYS.PUSH_TEMPLATES, templates);
}

export function renderPushVariables(
  text: string,
  variables: Record<string, string | undefined>
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== "" ? val : "";
  });
}
