"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Revela textos e cards suavemente ao entrar na área visível durante o scroll.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  className = "",
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`will-change-[translate,scale,opacity,filter] transition-[translate,scale,opacity,filter] duration-900 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:blur-0 ${
        visible
          ? "opacity-100 translate-y-0 scale-100 blur-0"
          : "opacity-0 translate-y-6 scale-[0.97] blur-[2px]"
      } ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Barrinha verde horizontal que vai enchendo continuamente conforme o usuário faz scroll.
 * - mode="hero": enche conforme window.scrollY sai do topo (0px -> 180px).
 * - mode="section": enche conforme a seção sobe pela viewport (90% -> 35% da altura da tela).
 */
export function ScrollFillLine({
  className = "",
  widthClass = "w-28",
  mode = "section",
}: {
  className?: string;
  widthClass?: string;
  mode?: "hero" | "section";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      if (mode === "hero") {
        const ratio = Math.min(1, Math.max(0, window.scrollY / 180));
        setFill(ratio);
        return;
      }

      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const startY = vh * 0.9;
      const endY = vh * 0.35;
      const ratio = (startY - rect.top) / (startY - endY);
      setFill(Math.min(1, Math.max(0, ratio)));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [mode]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`h-[3px] ${widthClass} bg-zinc-200 rounded-full overflow-hidden ${className}`}
    >
      <div
        className="h-full bg-gradient-to-r from-[#16a34a] to-[#0be80b] rounded-full origin-left transition-transform duration-100 ease-out"
        style={{ transform: `scaleX(${fill})` }}
      />
    </div>
  );
}

/**
 * Barrinha verde vertical na lateral de blocos que vai enchendo de cima para baixo conforme o scroll.
 */
export function ScrollFillVerticalLine({
  className = "",
  mode = "section",
}: {
  className?: string;
  mode?: "hero" | "section";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      if (mode === "hero") {
        const ratio = Math.min(1, Math.max(0, window.scrollY / 220));
        setFill(ratio);
        return;
      }

      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const startY = vh * 0.88;
      const endY = vh * 0.32;
      const ratio = (startY - rect.top) / (startY - endY);
      setFill(Math.min(1, Math.max(0, ratio)));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [mode]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`w-[2.5px] bg-zinc-200 rounded-full overflow-hidden ${className}`}
    >
      <div
        className="w-full h-full bg-gradient-to-b from-[#16a34a] to-[#0be80b] rounded-full origin-top transition-transform duration-100 ease-out"
        style={{ transform: `scaleY(${fill})` }}
      />
    </div>
  );
}
