import { listAuditLogsD1, type AuditLogEntry } from "@/lib/cloudflare/audit";
import {
  listAllLessonProgressD1,
  listLessonProgressByUserD1,
  listPaymentRemindersD1,
} from "@/lib/cloudflare/d1";
import { cachedWithKV, KV_KEYS, kvGet } from "@/lib/cloudflare/kv";
import { isSupabaseConfigured } from "@/lib/env";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import {
  PREVIEW_BROADCASTS,
  PREVIEW_COUPONS,
  PREVIEW_COURSES,
  PREVIEW_ENROLLMENTS,
  PREVIEW_MEMBERS,
  PREVIEW_PAYMENT_LINKS,
  PREVIEW_PAYMENTS,
  PREVIEW_PLANS,
  PREVIEW_PROFILE_CHANGE_REQUESTS,
  PREVIEW_REFUNDS,
  PREVIEW_SETTINGS,
  PREVIEW_SOCIAL_LINKS,
  PREVIEW_SUBSCRIPTIONS,
} from "@/lib/mock-data";
import {
  buildGatewaySecretStatus,
  sanitizeSettingsWithGatewayDefaults,
} from "@/lib/gateway-config";
import { reconcileExpiredPendingPayments } from "@/lib/payment-reconciliation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type {
  Coupon,
  CourseWithCurriculum,
  Enrollment,
  LessonMaterial,
  LessonProgress,
  MemberBroadcast,
  Payment,
  PaymentLink,
  PaymentMethod,
  PaymentReminder,
  Plan,
  Profile,
  ProfileChangeRequest,
  RefundRequest,
  SiteSettings,
  SocialLink,
  Subscription,
} from "@/types/database";

const DEFAULT_METHODS: PaymentMethod[] = ["pix", "credit_card", "subscription"];

function normalizePlan(raw: Plan): Plan {
  return {
    ...raw,
    image_url: raw.image_url ?? null,
    accepted_methods:
      Array.isArray(raw.accepted_methods) && raw.accepted_methods.length > 0
        ? raw.accepted_methods
        : DEFAULT_METHODS,
    features: Array.isArray(raw.features) ? raw.features : [],
  };
}

function normalizeSettings(raw: SiteSettings | null | undefined): SiteSettings {
  return sanitizeSettingsWithGatewayDefaults(raw);
}

export async function getSiteSettings(): Promise<SiteSettings> {
  if (!isSupabaseConfigured()) {
    const kvVideo = await kvGet<{ url: string | null }>(KV_KEYS.PRESENTATION_VIDEO);
    return normalizeSettings({
      ...PREVIEW_SETTINGS,
      presentation_video_url:
        PREVIEW_SETTINGS.presentation_video_url ?? kvVideo?.url ?? null,
    });
  }
  return cachedWithKV(KV_KEYS.SITE_SETTINGS, async () => {
    const supabase = await createClient();
    if (!supabase) return PREVIEW_SETTINGS;
    const [{ data, error }, kvVideo] = await Promise.all([
      supabase.from("site_settings").select("*").eq("id", 1).single(),
      kvGet<{ url: string | null }>(KV_KEYS.PRESENTATION_VIDEO),
    ]);
    if (error) return PREVIEW_SETTINGS;
    const raw = data as SiteSettings | null;
    const merged: SiteSettings | null = raw
      ? {
          ...raw,
          presentation_video_url: raw.presentation_video_url ?? kvVideo?.url ?? null,
        }
      : null;
    return normalizeSettings(merged);
  });
}

export async function getActivePlans(): Promise<Plan[]> {
  if (!isSupabaseConfigured()) return PREVIEW_PLANS;
  return cachedWithKV(KV_KEYS.ACTIVE_PLANS, async () => {
    const supabase = await createClient();
    if (!supabase) return PREVIEW_PLANS;
    const { data, error } = await supabase
      .from("plans")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) return PREVIEW_PLANS;
    return ((data as Plan[] | null) || []).map(normalizePlan);
  });
}

export async function getActiveSocialLinks(): Promise<SocialLink[]> {
  if (!isSupabaseConfigured()) return PREVIEW_SOCIAL_LINKS;
  return cachedWithKV(KV_KEYS.ACTIVE_SOCIAL_LINKS, async () => {
    const supabase = await createClient();
    if (!supabase) return PREVIEW_SOCIAL_LINKS;
    const { data, error } = await supabase
      .from("social_links")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) return PREVIEW_SOCIAL_LINKS;
    return (data as SocialLink[] | null) || [];
  });
}

