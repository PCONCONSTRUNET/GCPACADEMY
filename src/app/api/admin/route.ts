import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { invalidateCatalogCache, KV_KEYS, kvDelete, kvPut } from "@/lib/cloudflare/kv";
import { slugifyLinkTitle } from "@/lib/card-utils";
import { isSupabaseConfigured } from "@/lib/env";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import { fulfillApprovedPayment } from "@/lib/fulfillment";
import {
  buildGatewaySecretStatus,
  clampInstallments,
  getServerMercadoPagoRuntime,
  sanitizeGatewayMethods,
} from "@/lib/gateway-config";
import { fetchMercadoPagoUserProfile } from "@/lib/mercadopago";
import { dispatchPushByEvent } from "@/lib/notifications";
import { createAdminClient, createClient } from "@/lib/supabase/server";

async function requireAdmin() {
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      throw new Error("UNAUTHORIZED");
    }
    return { preview: true, admin: null, user: null };
  }

  const supabase = await createClient("admin");
  const {
    data: { user },
  } = (await supabase?.auth.getUser()) || { data: { user: null } };

  if (!supabase || !user || !isAllowedAdminEmail(user.email)) {
    throw new Error("UNAUTHORIZED");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    throw new Error("FORBIDDEN");
  }

  return { preview: false, admin: createAdminClient() || supabase, user };
}

const ACTION_CACHE_KEYS: Record<string, string[]> = {
  upsert_course: [KV_KEYS.PUBLISHED_COURSES],
  delete_course: [KV_KEYS.PUBLISHED_COURSES],
  upsert_module: [KV_KEYS.PUBLISHED_COURSES],
  delete_module: [KV_KEYS.PUBLISHED_COURSES],
  upsert_lesson: [KV_KEYS.PUBLISHED_COURSES],
  delete_lesson: [KV_KEYS.PUBLISHED_COURSES],
  upsert_material: [KV_KEYS.PUBLISHED_COURSES],
  delete_material: [KV_KEYS.PUBLISHED_COURSES],
  upsert_plan: [KV_KEYS.ACTIVE_PLANS],
  delete_plan: [KV_KEYS.ACTIVE_PLANS],
  upsert_social_link: [KV_KEYS.ACTIVE_SOCIAL_LINKS],
  delete_social_link: [KV_KEYS.ACTIVE_SOCIAL_LINKS],
  update_settings: [KV_KEYS.SITE_SETTINGS],
  update_gateway_settings: [KV_KEYS.SITE_SETTINGS],
  disconnect_mercadopago: [KV_KEYS.SITE_SETTINGS],
};

export async function POST(request: Request) {
  try {
    const { preview, admin, user } = await requireAdmin();
    const body = (await request.json()) as { action: string; payload: Record<string, unknown> };

    if (preview || !admin) {
      if (body.action === "update_settings") {
        const videoUrl =
          typeof body.payload?.presentation_video_url === "string" &&
          body.payload.presentation_video_url.trim()
            ? body.payload.presentation_video_url.trim()
            : null;
        if (videoUrl) {
          await kvPut(KV_KEYS.PRESENTATION_VIDEO, { url: videoUrl });
        } else {
          await kvDelete(KV_KEYS.PRESENTATION_VIDEO);
        }
        await invalidateCatalogCache([KV_KEYS.SITE_SETTINGS]);
      }

      await logAuditEvent({
        category: "admin",
        action: `admin.${body.action}`,
        actorId: user?.id || "preview-admin",
        actorEmail: user?.email || "preview@admin",
        actorRole: "admin",
        entityId: body.payload?.id ? String(body.payload.id) : null,
        request,
        details: { ...(body.payload || {}), preview: true },
      });
      return NextResponse.json({ ok: true, preview: true, action: body.action });
    }

    const response = await executeAdminAction(admin, body);
    const cacheKeys = ACTION_CACHE_KEYS[body.action];
    if (cacheKeys && response.ok) {
      await invalidateCatalogCache(cacheKeys);
    }
    if (response.ok && body.action === "upsert_lesson" && !body.payload?.id) {
      void dispatchPushByEvent({
        eventKey: "member_new_content",
        variables: { content_title: String(body.payload?.title || "Nova aula") },
      });
    }
    if (response.ok && body.action === "upsert_broadcast" && !body.payload?.id) {
      void dispatchPushByEvent({
        eventKey: "member_broadcast",
        variables: { content_title: String(body.payload?.title || "Novo aviso") },
      });
    }
    await logAuditEvent({
      category: "admin",
      action: `admin.${body.action}`,
      actorId: user?.id || null,
      actorEmail: user?.email || null,
      actorRole: "admin",
      entityId: body.payload?.id ? String(body.payload.id) : null,
      request,
      details: { ...(body.payload || {}), ok: response.ok },
    });
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
    return NextResponse.json({ error: "Erro interno no servidor." }, { status: 500 });
  }
}

