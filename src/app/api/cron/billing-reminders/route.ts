import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import {
  hasPaymentReminderD1,
  insertPaymentReminderD1,
  listPushSubscriptionsByUserD1,
} from "@/lib/cloudflare/d1";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateBR, getDaysRemaining } from "@/lib/format";
import {
  buildBillingReminderMessage,
  sendEmailReminder,
  sendWebPushNotification,
} from "@/lib/notifications";
import { reconcileExpiredPendingPayments } from "@/lib/payment-reconciliation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { ReminderStage } from "@/types/database";

const STAGE_MAP: Record<number, ReminderStage> = {
  1: "D-1",
  0: "D0",
  [-1]: "D+1",
  [-3]: "D+3",
  [-7]: "D+7",
};

async function isAuthorized(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  if (!isSupabaseConfigured()) return true;

  const supabase = await createClient();
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) || { data: { user: null } };
  if (!supabase || !user) return false;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  return profile?.role === "admin";
}

async function runReminders(request: Request) {
  const ok = await isAuthorized(request);
  if (!ok) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      preview: true,
      processed: 0,
      pushSent: 0,
      emailSent: 0,
    });
  }

  const supabase = await createClient();
  const db = createAdminClient() || supabase;
  if (!db) {
    return NextResponse.json({ error: "Cliente Supabase indisponível." }, { status: 500 });
  }

  const expiredPaymentsCancelled = await reconcileExpiredPendingPayments(db);

  const { data: subscriptions } = await db
    .from("subscriptions")
    .select("*, plan:plans(*), profile:profiles(*)")
    .in("status", ["active", "past_due"])
    .not("current_period_end", "is", null);

  let processed = 0;
  let pushSentCount = 0;
  let emailSentCount = 0;

  for (const sub of subscriptions || []) {
    const diffDays = getDaysRemaining(sub.current_period_end);
    if (diffDays === null) continue;

    // Marca automaticamente como vencida/em atraso se passou da data
    if (diffDays < 0 && sub.status === "active") {
      await db.from("subscriptions").update({ status: "past_due" }).eq("id", sub.id);
    }

    const stage = STAGE_MAP[diffDays];
    if (!stage) continue;

    const dueDateRef = String(sub.current_period_end).slice(0, 10);

    const alreadySentD1 = await hasPaymentReminderD1(sub.id, stage, dueDateRef);
    let alreadySent = alreadySentD1 === true;
    if (alreadySentD1 === null) {
      const { data: existing } = await db
        .from("payment_reminders")
        .select("id")
        .eq("subscription_id", sub.id)
        .eq("stage", stage)
        .eq("due_date_ref", dueDateRef)
        .maybeSingle();
      alreadySent = Boolean(existing);
    }

    if (alreadySent) continue;

    const profile = sub.profile as { email?: string; full_name?: string } | null;
    const plan = sub.plan as { name?: string; slug?: string } | null;
    const email = profile?.email;
    const customerName = profile?.full_name || "Aluno";

    const msg = buildBillingReminderMessage({
      stage,
      customerName,
      planName: plan?.name || "GCP ACADEMY",
      dueDateBR: formatDateBR(sub.current_period_end),
      planSlug: plan?.slug,
    });

    // Dispara Web Push para todos os aparelhos do usuário
    let pushRows = await listPushSubscriptionsByUserD1(sub.user_id);
    if (pushRows === null) {
      const { data } = await db
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", sub.user_id);
      pushRows = data || [];
    }

    let pushed = false;
    for (const p of pushRows || []) {
      const sent = await sendWebPushNotification({
        endpoint: p.endpoint,
        p256dh: p.p256dh,
        auth: p.auth,
        title: msg.title,
        body: msg.body,
        url: "/membros",
      });
      if (sent) {
        pushed = true;
        pushSentCount++;
      }
    }

    // Dispara E-mail de cobrança
    let emailed = false;
    if (email) {
      emailed = await sendEmailReminder({
        to: email,
        subject: msg.title,
        html: msg.html,
      });
      if (emailed) emailSentCount++;
    }

    const insertedD1 = await insertPaymentReminderD1({
      subscriptionId: sub.id,
      userId: sub.user_id,
      stage,
      dueDateRef,
      pushSent: pushed,
      emailSent: emailed,
    });
    if (!insertedD1) {
      await db.from("payment_reminders").insert({
        subscription_id: sub.id,
        user_id: sub.user_id,
        stage,
        due_date_ref: dueDateRef,
        push_sent: pushed,
        email_sent: emailed,
      });
    }

    processed++;
  }

  await logAuditEvent({
    category: "system",
    action: "cron.billing_reminders",
    actorRole: "system",
    request,
    details: {
      processed,
      expiredPaymentsCancelled,
      pushSent: pushSentCount,
      emailSent: emailSentCount,
    },
  });

  return NextResponse.json({
    ok: true,
    processed,
    expiredPaymentsCancelled,
    pushSent: pushSentCount,
    emailSent: emailSentCount,
  });
}

export async function POST(request: Request) {
  return await runReminders(request);
}

export async function GET(request: Request) {
  return await runReminders(request);
}
