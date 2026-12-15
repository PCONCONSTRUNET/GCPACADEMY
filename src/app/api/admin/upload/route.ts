import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { uploadToCloudflareR2 } from "@/lib/cloudflare/r2";
import { isSupabaseConfigured } from "@/lib/env";
import { isAllowedAdminEmail } from "@/lib/supabase/constants";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const ALLOWED_FOLDERS = new Set(["courses", "materials", "plans", "social", "videos", "general"]);

export async function POST(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Preview mode" }, { status: 400 });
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

    const formData = await request.formData();
    const file = formData.get("file");
    const rawFolder = String(formData.get("folder") || "general");
    const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : "general";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = file.type || "application/octet-stream";

    // 1. Tenta enviar para o Cloudflare R2 (zero egress)
    const r2Result = await uploadToCloudflareR2({
      key: filePath,
      body: buffer,
      contentType,
    });
    if (r2Result) {
      await logAuditEvent({
        category: "admin",
        action: "admin.upload_media",
        actorId: user.id,
        actorEmail: user.email,
        actorRole: "admin",
        entityType: "media",
        entityId: filePath,
        request,
        details: { provider: "r2", folder, contentType, size: buffer.length },
      });
      return NextResponse.json({ ok: true, url: r2Result.url, provider: "r2" });
    }

    // 2. Fallback para o Supabase Storage enquanto R2 não estiver ativado
    const admin = createAdminClient() || supabase;
    const { error } = await admin.storage.from("media").upload(filePath, buffer, {
      contentType,
      upsert: true,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const { data: pub } = admin.storage.from("media").getPublicUrl(filePath);
    await logAuditEvent({
      category: "admin",
      action: "admin.upload_media",
      actorId: user.id,
      actorEmail: user.email,
      actorRole: "admin",
      entityType: "media",
      entityId: filePath,
      request,
      details: { provider: "supabase", folder, contentType, size: buffer.length },
    });
    return NextResponse.json({ ok: true, url: pub.publicUrl, provider: "supabase" });
  } catch {
    return NextResponse.json({ error: "Erro ao processar upload." }, { status: 500 });
  }
}
