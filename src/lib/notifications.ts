import nodemailer from "nodemailer";
import { sendNotification, setVapidDetails } from "web-push";
import { listAllPushSubscriptionsD1 } from "@/lib/cloudflare/d1";
import {
  getPushTemplates,
  renderPushVariables,
  type PushAudience,
} from "@/lib/cloudflare/push-templates";
import { getAppUrl, isSupabaseAdminConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";
import type { ReminderStage } from "@/types/database";

let vapidConfigured = false;

function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT || "mailto:cursogcp@proton.me";
  if (!pub || !priv) return false;
  setVapidDetails(subj, pub, priv);
  vapidConfigured = true;
  return true;
}

export async function sendWebPushNotification(params: {
  endpoint: string;
  p256dh: string;
  auth: string;
  title: string;
  body: string;
  url?: string;
}): Promise<boolean> {
  if (!ensureVapid()) return false;
  try {
    await sendNotification(
      {
        endpoint: params.endpoint,
        keys: {
          p256dh: params.p256dh,
          auth: params.auth,
        },
      },
      JSON.stringify({
        title: params.title,
        body: params.body,
        url: params.url || "/membros",
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function sendEmailReminder(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const from = process.env.EMAIL_FROM || "GCP ACADEMY <cursogcp@proton.me>";
  const resendKey = process.env.RESEND_API_KEY;

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || "587"),
        secure: Number(process.env.SMTP_PORT || "587") === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function buildBillingReminderMessage(params: {
  stage: ReminderStage;
  customerName: string;
  planName: string;
  dueDateBR: string;
  planSlug?: string;
}) {
  const firstName = params.customerName.split(" ")[0] || "Aluno";
  const renewUrl = `${getAppUrl()}/checkout?type=plan${
    params.planSlug ? `&slug=${params.planSlug}` : ""
  }`;

  const copyMap: Record<ReminderStage, { title: string; body: string }> = {
    "D-1": {
      title: "Lembrete: sua assinatura vence amanhã",
      body: `Olá ${firstName}, seu plano ${params.planName} vence amanhã (${params.dueDateBR}). Renove para continuar com acesso às aulas.`,
    },
    D0: {
      title: "Sua assinatura GCP ACADEMY vence hoje",
      body: `Olá ${firstName}, hoje (${params.dueDateBR}) é o vencimento do seu plano ${params.planName}. Regularize via Pix ou cartão.`,
    },
    "D+1": {
      title: "Pagamento pendente (D+1) — GCP ACADEMY",
      body: `Olá ${firstName}, seu plano ${params.planName} venceu ontem (${params.dueDateBR}). Efetue o pagamento para manter sua área de membros ativa.`,
    },
    "D+3": {
      title: "Aviso de atraso (D+3) — GCP ACADEMY",
      body: `Olá ${firstName}, faz 3 dias que seu plano ${params.planName} venceu (${params.dueDateBR}). Renove agora para evitar bloqueio de acesso.`,
    },
    "D+7": {
      title: "Último aviso (D+7) — Assinatura Vencida",
      body: `Olá ${firstName}, seu acesso ao plano ${params.planName} está pendente há 7 dias. Clique para reativar imediatamente.`,
    },
  };

  const { title, body } = copyMap[params.stage];

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e4e4e7; border-radius: 16px; overflow: hidden;">
      <div style="background: #18181b; color: #ffffff; padding: 20px 24px;">
        <div style="color: #0be80b; font-size: 11px; font-weight: bold; text-transform: uppercase;">GCP ACADEMY · Lembrete de Assinatura</div>
        <h1 style="font-size: 18px; margin: 8px 0 0;">${title}</h1>
      </div>
      <div style="padding: 24px; color: #27272a; font-size: 14px; line-height: 1.6;">
        <p>${body}</p>
        <p style="margin-top: 20px;">
          <a href="${renewUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; padding: 12px 20px; border-radius: 10px; text-decoration: none; font-weight: bold;">
            Regularizar Assinatura
          </a>
        </p>
      </div>
    </div>
  `;

  return { title, body, html, renewUrl };
}

function isOneSignalConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID?.trim() &&
      process.env.ONESIGNAL_REST_API_KEY?.trim()
  );
}

async function sendOneSignalNotification(params: {
  audience: PushAudience;
  title: string;
  body: string;
  url?: string;
  targetUserId?: string | null;
  subscriptionId?: string | null;
}): Promise<{ ok: boolean; recipients: number }> {
  const appId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID?.trim() || "";
  const apiKey = process.env.ONESIGNAL_REST_API_KEY?.trim() || "";
  if (!appId || !apiKey) return { ok: false, recipients: 0 };

  const baseUrl = getAppUrl().replace(/\/+$/, "");
  const targetUrl = params.url
    ? params.url.startsWith("http")
      ? params.url
      : `${baseUrl}${params.url.startsWith("/") ? "" : "/"}${params.url}`
    : `${baseUrl}/membros`;

  const payload: Record<string, unknown> = {
    app_id: appId,
    headings: { pt: params.title, en: params.title },
    contents: { pt: params.body, en: params.body },
    url: targetUrl,
  };

  if (params.subscriptionId) {
    payload.include_subscription_ids = [params.subscriptionId];
  } else if (params.targetUserId) {
    payload.include_aliases = { external_id: [params.targetUserId] };
    payload.target_channel = "push";
  } else if (params.audience === "admin") {
    payload.filters = [{ field: "tag", key: "role", relation: "=", value: "admin" }];
  } else if (params.audience === "member") {
    payload.filters = [{ field: "tag", key: "role", relation: "!=", value: "admin" }];
  } else {
    payload.included_segments = ["All"];
  }

  try {
    const res = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      headers: {
        Authorization: `Key ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false, recipients: 0 };
    const data = (await res.json()) as { recipients?: number };
    return { ok: true, recipients: Number(data.recipients || 0) };
  } catch {
    return { ok: false, recipients: 0 };
  }
}

export async function sendPushToAudience(params: {
  audience: PushAudience;
  title: string;
  body: string;
  url?: string;
  targetUserId?: string | null;
  subscriptionId?: string | null;
}): Promise<{ sent: number; total: number }> {
  if (isOneSignalConfigured()) {
    const osRes = await sendOneSignalNotification(params);
    if (osRes.ok) {
      return { sent: osRes.recipients, total: osRes.recipients };
    }
  }

  if (!ensureVapid()) return { sent: 0, total: 0 };

  let subs = await listAllPushSubscriptionsD1();
  const adminDb = isSupabaseAdminConfigured() ? createAdminClient() : null;

  if (subs === null && adminDb) {
    const { data } = await adminDb
      .from("push_subscriptions")
      .select("user_id, endpoint, p256dh, auth");
    subs = (data || []) as Array<{
      user_id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>;
  }

  if (!subs || subs.length === 0) return { sent: 0, total: 0 };

  let filtered = subs;
  if (params.targetUserId) {
    filtered = subs.filter((s) => s.user_id === params.targetUserId);
  } else if (params.audience !== "all" && adminDb) {
    const { data: profiles } = await adminDb
      .from("profiles")
      .select("id, role");
    const adminIds = new Set(
      (profiles || []).filter((p) => p.role === "admin").map((p) => p.id)
    );
    filtered =
      params.audience === "admin"
        ? subs.filter((s) => adminIds.has(s.user_id))
        : subs.filter((s) => !adminIds.has(s.user_id));
  }

  let sent = 0;
  for (const sub of filtered) {
    const ok = await sendWebPushNotification({
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      title: params.title,
      body: params.body,
      url: params.url,
    });
    if (ok) sent++;
  }

  return { sent, total: filtered.length };
}

export async function dispatchPushByEvent(params: {
  eventKey: string;
  variables?: Record<string, string | undefined>;
  targetUserId?: string | null;
}): Promise<{ sent: number; total: number }> {
  const templates = await getPushTemplates();
  const tpl = templates.find((t) => t.eventKey === params.eventKey);
  if (!tpl || !tpl.enabled) {
    return { sent: 0, total: 0 };
  }

  const title = renderPushVariables(tpl.title, params.variables || {});
  const body = renderPushVariables(tpl.body, params.variables || {});
  return sendPushToAudience({
    audience: tpl.audience,
    title,
    body,
    url: tpl.url,
    targetUserId: params.targetUserId,
  });
}
