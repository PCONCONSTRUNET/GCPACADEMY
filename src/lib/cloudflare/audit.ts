import crypto from "node:crypto";
import { d1Query } from "@/lib/cloudflare/d1";
import { extractClientIp } from "@/lib/cloudflare/turnstile";

export type AuditCategory =
  | "admin"
  | "auth"
  | "payment"
  | "member"
  | "security"
  | "system";

export interface AuditLogEntry {
  id: string;
  created_at: string;
  category: AuditCategory;
  action: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  entity_type: string | null;
  entity_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  details: string | null;
}

const SENSITIVE_KEYS = new Set([
  "password",
  "customerPassword",
  "cardToken",
  "mp_access_token",
  "mp_refresh_token",
  "mp_client_secret",
  "mp_webhook_secret",
  "token",
  "turnstileToken",
]);

function sanitizeDetails(details: Record<string, unknown> | string | undefined): string | null {
  if (!details) return null;
  if (typeof details === "string") return details.slice(0, 1500);

  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (SENSITIVE_KEYS.has(k)) {
      clean[k] = "[REDACTED]";
    } else if (typeof v === "string" && v.length > 300) {
      clean[k] = `${v.slice(0, 300)}...`;
    } else {
      clean[k] = v;
    }
  }
  try {
    return JSON.stringify(clean).slice(0, 2000);
  } catch {
    return null;
  }
}

export async function logAuditEvent(params: {
  category: AuditCategory;
  action: string;
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  request?: Request;
  details?: Record<string, unknown> | string;
}): Promise<void> {
  try {
    const ipAddress = params.request ? extractClientIp(params.request) : null;
    const rawUa = params.request?.headers.get("user-agent") || null;
    const userAgent = rawUa ? rawUa.slice(0, 220) : null;

    await d1Query(
      `INSERT INTO audit_logs (
        id, created_at, category, action, actor_id, actor_email, actor_role,
        entity_type, entity_id, ip_address, user_agent, details
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        new Date().toISOString(),
        params.category,
        params.action,
        params.actorId || null,
        params.actorEmail || null,
        params.actorRole || null,
        params.entityType || null,
        params.entityId || null,
        ipAddress,
        userAgent,
        sanitizeDetails(params.details),
      ]
    );
  } catch {
    // Auditoria nunca deve derrubar a operação principal
  }
}

export async function listAuditLogsD1(limit: number = 250): Promise<AuditLogEntry[]> {
  const safeLimit = Math.min(500, Math.max(10, Math.floor(limit)));
  const rows = await d1Query<AuditLogEntry>(
    `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`,
    [safeLimit]
  );
  return rows || [];
}