export async function getPublishedCoursesWithCurriculum(): Promise<CourseWithCurriculum[]> {
  if (!isSupabaseConfigured()) return PREVIEW_COURSES;
  return cachedWithKV(KV_KEYS.PUBLISHED_COURSES, async () => {
    const supabase = await createClient();
    if (!supabase) return PREVIEW_COURSES;

    const [
      { data: courses, error },
      { data: modules },
      { data: lessons },
      { data: materials },
    ] = await Promise.all([
      supabase
        .from("courses")
        .select("*")
        .eq("is_published", true)
        .order("sort_order", { ascending: true }),
      supabase.from("modules").select("*").order("sort_order", { ascending: true }),
      supabase
        .from("lessons")
        .select(
          "id, module_id, course_id, title, description, video_provider, video_url, duration_minutes, is_free_preview, sort_order"
        )
        .order("sort_order", { ascending: true }),
      supabase.from("lesson_materials").select("*"),
    ]);

    if (error) return PREVIEW_COURSES;
    if (!courses?.length) return [];

    return courses.map((course) => {
      const courseModules = (modules || [])
        .filter((m) => m.course_id === course.id)
        .map((mod) => ({
          ...mod,
          lessons: (lessons || [])
            .filter((l) => l.module_id === mod.id)
            .map((l) => ({
              ...l,
              materials: ((materials || []) as LessonMaterial[]).filter(
                (mat) => mat.lesson_id === l.id
              ),
            })),
        }));

      return {
        ...course,
        modules: courseModules,
      } as CourseWithCurriculum;
    });
  });
}