async function executeAdminAction(
  admin: NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>,
  body: { action: string; payload: Record<string, unknown> }
) {
  const p = body.payload || {};

  switch (body.action) {
      case "upsert_course": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          slug: String(p.slug),
          title: String(p.title),
          subtitle: String(p.subtitle || ""),
          description: String(p.description || ""),
          category: String(p.category || "Diagnóstico Avançado"),
          level: String(p.level || "Intermediário"),
          thumbnail_url: p.thumbnail_url ? String(p.thumbnail_url) : null,
          price_cents: Number(p.price_cents || 0),
          original_price_cents: p.original_price_cents ? Number(p.original_price_cents) : null,
          included_in_subscription: Boolean(p.included_in_subscription ?? true),
          is_published: Boolean(p.is_published ?? true),
          sort_order: Number(p.sort_order || 0),
        };
        const { data, error } = await admin.from("courses").upsert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_course": {
        const { error } = await admin.from("courses").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_module": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          course_id: String(p.course_id),
          title: String(p.title),
          description: String(p.description || ""),
          sort_order: Number(p.sort_order || 1),
        };
        const { data, error } = await admin.from("modules").upsert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_module": {
        const { error } = await admin.from("modules").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_lesson": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          module_id: String(p.module_id),
          course_id: String(p.course_id),
          title: String(p.title),
          description: String(p.description || ""),
          video_provider: String(p.video_provider || "youtube"),
          video_url: String(p.video_url),
          duration_minutes: Number(p.duration_minutes || 15),
          is_free_preview: Boolean(p.is_free_preview ?? false),
          sort_order: Number(p.sort_order || 1),
        };
        const { data, error } = await admin.from("lessons").upsert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_lesson": {
        const { error } = await admin.from("lessons").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_material": {
        const record = {
          lesson_id: String(p.lesson_id),
          title: String(p.title),
          file_url: String(p.file_url),
          file_type: String(p.file_type || "PDF"),
        };
        const { data, error } = await admin.from("lesson_materials").insert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_material": {
        const { error } = await admin.from("lesson_materials").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_plan": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          slug: String(p.slug),
          name: String(p.name),
          badge: p.badge ? String(p.badge) : null,
          description: String(p.description || ""),
          billing_interval: String(p.billing_interval || "month"),
          price_cents: Number(p.price_cents || 0),
          original_price_cents: p.original_price_cents ? Number(p.original_price_cents) : null,
          features: Array.isArray(p.features) ? p.features : [],
          image_url: p.image_url ? String(p.image_url) : null,
          accepted_methods:
            Array.isArray(p.accepted_methods) && p.accepted_methods.length > 0
              ? p.accepted_methods
              : ["pix", "credit_card", "subscription"],
          is_featured: Boolean(p.is_featured ?? false),
          is_active: Boolean(p.is_active ?? true),
          sort_order: Number(p.sort_order || 0),
        };
        const { data, error } = await admin.from("plans").upsert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_plan": {
        const { error } = await admin.from("plans").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_coupon": {
        const scopedPlanIds =
          Array.isArray(p.applicable_plan_ids) && p.applicable_plan_ids.length > 0
            ? p.applicable_plan_ids.map(String)
            : null;
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          code: String(p.code).trim().toUpperCase(),
          discount_percent: p.discount_percent ? Number(p.discount_percent) : null,
          discount_cents: p.discount_cents ? Number(p.discount_cents) : null,
          max_uses: p.max_uses ? Number(p.max_uses) : null,
          expires_at: p.expires_at ? String(p.expires_at) : null,
          applicable_plan_ids: scopedPlanIds,
          is_active: Boolean(p.is_active ?? true),
        };
        const { data, error } = await admin.from("coupons").upsert(record).select().single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "toggle_coupon": {
        const { error } = await admin
          .from("coupons")
          .update({ is_active: Boolean(p.is_active) })
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "delete_coupon": {
        const { error } = await admin.from("coupons").delete().eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_broadcast": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          title: String(p.title),
          content: String(p.content || ""),
          resource_url: p.resource_url ? String(p.resource_url) : null,
          target_type: String(p.target_type || "all"),
          target_plan_id: p.target_plan_id ? String(p.target_plan_id) : null,
          target_course_id: p.target_course_id ? String(p.target_course_id) : null,
          is_active: Boolean(p.is_active ?? true),
        };
        const { data, error } = await admin
          .from("member_broadcasts")
          .upsert(record)
          .select()
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_broadcast": {
        const { error } = await admin
          .from("member_broadcasts")
          .delete()
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "grant_course_access": {
        const { error } = await admin.from("enrollments").upsert(
          {
            user_id: String(p.user_id),
            course_id: String(p.course_id),
            source: "manual",
            status: "active",
            expires_at: null,
          },
          { onConflict: "user_id,course_id" }
        );
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "revoke_course_access": {
        const { error } = await admin
          .from("enrollments")
          .update({ status: "revoked" })
          .eq("user_id", String(p.user_id))
          .eq("course_id", String(p.course_id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "grant_subscription": {
        const now = new Date();
        const end = new Date(now);
        end.setDate(end.getDate() + Number(p.days || 30));
        const { data, error } = await admin
          .from("subscriptions")
          .insert({
            user_id: String(p.user_id),
            plan_id: String(p.plan_id),
            status: "active",
            current_period_start: now.toISOString(),
            current_period_end: end.toISOString(),
          })
          .select()
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "update_subscription_status": {
        const { error } = await admin
          .from("subscriptions")
          .update({ status: String(p.status) })
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "toggle_member_status": {
        const { error } = await admin
          .from("profiles")
          .update({ status: String(p.status) })
          .eq("id", String(p.user_id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "update_member_profile": {
        const userId = String(p.user_id);
        const nextEmail = p.email ? String(p.email).trim().toLowerCase() : null;
        const updates: Record<string, string | null> = {
          full_name: String(p.full_name || ""),
          phone: p.phone ? String(p.phone) : null,
        };
        if (nextEmail) updates.email = nextEmail;
        if (p.cpf !== undefined) updates.cpf = p.cpf ? String(p.cpf).trim() : null;

        if (nextEmail) {
          const serviceClient = createAdminClient();
          if (serviceClient) {
            await serviceClient.auth.admin
              .updateUserById(userId, { email: nextEmail, email_confirm: true })
              .catch(() => null);
          }
        }

        const { error } = await admin
          .from("profiles")
          .update(updates)
          .eq("id", userId);
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "review_profile_change": {
        const reqId = String(p.request_id);
        const decision = String(p.status) === "approved" ? "approved" : "rejected";
        const adminNotes = p.admin_notes ? String(p.admin_notes) : null;

        const { data: reqRow, error: fetchErr } = await admin
          .from("profile_change_requests")
          .select("*")
          .eq("id", reqId)
          .single();

        if (fetchErr || !reqRow) {
          return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
        }

        if (decision === "approved") {
          const nextValue = String(reqRow.requested_value || "").trim();
          const serviceClient = createAdminClient();

          if (reqRow.field_name === "email" && nextValue) {
            const normalizedEmail = nextValue.toLowerCase();
            if (serviceClient) {
              const { error: authErr } = await serviceClient.auth.admin.updateUserById(
                reqRow.user_id,
                { email: normalizedEmail, email_confirm: true }
              );
              if (authErr) {
                return NextResponse.json({ error: authErr.message }, { status: 400 });
              }
            }
            const { error: profErr } = await admin
              .from("profiles")
              .update({ email: normalizedEmail })
              .eq("id", reqRow.user_id);
            if (profErr) {
              return NextResponse.json({ error: profErr.message }, { status: 400 });
            }
            if (serviceClient) {
              await serviceClient
                .from("payments")
                .update({ customer_email: normalizedEmail })
                .eq("user_id", reqRow.user_id);
            }
          } else if (reqRow.field_name === "full_name" && nextValue) {
            await admin
              .from("profiles")
              .update({ full_name: nextValue })
              .eq("id", reqRow.user_id);
          } else if (reqRow.field_name === "cpf" && nextValue) {
            await admin
              .from("profiles")
              .update({ cpf: nextValue })
              .eq("id", reqRow.user_id);
          }
        }

        const { error: updErr } = await admin
          .from("profile_change_requests")
          .update({
            status: decision,
            admin_notes: adminNotes,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", reqId);

        if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "approve_payment": {
        const res = await fulfillApprovedPayment(String(p.payment_id));
        return NextResponse.json(res);
      }

      case "update_payment_status": {
        const { error } = await admin
          .from("payments")
          .update({ status: String(p.status) })
          .eq("id", String(p.payment_id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "review_refund": {
        const refundId = String(p.refund_id);
        const decision = String(p.status) === "approved" ? "approved" : "rejected";
        const adminNotes = p.admin_notes ? String(p.admin_notes) : null;

        const { data: refundRow, error: fetchErr } = await admin
          .from("refund_requests")
          .select("*")
          .eq("id", refundId)
          .single();

        if (fetchErr || !refundRow) {
          return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
        }

        const { error: updErr } = await admin
          .from("refund_requests")
          .update({
            status: decision,
            admin_notes: adminNotes,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", refundId);

        if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });

        if (decision === "approved" && refundRow.payment_id) {
          const { data: payRow } = await admin
            .from("payments")
            .update({ status: "refunded" })
            .eq("id", refundRow.payment_id)
            .select()
            .single();

          if (payRow?.user_id && payRow.item_type === "course" && payRow.course_id) {
            await admin
              .from("enrollments")
              .update({ status: "revoked" })
              .eq("user_id", payRow.user_id)
              .eq("course_id", payRow.course_id);
          }

          if (payRow?.user_id && payRow.item_type === "plan" && payRow.plan_id) {
            await admin
              .from("subscriptions")
              .update({ status: "cancelled" })
              .eq("user_id", payRow.user_id)
              .eq("plan_id", payRow.plan_id)
              .in("status", ["active", "past_due"]);
          }
        }

        return NextResponse.json({ ok: true });
      }

      case "update_settings": {
        const videoUrl =
          typeof p.presentation_video_url === "string" && p.presentation_video_url.trim()
            ? p.presentation_video_url.trim()
            : null;

        if (videoUrl) {
          await kvPut(KV_KEYS.PRESENTATION_VIDEO, { url: videoUrl });
        } else {
          await kvDelete(KV_KEYS.PRESENTATION_VIDEO);
        }

        const basePayload = {
          brand_name: String(p.brand_name || "GCP ACADEMY"),
          tagline: String(p.tagline || ""),
          support_email: String(p.support_email || "cursogcp@proton.me"),
          support_whatsapp: String(p.support_whatsapp || ""),
          instagram_handle: String(p.instagram_handle || ""),
        };

        const { error } = await admin
          .from("site_settings")
          .update({ ...basePayload, presentation_video_url: videoUrl })
          .eq("id", 1);

        if (error) {
          // Caso a coluna presentation_video_url ainda não exista no Supabase, salva o restante normalmente (o vídeo já está no KV)
          const { error: fallbackErr } = await admin
            .from("site_settings")
            .update(basePayload)
            .eq("id", 1);
          if (fallbackErr) {
            return NextResponse.json({ error: fallbackErr.message }, { status: 400 });
          }
        }
        return NextResponse.json({ ok: true });
      }

      case "upsert_social_link": {
        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          title: String(p.title),
          subtitle: p.subtitle ? String(p.subtitle) : null,
          url: String(p.url),
          icon_url: p.icon_url ? String(p.icon_url) : null,
          is_featured: Boolean(p.is_featured ?? false),
          is_active: Boolean(p.is_active ?? true),
          sort_order: Number(p.sort_order || 0),
        };
        const { data, error } = await admin
          .from("social_links")
          .upsert(record)
          .select()
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true, data });
      }

      case "delete_social_link": {
        const { error } = await admin
          .from("social_links")
          .delete()
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "upsert_payment_link": {
        const title = String(p.title || "").trim();
        if (!title) {
          return NextResponse.json(
            { error: "Informe o título do link de pagamento." },
            { status: 400 }
          );
        }

        const itemType =
          p.item_type === "course"
            ? "course"
            : p.item_type === "custom"
            ? "custom"
            : "plan";
        const planId = itemType === "plan" && p.plan_id ? String(p.plan_id) : null;
        const courseId =
          itemType === "course" && p.course_id ? String(p.course_id) : null;
        const customProductName =
          itemType === "custom"
            ? String(p.custom_product_name || "").trim()
            : null;

        if (itemType === "custom" && !customProductName) {
          return NextResponse.json(
            { error: "Digite o nome do produto avulso para gerar o link." },
            { status: 400 }
          );
        }

        if (itemType !== "custom" && !planId && !courseId) {
          return NextResponse.json(
            { error: "Selecione o produto específico para vincular ao link." },
            { status: 400 }
          );
        }

        const amountCents = Math.max(100, Math.round(Number(p.amount_cents || 0)));
        const rawSlug = String(p.slug || title);
        const cleanSlug =
          slugifyLinkTitle(rawSlug) ||
          `link-${Math.random().toString(36).slice(2, 8)}`;

        const rawMethods = Array.isArray(p.accepted_methods)
          ? p.accepted_methods.filter((m) => m === "pix" || m === "credit_card")
          : [];
        const acceptedMethods =
          rawMethods.length > 0 ? rawMethods : ["pix", "credit_card"];

        const record = {
          ...(p.id ? { id: String(p.id) } : {}),
          slug: cleanSlug,
          title,
          description: String(p.description || "").trim(),
          item_type: itemType,
          plan_id: planId,
          course_id: courseId,
          custom_product_name: customProductName,
          amount_cents: amountCents,
          accepted_methods: acceptedMethods,
          is_active: Boolean(p.is_active ?? true),
        };

        const { data, error } = await admin
          .from("payment_links")
          .upsert(record)
          .select()
          .single();

        if (error) {
          const msg = error.message || "";
          if (msg.toLowerCase().includes("payment_links")) {
            return NextResponse.json(
              {
                error:
                  "A tabela payment_links ainda precisa ser criada no banco Supabase.",
              },
              { status: 400 }
            );
          }
          return NextResponse.json({ error: msg }, { status: 400 });
        }

        return NextResponse.json({ ok: true, data });
      }

      case "toggle_payment_link": {
        const { error } = await admin
          .from("payment_links")
          .update({ is_active: Boolean(p.is_active) })
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "delete_payment_link": {
        const { error } = await admin
          .from("payment_links")
          .delete()
          .eq("id", String(p.id));
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ ok: true });
      }

      case "update_gateway_settings": {
        const acceptedMethods = sanitizeGatewayMethods(p.mp_accepted_methods);
        const installmentsEnabled = Boolean(p.mp_installments_enabled ?? true);
        const maxInstallments = clampInstallments(p.mp_max_installments ?? 12, 12);
        const rawFree = Math.round(Number(p.mp_interest_free_installments ?? 3));
        const interestFree = Number.isFinite(rawFree)
          ? Math.min(maxInstallments, Math.max(0, rawFree))
          : 0;

        const manualToken =
          typeof p.mp_access_token === "string" ? p.mp_access_token.trim() : "";
        const manualClientSecret =
          typeof p.mp_client_secret === "string" ? p.mp_client_secret.trim() : "";
        const manualWebhookSecret =
          typeof p.mp_webhook_secret === "string"
            ? p.mp_webhook_secret.trim()
            : "";

        let discoveredSeller: {
          id: string;
          nickname: string;
          email: string | null;
        } | null = null;
        if (manualToken) {
          discoveredSeller = await fetchMercadoPagoUserProfile(manualToken).catch(
            () => null
          );
        }

        const settingsPatch: Record<string, unknown> = {
          mp_enabled: Boolean(p.mp_enabled ?? true),
          mp_api_active: Boolean(p.mp_api_active ?? true),
          mp_sandbox_mode: Boolean(p.mp_sandbox_mode ?? false),
          mp_accepted_methods: acceptedMethods,
          mp_installments_enabled: installmentsEnabled,
          mp_max_installments: maxInstallments,
          mp_interest_free_installments: interestFree,
          ...(p.mp_public_key !== undefined
            ? {
                mp_public_key: p.mp_public_key
                  ? String(p.mp_public_key).trim()
                  : null,
              }
            : {}),
          ...(p.mp_client_id !== undefined
            ? {
                mp_client_id: p.mp_client_id
                  ? String(p.mp_client_id).trim()
                  : null,
              }
            : {}),
          ...(discoveredSeller
            ? {
                mp_user_id: discoveredSeller.id,
                mp_account_name: discoveredSeller.nickname,
                mp_account_email: discoveredSeller.email,
                mp_connected_at: new Date().toISOString(),
              }
            : {}),
        };

        const { data: savedSettings, error: settingsErr } = await admin
          .from("site_settings")
          .update(settingsPatch)
          .eq("id", 1)
          .select("*")
          .single();

        if (settingsErr) {
          const msg = settingsErr.message || "";
          if (msg.includes("mp_enabled") || msg.includes("schema cache")) {
            return NextResponse.json(
              {
                error:
                  "As novas colunas do Mercado Pago ainda precisam ser aplicadas no Supabase (schema.sql).",
              },
              { status: 400 }
            );
          }
          return NextResponse.json({ error: msg }, { status: 400 });
        }

        const secretPatch: Record<string, unknown> = { id: 1 };
        let hasSecretUpdates = false;
        if (manualToken) {
          secretPatch.mp_access_token = manualToken;
          hasSecretUpdates = true;
        }
        if (manualClientSecret) {
          secretPatch.mp_client_secret = manualClientSecret;
          hasSecretUpdates = true;
        }
        if (manualWebhookSecret) {
          secretPatch.mp_webhook_secret = manualWebhookSecret;
          hasSecretUpdates = true;
        }

        if (hasSecretUpdates) {
          const { error: secErr } = await admin
            .from("gateway_secrets")
            .upsert(secretPatch);
          if (secErr) {
            return NextResponse.json(
              {
                error:
                  "Tabela gateway_secrets ainda precisa ser criada no Supabase antes de salvar chaves secretas.",
              },
              { status: 400 }
            );
          }
        }

        const { data: latestSecrets } = await admin
          .from("gateway_secrets")
          .select(
            "mp_access_token, mp_refresh_token, mp_client_secret, mp_webhook_secret"
          )
          .eq("id", 1)
          .maybeSingle()
          .then(
            (r) => r,
            () => ({ data: null })
          );

        return NextResponse.json({
          ok: true,
          data: savedSettings,
          gatewaySecretStatus: buildGatewaySecretStatus(latestSecrets),
        });
      }

      case "test_gateway_connection": {
        const runtime = await getServerMercadoPagoRuntime({ db: admin });
        if (!runtime.accessToken) {
          return NextResponse.json(
            {
              error:
                "Nenhum Access Token configurado. Clique em 'Conectar com o Mercado Pago' ou informe o token nas credenciais.",
            },
            { status: 400 }
          );
        }

        try {
          const seller = await fetchMercadoPagoUserProfile(runtime.accessToken);
          await admin
            .from("site_settings")
            .update({
              mp_user_id: seller.id,
              mp_account_name:
                [seller.firstName, seller.lastName]
                  .filter(Boolean)
                  .join(" ")
                  .trim() || seller.nickname,
              mp_account_email: seller.email,
              ...(runtime.settings.mp_connected_at
                ? {}
                : { mp_connected_at: new Date().toISOString() }),
            })
            .eq("id", 1);

          return NextResponse.json({
            ok: true,
            seller,
            enabled: runtime.config.mp_enabled,
            apiActive: runtime.config.mp_api_active,
          });
        } catch (err) {
          return NextResponse.json(
            {
              error:
                err instanceof Error
                  ? err.message
                  : "Falha ao consultar API do Mercado Pago.",
            },
            { status: 400 }
          );
        }
      }

      case "disconnect_mercadopago": {
        const { error: secErr } = await admin
          .from("gateway_secrets")
          .upsert({
            id: 1,
            mp_access_token: null,
            mp_refresh_token: null,
          });

        if (
          secErr &&
          !secErr.message.toLowerCase().includes("gateway_secrets") &&
          !secErr.message.toLowerCase().includes("does not exist")
        ) {
          return NextResponse.json({ error: secErr.message }, { status: 400 });
        }

        const { data: updatedSettings, error: updErr } = await admin
          .from("site_settings")
          .update({
            mp_api_active: false,
            mp_public_key: null,
            mp_user_id: null,
            mp_account_name: null,
            mp_account_email: null,
            mp_connected_at: null,
            mp_token_expires_at: null,
          })
          .eq("id", 1)
          .select("*")
          .single();

        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 400 });
        }

        const { data: latestSecrets } = await admin
          .from("gateway_secrets")
          .select(
            "mp_access_token, mp_refresh_token, mp_client_secret, mp_webhook_secret"
          )
          .eq("id", 1)
          .maybeSingle()
          .then(
            (r) => r,
            () => ({ data: null })
          );

        return NextResponse.json({
          ok: true,
          data: updatedSettings,
          gatewaySecretStatus: buildGatewaySecretStatus(latestSecrets),
        });
      }

      default:
        return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
    }
}
