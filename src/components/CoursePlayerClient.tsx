"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  ListVideo,
  Lock,
  PlayCircle,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { getEmbedVideoUrl } from "@/lib/format";
import type { CourseWithCurriculum, Lesson, LessonMaterial } from "@/types/database";

interface CoursePlayerClientProps {
  course: CourseWithCurriculum;
  hasAccess: boolean;
  initialCompletedIds: string[];
  initialLessonId?: string;
  backHref?: string;
  onBack?: () => void;
  onProgressChange?: (
    lessonId: string,
    courseId: string,
    completed: boolean
  ) => void;
}

type MaterialKind = "IMAGEM" | "PDF" | "LINK";

function classifyMaterial(mat: LessonMaterial): MaterialKind {
  const typeUpper = (mat.file_type || "").toUpperCase();
  const urlLower = (mat.file_url || "").toLowerCase();
  if (
    typeUpper.includes("IMAG") ||
    typeUpper.includes("PNG") ||
    typeUpper.includes("JPG") ||
    urlLower.startsWith("data:image/") ||
    /\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(urlLower)
  ) {
    return "IMAGEM";
  }
  if (typeUpper === "LINK" || (!urlLower.includes(".pdf") && typeUpper !== "PDF")) {
    return typeUpper === "PDF" ? "PDF" : "LINK";
  }
  return "PDF";
}

