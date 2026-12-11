import { notFound, redirect } from "next/navigation";
import { CoursePlayerClient } from "@/components/CoursePlayerClient";
import { getMemberPortalData } from "@/lib/data";

export const dynamic = "force-dynamic";

const VALID_FROM_TABS = new Set([
  "inicio",
  "cursos",
  "materiais",
  "progresso",
  "assinatura",
  "perfil",
]);

export default async function CoursePlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; lesson?: string }>;
}) {
  const [{ slug }, query, data] = await Promise.all([
    params,
    searchParams,
    getMemberPortalData(),
  ]);

  if (!data) {
    redirect(`/membros/login?next=/membros/curso/${slug}`);
  }

  const course = data.courses.find((c) => c.slug === slug);
  if (!course) {
    notFound();
  }

  const hasAccess = data.unlockedCourseIds.includes(course.id);
  const completedIds = data.progress
    .filter((p) => p.course_id === course.id && p.completed)
    .map((p) => p.lesson_id);

  const safeFrom =
    query.from && VALID_FROM_TABS.has(query.from) ? query.from : "cursos";
  const backHref = safeFrom === "inicio" ? "/membros" : `/membros?tab=${safeFrom}`;

  return (
    <CoursePlayerClient
      course={course}
      hasAccess={hasAccess}
      initialCompletedIds={completedIds}
      initialLessonId={query.lesson}
      backHref={backHref}
    />
  );
}