export async function getMemberPortalData() {
  if (!isSupabaseConfigured()) {
    const member = PREVIEW_MEMBERS[0];
    return {
      isPreviewMode: true,
      settings: PREVIEW_SETTINGS,
      profile: member,
      courses: PREVIEW_COURSES,
      plans: PREVIEW_PLANS,
      subscriptions: PREVIEW_SUBSCRIPTIONS.map((s) => ({
        ...s,
        plan: PREVIEW_PLANS.find((p) => p.id === s.plan_id),
      })),
      enrollments: PREVIEW_ENROLLMENTS,
      payments: PREVIEW_PAYMENTS.filter((p) => p.user_id === member.id),
      progress: [] as LessonProgress[],
      broadcasts: PREVIEW_BROADCASTS,
      refundRequests: PREVIEW_REFUNDS,
      profileChangeRequests: PREVIEW_PROFILE_CHANGE_REQUESTS,
      unlockedCourseIds: PREVIEW_COURSES.map((c) => c.id),
    };
  }

  const supabase = await createClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const reconciliationDb = createAdminClient() || supabase;
  await reconcileExpiredPendingPayments(reconciliationDb, user.id);

  const [
    { data: profile },
    { data: subscriptions },
    { data: enrollments },
    { data: payments },
    { data: progress },
    { data: broadcasts },
    { data: refundRequests },
    { data: profileChangeRequests },
    courses,
    plans,
    settings,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase
      .from("subscriptions")
      .select("*, plan:plans(*)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("enrollments")
      .select("*, course:courses(*)")
      .eq("user_id", user.id)
      .eq("status", "active"),
    supabase
      .from("payments")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    (async () => {
      const d1Rows = await listLessonProgressByUserD1(user.id);
      if (d1Rows !== null) return { data: d1Rows };
      const { data } = await supabase.from("lesson_progress").select("*").eq("user_id", user.id);
      return { data };
    })(),
    supabase
      .from("member_broadcasts")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("refund_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("profile_change_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    getPublishedCoursesWithCurriculum(),
    getActivePlans(),
    getSiteSettings(),
  ]);

  const hasActiveSubscription = (subscriptions || []).some(
    (s) =>
      s.status === "active" &&
      (!s.current_period_end || new Date(s.current_period_end) > new Date())
  );

  const directCourseIds = new Set(
    (enrollments || [])
      .filter((e) => !e.expires_at || new Date(e.expires_at) > new Date())
      .map((e) => e.course_id)
  );

  const unlockedCourseIds = courses
    .filter(
      (c) =>
        (profile as Profile | null)?.role === "admin" ||
        directCourseIds.has(c.id) ||
        (hasActiveSubscription && c.included_in_subscription)
    )
    .map((c) => c.id);

  return {
    isPreviewMode: false,
    settings,
    profile: profile as Profile,
    courses,
    plans,
    subscriptions: (subscriptions || []) as Subscription[],
    enrollments: (enrollments || []) as Enrollment[],
    payments: (payments || []) as Payment[],
    progress: (progress || []) as LessonProgress[],
    broadcasts: ((broadcasts || []) as MemberBroadcast[]),
    refundRequests: ((refundRequests || []) as RefundRequest[]),
    profileChangeRequests: ((profileChangeRequests || []) as ProfileChangeRequest[]),
    unlockedCourseIds,
  };
}

export async function getAdminDashboardData() {
  const [kvVideo, auditLogs] = await Promise.all([
    kvGet<{ url: string | null }>(KV_KEYS.PRESENTATION_VIDEO),
    listAuditLogsD1(250),
  ]);

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      return null;
    }
    return {
      isPreviewMode: true,
      currentAdmin: PREVIEW_MEMBERS[2],
      settings: normalizeSettings({
        ...PREVIEW_SETTINGS,
        presentation_video_url:
          PREVIEW_SETTINGS.presentation_video_url ?? kvVideo?.url ?? null,
      }),
      plans: PREVIEW_PLANS,
      courses: PREVIEW_COURSES,
      members: [] as Profile[],
      subscriptions: [] as Subscription[],
      enrollments: [] as Enrollment[],
      payments: [] as Payment[],
      coupons: PREVIEW_COUPONS,
      broadcasts: [] as MemberBroadcast[],
      lessonProgress: [] as LessonProgress[],
      refundRequests: [] as RefundRequest[],
      profileChangeRequests: [] as ProfileChangeRequest[],
      paymentReminders: [] as PaymentReminder[],
      socialLinks: PREVIEW_SOCIAL_LINKS,
      paymentLinks: [] as PaymentLink[],
      auditLogs,
      gatewaySecretStatus: buildGatewaySecretStatus(null),
    };
  }

  const supabase = await createClient("admin");
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAllowedAdminEmail(user.email)) return null;

  const { data: currentProfile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!currentProfile || currentProfile.role !== "admin") {
    return null;
  }

  const adminClient = createAdminClient() || supabase;

  await reconcileExpiredPendingPayments(adminClient);

  const [
    { data: settings },
    { data: plans },
    { data: courses },
    { data: modules },
    { data: lessons },
    { data: materials },
    { data: members },
    { data: subscriptions },
    { data: enrollments },
    { data: payments },
    { data: coupons },
    { data: broadcasts },
    { data: lessonProgress },
    { data: refundRequests },
    { data: paymentReminders },
    { data: socialLinks },
    { data: paymentLinks },
    { data: profileChangeRequests },
    { data: gatewaySecrets },
  ] = await Promise.all([
    adminClient.from("site_settings").select("*").eq("id", 1).single(),
    adminClient.from("plans").select("*").order("sort_order", { ascending: true }),
    adminClient.from("courses").select("*").order("sort_order", { ascending: true }),
    adminClient.from("modules").select("*").order("sort_order", { ascending: true }),
    adminClient.from("lessons").select("*").order("sort_order", { ascending: true }),
    adminClient.from("lesson_materials").select("*"),
    adminClient.from("profiles").select("*").order("created_at", { ascending: false }),
    adminClient.from("subscriptions").select("*").order("created_at", { ascending: false }),
    adminClient.from("enrollments").select("*").order("created_at", { ascending: false }),
    adminClient.from("payments").select("*").order("created_at", { ascending: false }),
    adminClient.from("coupons").select("*").order("created_at", { ascending: false }),
    adminClient.from("member_broadcasts").select("*").order("created_at", { ascending: false }),
    (async () => {
      const d1Rows = await listAllLessonProgressD1();
      if (d1Rows !== null) return { data: d1Rows };
      const { data } = await adminClient.from("lesson_progress").select("*");
      return { data };
    })(),
    adminClient.from("refund_requests").select("*").order("created_at", { ascending: false }),
    (async () => {
      const d1Rows = await listPaymentRemindersD1();
      if (d1Rows !== null) return { data: d1Rows };
      const { data } = await adminClient
        .from("payment_reminders")
        .select("*")
        .order("created_at", { ascending: false });
      return { data };
    })(),
    adminClient.from("social_links").select("*").order("sort_order", { ascending: true }),
    adminClient.from("payment_links").select("*").order("created_at", { ascending: false }),
    adminClient
      .from("profile_change_requests")
      .select("*")
      .order("created_at", { ascending: false }),
    adminClient
      .from("gateway_secrets")
      .select(
        "mp_access_token, mp_refresh_token, mp_client_secret, mp_webhook_secret"
      )
      .eq("id", 1)
      .maybeSingle()
      .then(
        (r) => r,
        () => ({ data: null })
      ),
  ]);

  const fullCourses: CourseWithCurriculum[] = (courses || []).map((course) => ({
    ...course,
    modules: (modules || [])
      .filter((m) => m.course_id === course.id)
      .map((mod) => ({
        ...mod,
        lessons: (lessons || [])
          .filter((l) => l.module_id === mod.id)
          .map((l) => ({
            ...l,
            materials: ((materials || []) as LessonMaterial[]).filter(
              (mat) => mat.lesson_id === l.id
            ),
          })),
      })),
  }));

  const rawAdminSettings = settings as SiteSettings | null;
  const mergedAdminSettings: SiteSettings | null = rawAdminSettings
    ? {
        ...rawAdminSettings,
        presentation_video_url:
          rawAdminSettings.presentation_video_url ?? kvVideo?.url ?? null,
      }
    : null;

  return {
    isPreviewMode: false,
    currentAdmin: currentProfile as Profile,
    settings: normalizeSettings(mergedAdminSettings),
    plans: ((plans || []) as Plan[]).map(normalizePlan),
    courses: fullCourses,
    members: (members || []) as Profile[],
    subscriptions: (subscriptions || []) as Subscription[],
    enrollments: (enrollments || []) as Enrollment[],
    payments: (payments || []) as Payment[],
    coupons: (coupons || []) as Coupon[],
    broadcasts: ((broadcasts || []) as MemberBroadcast[]),
    lessonProgress: ((lessonProgress || []) as LessonProgress[]),
    refundRequests: ((refundRequests || []) as RefundRequest[]),
    profileChangeRequests: ((profileChangeRequests || []) as ProfileChangeRequest[]),
    paymentReminders: ((paymentReminders || []) as PaymentReminder[]),
    socialLinks: ((socialLinks || []) as SocialLink[]),
    paymentLinks: ((paymentLinks || []) as PaymentLink[]).map((pl) => ({
      ...pl,
      accepted_methods:
        Array.isArray(pl.accepted_methods) && pl.accepted_methods.length > 0
          ? pl.accepted_methods
          : (["pix", "credit_card"] as PaymentMethod[]),
    })),
    auditLogs: auditLogs as AuditLogEntry[],
    gatewaySecretStatus: buildGatewaySecretStatus(
      (gatewaySecrets as {
        mp_access_token?: string | null;
        mp_refresh_token?: string | null;
        mp_client_secret?: string | null;
        mp_webhook_secret?: string | null;
      } | null) || null
    ),
  };
}

