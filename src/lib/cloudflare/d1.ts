import crypto from "node:crypto";
import { getCloudflareConfig, isCloudflareD1Configured } from "@/lib/cloudflare/config";
import type { LessonProgress, PaymentReminder } from "@/types/database";

interface D1QueryResponse<T> {
  success: boolean;
  result?: Array<{
    success: boolean;
    results?: T[];
  }>;
}

export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: Array<string | number | boolean | null> = []
): Promise<T[] | null> {
  if (!isCloudflareD1Configured()) return null;
  const { accountId, apiToken, d1DatabaseId } = getCloudflareConfig();

  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${d1DatabaseId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql, params }),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as D1QueryResponse<T>;
    if (!json.success || !json.result?.[0]?.success) return null;
    return json.result[0].results ?? [];
  } catch {
    return null;
  }
}

interface RawLessonProgressRow {
  id: string;
  user_id: string;
  lesson_id: string;
  course_id: string;
  completed: number | boolean;
  completed_at: string | null;
  last_watched_at: string;
}

function mapLessonProgress(row: RawLessonProgressRow): LessonProgress {
  return {
    id: row.id,
    user_id: row.user_id,
    lesson_id: row.lesson_id,
    course_id: row.course_id,
    completed: Boolean(row.completed),
    completed_at: row.completed_at,
  };
}

export async function upsertLessonProgressD1(params: {
  userId: string;
  lessonId: string;
  courseId: string;
  completed: boolean;
}): Promise<boolean> {
  const now = new Date().toISOString();
  const completedAt = params.completed ? now : null;
  const rows = await d1Query(
    `INSERT INTO lesson_progress (id, user_id, lesson_id, course_id, completed, completed_at, last_watched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET
       course_id = excluded.course_id,
       completed = excluded.completed,
       completed_at = excluded.completed_at,
       last_watched_at = excluded.last_watched_at`,
    [
      crypto.randomUUID(),
      params.userId,
      params.lessonId,
      params.courseId,
      params.completed ? 1 : 0,
      completedAt,
      now,
    ]
  );
  return rows !== null;
}

export async function listLessonProgressByUserD1(userId: string): Promise<LessonProgress[] | null> {
  const rows = await d1Query<RawLessonProgressRow>(
    `SELECT * FROM lesson_progress WHERE user_id = ?`,
    [userId]
  );
  return rows ? rows.map(mapLessonProgress) : null;
}

export async function listAllLessonProgressD1(): Promise<LessonProgress[] | null> {
  const rows = await d1Query<RawLessonProgressRow>(`SELECT * FROM lesson_progress`);
  return rows ? rows.map(mapLessonProgress) : null;
}

export async function upsertPushSubscriptionD1(params: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}): Promise<boolean> {
  const rows = await d1Query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent`,
    [
      crypto.randomUUID(),
      params.userId,
      params.endpoint,
      params.p256dh,
      params.auth,
      params.userAgent,
      new Date().toISOString(),
    ]
  );
  return rows !== null;
}

export async function deletePushSubscriptionD1(userId: string, endpoint: string): Promise<boolean> {
  const rows = await d1Query(
    `DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`,
    [userId, endpoint]
  );
  return rows !== null;
}

export async function listPushSubscriptionsByUserD1(
  userId: string
): Promise<Array<{ endpoint: string; p256dh: string; auth: string }> | null> {
  return d1Query<{ endpoint: string; p256dh: string; auth: string }>(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?`,
    [userId]
  );
}

export async function listAllPushSubscriptionsD1(): Promise<
  Array<{ user_id: string; endpoint: string; p256dh: string; auth: string }> | null
> {
  return d1Query<{ user_id: string; endpoint: string; p256dh: string; auth: string }>(
    `SELECT user_id, endpoint, p256dh, auth FROM push_subscriptions`
  );
}

export async function hasPaymentReminderD1(
  subscriptionId: string,
  stage: string,
  dueDateRef: string
): Promise<boolean | null> {
  const rows = await d1Query<{ id: string }>(
    `SELECT id FROM payment_reminders WHERE subscription_id = ? AND stage = ? AND due_date_ref = ? LIMIT 1`,
    [subscriptionId, stage, dueDateRef]
  );
  if (rows === null) return null;
  return rows.length > 0;
}

export async function insertPaymentReminderD1(params: {
  subscriptionId: string;
  userId: string;
  stage: string;
  dueDateRef: string;
  pushSent: boolean;
  emailSent: boolean;
}): Promise<boolean> {
  const rows = await d1Query(
    `INSERT OR IGNORE INTO payment_reminders (id, subscription_id, user_id, stage, due_date_ref, push_sent, email_sent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.subscriptionId,
      params.userId,
      params.stage,
      params.dueDateRef,
      params.pushSent ? 1 : 0,
      params.emailSent ? 1 : 0,
      new Date().toISOString(),
    ]
  );
  return rows !== null;
}

interface RawReminderRow {
  id: string;
  subscription_id: string;
  user_id: string;
  stage: PaymentReminder["stage"];
  due_date_ref: string;
  push_sent: number | boolean;
  email_sent: number | boolean;
  created_at: string;
}

export async function listPaymentRemindersD1(): Promise<PaymentReminder[] | null> {
  const rows = await d1Query<RawReminderRow>(
    `SELECT * FROM payment_reminders ORDER BY created_at DESC`
  );
  if (!rows) return null;
  return rows.map((r) => ({
    id: r.id,
    subscription_id: r.subscription_id,
    user_id: r.user_id,
    stage: r.stage,
    due_date_ref: r.due_date_ref,
    push_sent: Boolean(r.push_sent),
    email_sent: Boolean(r.email_sent),
    created_at: r.created_at,
  }));
}
