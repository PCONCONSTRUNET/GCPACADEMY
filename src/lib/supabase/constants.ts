export const ADMIN_AUTH_COOKIE = "gcp-admin-auth";

// Limite máximo RFC 6265bis respeitado por Chrome, Safari e PWAs (400 dias)
export const PERSISTENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export const PERSISTENT_COOKIE_BASE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  maxAge: PERSISTENT_COOKIE_MAX_AGE,
  httpOnly: false,
};

export const MEMBER_SESSION_STORAGE_KEY = "gcp_member_session_backup_v1";
export const ADMIN_SESSION_STORAGE_KEY = "gcp_admin_session_backup_v1";

export const PRIMARY_ADMIN_EMAIL = "gcpacademy@gmail.com";

export function isAllowedAdminEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}