export function CoursePlayerClient({
  course,
  hasAccess,
  initialCompletedIds,
  initialLessonId,
  backHref = "/membros?tab=cursos",
  onBack,
  onProgressChange,
}: CoursePlayerClientProps) {
  const router = useRouter();
  const allLessons = useMemo(
    () => course.modules.flatMap((m) => m.lessons),
    [course.modules]
  );

  const initialLesson =
    allLessons.find((l) => l.id === initialLessonId) || allLessons[0];
  const initialModuleId =
    initialLesson?.module_id || course.modules[0]?.id || "";

  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    initialLesson?.id || ""
  );
  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(initialCompletedIds)
  );
  // Começa com o Módulo 1 (ou módulo da aula atual) aberto para fácil organização
  const [openModules, setOpenModules] = useState<Set<string>>(
    () => (initialModuleId ? new Set([initialModuleId]) : new Set())
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [curriculumTab, setCurriculumTab] = useState<"modules" | "materials">("modules");
  const [savingProgress, setSavingProgress] = useState(false);
  const [autoCompletedNotice, setAutoCompletedNotice] = useState(false);
  const [previewMaterial, setPreviewMaterial] = useState<LessonMaterial | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const completedIdsRef = useRef(completedIds);
  const autoCompletingRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    completedIdsRef.current = completedIds;
  }, [completedIds]);

  const currentIndex = allLessons.findIndex((l) => l.id === selectedLessonId);
  const currentLesson: Lesson | undefined = allLessons[currentIndex] || allLessons[0];
  const currentModule = course.modules.find(
    (m) => m.id === currentLesson?.module_id
  );
  const prevLesson = currentIndex > 0 ? allLessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < allLessons.length - 1
      ? allLessons[currentIndex + 1]
      : null;

  const canWatchCurrent = Boolean(
    currentLesson && (hasAccess || currentLesson.is_free_preview)
  );

  const isCompleted = Boolean(currentLesson && completedIds.has(currentLesson.id));
  const progressPercent =
    allLessons.length > 0
      ? Math.round((completedIds.size / allLessons.length) * 100)
      : 0;

  const allCourseMaterials = useMemo(
    () =>
      course.modules.flatMap((mod, modIdx) =>
        mod.lessons.flatMap((les) =>
          (les.materials || []).map((mat) => ({
            ...mat,
            moduleTitle: mod.title,
            moduleNumber: modIdx + 1,
            lessonTitle: les.title,
            lessonId: les.id,
          }))
        )
      ),
    [course.modules]
  );

  const persistLessonProgress = useCallback(
    async (lessonId: string, nextState: boolean) => {
      setSavingProgress(true);
      setCompletedIds((prev) => {
        const next = new Set(prev);
        if (nextState) next.add(lessonId);
        else next.delete(lessonId);
        return next;
      });
      onProgressChange?.(lessonId, course.id, nextState);

      try {
        await fetch("/api/member/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lessonId,
            courseId: course.id,
            completed: nextState,
          }),
        });
      } finally {
        setSavingProgress(false);
      }
    },
    [course.id, onProgressChange]
  );

  const autoCompleteLesson = useCallback(
    async (lessonId: string) => {
      if (!hasAccess || !lessonId) return;
      if (
        completedIdsRef.current.has(lessonId) ||
        autoCompletingRef.current.has(lessonId)
      ) {
        return;
      }
      autoCompletingRef.current.add(lessonId);
      setAutoCompletedNotice(true);
      try {
        await persistLessonProgress(lessonId, true);
      } finally {
        autoCompletingRef.current.delete(lessonId);
      }
    },
    [hasAccess, persistLessonProgress]
  );

  async function toggleCompleted() {
    if (!currentLesson || savingProgress) return;
    const nextState = !completedIds.has(currentLesson.id);
    if (!nextState) setAutoCompletedNotice(false);
    await persistLessonProgress(currentLesson.id, nextState);
  }

  const syncEmbedListeners = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !currentLesson) return;

    if (currentLesson.video_provider === "youtube") {
      win.postMessage(
        JSON.stringify({
          event: "listening",
          id: 1,
          channel: "widget",
        }),
        "*"
      );
      win.postMessage(
        JSON.stringify({
          event: "command",
          func: "addEventListener",
          args: ["onStateChange"],
        }),
        "*"
      );
    } else if (currentLesson.video_provider === "vimeo") {
      win.postMessage(
        JSON.stringify({ method: "addEventListener", value: "finish" }),
        "*"
      );
      win.postMessage(
        JSON.stringify({ method: "addEventListener", value: "ended" }),
        "*"
      );
    }
  }, [currentLesson]);

  useEffect(() => {
    setAutoCompletedNotice(false);
    if (!currentLesson || !canWatchCurrent || !hasAccess) return;

    const retryTimers = [500, 1500, 3000].map((delay) =>
      window.setTimeout(() => {
        syncEmbedListeners();
      }, delay)
    );

    function handlePlayerMessage(event: MessageEvent) {
      let data: unknown = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;

      const msg = data as {
        event?: string;
        info?: number | { playerState?: number };
        type?: string;
        message?: string;
      };

      const isYoutubeOrigin =
        event.origin.includes("youtube.com") ||
        event.origin.includes("youtube-nocookie.com");
      const isVimeoOrigin = event.origin.includes("vimeo.com");

      const youtubeEnded =
        isYoutubeOrigin &&
        ((msg.event === "onStateChange" && msg.info === 0) ||
          (msg.event === "infoDelivery" &&
            typeof msg.info === "object" &&
            msg.info !== null &&
            msg.info.playerState === 0));

      const vimeoEnded =
        isVimeoOrigin && (msg.event === "finish" || msg.event === "ended");

      const genericEnded =
        !isYoutubeOrigin &&
        !isVimeoOrigin &&
        (msg.event === "ended" ||
          msg.event === "finish" ||
          msg.type === "ended" ||
          msg.message === "panda_ended");

      if (youtubeEnded || vimeoEnded || genericEnded) {
        void autoCompleteLesson(currentLesson!.id);
      }
    }

    window.addEventListener("message", handlePlayerMessage);
    return () => {
      retryTimers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener("message", handlePlayerMessage);
    };
  }, [autoCompleteLesson, canWatchCurrent, currentLesson, hasAccess, syncEmbedListeners]);

  useEffect(() => {
    if (!autoCompletedNotice) return;
    const t = window.setTimeout(() => setAutoCompletedNotice(false), 5000);
    return () => window.clearTimeout(t);
  }, [autoCompletedNotice]);

  function toggleModule(modId: string) {
    setOpenModules((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) next.delete(modId);
      else next.add(modId);
      return next;
    });
  }

  function selectLesson(id: string) {
    const found = allLessons.find((l) => l.id === id);
    if (found?.module_id) {
      setOpenModules((prev) => new Set(prev).add(found.module_id));
    }
    setSelectedLessonId(id);
    setDrawerOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function handleBack() {
    if (onBack) {
      onBack();
      return;
    }
    router.push(backHref);
  }

  async function handleDownloadMaterial(mat: LessonMaterial) {
    const url = mat.file_url;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = mat.title || "material-gcp-academy";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  function renderMaterialCard(mat: LessonMaterial, subtitleText?: string) {
    const kind = classifyMaterial(mat);

    return (
      <div
        key={mat.id}
        className="rounded-xl border border-zinc-200 bg-zinc-50/70 hover:border-zinc-300 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          {kind === "IMAGEM" ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={mat.file_url}
              alt={mat.title}
              className="w-14 h-11 rounded-lg object-cover border border-zinc-300 bg-white shrink-0"
            />
          ) : (
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                kind === "LINK"
                  ? "bg-sky-50 border-sky-200 text-sky-700"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {kind === "LINK" ? (
                <Link2 className="w-5 h-5" />
              ) : (
                <FileText className="w-5 h-5" />
              )}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                  kind === "IMAGEM"
                    ? "bg-purple-100 text-purple-800"
                    : kind === "LINK"
                    ? "bg-sky-100 text-sky-800"
                    : "bg-zinc-950 text-[#0be80b]"
                }`}
              >
                {kind}
              </span>
              <span className="text-xs sm:text-sm font-bold text-zinc-900 truncate">
                {mat.title}
              </span>
            </div>
            {subtitleText && (
              <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                {subtitleText}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {kind === "LINK" ? (
            <a
              href={mat.file_url}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-zinc-800 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#0be80b]" />
              Abrir Link
            </a>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPreviewMaterial(mat)}
                className="h-9 px-3 rounded-xl border border-zinc-300 bg-white text-zinc-800 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-zinc-100 transition"
              >
                <Eye className="w-3.5 h-3.5 text-emerald-700" />
                Visualizar
              </button>
              <button
                type="button"
                onClick={() => handleDownloadMaterial(mat)}
                className="h-9 px-3 rounded-xl bg-zinc-950 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-zinc-800 transition"
              >
                <Download className="w-3.5 h-3.5 text-[#0be80b]" />
                Baixar
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const CurriculumPanel = (
    <div className="space-y-3">
      {/* Alternador Aulas vs Todos os Documentos */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-zinc-100 border border-zinc-200 text-xs font-bold">
        <button
          type="button"
          onClick={() => setCurriculumTab("modules")}
          className={`h-8 rounded-lg inline-flex items-center justify-center gap-1.5 transition ${
            curriculumTab === "modules"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600"
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Módulos ({course.modules.length})
        </button>
        <button
          type="button"
          onClick={() => setCurriculumTab("materials")}
          className={`h-8 rounded-lg inline-flex items-center justify-center gap-1.5 transition ${
            curriculumTab === "materials"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-600"
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Arquivos ({allCourseMaterials.length})
        </button>
      </div>

      {curriculumTab === "modules" ? (
        <div className="space-y-2.5">
          {course.modules.map((mod, modIdx) => {
            const isOpen = openModules.has(mod.id);
            const modDone = mod.lessons.filter((l) => completedIds.has(l.id)).length;
            const modMaterialsCount = mod.lessons.reduce(
              (acc, l) => acc + (l.materials?.length || 0),
              0
            );

            return (
              <div
                key={mod.id}
                className={`rounded-2xl border overflow-hidden transition ${
                  isOpen
                    ? "border-zinc-300 bg-white shadow-xs"
                    : "border-zinc-200 bg-white"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleModule(mod.id)}
                  className="w-full p-3.5 bg-zinc-50/90 hover:bg-zinc-100/70 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-zinc-950 text-[#0be80b] text-[9px] font-extrabold uppercase shrink-0">
                        Mód. {String(modIdx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[11px] font-semibold text-zinc-500">
                        {modDone}/{mod.lessons.length} aulas
                        {modMaterialsCount > 0 && ` · ${modMaterialsCount} anexo(s)`}
                      </span>
                    </div>
                    <div className="font-bold text-sm text-zinc-950 mt-1 leading-snug">
                      {mod.title}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 transition-transform shrink-0 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="divide-y divide-zinc-100 border-t border-zinc-200/80">
                    {mod.lessons.map((lesson, lesIdx) => {
                      const active = lesson.id === currentLesson?.id;
                      const done = completedIds.has(lesson.id);
                      const locked = !hasAccess && !lesson.is_free_preview;
                      const matCount = lesson.materials?.length || 0;

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => selectLesson(lesson.id)}
                          className={`w-full p-3.5 text-left flex items-start gap-3 transition ${
                            active
                              ? "bg-emerald-50/90 border-l-4 border-l-emerald-600"
                              : "hover:bg-zinc-50"
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {locked ? (
                              <Lock className="w-4 h-4 text-zinc-400" />
                            ) : done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : active ? (
                              <PlayCircle className="w-4 h-4 text-emerald-700" />
                            ) : (
                              <Circle className="w-4 h-4 text-zinc-300" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs sm:text-sm font-semibold leading-snug ${
                                active ? "text-emerald-950 font-bold" : "text-zinc-800"
                              }`}
                            >
                              {lesIdx + 1}. {lesson.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-500">
                              <span>{lesson.duration_minutes} min</span>
                              {matCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 font-semibold text-[10px]">
                                  <FileText className="w-2.5 h-2.5 text-emerald-700" />
                                  {matCount} {matCount === 1 ? "material" : "materiais"}
                                </span>
                              )}
                              {lesson.is_free_preview && !hasAccess && (
                                <span className="text-emerald-700 font-bold">
                                  · Gratuita
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : allCourseMaterials.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5 text-center text-xs text-zinc-500">
          Nenhum documento, imagem ou link anexado neste curso ainda.
        </div>
      ) : (
        <div className="space-y-2.5">
          {allCourseMaterials.map((mat) =>
            renderMaterialCard(
              mat,
              `Mód. ${mat.moduleNumber} · ${mat.lessonTitle}`
            )
          )}
        </div>
      )}
    </div>
  );

  if (previewMaterial) {
    return (
      <div className="min-h-[100dvh] bg-zinc-950 text-white flex flex-col">
        <header className="bg-zinc-950/95 backdrop-blur border-b border-zinc-800 sticky top-0 z-30 shrink-0">
          <div className="max-w-7xl mx-auto px-4 h-15 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreviewMaterial(null)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-700 bg-zinc-900 text-xs sm:text-sm font-bold text-white hover:bg-zinc-800 transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar para a Aula
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {classifyMaterial(previewMaterial) === "IMAGEM" ? (
                <ImageIcon className="w-4 h-4 text-[#0be80b] shrink-0" />
              ) : (
                <FileText className="w-4 h-4 text-[#0be80b] shrink-0" />
              )}
              <span className="font-bold text-xs sm:text-sm truncate">
                {previewMaterial.title}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownloadMaterial(previewMaterial)}
                className="h-9 px-3 rounded-xl bg-[#0be80b] text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 hover:brightness-105 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Baixar</span>
              </button>
              <a
                href={previewMaterial.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-zinc-700 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nova Aba</span>
              </a>
            </div>
          </div>
        </header>

        <main className="flex-1 bg-zinc-900 flex items-center justify-center p-3 sm:p-6">
          {classifyMaterial(previewMaterial) === "IMAGEM" ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={previewMaterial.file_url}
              alt={previewMaterial.title}
              className="max-w-full max-h-[calc(100dvh-5.5rem)] rounded-2xl object-contain shadow-2xl bg-zinc-950"
            />
          ) : (
            <iframe
              src={previewMaterial.file_url}
              title={previewMaterial.title}
              className="w-full max-w-7xl h-[calc(100dvh-5.5rem)] rounded-2xl border border-zinc-800 bg-white shadow-2xl"
            />
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 pb-28 lg:pb-12">
      {/* Header compacto */}
      <header className="bg-white/95 backdrop-blur border-b border-zinc-300/80 shadow-xs sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-15 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 active:scale-95 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>

          {onBack ? (
            <button
              type="button"
              onClick={handleBack}
              aria-label="Voltar para Área do Aluno"
              className="inline-flex items-center shrink-0 focus:outline-none"
            >
              <BrandLogo size="sm" href="" />
            </button>
          ) : (
            <BrandLogo size="sm" href={backHref} />
          )}

          <div className="text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
            {progressPercent}%
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-0 lg:px-4 lg:pt-6">
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Player + Controles */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-zinc-950 lg:rounded-2xl overflow-hidden shadow-md aspect-video relative border-b lg:border border-zinc-800">
              {currentLesson && canWatchCurrent ? (
                /\.(mp4|webm|ogg)(\?|#|$)/i.test(currentLesson.video_url) ? (
                  <video
                    key={currentLesson.id}
                    src={currentLesson.video_url}
                    controls
                    playsInline
                    onEnded={() => void autoCompleteLesson(currentLesson.id)}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <iframe
                    ref={iframeRef}
                    key={currentLesson.id}
                    id={`gcp-player-${currentLesson.id}`}
                    src={getEmbedVideoUrl(
                      currentLesson.video_provider,
                      currentLesson.video_url
                    )}
                    onLoad={syncEmbedListeners}
                    title={currentLesson.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
                  <Lock className="w-10 h-10 text-[#0be80b]" />
                  <h2 className="font-sans text-xl font-bold">
                    Aula exclusiva para alunos
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-300 max-w-md">
                    Adquira este curso ou assine a GCP ACADEMY para assistir todas as aulas e baixar os materiais.
                  </p>
                  <Link
                    href={`/checkout?type=course&slug=${course.slug}`}
                    className="h-11 px-5 rounded-xl bg-[#0be80b] text-zinc-950 font-extrabold text-sm inline-flex items-center justify-center"
                  >
                    Liberar Acesso Agora
                  </Link>
                </div>
              )}
            </div>

            {/* Detalhes da Aula & Materiais */}
            {currentLesson && (
              <div className="px-4 lg:px-0 space-y-4">
                {autoCompletedNotice && (
                  <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-emerald-900 animate-slow-enter shadow-xs">
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      Vídeo finalizado · Aula marcada como concluída automaticamente!
                    </span>
                  </div>
                )}
                <div className="bg-white rounded-2xl border border-zinc-300 p-4 sm:p-6 space-y-4 shadow-sm">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-block px-2 py-0.5 rounded bg-zinc-950 text-[#0be80b] text-[10px] font-bold uppercase tracking-wider">
                        {course.title}
                      </span>
                      {currentModule && (
                        <span className="text-[11px] font-semibold text-zinc-500">
                          · {currentModule.title}
                        </span>
                      )}
                    </div>
                    <h1 className="font-sans text-xl sm:text-2xl font-extrabold text-zinc-950 tracking-tight pt-0.5">
                      {currentLesson.title}
                    </h1>
                    {currentLesson.description && (
                      <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed pt-1">
                        {currentLesson.description}
                      </p>
                    )}
                  </div>

                  {/* Ações rápidas Desktop */}
                  <div className="hidden sm:flex flex-wrap items-center gap-2.5 pt-3 border-t border-zinc-100">
                    {hasAccess && (
                      <button
                        type="button"
                        onClick={toggleCompleted}
                        disabled={savingProgress}
                        className={`h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition ${
                          isCompleted
                            ? "bg-emerald-600 text-white"
                            : "bg-zinc-950 text-white hover:bg-zinc-800"
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#0be80b]" />
                        {isCompleted ? "Aula Concluída" : "Marcar como Concluída"}
                      </button>
                    )}

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        disabled={!prevLesson}
                        onClick={() => prevLesson && selectLesson(prevLesson.id)}
                        className="h-11 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700 inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Anterior
                      </button>
                      <button
                        type="button"
                        disabled={!nextLesson}
                        onClick={() => nextLesson && selectLesson(nextLesson.id)}
                        className="h-11 px-3.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700 inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        Próxima
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Materiais, Documentos, Imagens e Links da Aula */}
                {currentLesson.materials && currentLesson.materials.length > 0 && (
                  <div className="bg-white rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-sans text-base font-bold text-zinc-950 flex items-center gap-2">
                        <FolderOpen className="w-4 h-4 text-emerald-700" />
                        Documentos, Imagens e Links desta Aula
                      </h3>
                      <span className="text-[11px] font-bold text-zinc-500">
                        {currentLesson.materials.length}{" "}
                        {currentLesson.materials.length === 1 ? "anexo" : "anexos"}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {currentLesson.materials.map((mat) => renderMaterialCard(mat))}
                    </div>
                  </div>
                )}

                {/* Lista de Módulos e Aulas inline no mobile */}
                <div className="lg:hidden space-y-2.5 pt-2">
                  <div className="flex items-center justify-between">
                    <h2 className="font-sans text-lg font-bold text-zinc-950">
                      Módulos e Aulas
                    </h2>
                    <span className="text-xs font-semibold text-zinc-500">
                      {course.modules.length} módulo(s) · {allLessons.length} aulas
                    </span>
                  </div>
                  {CurriculumPanel}
                </div>
              </div>
            )}
          </div>

          {/* Barra Lateral Desktop (Módulos, Aulas & Documentos) */}
          <aside className="hidden lg:block lg:col-span-4">
            <div className="bg-white rounded-2xl border border-zinc-300 p-4 shadow-sm space-y-3 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
                <h2 className="font-sans text-base font-bold text-zinc-950">
                  Conteúdo do Curso
                </h2>
                <span className="text-xs font-bold text-emerald-700">
                  {completedIds.size}/{allLessons.length} concluídas
                </span>
              </div>
              {CurriculumPanel}
            </div>
          </aside>
        </div>
      </main>

      {/* Drawer Lateral de Aulas no Mobile (Câmera Lenta) */}
      <div
        aria-hidden={!drawerOpen}
        className={`lg:hidden fixed inset-0 z-50 flex justify-end transition-[visibility] duration-700 ${
          drawerOpen
            ? "visible pointer-events-auto"
            : "invisible pointer-events-none"
        }`}
      >
        <div
          onClick={() => setDrawerOpen(false)}
          className={`fixed inset-0 bg-black/55 backdrop-blur-sm transition-opacity duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            drawerOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <aside
          className={`relative z-10 w-[86%] max-w-sm bg-zinc-50 h-full shadow-2xl p-4 overflow-y-auto space-y-4 origin-right will-change-[translate,scale,opacity] transition-[translate,scale,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            drawerOpen
              ? "translate-x-0 opacity-100 scale-100"
              : "translate-x-full opacity-0 scale-[0.96]"
          }`}
        >
          <div
            className={`flex items-center justify-between pb-3 border-b border-zinc-200 transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              drawerOpen
                ? "translate-x-0 opacity-100 delay-75"
                : "translate-x-4 opacity-0 delay-0"
            }`}
          >
            <div>
              <h2 className="font-sans text-lg font-bold text-zinc-950">
                Módulos e Materiais
              </h2>
              <p className="text-xs text-zinc-500">
                {completedIds.size} de {allLessons.length} concluídas
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center text-zinc-600 hover:bg-zinc-100 active:scale-90 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            className={`transition-[translate,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              drawerOpen
                ? "translate-x-0 opacity-100 delay-150"
                : "translate-x-5 opacity-0 delay-0"
            }`}
          >
            {CurriculumPanel}
          </div>
        </aside>
      </div>

      {/* Dock Flutuante Inferior no Mobile para o Player */}
      <nav
        aria-label="Controles da aula"
        className="lg:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl bg-[#111317]/95 backdrop-blur-md border border-zinc-800 p-1.5 flex items-center gap-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.38)]"
      >
        <button
          type="button"
          disabled={!prevLesson}
          onClick={() => prevLesson && selectLesson(prevLesson.id)}
          className="h-10 px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 hover:bg-zinc-800 active:scale-95 transition disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Ant.</span>
        </button>

        {hasAccess && (
          <button
            type="button"
            onClick={toggleCompleted}
            disabled={savingProgress}
            className={`flex-1 h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition ${
              isCompleted
                ? "bg-emerald-600 border-emerald-500 text-white"
                : "bg-zinc-900 border-emerald-500/45 text-white hover:bg-zinc-800"
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                isCompleted ? "text-white" : "text-[#0be80b]"
              }`}
            />
            <span className="truncate">
              {isCompleted ? "Concluída" : "Concluir Aula"}
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={!nextLesson}
          onClick={() => nextLesson && selectLesson(nextLesson.id)}
          className="h-10 px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 hover:bg-zinc-800 active:scale-95 transition disabled:opacity-30"
        >
          <span>Próx.</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="h-10 w-10 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-100 hover:bg-zinc-800 active:scale-95 inline-flex items-center justify-center shrink-0 transition"
          aria-label="Lista de módulos e aulas"
        >
          <ListVideo className="w-4 h-4 text-[#0be80b]" />
        </button>
      </nav>
    </div>
  );
}
