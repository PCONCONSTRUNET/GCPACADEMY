import { NextResponse } from "next/server";
import { listAuditLogsD1 } from "@/lib/cloudflare/audit";
import { isSupabaseConfigured } from "@/lib/env";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
        return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
      }
      const logs = await listAuditLogsD1(250);
      return NextResponse.json({ ok: true, logs });
    }

    const supabase = await createClient("admin");
    const {
      data: { user },
    } = (await supabase?.auth.getUser()) || { data: { user: null } };

    if (!supabase || !user || !isAllowedAdminEmail(user.email)) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, status")
      .eq("id", user.id)
      .single();

    if (!profile || profile.role !== "admin" || profile.status !== "active") {
      return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Number(searchParams.get("limit") || 250);
    const logs = await listAuditLogsD1(Number.isFinite(limit) ? limit : 250);
    return NextResponse.json({ ok: true, logs });
  } catch {
    return NextResponse.json({ error: "Erro ao consultar auditoria." }, { status: 500 });
  }
}
