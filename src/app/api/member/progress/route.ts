import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/cloudflare/audit";
import { upsertLessonProgressD1 } from "@/lib/cloudflare/d1";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const { lessonId, courseId, completed } = (await request.json()) as {
      lessonId: string;
      courseId: string;
      completed: boolean;
    };

    if (!lessonId || !courseId) {
      return NextResponse.json({ error: "Dados incompletos." }, { status: 400 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: true, preview: true, completed });
    }

    const supabase = await createClient();
    if (!supabase) return NextResponse.json({ error: "Não configurado." }, { status: 500 });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const savedD1 = await upsertLessonProgressD1({
      userId: user.id,
      lessonId,
      courseId,
      completed,
    });

    if (!savedD1) {
      const { error } = await supabase.from("lesson_progress").upsert(
        {
          user_id: user.id,
          lesson_id: lessonId,
          course_id: courseId,
          completed,
          completed_at: completed ? new Date().toISOString() : null,
          last_watched_at: new Date().toISOString(),
        },
        { onConflict: "user_id,lesson_id" }
      );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    await logAuditEvent({
      category: "member",
      action: "member.lesson_progress",
      actorId: user.id,
      actorEmail: user.email,
      actorRole: "member",
      entityType: "lesson",
      entityId: lessonId,
      request,
      details: { courseId, completed, storage: savedD1 ? "d1" : "supabase" },
    });

    return NextResponse.json({ ok: true, completed });
  } catch {
    return NextResponse.json({ error: "Erro ao salvar progresso." }, { status: 500 });
  }
}
