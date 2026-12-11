"use client";

import { useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Link2,
  Megaphone,
  Pencil,
  Plus,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { AdminPlansManager } from "@/components/admin/AdminPlansManager";
import { formatBRL, formatDateBR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type {
  CourseWithCurriculum,
  LessonMaterial,
  MemberBroadcast,
  Plan,
  VideoProvider,
} from "@/types/database";

interface AdminMembersAreaPanelProps {
  courses: CourseWithCurriculum[];
  setCourses: React.Dispatch<React.SetStateAction<CourseWithCurriculum[]>>;
  plans: Plan[];
  setPlans: React.Dispatch<React.SetStateAction<Plan[]>>;
  broadcasts: MemberBroadcast[];
  setBroadcasts: React.Dispatch<React.SetStateAction<MemberBroadcast[]>>;
  initialSection?: "plans" | "courses" | "broadcasts";
  callAdminApi: (
    action: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok?: boolean; data?: unknown } | null>;
  notify: (msg: string) => void;
}

const COURSE_CONTENT_FLAGS = [
  { id: "videoaulas", label: "Videoaulas" },
  { id: "pdfs", label: "Apostilas / PDFs" },
  { id: "diagramas", label: "Imagens / Diagramas" },
  { id: "links", label: "Links / Ferramentas" },
  { id: "certificado", label: "Certificado" },
] as const;

export function AdminMembersAreaPanel({
  courses,
  setCourses,
  plans,
  setPlans,
  broadcasts,
  setBroadcasts,
  initialSection = "plans",
  callAdminApi,
  notify,
}: AdminMembersAreaPanelProps) {
  const [section, setSection] = useState<"plans" | "courses" | "broadcasts">(
    initialSection
  );
  const [activeCourseId, setActiveCourseId] = useState<string>(courses[0]?.id || "");

  // Form Criar / Editar Curso (Produto com Videoaula e PDF)
  const [editingCourse, setEditingCourse] = useState<CourseWithCurriculum | null>(null);
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [courseForm, setCourseForm] = useState({
    title: "",
    subtitle: "",
    description: "",
    category: "Diagnóstico Avançado",
    level: "Iniciante ao Avançado",
    priceReais: "497",
    originalPriceReais: "",
    thumbnailUrl: "",
    includedInSub: true,
    isPublished: true,
    contentFlags: ["videoaulas", "pdfs"] as string[],
  });

  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [moduleTitle, setModuleTitle] = useState("");

  const [lessonModalModuleId, setLessonModalModuleId] = useState<string | null>(null);
  const [lessonForm, setLessonForm] = useState({
    title: "",
    description: "",
    videoProvider: "youtube" as VideoProvider,
    videoUrl: "",
    durationMinutes: "15",
    isFreePreview: false,
  });

  const [materialLessonId, setMaterialLessonId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [materialForm, setMaterialForm] = useState({
    title: "",
    fileUrl: "",
    fileType: "PDF" as "PDF" | "IMAGEM" | "LINK",
  });

  // Modal de Conteúdo/Comunicado para Todos ou Grupo
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastForm, setBroadcastForm] = useState({
    title: "",
    content: "",
    resourceUrl: "",
    targetType: "all" as "all" | "plan" | "course",
    targetPlanId: plans[0]?.id || "",
    targetCourseId: courses[0]?.id || "",
  });

  const activeCourse =
    courses.find((c) => c.id === activeCourseId) || courses[0] || null;

  function openNewCourseForm() {
    setEditingCourse(null);
    setCourseForm({
      title: "",
      subtitle: "",
      description: "",
      category: "Diagnóstico Avançado",
      level: "Iniciante ao Avançado",
      priceReais: "497",
      originalPriceReais: "",
      thumbnailUrl: "",
      includedInSub: true,
      isPublished: true,
      contentFlags: ["videoaulas", "pdfs"],
    });
    setShowCourseModal(true);
  }

  function openEditCourseForm(course: CourseWithCurriculum) {
    setEditingCourse(course);
    const detectedFlags: string[] = [];
    const descLower = (course.description || "").toLowerCase();
    if (descLower.includes("videoaula") || course.modules.some((m) => m.lessons.length > 0)) {
      detectedFlags.push("videoaulas");
    }
    if (
      descLower.includes("pdf") ||
      course.modules.some((m) => m.lessons.some((l) => (l.materials || []).length > 0))
    ) {
      detectedFlags.push("pdfs");
    }
    if (descLower.includes("imagem") || descLower.includes("diagrama")) {
      detectedFlags.push("diagramas");
    }
    if (descLower.includes("link")) {
      detectedFlags.push("links");
    }
    if (descLower.includes("certificado")) {
      detectedFlags.push("certificado");
    }

    setCourseForm({
      title: course.title,
      subtitle: course.subtitle || "",
      description: course.description || "",
      category: course.category || "Diagnóstico Avançado",
      level: course.level || "Iniciante ao Avançado",
      priceReais: String((course.price_cents / 100).toFixed(2)).replace(".00", ""),
      originalPriceReais: course.original_price_cents
        ? String((course.original_price_cents / 100).toFixed(2)).replace(".00", "")
        : "",
      thumbnailUrl: course.thumbnail_url || "",
      includedInSub: course.included_in_subscription,
      isPublished: course.is_published,
      contentFlags: detectedFlags.length > 0 ? detectedFlags : ["videoaulas", "pdfs"],
    });
    setShowCourseModal(true);
  }

  function toggleCourseContentFlag(flagId: string) {
    setCourseForm((f) => ({
      ...f,
      contentFlags: f.contentFlags.includes(flagId)
        ? f.contentFlags.filter((id) => id !== flagId)
        : [...f.contentFlags, flagId],
    }));
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    const slug = (editingCourse?.slug || courseForm.title)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const priceCents =
      Math.round(Number(courseForm.priceReais.replace(",", ".")) * 100) || 0;
    const origCents = courseForm.originalPriceReais.trim()
      ? Math.round(Number(courseForm.originalPriceReais.replace(",", ".")) * 100) || null
      : null;

    const selectedLabels = COURSE_CONTENT_FLAGS.filter((cf) =>
      courseForm.contentFlags.includes(cf.id)
    ).map((cf) => cf.label);

    const baseDesc = (courseForm.description || courseForm.subtitle).trim();
    const fullDescription =
      selectedLabels.length > 0 && !baseDesc.includes("Inclui:")
        ? `${baseDesc}${baseDesc ? "\n" : ""}Inclui: ${selectedLabels.join(", ")}.`
        : baseDesc;

    const res = await callAdminApi("upsert_course", {
      ...(editingCourse ? { id: editingCourse.id } : {}),
      title: courseForm.title.trim(),
      slug,
      subtitle: courseForm.subtitle.trim(),
      description: fullDescription,
      category: courseForm.category.trim() || "Diagnóstico Avançado",
      level: courseForm.level.trim() || "Iniciante ao Avançado",
      thumbnail_url: courseForm.thumbnailUrl.trim() || null,
      price_cents: priceCents,
      original_price_cents: origCents,
      included_in_subscription: courseForm.includedInSub,
      is_published: courseForm.isPublished,
      sort_order: editingCourse?.sort_order ?? courses.length + 1,
    });
    if (!res) return;

    const saved: CourseWithCurriculum = res.data
      ? {
          ...(res.data as CourseWithCurriculum),
          modules: editingCourse?.modules || [],
        }
      : {
          id: editingCourse?.id || `course-${Date.now()}`,
          slug,
          title: courseForm.title.trim(),
          subtitle: courseForm.subtitle.trim(),
          description: fullDescription,
          category: courseForm.category.trim() || "Diagnóstico Avançado",
          level: courseForm.level.trim() || "Iniciante ao Avançado",
          thumbnail_url: courseForm.thumbnailUrl.trim() || null,
          price_cents: priceCents,
          original_price_cents: origCents,
          included_in_subscription: courseForm.includedInSub,
          is_published: courseForm.isPublished,
          sort_order: editingCourse?.sort_order ?? courses.length + 1,
          modules: editingCourse?.modules || [],
        };

    setCourses((prev) =>
      editingCourse
        ? prev.map((c) => (c.id === editingCourse.id ? saved : c))
        : [...prev, saved]
    );
    setActiveCourseId(saved.id);
    setShowCourseModal(false);
    setEditingCourse(null);
    notify(editingCourse ? "Curso atualizado!" : "Curso criado!");
  }

  async function handleDeleteCourse(courseId: string) {
    const res = await callAdminApi("delete_course", { id: courseId });
    if (!res) return;
    const remaining = courses.filter((c) => c.id !== courseId);
    setCourses(remaining);
    setActiveCourseId(remaining[0]?.id || "");
    notify("Curso removido.");
  }

  async function handleCreateModule(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || !moduleTitle.trim()) return;
    const res = await callAdminApi("upsert_module", {
      course_id: activeCourse.id,
      title: moduleTitle.trim(),
      sort_order: activeCourse.modules.length + 1,
    });
    if (!res) return;

    const createdMod = res.data
      ? { ...(res.data as CourseWithCurriculum["modules"][number]), lessons: [] }
      : {
          id: `mod-${Date.now()}`,
          course_id: activeCourse.id,
          title: moduleTitle.trim(),
          description: "",
          sort_order: activeCourse.modules.length + 1,
          lessons: [],
        };

    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? { ...c, modules: [...c.modules, createdMod] }
          : c
      )
    );
    setModuleModalOpen(false);
    setModuleTitle("");
    notify("Módulo criado!");
  }

  async function handleDeleteModule(modId: string) {
    if (!activeCourse) return;
    const res = await callAdminApi("delete_module", { id: modId });
    if (!res) return;
    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? { ...c, modules: c.modules.filter((m) => m.id !== modId) }
          : c
      )
    );
    notify("Módulo excluído.");
  }

  async function handleCreateLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || !lessonModalModuleId) return;
    const res = await callAdminApi("upsert_lesson", {
      course_id: activeCourse.id,
      module_id: lessonModalModuleId,
      title: lessonForm.title,
      description: lessonForm.description,
      video_provider: lessonForm.videoProvider,
      video_url: lessonForm.videoUrl,
      duration_minutes: Number(lessonForm.durationMinutes) || 15,
      is_free_preview: lessonForm.isFreePreview,
    });
    if (!res) return;

    const createdLesson = (res.data as CourseWithCurriculum["modules"][number]["lessons"][number]) || {
      id: `les-${Date.now()}`,
      module_id: lessonModalModuleId,
      course_id: activeCourse.id,
      title: lessonForm.title,
      description: lessonForm.description,
      video_provider: lessonForm.videoProvider,
      video_url: lessonForm.videoUrl,
      duration_minutes: Number(lessonForm.durationMinutes) || 15,
      is_free_preview: lessonForm.isFreePreview,
      sort_order: 1,
      materials: [],
    };

    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? {
              ...c,
              modules: c.modules.map((m) =>
                m.id === lessonModalModuleId
                  ? { ...m, lessons: [...m.lessons, createdLesson] }
                  : m
              ),
            }
          : c
      )
    );
    setLessonModalModuleId(null);
    setLessonForm({
      title: "",
      description: "",
      videoProvider: "youtube",
      videoUrl: "",
      durationMinutes: "15",
      isFreePreview: false,
    });
    notify("Aula publicada no módulo!");
  }

  async function handleDeleteLesson(modId: string, lessonId: string) {
    if (!activeCourse) return;
    const res = await callAdminApi("delete_lesson", { id: lessonId });
    if (!res) return;
    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? {
              ...c,
              modules: c.modules.map((m) =>
                m.id === modId
                  ? { ...m, lessons: m.lessons.filter((l) => l.id !== lessonId) }
                  : m
              ),
            }
          : c
      )
    );
    notify("Aula removida.");
  }

  async function handleUploadStorageFile(
    file: File,
    folder: string,
    onUrl: (url: string) => void
  ) {
    const supabase = createClient();
    if (!supabase) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          onUrl(reader.result);
          notify("Arquivo carregado!");
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    setUploadingFile(true);
    try {
      const ext = file.name.split(".").pop() || "bin";
      const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const { error } = await supabase.storage.from("media").upload(filePath, file, {
        upsert: true,
      });
      if (error) {
        notify("Erro ao enviar arquivo. Cole uma URL direta se preferir.");
        return;
      }
      const { data: pub } = supabase.storage.from("media").getPublicUrl(filePath);
      onUrl(pub.publicUrl);
      notify("Arquivo enviado com sucesso!");
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleAddMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || !materialLessonId) return;
    const res = await callAdminApi("upsert_material", {
      lesson_id: materialLessonId,
      title: materialForm.title,
      file_url: materialForm.fileUrl,
      file_type: materialForm.fileType,
    });
    if (!res) return;

    const createdMat: LessonMaterial = (res.data as LessonMaterial) || {
      id: `mat-${Date.now()}`,
      lesson_id: materialLessonId,
      title: materialForm.title,
      file_url: materialForm.fileUrl,
      file_type: materialForm.fileType,
    };

    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? {
              ...c,
              modules: c.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) =>
                  l.id === materialLessonId
                    ? { ...l, materials: [...(l.materials || []), createdMat] }
                    : l
                ),
              })),
            }
          : c
      )
    );
    setMaterialLessonId(null);
    setMaterialForm({ title: "", fileUrl: "", fileType: "PDF" });
    notify("Material anexado à aula!");
  }

  async function handleDeleteMaterial(lessonId: string, matId: string) {
    if (!activeCourse) return;
    const res = await callAdminApi("delete_material", { id: matId });
    if (!res) return;
    setCourses((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? {
              ...c,
              modules: c.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) =>
                  l.id === lessonId
                    ? {
                        ...l,
                        materials: (l.materials || []).filter((mt) => mt.id !== matId),
                      }
                    : l
                ),
              })),
            }
          : c
      )
    );
    notify("Anexo removido.");
  }

  async function handleCreateBroadcast(e: React.FormEvent) {
    e.preventDefault();
    const res = await callAdminApi("upsert_broadcast", {
      title: broadcastForm.title,
      content: broadcastForm.content,
      resource_url: broadcastForm.resourceUrl || null,
      target_type: broadcastForm.targetType,
      target_plan_id:
        broadcastForm.targetType === "plan" ? broadcastForm.targetPlanId : null,
      target_course_id:
        broadcastForm.targetType === "course" ? broadcastForm.targetCourseId : null,
      is_active: true,
    });
    if (!res) return;

    const created: MemberBroadcast = (res.data as MemberBroadcast) || {
      id: `brd-${Date.now()}`,
      title: broadcastForm.title,
      content: broadcastForm.content,
      resource_url: broadcastForm.resourceUrl || null,
      target_type: broadcastForm.targetType,
      target_plan_id:
        broadcastForm.targetType === "plan" ? broadcastForm.targetPlanId : null,
      target_course_id:
        broadcastForm.targetType === "course" ? broadcastForm.targetCourseId : null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    setBroadcasts((prev) => [created, ...prev]);
    setShowBroadcastModal(false);
    setBroadcastForm({
      title: "",
      content: "",
      resourceUrl: "",
      targetType: "all",
      targetPlanId: plans[0]?.id || "",
      targetCourseId: courses[0]?.id || "",
    });
    notify("Conteúdo publicado na Área de Membros!");
  }

  if (showCourseModal) {
    return (
      <form
        onSubmit={handleCreateCourse}
        className="bg-white rounded-2xl border border-zinc-300 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setShowCourseModal(false)}
            className="h-9 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              Mentorias & Produtos · Cursos
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950">
              {editingCourse ? "Editar Curso / Mentoria" : "Novo Curso / Mentoria"}
            </h3>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Nome do Curso / Mentoria *
            </label>
            <input
              required
              placeholder="Ex: Especialista em Diagnóstico"
              value={courseForm.title}
              onChange={(e) => setCourseForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Subtítulo curto *
            </label>
            <input
              required
              placeholder="Resumo em uma linha"
              value={courseForm.subtitle}
              onChange={(e) => setCourseForm((f) => ({ ...f, subtitle: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
            Descrição Completa
          </label>
          <textarea
            rows={2}
            placeholder="Descreva o conteúdo, módulos e o que o aluno aprende..."
            value={courseForm.description}
            onChange={(e) =>
              setCourseForm((f) => ({ ...f, description: e.target.value }))
            }
            className="w-full p-3 rounded-xl border border-zinc-300 text-sm"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Categoria
            </label>
            <input
              placeholder="Categoria"
              value={courseForm.category}
              onChange={(e) => setCourseForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Valor Avulso (R$) *
            </label>
            <input
              required
              type="number"
              step="0.01"
              placeholder="497"
              value={courseForm.priceReais}
              onChange={(e) =>
                setCourseForm((f) => ({ ...f, priceReais: e.target.value }))
              }
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Preço De (R$)
            </label>
            <input
              type="number"
              step="0.01"
              placeholder="Opcional"
              value={courseForm.originalPriceReais}
              onChange={(e) =>
                setCourseForm((f) => ({
                  ...f,
                  originalPriceReais: e.target.value,
                }))
              }
              className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
            />
          </div>
        </div>

        {/* Marcações do tipo de conteúdo */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-zinc-600">
            Marcar formatos incluídos no conteúdo
          </label>
          <div className="flex flex-wrap gap-2">
            {COURSE_CONTENT_FLAGS.map((flag) => {
              const checked = courseForm.contentFlags.includes(flag.id);
              return (
                <button
                  key={flag.id}
                  type="button"
                  onClick={() => toggleCourseContentFlag(flag.id)}
                  className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    checked
                      ? "bg-emerald-50 border-emerald-500 text-emerald-900"
                      : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      checked ? "text-emerald-600" : "text-zinc-300"
                    }`}
                  />
                  {flag.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-bold uppercase text-zinc-600">
            Capa do Curso (16:9 opcional)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="URL da imagem de capa"
              value={courseForm.thumbnailUrl}
              onChange={(e) =>
                setCourseForm((f) => ({ ...f, thumbnailUrl: e.target.value }))
              }
              className="flex-1 h-10 px-3 rounded-xl border border-zinc-300 text-xs"
            />
            <label className="h-10 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer hover:bg-zinc-100 shrink-0">
              <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
              {uploadingFile ? "..." : "Enviar"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    handleUploadStorageFile(f, "courses", (url) =>
                      setCourseForm((prev) => ({ ...prev, thumbnailUrl: url }))
                    );
                  }
                }}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={courseForm.includedInSub}
              onChange={(e) =>
                setCourseForm((f) => ({ ...f, includedInSub: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Liberado nos Planos de Assinatura
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={courseForm.isPublished}
              onChange={(e) =>
                setCourseForm((f) => ({ ...f, isPublished: e.target.checked }))
              }
              className="w-4 h-4 accent-emerald-600"
            />
            Publicado na Área do Aluno
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowCourseModal(false)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            {editingCourse ? "Salvar Alterações" : "Criar Curso / Mentoria"}
          </button>
        </div>
      </form>
    );
  }

  if (moduleModalOpen) {
    return (
      <form
        onSubmit={handleCreateModule}
        className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setModuleModalOpen(false)}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              {activeCourse?.title || "Curso"}
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950">Adicionar Módulo</h3>
          </div>
        </div>

        <input
          required
          placeholder="Ex: Módulo 3: Diagnóstico com Osciloscópio"
          value={moduleTitle}
          onChange={(e) => setModuleTitle(e.target.value)}
          className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
        />

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => setModuleModalOpen(false)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            Salvar Módulo
          </button>
        </div>
      </form>
    );
  }

  if (lessonModalModuleId) {
    return (
      <form
        onSubmit={handleCreateLesson}
        className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setLessonModalModuleId(null)}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              {activeCourse?.title || "Curso"}
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950">Adicionar Aula</h3>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <input
            required
            placeholder="Título da aula"
            value={lessonForm.title}
            onChange={(e) => setLessonForm((f) => ({ ...f, title: e.target.value }))}
            className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
          />
          <select
            value={lessonForm.videoProvider}
            onChange={(e) =>
              setLessonForm((f) => ({
                ...f,
                videoProvider: e.target.value as VideoProvider,
              }))
            }
            className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm bg-white"
          >
            <option value="youtube">YouTube (não listado)</option>
            <option value="vimeo">Vimeo</option>
            <option value="panda">Panda Video</option>
            <option value="bunny">Bunny Stream</option>
            <option value="embed">URL Embed direta</option>
          </select>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <input
            required
            type="url"
            placeholder="Cole a URL do vídeo"
            value={lessonForm.videoUrl}
            onChange={(e) => setLessonForm((f) => ({ ...f, videoUrl: e.target.value }))}
            className="sm:col-span-2 w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
          />
          <input
            type="number"
            placeholder="Duração (min)"
            value={lessonForm.durationMinutes}
            onChange={(e) =>
              setLessonForm((f) => ({ ...f, durationMinutes: e.target.value }))
            }
            className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
          />
        </div>

        <textarea
          rows={3}
          placeholder="Descrição rápida da aula"
          value={lessonForm.description}
          onChange={(e) =>
            setLessonForm((f) => ({ ...f, description: e.target.value }))
          }
          className="w-full p-3 rounded-xl border border-zinc-300 text-sm"
        />

        <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
          <input
            type="checkbox"
            checked={lessonForm.isFreePreview}
            onChange={(e) =>
              setLessonForm((f) => ({ ...f, isFreePreview: e.target.checked }))
            }
            className="w-4 h-4 accent-emerald-600"
          />
          Liberar como aula gratuita de amostra
        </label>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setLessonModalModuleId(null)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            Adicionar Aula
          </button>
        </div>
      </form>
    );
  }

  if (materialLessonId) {
    return (
      <form
        onSubmit={handleAddMaterial}
        className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setMaterialLessonId(null)}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              Materiais & Anexos
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950">
              Anexar Material na Aula
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 max-w-md">
          {(
            [
              { id: "PDF", label: "PDF / Doc", icon: FileText },
              { id: "IMAGEM", label: "Imagem", icon: ImageIcon },
              { id: "LINK", label: "Link", icon: Link2 },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMaterialForm((f) => ({ ...f, fileType: t.id }))}
              className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                materialForm.fileType === t.id
                  ? "bg-zinc-950 border-zinc-950 text-[#0be80b]"
                  : "bg-zinc-50 border-zinc-200 text-zinc-600"
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        <input
          required
          placeholder={
            materialForm.fileType === "LINK"
              ? "Nome do link (ex: Catálogo de Torques)"
              : materialForm.fileType === "IMAGEM"
              ? "Nome da imagem (ex: Diagrama da Pinagem)"
              : "Nome do documento (ex: Esquema Elétrico TSI.pdf)"
          }
          value={materialForm.title}
          onChange={(e) => setMaterialForm((f) => ({ ...f, title: e.target.value }))}
          className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
        />

        {materialForm.fileType !== "LINK" && (
          <label className="w-full h-12 px-4 rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 flex items-center justify-center gap-2 cursor-pointer hover:bg-zinc-100">
            <ImagePlus className="w-4 h-4 text-emerald-700" />
            {uploadingFile
              ? "Enviando arquivo..."
              : materialForm.fileType === "IMAGEM"
              ? "Enviar Imagem do Aparelho"
              : "Enviar PDF / Documento do Aparelho"}
            <input
              type="file"
              accept={
                materialForm.fileType === "IMAGEM"
                  ? "image/*"
                  : ".pdf,.doc,.docx,.xls,.xlsx"
              }
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  handleUploadStorageFile(f, "materials", (url) =>
                    setMaterialForm((prev) => ({
                      ...prev,
                      fileUrl: url,
                      title: prev.title || f.name,
                    }))
                  );
                }
              }}
            />
          </label>
        )}

        <input
          required
          type="text"
          placeholder={
            materialForm.fileType === "LINK"
              ? "Cole a URL do link (https://...)"
              : "Ou cole a URL direta do arquivo"
          }
          value={materialForm.fileUrl}
          onChange={(e) => setMaterialForm((f) => ({ ...f, fileUrl: e.target.value }))}
          className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
        />

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setMaterialLessonId(null)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={uploadingFile}
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            Anexar na Aula
          </button>
        </div>
      </form>
    );
  }

  if (showBroadcastModal) {
    return (
      <form
        onSubmit={handleCreateBroadcast}
        className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-zinc-200">
          <button
            type="button"
            onClick={() => setShowBroadcastModal(false)}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs font-bold text-zinc-800 inline-flex items-center gap-1.5 hover:bg-zinc-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              Mural & Avisos
            </div>
            <h3 className="font-display text-xl font-bold text-zinc-950">
              Publicar para Membros
            </h3>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
              Quem vai receber?
            </label>
            <select
              value={broadcastForm.targetType}
              onChange={(e) =>
                setBroadcastForm((f) => ({
                  ...f,
                  targetType: e.target.value as "all" | "plan" | "course",
                }))
              }
              className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm font-bold bg-white"
            >
              <option value="all">Todos os Membros</option>
              <option value="plan">Apenas assinantes de um Plano</option>
              <option value="course">Apenas alunos de um Curso</option>
            </select>
          </div>

          {broadcastForm.targetType === "plan" && (
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                Selecionar Plano
              </label>
              <select
                value={broadcastForm.targetPlanId}
                onChange={(e) =>
                  setBroadcastForm((f) => ({ ...f, targetPlanId: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm bg-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {broadcastForm.targetType === "course" && (
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-600 mb-1">
                Selecionar Curso
              </label>
              <select
                value={broadcastForm.targetCourseId}
                onChange={(e) =>
                  setBroadcastForm((f) => ({ ...f, targetCourseId: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-sm bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <input
          required
          placeholder="Título do comunicado ou material"
          value={broadcastForm.title}
          onChange={(e) =>
            setBroadcastForm((f) => ({ ...f, title: e.target.value }))
          }
          className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
        />

        <textarea
          required
          rows={4}
          placeholder="Mensagem ou orientações para os alunos..."
          value={broadcastForm.content}
          onChange={(e) =>
            setBroadcastForm((f) => ({ ...f, content: e.target.value }))
          }
          className="w-full p-3 rounded-xl border border-zinc-300 text-sm"
        />

        <input
          type="url"
          placeholder="Link anexo / PDF / Live (opcional)"
          value={broadcastForm.resourceUrl}
          onChange={(e) =>
            setBroadcastForm((f) => ({ ...f, resourceUrl: e.target.value }))
          }
          className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-sm"
        />

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowBroadcastModal(false)}
            className="h-12 px-5 rounded-2xl border border-zinc-300 bg-white text-zinc-700 font-bold text-sm hover:bg-zinc-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex-1 h-12 rounded-2xl bg-zinc-950 text-white font-bold text-sm hover:bg-emerald-700 transition"
          >
            Publicar Conteúdo
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
            Mentorias & Planos
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600">
            Crie planos de mentoria com valores e descrição, e monte cursos com videoaulas e PDFs.
          </p>
        </div>
      </div>

      {/* Sub-abas destacadas: Planos & Mentorias | Cursos, Vídeos & PDFs | Mural */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            {
              id: "plans",
              label: `Planos (${plans.length})`,
              icon: Layers,
            },
            {
              id: "courses",
              label: `Cursos & Vídeos (${courses.length})`,
              icon: BookOpen,
            },
            {
              id: "broadcasts",
              label: `Mural (${broadcasts.length})`,
              icon: Megaphone,
            },
          ] as const
        ).map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`h-11 px-3 rounded-xl border-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                active
                  ? "bg-zinc-950 border-[#0be80b] text-white ring-2 ring-[#0be80b]/20 shadow-sm"
                  : "bg-white border-zinc-300 text-zinc-800 shadow-xs hover:border-zinc-400 hover:bg-zinc-50"
              }`}
            >
              <s.icon
                className={`w-4 h-4 shrink-0 ${
                  active ? "text-[#0be80b]" : "text-zinc-600"
                }`}
              />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= SEÇÃO 0: PLANOS & MENTORIAS ================= */}
      {section === "plans" && (
        <AdminPlansManager
          plans={plans}
          setPlans={setPlans}
          callAdminApi={callAdminApi}
          notify={notify}
        />
      )}

      {/* ================= SEÇÃO 1: SELETOR DE CURSO ATIVO + AULAS & PDFs ================= */}
      {section === "courses" && (
        <div className="space-y-4">
          {/* Barra de seleção do Curso Ativo */}
          <div className="bg-white rounded-2xl border border-zinc-300 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-700" />
                Selecionar Curso / Mentoria
              </span>
              <button
                type="button"
                onClick={openNewCourseForm}
                className="h-9 px-3.5 rounded-xl bg-zinc-950 border border-[#0be80b]/70 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-700 transition"
              >
                <Plus className="w-3.5 h-3.5 text-[#0be80b]" />
                Novo Curso
              </button>
            </div>

            {courses.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {courses.map((c) => {
                  const selected = c.id === activeCourse?.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveCourseId(c.id)}
                      className={`h-10 px-4 rounded-xl text-xs font-bold shrink-0 border-2 transition ${
                        selected
                          ? "bg-zinc-950 text-white border-[#0be80b]"
                          : "bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50"
                      }`}
                    >
                      {c.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Editor do Curso Selecionado */}
          {activeCourse ? (
            <div className="bg-white rounded-2xl border border-zinc-300 p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-zinc-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-zinc-950 text-[#0be80b] text-[10px] font-bold uppercase">
                      {activeCourse.category}
                    </span>
                    <span className="text-xs font-bold text-emerald-700">
                      {formatBRL(activeCourse.price_cents)}
                    </span>
                    {activeCourse.included_in_subscription && (
                      <span className="text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded">
                        Liberado para Assinantes
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-xl font-bold text-zinc-950 mt-1">
                    {activeCourse.title}
                  </h2>
                  <p className="text-xs text-zinc-600 mt-0.5">{activeCourse.subtitle}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditCourseForm(activeCourse)}
                    className="h-9 px-3 rounded-xl border border-zinc-300 bg-white text-zinc-800 text-xs font-bold inline-flex items-center gap-1 hover:bg-zinc-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setModuleModalOpen(true)}
                    className="h-9 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-emerald-700 transition"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#0be80b]" />
                    Adicionar Módulo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCourse(activeCourse.id)}
                    className="h-9 w-9 rounded-xl border border-red-200 bg-white text-red-600 inline-flex items-center justify-center hover:bg-red-50"
                    title="Excluir curso"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Lista de Módulos e Aulas do Curso Ativo */}
              {activeCourse.modules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
                  Este curso ainda não tem módulos. Clique em <strong>+ Adicionar Módulo</strong> para começar.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeCourse.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-sm text-zinc-950">
                          {mod.title}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLessonModalModuleId(mod.id)}
                            className="h-8 px-3 rounded-lg bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3 text-[#0be80b]" />
                            Adicionar Aula
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(mod.id)}
                            className="h-8 w-8 rounded-lg border border-red-200 bg-white text-red-600 inline-flex items-center justify-center"
                            title="Excluir módulo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {mod.lessons.length === 0 ? (
                        <p className="text-xs text-zinc-400">
                          Nenhuma aula neste módulo ainda.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {mod.lessons.map((les) => (
                            <div
                              key={les.id}
                              className="bg-white rounded-xl border border-zinc-200 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Video className="w-4 h-4 text-emerald-600 shrink-0" />
                                  <span className="text-xs sm:text-sm font-bold text-zinc-900 truncate">
                                    {les.title}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[11px] text-zinc-400">
                                    {les.duration_minutes}m
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setMaterialLessonId(les.id)}
                                    className="h-7 px-2 rounded-lg border border-zinc-200 text-[11px] font-bold text-zinc-700 inline-flex items-center gap-1 hover:bg-zinc-50"
                                  >
                                    <FileText className="w-3 h-3 text-emerald-700" />
                                    + Anexo
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLesson(mod.id, les.id)}
                                    className="h-7 w-7 rounded-lg text-red-500 hover:bg-red-50 inline-flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {les.materials && les.materials.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pl-6">
                                  {les.materials.map((mat) => (
                                    <span
                                      key={mat.id}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-900"
                                    >
                                      <span className="font-extrabold uppercase text-[9px] text-emerald-700">
                                        {mat.file_type}
                                      </span>
                                      {mat.title}
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteMaterial(les.id, mat.id)}
                                        className="text-red-600 hover:text-red-800 ml-0.5"
                                        title="Remover anexo"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-zinc-200 p-8 text-center text-sm text-zinc-500">
              Nenhum curso cadastrado. Clique em <strong>+ Novo Curso</strong> para criar o primeiro.
            </div>
          )}
        </div>
      )}

      {/* ================= SEÇÃO 2: CONTEÚDOS E AVISOS PARA TODOS OU GRUPOS ================= */}
      {section === "broadcasts" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Mural & Materiais Direcionados
              </h2>
              <p className="text-xs text-zinc-500">
                Envie comunicados, links de lives ou PDFs para todos os membros ou apenas um grupo/curso.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBroadcastModal(true)}
              className="h-10 px-4 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4 text-[#0be80b]" />
              Publicar Conteúdo
            </button>
          </div>

          {broadcasts.length === 0 ? (
            <div className="bg-white rounded-3xl border border-zinc-200 p-6 text-center text-sm text-zinc-500">
              Nenhum comunicado ou material extra publicado ainda.
            </div>
          ) : (
            <div className="space-y-3">
              {broadcasts.map((b) => {
                const targetLabel =
                  b.target_type === "all"
                    ? "Todos os Membros"
                    : b.target_type === "plan"
                    ? `Plano: ${plans.find((p) => p.id === b.target_plan_id)?.name || "Assinantes"}`
                    : `Curso: ${courses.find((c) => c.id === b.target_course_id)?.title || "Turma"}`;

                return (
                  <div
                    key={b.id}
                    className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 shadow-sm flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-extrabold uppercase inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {targetLabel}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {formatDateBR(b.created_at)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-zinc-950">
                        {b.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-600">{b.content}</p>
                      {b.resource_url && (
                        <a
                          href={b.resource_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-xs font-bold text-emerald-700 underline"
                        >
                          Acessar anexo / link
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await callAdminApi("delete_broadcast", { id: b.id });
                        if (res) {
                          setBroadcasts((prev) => prev.filter((item) => item.id !== b.id));
                          notify("Publicação removida.");
                        }
                      }}
                      className="h-8 w-8 rounded-xl border border-red-200 text-red-600 inline-flex items-center justify-center shrink-0 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
