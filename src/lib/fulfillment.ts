import { formatBRL, onlyDigits } from "@/lib/format";
import { dispatchPushByEvent } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/server";

export async function fulfillApprovedPayment(paymentId: string) {
  const admin = createAdminClient();
  if (!admin) return { ok: false, reason: "Supabase admin not configured" };

  const { data: payment, error: payError } = await admin
    .from("payments")
    .select("*")
    .eq("id", paymentId)
    .single();

  if (payError || !payment) {
    return { ok: false, reason: "Payment not found" };
  }

  let userId: string | null = payment.user_id;
  const emailLower = (payment.customer_email || "").toLowerCase();
  const isSyntheticLinkEmail = emailLower.endsWith("@pagador.gcpacademy.com.br");

  // Garante que existe usuário no Supabase Auth quando há e-mail real ou CPF já cadastrado
  if (!userId && payment.customer_cpf) {
    const targetDigits = onlyDigits(payment.customer_cpf);
    if (targetDigits.length === 11) {
      const { data: profilesWithCpf } = await admin
        .from("profiles")
        .select("id, cpf")
        .not("cpf", "is", null)
        .limit(500);
      const matched = (profilesWithCpf || []).find(
        (pr) => onlyDigits(String(pr.cpf || "")) === targetDigits
      );
      if (matched?.id) {
        userId = matched.id;
      }
    }
  }

  if (!userId && !isSyntheticLinkEmail && emailLower) {
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .eq("email", emailLower)
      .maybeSingle();

    if (existingProfile?.id) {
      userId = existingProfile.id;
    } else {
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
        emailLower,
        {
          data: {
            full_name: payment.customer_name,
            phone: payment.customer_phone,
          },
        }
      );

      if (!inviteError && invited?.user) {
        userId = invited.user.id;
        await admin
          .from("profiles")
          .upsert({
            id: userId,
            email: emailLower,
            full_name: payment.customer_name,
            phone: payment.customer_phone,
            cpf: payment.customer_cpf,
          });
      }
    }
  }

  // Atualiza pagamento como aprovado
  await admin
    .from("payments")
    .update({
      status: "approved",
      user_id: userId,
      paid_at: payment.paid_at || new Date().toISOString(),
    })
    .eq("id", payment.id);

  if (payment.coupon_code) {
    const { data: coupon } = await admin
      .from("coupons")
      .select("id, used_count")
      .eq("code", payment.coupon_code)
      .maybeSingle();
    if (coupon) {
      await admin
        .from("coupons")
        .update({ used_count: (coupon.used_count || 0) + 1 })
        .eq("id", coupon.id);
    }
  }

  if (!userId) {
    return { ok: true, userCreated: false };
  }

  // Confirma e-mail automaticamente após pagamento aprovado para liberar acesso imediato
  await admin.auth.admin.updateUserById(userId, { email_confirm: true }).catch(() => null);
  if (!isSyntheticLinkEmail) {
    await admin
      .from("profiles")
      .update({
        full_name: payment.customer_name,
        phone: payment.customer_phone,
        cpf: payment.customer_cpf,
      })
      .eq("id", userId);
  }

  // Libera assinatura ou matrícula no curso avulso
  if (payment.item_type === "plan" && payment.plan_id) {
    const { data: plan } = await admin
      .from("plans")
      .select("billing_interval")
      .eq("id", payment.plan_id)
      .single();

    const now = new Date();
    let currentPeriodEnd: string | null = null;
    if (plan?.billing_interval !== "one_time") {
      const periodEnd = new Date(now);
      if (plan?.billing_interval === "year") {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else if (plan?.billing_interval === "semester") {
        periodEnd.setMonth(periodEnd.getMonth() + 6);
      } else if (plan?.billing_interval === "quarter") {
        periodEnd.setMonth(periodEnd.getMonth() + 3);
      } else {
        periodEnd.setMonth(periodEnd.getMonth() + 1);
      }
      currentPeriodEnd = periodEnd.toISOString();
    }

    await admin.from("subscriptions").insert({
      user_id: userId,
      plan_id: payment.plan_id,
      status: "active",
      mp_preapproval_id: payment.mp_preapproval_id,
      current_period_start: now.toISOString(),
      current_period_end: currentPeriodEnd,
    });
  } else if (payment.item_type === "course" && payment.course_id) {
    await admin.from("enrollments").upsert(
      {
        user_id: userId,
        course_id: payment.course_id,
        source: "purchase",
        status: "active",
        expires_at: null,
      },
      { onConflict: "user_id,course_id" }
    );
  }

  const vars = {
    customer_name: payment.customer_name || "Cliente",
    amount: formatBRL(Number(payment.amount_cents || 0)),
    item_title: payment.item_type === "plan" ? "Plano GCP ACADEMY" : "Curso GCP ACADEMY",
  };

  void Promise.allSettled([
    dispatchPushByEvent({ eventKey: "admin_new_sale", variables: vars }),
    userId
      ? dispatchPushByEvent({
          eventKey: "member_purchase_approved",
          variables: vars,
          targetUserId: userId,
        })
      : Promise.resolve(),
  ]);

  return { ok: true, userId };
}