export async function getPublicPaymentLinkBySlug(slug: string) {
  const settings = await getSiteSettings();
  if (!isSupabaseConfigured()) {
    const link = PREVIEW_PAYMENT_LINKS.find(
      (l) => l.slug === slug && l.is_active
    );
    if (!link) return null;
    const productTitle =
      link.item_type === "custom"
        ? link.custom_product_name || link.title
        : (link.plan_id && PREVIEW_PLANS.find((p) => p.id === link.plan_id)?.name) ||
          (link.course_id &&
            PREVIEW_COURSES.find((c) => c.id === link.course_id)?.title) ||
          link.title;
    return { settings, link, productTitle };
  }

  const supabase = createAdminClient() || (await createClient());
  if (!supabase) return null;

  const { data: rawLink } = await supabase
    .from("payment_links")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  const link = rawLink as PaymentLink | null;
  if (!link || !link.is_active) return null;

  let productTitle = link.title;
  if (link.item_type === "custom") {
    productTitle = link.custom_product_name || link.title;
  } else if (link.item_type === "plan" && link.plan_id) {
    const { data: pl } = await supabase
      .from("plans")
      .select("name")
      .eq("id", link.plan_id)
      .maybeSingle();
    if (pl?.name) productTitle = pl.name;
  } else if (link.item_type === "course" && link.course_id) {
    const { data: cr } = await supabase
      .from("courses")
      .select("title")
      .eq("id", link.course_id)
      .maybeSingle();
    if (cr?.title) productTitle = cr.title;
  }

  return {
    settings,
    link: {
      ...link,
      accepted_methods:
        Array.isArray(link.accepted_methods) && link.accepted_methods.length > 0
          ? link.accepted_methods
          : (["pix", "credit_card"] as PaymentMethod[]),
    },
    productTitle,
  };
}
