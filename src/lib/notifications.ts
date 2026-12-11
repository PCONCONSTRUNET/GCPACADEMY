import nodemailer from "nodemailer";
import { sendNotification, setVapidDetails } from "web-push";
import { getAppUrl } from "@/lib/env";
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
